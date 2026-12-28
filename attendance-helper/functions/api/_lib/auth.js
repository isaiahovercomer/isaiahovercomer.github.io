// 點名小幫手 — Authentication, Multi-Provider Identity Linking & Usage Tracking Library
// Cloudflare Pages Functions + D1 + Web Crypto HMAC-SHA256

export const SESSION_COOKIE = 'chlife_session';
export const STATE_COOKIE = 'chlife_oauth_state';
export const OWNER_ADMIN_EMAIL = 'isaiah.overcomer@gmail.com';
export const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
export const STATE_TTL_SEC = 60 * 10; // 10 minutes

export const ALLOWED_PROVIDERS = new Set(['google', 'line']);

export const ALLOWED_EVENT_TYPES = new Set([
  'login',
  'logout',
  'account_linked',
  'account_unlinked',
  'page_view',
  'route_view',
  'lang_switch',
  'check_toggle',
  'qr_scan',
  'photo_checkin',
  'member_add',
  'export',
  'profile_save',
  'review_action',
  'sync_attendance',
  'unit_save',
]);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getSecret(env) {
  const secret = env?.SESSION_SECRET || env?.AUTH_SECRET;
  if (!secret || typeof secret !== 'string' || secret.length < 16) {
    throw new Error('SESSION_SECRET is not configured');
  }
  return secret;
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signToken(payload, env) {
  const secret = getSecret(env);
  const key = await importHmacKey(secret);
  const body = bytesToBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const sigBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(body));
  const sig = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${body}.${sig}`;
}

export async function verifyToken(token, env) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const body = token.slice(0, dot);
  const sigStr = token.slice(dot + 1);
  if (!body || !sigStr) return null;

  try {
    const secret = getSecret(env);
    const key = await importHmacKey(secret);
    const expectedBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(body));
    const expected = new Uint8Array(expectedBuf);
    const actual = base64UrlToBytes(sigStr);
    if (!timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(textDecoder.decode(base64UrlToBytes(body)));
    if (!payload || typeof payload !== 'object') return null;
    if (typeof payload.exp === 'number' && Math.floor(Date.now() / 1000) > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(request) {
  const header = request?.headers?.get?.('cookie') || request?.headers?.get?.('Cookie') || '';
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (name) {
      try {
        cookies[name] = decodeURIComponent(val);
      } catch {
        cookies[name] = val;
      }
    }
  }
  return cookies;
}

export function isSecureRequest(request) {
  try {
    const url = new URL(request.url);
    if (url.protocol === 'https:') return true;
  } catch { /* ignore */ }
  const proto = request?.headers?.get?.('x-forwarded-proto') || '';
  return proto.toLowerCase() === 'https';
}

export function buildCookie(name, value, { maxAge, secure = true, sameSite = 'Lax', path = '/', httpOnly = true } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (typeof maxAge === 'number') parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearCookie(name, { secure = true, sameSite = 'Lax', path = '/' } = {}) {
  return buildCookie(name, '', { maxAge: 0, secure, sameSite, path, httpOnly: true });
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  return new Response(JSON.stringify(data), { status, headers });
}

export function sanitizeReturnTo(raw) {
  if (!raw || typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }
  try {
    const url = new URL(trimmed, 'https://chlife-stat.local');
    if (url.origin !== 'https://chlife-stat.local') return '/';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
  }
}

export function normalizeEmail(email) {
  if (!email || typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

export function getAdminEmailSet(env) {
  const set = new Set([OWNER_ADMIN_EMAIL.toLowerCase()]);
  const extra = env?.ADMIN_EMAILS;
  if (typeof extra === 'string' && extra.trim()) {
    for (const entry of extra.split(',')) {
      const normalized = normalizeEmail(entry);
      if (normalized) set.add(normalized);
    }
  }
  return set;
}

export function isOwnerEmail(email) {
  return normalizeEmail(email) === OWNER_ADMIN_EMAIL.toLowerCase();
}

export function isUserOwner(user, identities = []) {
  if (isOwnerEmail(user?.email)) return true;
  if (Array.isArray(identities)) {
    for (const id of identities) {
      if (isOwnerEmail(id?.email)) return true;
    }
  }
  return false;
}

export function isUserAdmin(user, identities = [], env = {}) {
  const adminEmails = getAdminEmailSet(env);
  if (user?.email && adminEmails.has(normalizeEmail(user.email))) return true;
  if (Array.isArray(identities)) {
    for (const id of identities) {
      if (id?.email && adminEmails.has(normalizeEmail(id.email))) return true;
    }
  }
  return false;
}

export function formatIdentity(row) {
  if (!row) return null;
  return {
    provider: row.provider,
    providerSub: row.provider_sub,
    email: row.email || null,
    displayName: row.display_name || '',
    avatarUrl: row.avatar_url || null,
    linkedAt: row.linked_at || null,
    lastLoginAt: row.last_login_at || null,
  };
}

export function formatUser(user, identities = [], isAdmin = false) {
  if (!user) return null;
  return {
    id: user.id,
    provider: user.provider,
    email: user.email || null,
    displayName: user.display_name || '',
    avatarUrl: user.avatar_url || null,
    status: user.status,
    isAdmin: Boolean(isAdmin),
    loginCount: Number(user.login_count || 0),
    createdAt: user.created_at,
    lastLoginAt: user.last_login_at,
    lastActiveAt: user.last_active_at,
    revokedAt: user.revoked_at || null,
    revokedReason: user.revoked_reason || null,
    mergedInto: user.merged_into || null,
    identities: identities.map(formatIdentity),
  };
}

export async function getUserIdentities(db, userId) {
  const res = await db
    .prepare(
      'SELECT id, user_id, provider, provider_sub, email, display_name, avatar_url, linked_at, last_login_at FROM user_identities WHERE user_id = ? ORDER BY linked_at ASC, id ASC'
    )
    .bind(userId)
    .all();
  return res?.results || [];
}

export async function createSessionCookie(user, request, env) {
  const now = Math.floor(Date.now() / 1000);
  const token = await signToken(
    {
      uid: user.id,
      sv: Number(user.session_version || 1),
      iat: now,
      exp: now + SESSION_TTL_SEC,
    },
    env
  );
  return buildCookie(SESSION_COOKIE, token, {
    maxAge: SESSION_TTL_SEC,
    secure: isSecureRequest(request),
    sameSite: 'Lax',
    path: '/',
    httpOnly: true,
  });
}

export async function createStateCookie(payload, request, env) {
  const now = Math.floor(Date.now() / 1000);
  const token = await signToken(
    {
      ...payload,
      iat: now,
      exp: now + STATE_TTL_SEC,
    },
    env
  );
  return buildCookie(STATE_COOKIE, token, {
    maxAge: STATE_TTL_SEC,
    secure: isSecureRequest(request),
    sameSite: 'Lax',
    path: '/',
    httpOnly: true,
  });
}

export async function authenticateRequest(request, env) {
  const cookies = parseCookies(request);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) {
    return { status: 'none', user: null, identities: [], isAdmin: false };
  }

  const payload = await verifyToken(rawToken, env);
  if (!payload || !payload.uid) {
    return { status: 'invalid', user: null, identities: [], isAdmin: false };
  }

  const db = env?.DB;
  if (!db) {
    return { status: 'invalid', user: null, identities: [], isAdmin: false };
  }

  const user = await db
    .prepare('SELECT * FROM users WHERE id = ?')
    .bind(payload.uid)
    .first();

  if (!user) {
    return { status: 'invalid', user: null, identities: [], isAdmin: false };
  }

  if (user.merged_into) {
    return { status: 'invalid', user: null, identities: [], isAdmin: false };
  }

  if (user.status === 'revoked') {
    return {
      status: 'revoked',
      user,
      identities: [],
      isAdmin: false,
      revokedReason: user.revoked_reason || null,
    };
  }

  if (Number(user.session_version || 1) !== Number(payload.sv || 0)) {
    return { status: 'invalid', user: null, identities: [], isAdmin: false };
  }

  const identities = await getUserIdentities(db, user.id);
  const isAdmin = isUserAdmin(user, identities, env);
  return { status: 'active', user, identities, isAdmin };
}

export async function requireAdmin(request, env) {
  const auth = await authenticateRequest(request, env);
  if (auth.status === 'revoked') {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'account_revoked', revoked: true, reason: auth.revokedReason },
        403,
        { 'Set-Cookie': clearCookie(SESSION_COOKIE, { secure: isSecureRequest(request) }) }
      ),
    };
  }
  if (auth.status !== 'active') {
    return {
      ok: false,
      response: jsonResponse({ error: 'unauthorized' }, 401),
    };
  }
  if (!auth.isAdmin) {
    return {
      ok: false,
      response: jsonResponse({ error: 'forbidden' }, 403),
    };
  }
  return { ok: true, auth };
}

function cleanStr(val, maxLen = 256) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s) return null;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export async function recordUsageEvent(env, userId, event = {}) {
  const db = env?.DB;
  if (!db || !userId) return false;
  const eventType = cleanStr(event.eventType, 64);
  if (!eventType || !ALLOWED_EVENT_TYPES.has(eventType)) {
    return false;
  }

  const route = cleanStr(event.route, 128);
  const target = cleanStr(event.target, 256);
  const lang = cleanStr(event.lang, 32);
  let metaJson = null;
  if (event.meta !== undefined && event.meta !== null) {
    try {
      const serialized = typeof event.meta === 'string' ? event.meta : JSON.stringify(event.meta);
      metaJson = serialized.length > 2000 ? serialized.slice(0, 2000) : serialized;
    } catch {
      metaJson = null;
    }
  }

  const now = new Date().toISOString();
  await db
    .prepare(
      'INSERT INTO usage_events (user_id, event_type, route, target, lang, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(userId, eventType, route, target, lang, metaJson, now)
    .run();

  await db
    .prepare('UPDATE users SET last_active_at = ? WHERE id = ?')
    .bind(now, userId)
    .run();

  return true;
}

export async function upsertOAuthUser(env, profile) {
  const db = env?.DB;
  if (!db) throw new Error('DB binding is not configured');

  const provider = profile.provider;
  const providerSub = String(profile.providerSub || '').trim();
  if (!ALLOWED_PROVIDERS.has(provider) || !providerSub) {
    throw new Error('Invalid OAuth profile');
  }

  const email = cleanStr(profile.email, 256);
  const displayName = cleanStr(profile.displayName, 256) || email || `${provider.toUpperCase()} User`;
  const avatarUrl = cleanStr(profile.avatarUrl, 1024);
  const now = new Date().toISOString();

  // Look up via user_identities first, then fallback to users table
  let identity = await db
    .prepare('SELECT * FROM user_identities WHERE provider = ? AND provider_sub = ?')
    .bind(provider, providerSub)
    .first();

  let user = null;
  if (identity) {
    user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(identity.user_id).first();
  }
  if (!user) {
    user = await db
      .prepare('SELECT * FROM users WHERE provider = ? AND provider_sub = ? AND merged_into IS NULL')
      .bind(provider, providerSub)
      .first();
  }
  // Follow merge pointer if an identity somehow still points at a merged audit row
  for (let hops = 0; user && user.merged_into && hops < 5; hops++) {
    user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.merged_into).first();
  }

  if (user) {
    if (user.status === 'revoked') {
      return {
        revoked: true,
        revokedReason: user.revoked_reason || null,
        user,
        identities: [],
        isAdmin: false,
        isNew: false,
      };
    }

    const nextEmail = user.email || email;
    const nextDisplayName = displayName || user.display_name || '';
    const nextAvatar = avatarUrl || user.avatar_url || null;

    await db
      .prepare(
        'UPDATE users SET email = ?, display_name = ?, avatar_url = ?, login_count = login_count + 1, last_login_at = ?, last_active_at = ? WHERE id = ?'
      )
      .bind(nextEmail, nextDisplayName, nextAvatar, now, now, user.id)
      .run();

    if (identity) {
      await db
        .prepare(
          'UPDATE user_identities SET email = COALESCE(?, email), display_name = COALESCE(?, display_name), avatar_url = COALESCE(?, avatar_url), last_login_at = ? WHERE id = ?'
        )
        .bind(email, displayName, avatarUrl, now, identity.id)
        .run();
    } else {
      await db
        .prepare(
          'INSERT INTO user_identities (user_id, provider, provider_sub, email, display_name, avatar_url, linked_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(user.id, provider, providerSub, email, displayName, avatarUrl, now, now)
        .run();
    }

    const updatedUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    const identities = await getUserIdentities(db, user.id);
    const isAdmin = isUserAdmin(updatedUser, identities, env);
    await recordUsageEvent(env, user.id, { eventType: 'login', meta: { provider } });
    return { revoked: false, user: updatedUser, identities, isAdmin, isNew: false };
  }

  // Create new user + identity
  const newId = crypto.randomUUID();
  await db
    .prepare(
      'INSERT INTO users (id, provider, provider_sub, email, display_name, avatar_url, status, session_version, login_count, created_at, last_login_at, last_active_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)'
    )
    .bind(newId, provider, providerSub, email, displayName, avatarUrl, 'active', now, now, now)
    .run();

  await db
    .prepare(
      'INSERT INTO user_identities (user_id, provider, provider_sub, email, display_name, avatar_url, linked_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(newId, provider, providerSub, email, displayName, avatarUrl, now, now)
    .run();

  const createdUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(newId).first();
  const identities = await getUserIdentities(db, newId);
  const isAdmin = isUserAdmin(createdUser, identities, env);
  await recordUsageEvent(env, newId, { eventType: 'login', meta: { provider, isNew: true } });
  return { revoked: false, user: createdUser, identities, isAdmin, isNew: true };
}

export async function linkOAuthIdentity(env, currentUserId, profile) {
  const db = env?.DB;
  if (!db) throw new Error('DB binding is not configured');

  const provider = profile.provider;
  const providerSub = String(profile.providerSub || '').trim();
  if (!ALLOWED_PROVIDERS.has(provider) || !providerSub) {
    return { ok: false, error: 'invalid_profile', status: 400 };
  }

  const email = cleanStr(profile.email, 256);
  const displayName = cleanStr(profile.displayName, 256) || email || null;
  const avatarUrl = cleanStr(profile.avatarUrl, 1024);
  const now = new Date().toISOString();

  const currentUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(currentUserId).first();
  if (!currentUser || currentUser.status === 'revoked') {
    return { ok: false, error: 'account_unavailable', status: 403 };
  }

  const currentIdentities = await getUserIdentities(db, currentUserId);
  const existingForProvider = currentIdentities.find(id => id.provider === provider);

  if (existingForProvider) {
    if (existingForProvider.provider_sub === providerSub) {
      await db
        .prepare(
          'UPDATE user_identities SET email = COALESCE(?, email), display_name = COALESCE(?, display_name), avatar_url = COALESCE(?, avatar_url), last_login_at = ? WHERE id = ?'
        )
        .bind(email, displayName, avatarUrl, now, existingForProvider.id)
        .run();
      const refreshedUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(currentUserId).first();
      const refreshedIdentities = await getUserIdentities(db, currentUserId);
      return {
        ok: true,
        merged: false,
        alreadyLinked: true,
        user: refreshedUser,
        identities: refreshedIdentities,
        isAdmin: isUserAdmin(refreshedUser, refreshedIdentities, env),
      };
    }
    return { ok: false, error: 'provider_already_linked', status: 409 };
  }

  // Check if this (provider, provider_sub) belongs to another user
  const otherIdentity = await db
    .prepare('SELECT * FROM user_identities WHERE provider = ? AND provider_sub = ?')
    .bind(provider, providerSub)
    .first();

  let otherUser = null;
  if (otherIdentity && otherIdentity.user_id !== currentUserId) {
    otherUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(otherIdentity.user_id).first();
  } else if (!otherIdentity) {
    const fallbackOther = await db
      .prepare('SELECT * FROM users WHERE provider = ? AND provider_sub = ? AND id != ? AND merged_into IS NULL')
      .bind(provider, providerSub, currentUserId)
      .first();
    if (fallbackOther) otherUser = fallbackOther;
  }

  if (otherUser) {
    if (otherUser.status === 'revoked') {
      return { ok: false, error: 'other_account_revoked', status: 403 };
    }

    const otherIdentities = await getUserIdentities(db, otherUser.id);
    const currentProviders = new Set(currentIdentities.map(i => i.provider));
    for (const oi of otherIdentities) {
      if (currentProviders.has(oi.provider)) {
        return { ok: false, error: 'merge_provider_conflict', status: 409 };
      }
    }

    const mergedLoginCount = Number(currentUser.login_count || 0) + Number(otherUser.login_count || 0);
    const mergedCreatedAt =
      currentUser.created_at && otherUser.created_at
        ? currentUser.created_at < otherUser.created_at
          ? currentUser.created_at
          : otherUser.created_at
        : currentUser.created_at || otherUser.created_at || now;
    const maxIso = (x, y) => (x && y ? (x > y ? x : y) : x || y || now);
    const mergedLastLogin = maxIso(currentUser.last_login_at, otherUser.last_login_at);
    const mergedLastActive = maxIso(now, maxIso(currentUser.last_active_at, otherUser.last_active_at));
    const mergedEmail = currentUser.email || otherUser.email || email || null;
    const mergedAvatar = currentUser.avatar_url || otherUser.avatar_url || avatarUrl || null;
    const mergedDisplayName = currentUser.display_name || otherUser.display_name || displayName || '';

    const statements = [
      db
        .prepare('UPDATE usage_events SET user_id = ? WHERE user_id = ?')
        .bind(currentUserId, otherUser.id),
      db
        .prepare('UPDATE user_identities SET user_id = ? WHERE user_id = ?')
        .bind(currentUserId, otherUser.id),
      db
        .prepare(
          'UPDATE users SET login_count = ?, created_at = ?, email = ?, avatar_url = ?, display_name = ?, last_login_at = ?, last_active_at = ? WHERE id = ?'
        )
        .bind(
          mergedLoginCount,
          mergedCreatedAt,
          mergedEmail,
          mergedAvatar,
          mergedDisplayName,
          mergedLastLogin,
          mergedLastActive,
          currentUserId
        ),
      db
        .prepare(
          "UPDATE users SET merged_into = ?, status = 'revoked', revoked_at = ?, revoked_reason = 'merged', session_version = session_version + 1 WHERE id = ?"
        )
        .bind(currentUserId, now, otherUser.id),
    ];

    // Single atomic D1 batch (transactional): all statements apply or none do.
    await db.batch(statements);

    // Ensure the linked identity has fresh metadata
    await db
      .prepare(
        'UPDATE user_identities SET email = COALESCE(?, email), display_name = COALESCE(?, display_name), avatar_url = COALESCE(?, avatar_url), last_login_at = ? WHERE user_id = ? AND provider = ?'
      )
      .bind(email, displayName, avatarUrl, now, currentUserId, provider)
      .run();

    await recordUsageEvent(env, currentUserId, {
      eventType: 'account_linked',
      meta: { provider, merged: true, mergedFromUserId: otherUser.id },
    });

    const mergedUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(currentUserId).first();
    const mergedIdentities = await getUserIdentities(db, currentUserId);
    return {
      ok: true,
      merged: true,
      alreadyLinked: false,
      user: mergedUser,
      identities: mergedIdentities,
      isAdmin: isUserAdmin(mergedUser, mergedIdentities, env),
    };
  }

  // Brand-new identity for this user
  await db
    .prepare(
      'INSERT INTO user_identities (user_id, provider, provider_sub, email, display_name, avatar_url, linked_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(currentUserId, provider, providerSub, email, displayName, avatarUrl, now, now)
    .run();

  const nextEmail = currentUser.email || email || null;
  const nextAvatar = currentUser.avatar_url || avatarUrl || null;
  const nextDisplayName = currentUser.display_name || displayName || '';
  await db
    .prepare(
      'UPDATE users SET email = ?, avatar_url = ?, display_name = ?, last_active_at = ? WHERE id = ?'
    )
    .bind(nextEmail, nextAvatar, nextDisplayName, now, currentUserId)
    .run();

  await recordUsageEvent(env, currentUserId, {
    eventType: 'account_linked',
    meta: { provider, merged: false },
  });

  const updatedUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(currentUserId).first();
  const identities = await getUserIdentities(db, currentUserId);
  return {
    ok: true,
    merged: false,
    alreadyLinked: false,
    user: updatedUser,
    identities,
    isAdmin: isUserAdmin(updatedUser, identities, env),
  };
}

export async function unlinkOAuthIdentity(env, currentUserId, provider) {
  const db = env?.DB;
  if (!db) throw new Error('DB binding is not configured');

  if (!ALLOWED_PROVIDERS.has(provider)) {
    return { ok: false, error: 'invalid_provider', status: 400 };
  }

  const user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(currentUserId).first();
  if (!user || user.status === 'revoked') {
    return { ok: false, error: 'account_unavailable', status: 403 };
  }

  const identities = await getUserIdentities(db, currentUserId);
  if (identities.length < 2) {
    return { ok: false, error: 'cannot_unlink_last_identity', status: 400 };
  }

  const target = identities.find(i => i.provider === provider);
  if (!target) {
    return { ok: false, error: 'not_linked', status: 404 };
  }

  const remaining = identities.find(i => i.provider !== provider);
  // GEM28: 站長鎖定——若此帳號是站長（users.email 或任一綁定身分的 email 為站長信箱），
  // 解除綁定前先把站長信箱保留在 users.email，避免解除 Google 綁定後失去站長身分。
  if (isUserOwner(user, identities) && !isOwnerEmail(user.email)) {
    await db.prepare('UPDATE users SET email = ? WHERE id = ?').bind(OWNER_ADMIN_EMAIL, currentUserId).run();
    user.email = OWNER_ADMIN_EMAIL;
  }
  const now = new Date().toISOString();

  await db
    .prepare('DELETE FROM user_identities WHERE user_id = ? AND provider = ?')
    .bind(currentUserId, provider)
    .run();

  if (user.provider === provider && remaining) {
    await db
      .prepare('UPDATE users SET provider = ?, provider_sub = ?, last_active_at = ? WHERE id = ?')
      .bind(remaining.provider, remaining.provider_sub, now, currentUserId)
      .run();
  } else {
    await db
      .prepare('UPDATE users SET last_active_at = ? WHERE id = ?')
      .bind(now, currentUserId)
      .run();
  }

  await recordUsageEvent(env, currentUserId, {
    eventType: 'account_unlinked',
    meta: { provider },
  });

  const updatedUser = await db.prepare('SELECT * FROM users WHERE id = ?').bind(currentUserId).first();
  const updatedIdentities = await getUserIdentities(db, currentUserId);
  return {
    ok: true,
    user: updatedUser,
    identities: updatedIdentities,
    isAdmin: isUserAdmin(updatedUser, updatedIdentities, env),
  };
}
