// 點名小幫手 — OAuth (Google & LINE), Session, and Bidirectional Account Linking API
import {
  SESSION_COOKIE,
  STATE_COOKIE,
  authenticateRequest,
  clearCookie,
  createSessionCookie,
  createStateCookie,
  formatUser,
  isSecureRequest,
  jsonResponse,
  linkOAuthIdentity,
  parseCookies,
  recordUsageEvent,
  sanitizeReturnTo,
  unlinkOAuthIdentity,
  upsertOAuthUser,
  verifyToken,
} from '../_lib/auth.js';
import { recordLoginGeo } from '../_lib/login-geo.js';

function isGoogleEnabled(env) {
  return Boolean(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET);
}

function isLineEnabled(env) {
  return Boolean(env?.LINE_CHANNEL_ID && env?.LINE_CHANNEL_SECRET);
}

function appendQuery(path, key, value) {
  const safe = sanitizeReturnTo(path);
  const url = new URL(safe, 'https://chlife-stat.local');
  url.searchParams.set(key, value);
  return `${url.pathname}${url.search}${url.hash}`;
}

function redirectWithCookies(location, cookies = []) {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store',
  });
  for (const c of cookies) {
    if (c) headers.append('Set-Cookie', c);
  }
  return new Response(null, { status: 302, headers });
}

function getCallbackUrl(request, provider) {
  const url = new URL(request.url);
  return `${url.origin}/api/auth/${provider}/callback`;
}

async function handleStart(request, env, provider) {
  const enabled = provider === 'google' ? isGoogleEnabled(env) : isLineEnabled(env);
  const url = new URL(request.url);
  const returnTo = sanitizeReturnTo(url.searchParams.get('return_to') || url.searchParams.get('returnTo') || '/');
  const mode = url.searchParams.get('mode') === 'link' ? 'link' : 'login';

  if (!enabled) {
    return redirectWithCookies(appendQuery(returnTo, 'auth_error', `${provider}_not_configured`));
  }

  let linkUserId = null;
  if (mode === 'link') {
    const auth = await authenticateRequest(request, env);
    if (auth.status !== 'active') {
      return redirectWithCookies(appendQuery(returnTo, 'auth_error', 'login_required_to_link'));
    }
    linkUserId = auth.user.id;
  }

  const nonce = crypto.randomUUID();
  const stateCookie = await createStateCookie(
    { nonce, provider, mode, returnTo, linkUserId },
    request,
    env
  );
  const redirectUri = getCallbackUrl(request, provider);

  let authUrl;
  if (provider === 'google') {
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: nonce,
      prompt: 'select_account',
    });
    authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  } else {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: env.LINE_CHANNEL_ID,
      redirect_uri: redirectUri,
      state: nonce,
      scope: 'profile openid email',
    });
    authUrl = `https://access.line.me/oauth2/v2.1/authorize?${params.toString()}`;
  }

  return redirectWithCookies(authUrl, [stateCookie]);
}

async function exchangeGoogleCode(code, redirectUri, env) {
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) throw new Error('google_token_exchange_failed');
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) throw new Error('google_missing_access_token');

  const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!profileRes.ok) throw new Error('google_userinfo_failed');
  const info = await profileRes.json();
  if (!info.sub) throw new Error('google_missing_sub');

  return {
    provider: 'google',
    providerSub: String(info.sub),
    email: info.email || null,
    displayName: info.name || info.given_name || info.email || 'Google User',
    avatarUrl: info.picture || null,
  };
}

async function exchangeLineCode(code, redirectUri, env) {
  const tokenRes = await fetch('https://api.line.me/oauth2/v2.1/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: env.LINE_CHANNEL_ID,
      client_secret: env.LINE_CHANNEL_SECRET,
    }),
  });
  if (!tokenRes.ok) throw new Error('line_token_exchange_failed');
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) throw new Error('line_missing_access_token');

  const profileRes = await fetch('https://api.line.me/v2/profile', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!profileRes.ok) throw new Error('line_profile_failed');
  const profile = await profileRes.json();
  if (!profile.userId) throw new Error('line_missing_sub');

  let email = null;
  if (tokenData.id_token) {
    try {
      const verifyRes = await fetch('https://api.line.me/oauth2/v2.1/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          id_token: tokenData.id_token,
          client_id: env.LINE_CHANNEL_ID,
        }),
      });
      if (verifyRes.ok) {
        const verified = await verifyRes.json();
        if (verified?.email) email = verified.email;
      }
    } catch {
      // Email scope is optional on LINE
    }
  }

  return {
    provider: 'line',
    providerSub: String(profile.userId),
    email,
    displayName: profile.displayName || 'LINE User',
    avatarUrl: profile.pictureUrl || null,
  };
}

