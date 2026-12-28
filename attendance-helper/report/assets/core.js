/* 召會生活週報表 — 核心：語系、資料模型、統計、重點產生、文字報表
   全站不使用內嵌程式（CSP script-src 'self'）；所有使用者資料都以 textContent 寫入，不經 innerHTML。 */
(function () {
  'use strict';
  var RP = (window.RP = window.RP || {});
  RP.VERSION = '0.1.0';

  /* ---------- 語系 ---------- */
  var STR = {
    zh: {
      app: '召會生活週報表', all: '全區', loading: '載入中…', retry: '重新載入', offline: '目前讀不到資料，請檢查網路後再試。',
      notfound: '找不到這個單位，可能網址打錯或已被移除。', needLogin: '這個單位沒有公開，請先登入有權限的帳號。',
      asOf: '資料截至', derived: '這一週由下一週報表的「上週」欄回推，只有主要項目。', prevWeek: '上一週', nextWeek: '下一週',
      focus: '本週重點', good: '亮點', watch: '留意', noInsight: '這一週和上週差不多，沒有特別的變化。',
      overview: '指標總覽', compare: '各區比較', heat: '熱度圖', trend: '長期趨勢', goals: '年度目標', table: '明細表',
      lastWeek: '上週', thisWeek: '本週', ofBase: '占基數', base: '基數', target: '目標', count: '人數', ratio: '占基數 %',
      vsLast: '較上週', same: '持平', noPrev: '沒有上週資料', people: '人',
      heatNote: '數字＝本週人數 ÷ 主日基數（%）。顏色越深比例越高；點格子看人數。',
      trendNote1: '目前累積 {n} 週，之後每匯入一週就自動延伸。', trendSplit: '分區比較', trendOne: '只看合計',
      tableNote: '括號內是和上週的差距；深色列是各區小計與合計。', subtotal: '小計', total: '合計',
      shot: '截圖', cast: '投影', copy: '複製', share: '分享', more: '選單',
      shotBusy: '正在產生圖片…', shotDone: '圖片已準備好', shotFail: '截圖失敗，請再試一次', shotHint: '長按圖片可儲存或轉傳', close: '關閉', save: '下載圖片', sendImg: '傳送圖片',
      copied: '已複製文字重點，可直接貼到 LINE', copyFail: '複製失敗，請手動選取', linkCopied: '已複製網址',
      castHint: '點畫面右半邊下一頁、左半邊上一頁；按 Esc 或「關閉」離開。手機請橫放。', castExit: '關閉',
      units: '切換單位', manage: '我的單位／匯入資料', admin: '管理後台', account: '登入／帳號綁定', home: '回烏陵土明', langSwitch: 'English',
      reached: '{m} {v} 人，達到目標 {t}', short: '{m} {v} 人，距目標 {t} 還差 {d}', up: '{m} 上升 {d}（{p}），本週 {v}', down: '{m} 下降 {d}（{p}），本週 {v}',
      rowUp: '{r} {m} 增加 {d}（{a} → {b}）', rowLow: '{r} {m} {v}，低於基數 {b}', rowZero: '{r} {m} 本週 0（上週 {a}）', rowSlide: '{r} {m} 連兩週下滑（{a} → {b} → {c}）',
      goalLine: '{m} 今年 {v}／目標 {t}（{p}）', scope: '範圍', weekly: '週報', report: '週報表',
      footNote: '占比一律用「本週 ÷ 主日基數」重新計算；合計列也是用合計人數 ÷ 合計基數。', installed: '可加到主畫面，像 App 一樣開啟。',
      detail: '{m} 明細', subs: '細項', byRow: '各區本週（細線＝上週）', empty: '這個單位還沒有任何一週的資料。', goImport: '去匯入資料'
    },
    en: {
      app: 'Church Life Weekly Report', all: 'All', loading: 'Loading…', retry: 'Reload', offline: 'Could not load the data. Check your connection and try again.',
      notfound: 'This unit was not found. The link may be wrong or the unit was removed.', needLogin: 'This unit is not public. Sign in with an account that has access.',
      asOf: 'Data as of', derived: 'This week was filled in from the "last week" column of the following report, so only the main items are shown.', prevWeek: 'Previous week', nextWeek: 'Next week',
      focus: 'This week at a glance', good: 'Highlights', watch: 'Watch', noInsight: 'About the same as last week. Nothing stands out.',
      overview: 'All indicators', compare: 'By district', heat: 'Heatmap', trend: 'Long-term trend', goals: 'Yearly goals', table: 'Full table',
      lastWeek: 'Last week', thisWeek: 'This week', ofBase: 'of base', base: 'Base', target: 'Goal', count: 'Count', ratio: '% of base',
      vsLast: 'vs last week', same: 'no change', noPrev: 'no data for last week', people: '',
      heatNote: 'Numbers are this week ÷ Lord\'s Day base (%). Darker means higher. Tap a cell for the count.',
      trendNote1: '{n} weeks so far. The chart grows each time a week is imported.', trendSplit: 'Compare groups', trendOne: 'Total only',
      tableNote: 'Brackets show the change from last week. Shaded rows are subtotals and the total.', subtotal: 'Subtotal', total: 'Total',
      shot: 'Image', cast: 'Present', copy: 'Copy', share: 'Share', more: 'Menu',
      shotBusy: 'Creating the image…', shotDone: 'Image ready', shotFail: 'Could not create the image. Please try again.', shotHint: 'Press and hold the image to save or forward it', close: 'Close', save: 'Download image', sendImg: 'Send image',
      copied: 'Summary copied. Paste it into LINE.', copyFail: 'Copy failed. Please select the text manually.', linkCopied: 'Link copied',
      castHint: 'Tap the right half for next, left half for previous. Press Esc or Close to leave. Turn your phone sideways.', castExit: 'Close',
      units: 'Switch unit', manage: 'My units / import data', admin: 'Admin', account: 'Sign in / link accounts', home: 'Back to Urim & Thummim', langSwitch: '中文',
      reached: '{m} {v}, goal {t} reached', short: '{m} {v}, {d} short of the goal of {t}', up: '{m} up {d} ({p}) to {v}', down: '{m} down {d} ({p}) to {v}',
      rowUp: '{r} {m} up {d} ({a} → {b})', rowLow: '{r} {m} {v}, below the base of {b}', rowZero: '{r} {m} is 0 this week (last week {a})', rowSlide: '{r} {m} down two weeks in a row ({a} → {b} → {c})',
      goalLine: '{m} {v} this year / goal {t} ({p})', scope: 'Scope', weekly: 'weekly report', report: 'Weekly report',
      footNote: 'Every ratio is recalculated as this week ÷ Lord\'s Day base, including the total rows (total count ÷ total base).', installed: 'Add it to your home screen to open it like an app.',
      detail: '{m} details', subs: 'Breakdown', byRow: 'This week by district (thin line = last week)', empty: 'This unit has no weeks yet.', goImport: 'Import data'
    }
  };
  var NAME_EN = {
    '主日': "Lord's Day", '禱告聚會': 'Prayer Meeting', '小排': 'Small Groups', '家聚會': 'Home Meetings', '晨興': 'Morning Revival', '生命讀經': 'Life-study',
    '福音出訪': 'Gospel Visits', '兒童排': "Children's Meeting", '受浸': 'Baptisms', '基數': 'Base', '目標': 'Goal', '青職': 'Young adults', '新人': 'New ones',
    '兒童': 'Children', '出訪': 'Visiting', '受訪': 'Visited', '今年': 'This year', '會所': 'Hall', '大區': 'District', '小區': 'Subdistrict'
  };
  var SHORT = { '禱告聚會': '禱告', '家聚會': '家聚', '生命讀經': '讀經', '福音出訪': '福音', '兒童排': '兒童' };
  var SHORT_EN = { '主日': 'LD', '禱告聚會': 'Pray', '小排': 'Grp', '家聚會': 'Home', '晨興': 'MR', '生命讀經': 'LS', '福音出訪': 'Gosp', '兒童排': 'Kids' };

  function store(k, v) {
    try { if (v === undefined) return window.localStorage.getItem(k); window.localStorage.setItem(k, v); } catch (e) { /* 私密模式等情況 */ }
    return null;
  }
  RP.store = store;
  RP.lang = store('rp_lang') || (/^zh/i.test(navigator.language || 'zh') ? 'zh' : 'en');
  RP.setLang = function (l) { RP.lang = l === 'en' ? 'en' : 'zh'; store('rp_lang', RP.lang); document.documentElement.lang = RP.lang === 'en' ? 'en' : 'zh-Hant'; };
  RP.t = function (k, vars) {
    var d = STR[RP.lang] || STR.zh, s = d[k] !== undefined ? d[k] : STR.zh[k] !== undefined ? STR.zh[k] : k;
    if (vars) Object.keys(vars).forEach(function (n) { s = s.split('{' + n + '}').join(String(vars[n])); });
    return s;
  };
  RP.name = function (key) { return RP.lang === 'en' && NAME_EN[key] ? NAME_EN[key] : key; };
  RP.short = function (key) {
    if (RP.lang === 'en') return SHORT_EN[key] || (NAME_EN[key] || key).slice(0, 4);
    return SHORT[key] || String(key).slice(0, 2);
  };

  /* ---------- 小工具 ---------- */
  RP.h = function (tag, props) {
    var el = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) RP.add(el, arguments[i]);
    return el;
  };
  RP.add = function (parent, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { RP.add(parent, x); });
    else parent.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  };
  RP.clear = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  RP.md = function (iso) { var p = String(iso || '').split('T')[0].split('-'); return p.length === 3 ? Number(p[1]) + '/' + Number(p[2]) : ''; };
  RP.range = function (w) { return RP.md(w.start) + '–' + RP.md(w.end); };
  RP.signed = function (n) { return n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0'; };
  RP.pct = function (x) { return x === null || x === undefined || !isFinite(x) ? '—' : Math.round(x * 100) + '%'; };
  RP.num = function (n) { return n === null || n === undefined ? '—' : String(Math.round(n * 10) / 10); };

  /* ---------- 資料模型 ---------- */
  RP.build = function (p) {
    var m = { unit: p.unit, hierarchy: p.hierarchy || [], rows: p.rows || [], weeks: p.weeks || [] };
    var all = p.metrics || [];
    m.metrics = all.filter(function (x) { return x.kind !== 'goal'; });
    m.goals = all.filter(function (x) { return x.kind === 'goal'; });
    var bm = m.metrics.filter(function (x) { return (x.subs || []).indexOf('基數') >= 0; })[0];
    var tm = m.metrics.filter(function (x) { return (x.subs || []).indexOf('目標') >= 0; })[0];
    m.baseMetric = bm ? bm.key : null;
    m.baseKey = bm ? bm.key + '/基數' : null;
    m.targetMetric = tm ? tm.key : null;
    m.targetKey = tm ? tm.key + '/目標' : null;
    m.main = m.baseMetric || (m.metrics[0] && m.metrics[0].key) || null;
    // 範圍樹：全區 → 會所 → 大區 → 小區
    m.scopes = { '': { id: '', label: null, level: 0, rowIds: [], kids: [], parent: null } };
    m.rows.forEach(function (r) {
      m.scopes[''].rowIds.push(r.id);
      for (var k = 1; k <= r.path.length; k++) {
        var id = r.path.slice(0, k).join('/');
        var parent = r.path.slice(0, k - 1).join('/');
        if (!m.scopes[id]) {
          m.scopes[id] = { id: id, label: r.path[k - 1], level: k, rowIds: [], kids: [], parent: parent, leaf: k === r.path.length };
          m.scopes[parent].kids.push(id);
        }
        m.scopes[id].rowIds.push(r.id);
      }
    });
    return m;
  };

  RP.sum = function (m, wi, ids, key) {
    var w = m.weeks[wi];
    if (!w) return null;
    var s = 0, any = false;
    ids.forEach(function (id) { var v = w.values[id]; if (v && typeof v[key] === 'number') { s += v[key]; any = true; } });
    return any ? s : null;
  };
  // 基數／目標：那一週沒有就借最近一週的（回推的那一週沒有基數欄）
  RP.steady = function (m, wi, ids, key) {
    if (!key) return null;
    var s = 0, any = false;
    ids.forEach(function (id) {
      for (var d = 0; d < m.weeks.length; d++) {
        var cand = [wi + d, wi - d];
        for (var i = 0; i < 2; i++) {
          var w = m.weeks[cand[i]];
          if (w && w.values[id] && typeof w.values[id][key] === 'number') { s += w.values[id][key]; any = true; return; }
        }
      }
    });
    return any ? s : null;
  };
  RP.stat = function (m, wi, ids, key) {
    var cur = RP.sum(m, wi, ids, key);
    var prev = wi > 0 ? RP.sum(m, wi - 1, ids, key) : null;
    var base = RP.steady(m, wi, ids, m.baseKey);
    var delta = cur !== null && prev !== null ? cur - prev : null;
    return { cur: cur, prev: prev, delta: delta, pct: delta !== null && prev > 0 ? delta / prev : null, base: base, ratio: cur !== null && base ? cur / base : null };
  };
  RP.series = function (m, ids, key) { return m.weeks.map(function (w, i) { return RP.sum(m, i, ids, key); }); };
  RP.rowName = function (m, id) { var p = id.split('/'); return p[p.length - 1]; };

  /* ---------- 本週重點（亮點／留意） ---------- */
  RP.insights = function (m, wi, sid) {
    var t = RP.t, sc = m.scopes[sid] || m.scopes[''], ids = sc.rowIds, good = [], watch = [], note = [];
    var main = m.main;
    if (!main || !m.weeks[wi]) return { good: good, watch: watch, note: note };
    var ms = RP.stat(m, wi, ids, main);
    var target = m.targetMetric === main ? RP.steady(m, wi, ids, m.targetKey) : null;
    if (ms.cur !== null && target) {
      if (ms.cur >= target) good.push(t('reached', { m: RP.name(main), v: ms.cur, t: target }));
      else note.push(t('short', { m: RP.name(main), v: ms.cur, t: target, d: target - ms.cur }));
    }
    // 整體：各指標漲跌（至少差 3 人才列）
    var movers = m.metrics.map(function (x) { var s = RP.stat(m, wi, ids, x.key); return { key: x.key, s: s }; })
      .filter(function (x) { return x.s.delta !== null && Math.abs(x.s.delta) >= 3 && x.s.pct !== null && Math.abs(x.s.pct) >= 0.05; });
    movers.filter(function (x) { return x.s.delta > 0; }).sort(function (a, b) { return b.s.pct - a.s.pct; }).slice(0, 2)
      .forEach(function (x) { good.push(t('up', { m: RP.name(x.key), d: x.s.delta, p: '+' + Math.round(x.s.pct * 100) + '%', v: x.s.cur })); });
    movers.filter(function (x) { return x.s.delta < 0; }).sort(function (a, b) { return a.s.pct - b.s.pct; }).slice(0, 2)
      .forEach(function (x) { watch.push(t('down', { m: RP.name(x.key), d: Math.abs(x.s.delta), p: '−' + Math.round(Math.abs(x.s.pct) * 100) + '%', v: x.s.cur })); });
    if (ids.length > 1) {
      var rows = ids.map(function (id) { return { id: id, s: RP.stat(m, wi, [id], main) }; });
      rows.filter(function (r) { return r.s.delta !== null && r.s.delta >= 3; }).sort(function (a, b) { return b.s.delta - a.s.delta; }).slice(0, 2)
        .forEach(function (r) { good.push(t('rowUp', { r: RP.rowName(m, r.id), m: RP.name(main), d: r.s.delta, a: r.s.prev, b: r.s.cur })); });
      if (wi >= 2) {
        rows.map(function (r) { return { id: r.id, a: RP.sum(m, wi - 2, [r.id], main), b: r.s.prev, c: r.s.cur }; })
          .filter(function (r) { return r.a !== null && r.b !== null && r.c !== null && r.c < r.b && r.b < r.a; })
          .sort(function (x, y) { return (y.a - y.c) - (x.a - x.c); }).slice(0, 2)
          .forEach(function (r) { watch.push(t('rowSlide', { r: RP.rowName(m, r.id), m: RP.name(main), a: r.a, b: r.b, c: r.c })); });
      }
      rows.filter(function (r) { return r.s.cur !== null && r.s.base && r.s.base - r.s.cur >= 3 && r.s.cur / r.s.base <= 0.8; })
        .sort(function (a, b) { return a.s.ratio - b.s.ratio; }).slice(0, 2)
        .forEach(function (r) { watch.push(t('rowLow', { r: RP.rowName(m, r.id), m: RP.name(main), v: r.s.cur, b: r.s.base })); });
      var zeros = [];
      m.metrics.forEach(function (x) {
        if (x.key === main) return;
        ids.forEach(function (id) { var s = RP.stat(m, wi, [id], x.key); if (s.cur === 0 && s.prev >= 3) zeros.push({ id: id, key: x.key, prev: s.prev }); });
      });
      zeros.sort(function (a, b) { return b.prev - a.prev; }).slice(0, 2)
        .forEach(function (z) { watch.push(t('rowZero', { r: RP.rowName(m, z.id), m: RP.name(z.key), a: z.prev })); });
    }
    m.goals.forEach(function (g) {
      var v = RP.steady(m, wi, ids, g.key + '/今年'), tg = RP.steady(m, wi, ids, g.key + '/目標');
      if (v !== null && tg) note.push(t('goalLine', { m: RP.name(g.key), v: v, t: tg, p: RP.pct(v / tg) }));
    });
    return { good: good.slice(0, 3), watch: watch.slice(0, 4), note: note.slice(0, 2) };
  };

  /* ---------- 純文字報表（一鍵複製） ---------- */
  RP.textReport = function (m, wi, sid, url) {
    var t = RP.t, sc = m.scopes[sid] || m.scopes[''], ids = sc.rowIds, w = m.weeks[wi], lines = [];
    lines.push('【' + m.unit.name + '】' + RP.range(w) + ' ' + t('weekly'));
    if (sc.id) lines.push(t('scope') + '：' + sc.id.split('/').join(' '));
    m.metrics.forEach(function (x) {
      var s = RP.stat(m, wi, ids, x.key);
      if (s.cur === null) return;
      var line = RP.name(x.key) + ' ' + s.cur;
      if (s.delta !== null) line += '（' + t('lastWeek') + ' ' + s.prev + '，' + (s.delta > 0 ? '▲' + s.delta : s.delta < 0 ? '▼' + Math.abs(s.delta) : t('same')) + '）';
      if (x.key !== m.baseMetric && s.ratio !== null) line += ' ' + t('ofBase') + ' ' + RP.pct(s.ratio);
      if (x.key === m.targetMetric) { var tg = RP.steady(m, wi, ids, m.targetKey); if (tg) line += '｜' + t('target') + ' ' + tg; }
      lines.push(line);
    });
    var ins = RP.insights(m, wi, sid);
    if (ins.good.length) { lines.push('', '▍' + t('good')); ins.good.forEach(function (x) { lines.push('・' + x); }); }
    if (ins.watch.length) { lines.push('', '▍' + t('watch')); ins.watch.forEach(function (x) { lines.push('・' + x); }); }
    if (ins.note.length) { lines.push(''); ins.note.forEach(function (x) { lines.push(x); }); }
    if (url) lines.push('', url);
    return lines.join('\n');
  };
})();
