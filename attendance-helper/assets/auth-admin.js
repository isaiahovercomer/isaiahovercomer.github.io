/* 點名小幫手 — 帳號綁定與管理後台（window.ChlifeAuth）
   - 不使用 innerHTML：所有內容以 textContent / DOM API 建立
   - 在純靜態伺服器（無 /api）或網路錯誤時安靜降級為 offline，不丟出任何錯誤 */
(function () {
  'use strict';
  if (window.ChlifeAuth) return;

  var STRINGS = {
    zh: {
      account: '帳號', account_title: '帳號與綁定', admin: '管理後台', admin_title: '管理後台',
      login_required: '尚未登入', login_hint: '登入後，你的點名操作紀錄才會與帳號連結。',
      offline: '目前無法連線到帳號服務（可能是靜態預覽環境）。示範功能仍可正常使用。',
      sign_google: '用 Google 登入', sign_line: '用 LINE 登入',
      google: 'Google', line: 'LINE', linked: '已綁定', not_linked: '未綁定',
      link: '綁定', unlink: '解除綁定', unlink_confirm: '確定解除？',
      keep_one: '至少需保留一種登入方式', logout: '登出', close: '關閉',
      linked_note: '藉著綁定 Google 與 LINE，兩種登入會合併成同一個人。',
      you_are: '目前登入', admin_badge: '管理員',
      toast_linked: '已完成綁定', toast_merged: '已合併為同一個帳號', toast_unlinked: '已解除綁定',
      toast_revoked: '此帳號已被停用', toast_error: '登入發生問題，請稍後再試',
      err_generic: '操作失敗，請稍後再試',
      sum_total: '總人數', sum_active: '使用中', sum_revoked: '已停用', sum_linked: '雙綁定',
      sum_24h: '24 小時事件', sum_7d: '7 天事件',
      search: '搜尋姓名、Email 或 ID', f_all: '全部', f_active: '使用中', f_revoked: '已停用',
      l_all: '綁定：全部', l_both: '雙綁定', l_no: '單一綁定',
      users: '使用者', events: '事件', last_active: '最近活動', created: '加入時間',
      no_users: '沒有符合的使用者', page: '第', of: '頁，共', pages: '頁', total: '共', people: '人',
      prev: '上一頁', next: '下一頁', back: '返回列表', timeline: '使用紀錄',
      no_events: '尚無使用紀錄', revoke: '停用', restore: '恢復', reason: '停用原因（選填）',
      confirm_revoke: '確認停用', cancel: '取消', owner: '擁有者', self: '本人', status_active: '使用中',
      status_revoked: '已停用', loading: '載入中…', retry: '重試', login_count: '登入次數',
      admin_denied: '沒有管理權限', no_access_owner: '擁有者與本人帳號無法停用'
    },
    en: {
      account: 'Account', account_title: 'Account & sign-in', admin: 'Admin', admin_title: 'Admin console',
      login_required: 'Not signed in', login_hint: 'Sign in so your activity is linked to your account.',
      offline: 'The account service is unreachable (maybe a static preview). Demo features still work.',
      sign_google: 'Sign in with Google', sign_line: 'Sign in with LINE',
      google: 'Google', line: 'LINE', linked: 'Linked', not_linked: 'Not linked',
      link: 'Link', unlink: 'Unlink', unlink_confirm: 'Confirm unlink?',
      keep_one: 'Keep at least one sign-in method', logout: 'Sign out', close: 'Close',
      linked_note: 'Linking Google and LINE merges both sign-ins into one person.',
      you_are: 'Signed in as', admin_badge: 'Admin',
      toast_linked: 'Account linked', toast_merged: 'Accounts merged into one', toast_unlinked: 'Unlinked',
      toast_revoked: 'This account has been disabled', toast_error: 'Sign-in problem, please try again',
      err_generic: 'Something went wrong. Please try again.',
      sum_total: 'People', sum_active: 'Active', sum_revoked: 'Revoked', sum_linked: 'Both linked',
      sum_24h: 'Events 24h', sum_7d: 'Events 7d',
      search: 'Search name, email or ID', f_all: 'All', f_active: 'Active', f_revoked: 'Revoked',
      l_all: 'Linked: any', l_both: 'Both linked', l_no: 'Single',
      users: 'Users', events: 'Events', last_active: 'Last active', created: 'Joined',
      no_users: 'No matching users', page: 'Page', of: 'of', pages: '', total: 'Total', people: '',
      prev: 'Previous', next: 'Next', back: 'Back to list', timeline: 'Activity',
      no_events: 'No activity yet', revoke: 'Revoke', restore: 'Restore', reason: 'Reason (optional)',
      confirm_revoke: 'Confirm revoke', cancel: 'Cancel', owner: 'Owner', self: 'You', status_active: 'Active',
      status_revoked: 'Revoked', loading: 'Loading…', retry: 'Retry', login_count: 'Logins',
      admin_denied: 'No admin permission', no_access_owner: 'Owner and your own account cannot be revoked'
    }
  };
  var EVENT_LABELS = {
    login: '登入', logout: '登出', account_linked: '綁定帳號', account_unlinked: '解除綁定',
    page_view: '瀏覽頁面', route_view: '切換畫面', lang_switch: '切換語言', check_toggle: '點名切換',
    qr_scan: '掃 QR', photo_checkin: '合照點名', member_add: '新增聖徒', export: '匯出',
    profile_save: '儲存資料', review_action: '覆核', sync_attendance: '一鍵同步', unit_save: '儲存單位'
  };
  var AUTH_ERRORS = {
    revoked: 'toast_revoked', oauth_cancelled: 'toast_error', invalid_state: 'toast_error',
    oauth_exchange_failed: 'toast_error', google_not_configured: 'toast_error', line_not_configured: 'toast_error',
    login_required_to_link: 'toast_error', session_mismatch: 'toast_error', missing_code: 'toast_error'
  };

  function lang() { return /^en/i.test(document.documentElement.lang || '') ? 'en' : 'zh'; }
  function T(k) { var d = STRINGS[lang()]; return (d && d[k]) || STRINGS.zh[k] || k; }

  var state = { status: 'loading', authenticated: false, user: null, isAdmin: false, revoked: false };
  var listeners = [];
  var inited = false;
  var modal = null;
  var toastEl = null;

  /* ---------- DOM helper（不使用 innerHTML） ---------- */
  function h(tag, props) {
    var e = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(e, arguments[i]);
    return e;
  }
  function append(parent, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(parent, x); }); return; }
    parent.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function toast(msg) {
    try {
      if (toastEl && toastEl.parentNode) toastEl.parentNode.removeChild(toastEl);
      toastEl = h('div', { class: 'ca-toast', role: 'status', text: msg });
      document.body.appendChild(toastEl);
      setTimeout(function () { if (toastEl && toastEl.parentNode) { toastEl.parentNode.removeChild(toastEl); toastEl = null; } }, 3200);
    } catch (e) { /* ignore */ }
  }

  /* ---------- API（永不丟出） ---------- */
  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    if (opts.keepalive) init.keepalive = true;
    var f;
    try { f = fetch(path, init); } catch (e) { return Promise.resolve({ ok: false, status: 0, data: null }); }
    return f.then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        return { ok: res.ok, status: res.status, data: data };
      });
    }).catch(function () { return { ok: false, status: 0, data: null }; });
  }

  function snapshot() {
    return JSON.parse(JSON.stringify({ status: state.status, authenticated: state.authenticated, user: state.user, isAdmin: state.isAdmin, revoked: state.revoked }));
  }
  function emit() {
    var snap = snapshot();
    listeners.slice().forEach(function (fn) { try { fn(snap); } catch (e) { /* ignore */ } });
    try { window.dispatchEvent(new CustomEvent('chlife-auth', { detail: snap })); } catch (e) { /* ignore */ }
  }
  function setUser(user) {
    state.user = user || null;
    state.authenticated = !!user;
    state.isAdmin = !!(user && user.isAdmin);
    state.status = user ? 'auth' : 'anon';
    state.revoked = false;
  }

  function init() {
    consumeAuthParams();
    return api('/api/auth/me').then(function (r) {
      if (r.ok && r.data && r.data.authenticated && r.data.user) {
        setUser(r.data.user);
      } else if (r.status === 403 && r.data && r.data.revoked) {
        setUser(null); state.revoked = true;
        toast(T('toast_revoked'));
      } else if (r.ok && r.data) {
        setUser(null);
      } else {
        // 404（靜態伺服器 / GitHub Pages）、網路錯誤、非 JSON：視為離線，不報錯
        setUser(null); state.status = 'offline';
      }
      inited = true;
      emit();
      return snapshot();
    });
  }

  function consumeAuthParams() {
    try {
      var url = new URL(window.location.href);
      var err = url.searchParams.get('auth_error');
      var note = url.searchParams.get('auth_notice');
      if (!err && !note) return;
      url.searchParams.delete('auth_error');
      url.searchParams.delete('auth_notice');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      if (note) toast(T(note === 'merged' ? 'toast_merged' : 'toast_linked'));
      else toast(T(AUTH_ERRORS[err] || 'toast_error'));
    } catch (e) { /* ignore */ }
  }

  /* ---------- 使用紀錄 ---------- */
  function track(eventType, meta) {
    try {
      if (!state.authenticated || !eventType) return;
      meta = meta && typeof meta === 'object' ? meta : {};
      var body = {
        eventType: String(eventType),
        route: typeof meta.route === 'string' ? meta.route : (window.location.hash || '').replace(/^#/, '').split('/')[0] || null,
        target: meta.target != null ? String(meta.target) : null,
        lang: lang(),
        meta: meta
      };
      api('/api/usage/event', { method: 'POST', body: body, keepalive: true });
    } catch (e) { /* telemetry never breaks the app */ }
  }

  function logout() {
    var wasAuth = state.authenticated;
    return api('/api/auth/logout', { method: 'POST', body: {} }).then(function () {
      setUser(null);
      if (!wasAuth) state.status = inited && state.status === 'offline' ? 'offline' : 'anon';
      closeModal();
      emit();
      try { window.dispatchEvent(new CustomEvent('chlife-auth-logout')); } catch (e) { /* ignore */ }
      return snapshot();
    });
  }

  /* ---------- Modal 骨架 ---------- */
  function returnTo() { return (window.location.pathname || '/') + (window.location.search || '') + (window.location.hash || ''); }
  function startUrl(provider, mode) {
    return '/api/auth/' + provider + '/start?' + (mode === 'link' ? 'mode=link&' : '') + 'return_to=' + encodeURIComponent(returnTo());
  }

  function closeModal() {
    if (!modal) return;
    document.removeEventListener('keydown', modal.onKey, true);
    if (modal.root.parentNode) modal.root.parentNode.removeChild(modal.root);
    document.documentElement.classList.remove('ca-lock');
    var back = modal.opener;
    modal = null;
    try { if (back && back.focus) back.focus(); } catch (e) { /* ignore */ }
  }

  function openModal(title, wide) {
    closeModal();
    var titleId = 'ca-title-' + Date.now();
    var body = h('div', { class: 'ca-body' });
    var closeBtn = h('button', { type: 'button', class: 'ca-icon-btn', 'aria-label': T('close'), onclick: closeModal, text: '×' });
    var panel = h('div', { class: 'ca-panel' + (wide ? ' ca-wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' },
      h('div', { class: 'ca-head' }, h('h2', { id: titleId, class: 'ca-title', text: title }), closeBtn), body);
    var root = h('div', { class: 'ca-overlay' }, panel);
    root.addEventListener('mousedown', function (e) { if (e.target === root) closeModal(); });
    var m = { root: root, panel: panel, body: body, titleEl: panel.querySelector('.ca-title'), opener: document.activeElement };
    m.onKey = function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); closeModal(); return; }
      if (e.key !== 'Tab') return;
      var f = panel.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled])');
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', m.onKey, true);
    document.body.appendChild(root);
    document.documentElement.classList.add('ca-lock');
    modal = m;
    try { closeBtn.focus(); } catch (e) { /* ignore */ }
    return m;
  }

  function badge(text, kind) { return h('span', { class: 'ca-badge' + (kind ? ' ca-' + kind : ''), text: text }); }

  /* ---------- 帳號與綁定 ---------- */
  function openAccountModal() {
    var m = openModal(T('account_title'), false);
    renderAccount(m);
    return m;
  }

  function renderAccount(m) {
    if (!modal || modal !== m) return;
    clear(m.body);
    var u = state.user;
    if (!u) {
      m.body.appendChild(h('p', { class: 'ca-muted', text: state.status === 'offline' ? T('offline') : T('login_hint') }));
      if (state.status !== 'offline') {
        m.body.appendChild(h('div', { class: 'ca-stack' },
          h('a', { class: 'ca-btn ca-primary', href: startUrl('line'), text: T('sign_line') }),
          h('a', { class: 'ca-btn', href: startUrl('google'), text: T('sign_google') })));
      }
      return;
    }
    var who = h('div', { class: 'ca-who' },
      h('div', { class: 'ca-avatar', 'aria-hidden': 'true', text: (u.displayName || u.email || '?').slice(0, 1).toUpperCase() }),
      h('div', { class: 'ca-who-text' },
        h('div', { class: 'ca-name', text: u.displayName || u.email || '' }),
        u.email ? h('div', { class: 'ca-muted ca-wrap', text: u.email }) : null),
      state.isAdmin ? badge(T('admin_badge'), 'admin') : null);
    m.body.appendChild(who);
    m.body.appendChild(h('p', { class: 'ca-muted', text: T('linked_note') }));

    var msg = h('p', { class: 'ca-msg', role: 'alert' });
    var ids = u.identities || [];
    var list = h('ul', { class: 'ca-list' });
    ['google', 'line'].forEach(function (p) {
      var ident = ids.filter(function (i) { return i.provider === p; })[0];
      var action;
      if (ident) {
        var onlyOne = ids.length <= 1;
        var btn = h('button', {
          type: 'button', class: 'ca-btn ca-sm', text: T('unlink'),
          disabled: onlyOne ? true : null, title: onlyOne ? T('keep_one') : null,
          'aria-label': T('unlink') + ' ' + T(p)
        });
        var armed = false;
        btn.addEventListener('click', function () {
          if (!armed) { armed = true; btn.textContent = T('unlink_confirm'); btn.classList.add('ca-danger'); return; }
          btn.disabled = true;
          api('/api/auth/unlink', { method: 'POST', body: { provider: p } }).then(function (r) {
            if (r.ok && r.data && r.data.user) {
              setUser(r.data.user); emit(); toast(T('toast_unlinked')); renderAccount(m);
            } else {
              msg.textContent = r.data && r.data.error === 'cannot_unlink_last_identity' ? T('keep_one') : T('err_generic');
              btn.disabled = false; armed = false; btn.textContent = T('unlink'); btn.classList.remove('ca-danger');
            }
          });
        });
        action = btn;
      } else {
        action = h('a', { class: 'ca-btn ca-sm ca-primary', href: startUrl(p, 'link'), text: T('link'), 'aria-label': T('link') + ' ' + T(p) });
      }
      list.appendChild(h('li', { class: 'ca-row' },
        h('div', { class: 'ca-row-main' },
          h('div', { class: 'ca-name', text: T(p) }),
          h('div', { class: 'ca-muted ca-wrap', text: ident ? (ident.email || ident.displayName || T('linked')) : T('not_linked') })),
        badge(ident ? T('linked') : T('not_linked'), ident ? 'ok' : ''),
        action));
    });
    m.body.appendChild(list);
    m.body.appendChild(msg);

    var actions = h('div', { class: 'ca-actions' });
    if (state.isAdmin) actions.appendChild(h('button', { type: 'button', class: 'ca-btn', text: T('admin_title'), onclick: openAdminModal }));
    actions.appendChild(h('button', { type: 'button', class: 'ca-btn ca-ghost', text: T('logout'), onclick: function () { logout(); } }));
    m.body.appendChild(actions);
  }

  /* ---------- 管理後台 ---------- */
  function fmtTime(iso) {
    if (!iso) return '-';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    try { return d.toLocaleString(lang() === 'en' ? 'en-US' : 'zh-TW', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return iso; }
  }

  function openAdminModal() {
    if (!state.isAdmin) { toast(T('admin_denied')); return null; }
    var m = openModal(T('admin_title'), true);
    var q = { q: '', status: 'all', linked: 'all', page: 1, pageSize: 20 };
    var summaryBox = h('div', { class: 'ca-cards' });
    var listBox = h('div', { class: 'ca-users', 'aria-live': 'polite' });
    var pager = h('div', { class: 'ca-pager' });
    var detailBox = h('div', { class: 'ca-detail', hidden: true });
    var main = h('div', { class: 'ca-admin-main' });

    var search = h('input', { type: 'search', class: 'ca-input', placeholder: T('search'), 'aria-label': T('search'), autocomplete: 'off' });
    var statusSel = select([['all', T('f_all')], ['active', T('f_active')], ['revoked', T('f_revoked')]], T('f_all'));
    var linkedSel = select([['all', T('l_all')], ['both', T('l_both')], ['no', T('l_no')]], T('l_all'));
    var timer = null;
    search.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { q.q = search.value.trim(); q.page = 1; loadUsers(); }, 300); });
    statusSel.addEventListener('change', function () { q.status = statusSel.value; q.page = 1; loadUsers(); });
    linkedSel.addEventListener('change', function () { q.linked = linkedSel.value; q.page = 1; loadUsers(); });
    var toolbar = h('div', { class: 'ca-toolbar' }, search, statusSel, linkedSel);

    main.appendChild(summaryBox); main.appendChild(toolbar); main.appendChild(listBox); main.appendChild(pager);
    m.body.appendChild(main); m.body.appendChild(detailBox);

    function select(opts, label) {
      var s = h('select', { class: 'ca-input', 'aria-label': label });
      opts.forEach(function (o) { s.appendChild(h('option', { value: o[0], text: o[1] })); });
      return s;
    }
    function card(label, value) { return h('div', { class: 'ca-card' }, h('div', { class: 'ca-card-n', text: String(value) }), h('div', { class: 'ca-card-t', text: label })); }

    function loadSummary() {
      api('/api/admin/summary').then(function (r) {
        if (!modal || modal !== m) return;
        clear(summaryBox);
        if (!r.ok || !r.data) return;
        var s = r.data;
        [[T('sum_total'), s.totalUsers], [T('sum_active'), s.activeUsers], [T('sum_revoked'), s.revokedUsers],
         [T('sum_linked'), s.linkedUsers], [T('sum_24h'), s.events24h], [T('sum_7d'), s.events7d]]
          .forEach(function (c) { summaryBox.appendChild(card(c[0], c[1] == null ? 0 : c[1])); });
      });
    }

    function loadUsers() {
      clear(listBox); listBox.appendChild(h('p', { class: 'ca-muted', text: T('loading') }));
      var qs = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize), status: q.status, linked: q.linked });
      if (q.q) qs.set('q', q.q);
      api('/api/admin/users?' + qs.toString()).then(function (r) {
        if (!modal || modal !== m) return;
        clear(listBox); clear(pager);
        if (!r.ok || !r.data) {
          listBox.appendChild(h('p', { class: 'ca-msg', text: r.status === 403 || r.status === 401 ? T('admin_denied') : T('err_generic') }));
          listBox.appendChild(h('button', { type: 'button', class: 'ca-btn ca-sm', text: T('retry'), onclick: loadUsers }));
          return;
        }
        var d = r.data;
        if (!d.users.length) { listBox.appendChild(h('p', { class: 'ca-muted', text: T('no_users') })); }
        listBox.appendChild(h('div', { class: 'ca-urow ca-uhead', 'aria-hidden': 'true' },
          h('span', { text: T('users') }), h('span', { text: '' }), h('span', { text: T('events') }), h('span', { text: T('last_active') }), h('span', { text: '' })));
        d.users.forEach(function (u) { listBox.appendChild(userRow(u)); });
        pager.appendChild(h('span', { class: 'ca-muted', text: T('total') + ' ' + d.total + (T('people') ? ' ' + T('people') : '') + ' · ' + T('page') + ' ' + d.page + ' ' + T('of') + ' ' + d.totalPages + (T('pages') ? ' ' + T('pages') : '') }));
        var nav = h('div', { class: 'ca-pager-btns' },
          h('button', { type: 'button', class: 'ca-btn ca-sm', text: T('prev'), disabled: d.page <= 1 ? true : null, onclick: function () { q.page = Math.max(1, d.page - 1); loadUsers(); } }),
          h('button', { type: 'button', class: 'ca-btn ca-sm', text: T('next'), disabled: d.hasMore ? null : true, onclick: function () { q.page = d.page + 1; loadUsers(); } }));
        pager.appendChild(nav);
      });
    }

    function userRow(u) {
      var open = function () { showDetail(u.id); };
      var badges = h('span', { class: 'ca-badges' },
        u.hasGoogle ? badge('Google', 'g') : null, u.hasLine ? badge('LINE', 'l') : null,
        u.status === 'revoked' ? badge(T('status_revoked'), 'bad') : null,
        u.isOwner ? badge(T('owner'), 'admin') : (u.isAdmin ? badge(T('admin_badge'), 'admin') : null));
      return h('div', { class: 'ca-urow' },
        h('div', { class: 'ca-ucell ca-uname' }, h('div', { class: 'ca-name ca-wrap', text: u.displayName || u.email || u.id }),
          u.email ? h('div', { class: 'ca-muted ca-wrap', text: u.email }) : null),
        h('div', { class: 'ca-ucell' }, badges),
        h('div', { class: 'ca-ucell ca-num', text: T('events') + ' ' + (u.eventCount || 0) }),
        h('div', { class: 'ca-ucell ca-muted', text: fmtTime(u.lastActiveAt) }),
        h('div', { class: 'ca-ucell ca-uact' }, h('button', { type: 'button', class: 'ca-btn ca-sm', text: T('timeline'), onclick: open, 'aria-label': T('timeline') + ' ' + (u.displayName || u.email || '') })));
    }

    function showDetail(userId) {
      main.hidden = true; detailBox.hidden = false; clear(detailBox);
      var page = 1;
      var back = h('button', { type: 'button', class: 'ca-btn ca-sm', text: '‹ ' + T('back'), onclick: function () { detailBox.hidden = true; main.hidden = false; loadUsers(); loadSummary(); } });
      var head = h('div', { class: 'ca-detail-head' });
      var evBox = h('div', { class: 'ca-timeline' });
      var evPager = h('div', { class: 'ca-pager' });
      detailBox.appendChild(back); detailBox.appendChild(head); detailBox.appendChild(h('h3', { class: 'ca-sub', text: T('timeline') }));
      detailBox.appendChild(evBox); detailBox.appendChild(evPager);

      function load() {
        api('/api/admin/users/' + encodeURIComponent(userId) + '/events?page=' + page + '&pageSize=20').then(function (r) {
          if (!modal || modal !== m) return;
          clear(head); clear(evBox); clear(evPager);
          if (!r.ok || !r.data) { evBox.appendChild(h('p', { class: 'ca-msg', text: T('err_generic') })); return; }
          var d = r.data, u = d.user;
          var protectedUser = u.isOwner || (state.user && u.id === state.user.id);
          head.appendChild(h('div', { class: 'ca-who' },
            h('div', { class: 'ca-avatar', 'aria-hidden': 'true', text: (u.displayName || u.email || '?').slice(0, 1).toUpperCase() }),
            h('div', { class: 'ca-who-text' }, h('div', { class: 'ca-name ca-wrap', text: u.displayName || u.email || u.id }),
              u.email ? h('div', { class: 'ca-muted ca-wrap', text: u.email }) : null,
              h('div', { class: 'ca-muted', text: T('created') + ' ' + fmtTime(u.createdAt) + ' · ' + T('login_count') + ' ' + u.loginCount })),
            h('span', { class: 'ca-badges' },
              d.identities.some(function (i) { return i.provider === 'google'; }) ? badge('Google', 'g') : null,
              d.identities.some(function (i) { return i.provider === 'line'; }) ? badge('LINE', 'l') : null,
              badge(u.status === 'revoked' ? T('status_revoked') : T('status_active'), u.status === 'revoked' ? 'bad' : 'ok'))));
          if (u.status === 'revoked' && u.revokedReason) head.appendChild(h('p', { class: 'ca-muted', text: u.revokedReason }));
          var act = h('div', { class: 'ca-actions' });
          if (u.status === 'revoked') {
            act.appendChild(h('button', { type: 'button', class: 'ca-btn ca-primary', text: T('restore'), onclick: function () { mutate('restore'); } }));
          } else if (protectedUser) {
            act.appendChild(h('p', { class: 'ca-muted', text: T('no_access_owner') }));
          } else {
            var reason = h('input', { type: 'text', class: 'ca-input', placeholder: T('reason'), 'aria-label': T('reason'), maxlength: '200' });
            var go = h('button', { type: 'button', class: 'ca-btn ca-danger', text: T('confirm_revoke'), onclick: function () { mutate('revoke', reason.value.trim()); } });
            var form = h('div', { class: 'ca-revoke-form', hidden: true }, reason, go);
            act.appendChild(h('button', { type: 'button', class: 'ca-btn ca-danger-o', text: T('revoke'), onclick: function () { form.hidden = !form.hidden; if (!form.hidden) reason.focus(); } }));
            act.appendChild(form);
          }
          head.appendChild(act);
          if (d.summary && d.summary.length) {
            head.appendChild(h('div', { class: 'ca-badges' }, d.summary.map(function (s) { return badge((EVENT_LABELS[s.eventType] || s.eventType) + ' ' + s.count); })));
          }
          if (!d.events.length) evBox.appendChild(h('p', { class: 'ca-muted', text: T('no_events') }));
          d.events.forEach(function (e) {
            var detail = [e.route, e.target].filter(Boolean).join(' · ');
            evBox.appendChild(h('div', { class: 'ca-event' },
              h('div', { class: 'ca-event-t ca-muted', text: fmtTime(e.createdAt) }),
              h('div', { class: 'ca-event-b' }, h('strong', { text: EVENT_LABELS[e.eventType] || e.eventType }), detail ? h('span', { class: 'ca-muted ca-wrap', text: ' ' + detail }) : null)));
          });
          evPager.appendChild(h('span', { class: 'ca-muted', text: T('page') + ' ' + d.page + ' ' + T('of') + ' ' + d.totalPages + (T('pages') ? ' ' + T('pages') : '') }));
          evPager.appendChild(h('div', { class: 'ca-pager-btns' },
            h('button', { type: 'button', class: 'ca-btn ca-sm', text: T('prev'), disabled: d.page <= 1 ? true : null, onclick: function () { page = Math.max(1, d.page - 1); load(); } }),
            h('button', { type: 'button', class: 'ca-btn ca-sm', text: T('next'), disabled: d.hasMore ? null : true, onclick: function () { page = d.page + 1; load(); } })));
        });
      }
      function mutate(action, reason) {
        api('/api/admin/users/' + encodeURIComponent(userId) + '/' + action, { method: 'POST', body: reason ? { reason: reason } : {} }).then(function (r) {
          if (!r.ok) toast(T('err_generic')); else load();
        });
      }
      load();
    }

    loadSummary(); loadUsers();
    return m;
  }

  function onChange(fn) { if (typeof fn === 'function') listeners.push(fn); }

  window.ChlifeAuth = {
    init: init,
    track: track,
    openAccountModal: openAccountModal,
    openAdminModal: openAdminModal,
    logout: logout,
    getState: snapshot,
    onChange: onChange,
    t: T
  };

  // 自動初始化（失敗也不丟錯）
  function boot() { try { init(); } catch (e) { /* ignore */ } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