async function handleCallback(request, env, provider) {
  const url = new URL(request.url);
  const secure = isSecureRequest(request);
  const clearState = clearCookie(STATE_COOKIE, { secure });

  const cookies = parseCookies(request);
  const statePayload = await verifyToken(cookies[STATE_COOKIE], env);
  const queryState = url.searchParams.get('state');
  const returnTo = sanitizeReturnTo(statePayload?.returnTo || '/');

  const oauthError = url.searchParams.get('error');
  if (oauthError) {
    return redirectWithCookies(appendQuery(returnTo, 'auth_error', 'oauth_cancelled'), [clearState]);
  }

  if (
    !statePayload ||
    statePayload.provider !== provider ||
    !queryState ||
    statePayload.nonce !== queryState
  ) {
    return redirectWithCookies(appendQuery(returnTo, 'auth_error', 'invalid_state'), [clearState]);
  }

  const code = url.searchParams.get('code');
  if (!code) {
    return redirectWithCookies(appendQuery(returnTo, 'auth_error', 'missing_code'), [clearState]);
  }

  let profile;
  try {
    const redirectUri = getCallbackUrl(request, provider);
    profile =
      provider === 'google'
        ? await exchangeGoogleCode(code, redirectUri, env)
        : await exchangeLineCode(code, redirectUri, env);
  } catch {
    return redirectWithCookies(appendQuery(returnTo, 'auth_error', 'oauth_exchange_failed'), [
      clearState,
    ]);
  }

  if (statePayload.mode === 'link') {
    const auth = await authenticateRequest(request, env);
    if (auth.status !== 'active' || auth.user.id !== statePayload.linkUserId) {
      return redirectWithCookies(appendQuery(returnTo, 'auth_error', 'session_mismatch'), [
        clearState,
      ]);
    }

    const result = await linkOAuthIdentity(env, auth.user.id, profile);
    if (!result.ok) {
      return redirectWithCookies(appendQuery(returnTo, 'auth_error', result.error || 'link_failed'), [
        clearState,
      ]);
    }

    const sessionCookie = await createSessionCookie(result.user, request, env);
    const notice = result.merged ? 'merged' : 'linked';
    return redirectWithCookies(appendQuery(returnTo, 'auth_notice', notice), [
      clearState,
      sessionCookie,
    ]);
  }

  // Normal login flow
  const result = await upsertOAuthUser(env, profile);
  if (result.revoked) {
    return redirectWithCookies(appendQuery(returnTo, 'auth_error', 'revoked'), [
      clearState,
      clearCookie(SESSION_COOKIE, { secure }),
    ]);
  }

  await recordLoginGeo(request, env, provider);
  const sessionCookie = await createSessionCookie(result.user, request, env);
  return redirectWithCookies(returnTo, [clearState, sessionCookie]);
}

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const subPath = url.pathname.replace(/^\/api\/auth\/?/, '').replace(/\/+$/, '');

  if (method === 'GET' && subPath === 'config') {
    return jsonResponse({
      googleEnabled: isGoogleEnabled(env),
      lineEnabled: isLineEnabled(env),
    });
  }

  if (method === 'GET' && subPath === 'google/start') {
    return handleStart(request, env, 'google');
  }

  if (method === 'GET' && subPath === 'line/start') {
    return handleStart(request, env, 'line');
  }

  if (method === 'GET' && subPath === 'google/callback') {
    return handleCallback(request, env, 'google');
  }

  if (method === 'GET' && subPath === 'line/callback') {
    return handleCallback(request, env, 'line');
  }

  if (method === 'GET' && subPath === 'me') {
    const auth = await authenticateRequest(request, env);
    if (auth.status === 'revoked') {
      return jsonResponse(
        { authenticated: false, revoked: true, reason: auth.revokedReason || null, user: null },
        403,
        { 'Set-Cookie': clearCookie(SESSION_COOKIE, { secure: isSecureRequest(request) }) }
      );
    }
    if (auth.status !== 'active') {
      return jsonResponse({ authenticated: false, user: null }, 200);
    }
    return jsonResponse({
      authenticated: true,
      user: formatUser(auth.user, auth.identities, auth.isAdmin),
    });
  }

  if (method === 'POST' && subPath === 'logout') {
    const auth = await authenticateRequest(request, env);
    if (auth.status === 'active') {
      try {
        await recordUsageEvent(env, auth.user.id, { eventType: 'logout' });
      } catch {
        // Never block logout on telemetry failure
      }
    }
    return jsonResponse({ ok: true }, 200, {
      'Set-Cookie': clearCookie(SESSION_COOKIE, { secure: isSecureRequest(request) }),
    });
  }

  if (method === 'POST' && subPath === 'unlink') {
    const auth = await authenticateRequest(request, env);
    if (auth.status === 'revoked') {
      return jsonResponse(
        { error: 'account_revoked', revoked: true },
        403,
        { 'Set-Cookie': clearCookie(SESSION_COOKIE, { secure: isSecureRequest(request) }) }
      );
    }
    if (auth.status !== 'active') {
      return jsonResponse({ error: 'unauthorized' }, 401);
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'invalid_json' }, 400);
    }

    const result = await unlinkOAuthIdentity(env, auth.user.id, body?.provider);
    if (!result.ok) {
      return jsonResponse({ error: result.error }, result.status || 400);
    }
    return jsonResponse({
      ok: true,
      user: formatUser(result.user, result.identities, result.isAdmin),
    });
  }

  return jsonResponse({ error: 'not_found' }, 404);
}
