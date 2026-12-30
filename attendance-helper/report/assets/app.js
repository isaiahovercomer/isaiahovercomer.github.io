/* 召會生活週報表 — 公開報表頁：本週／上週／長期趨勢、重點提醒、一鍵截圖／投影／複製 */
(function () {
  'use strict';
  var RP = window.RP, h = RP.h, Ch = RP.chart;
  var t = function (k, v) { return RP.t(k, v); };
  var app = document.getElementById('app');
  var S = (RP.state = { slug: 'west2', wi: 0, sid: '', metric: null, mode: 'count', split: false, model: null, heatTip: '', trendTip: '', me: { authenticated: false, isAdmin: false } });
  var el = {};
  var sheet = null;

  /* ---------- 圖示（內建靜態 SVG） ---------- */
  var ICONS = {
    bars: 'M5 20V10M12 20V4M19 20v-7', menu: 'M5 12h.01M12 12h.01M19 12h.01', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', x: 'M6 6l12 12M18 6L6 18',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z', cast: 'M3 5h18v11H3zM8 20h8M12 16v4', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    share: 'M12 15V4M8 8l4-4 4 4M5 13v6h14v-6', unit: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6', edit: 'M4 20h4l10-10-4-4L4 16zM13 7l4 4', gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4',
    user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM5 20a7 7 0 0114 0', globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', home: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5'
  };
  function icon(name, size, color) {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size || 22); s.setAttribute('height', size || 22); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', ICONS[name]); p.setAttribute('fill', 'none'); p.setAttribute('stroke', color || '#1b2233'); p.setAttribute('stroke-width', name === 'menu' ? 3.2 : 2.2);
    p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
    s.appendChild(p);
    return s;
  }
  RP.icon = icon;

  /* ---------- 共用 ---------- */
  RP.api = function (path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opts.body !== undefined) { init.method = opts.method || 'POST'; init.headers['Content-Type'] = 'application/json'; init.headers['X-Chlife-Request'] = '1'; init.body = JSON.stringify(opts.body); }
    if (opts.keepalive) init.keepalive = true;
    return fetch(path, init).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        return { ok: res.ok, status: res.status, data: data };
      });
    }).catch(function () { return { ok: false, status: 0, data: null }; });
  };
  RP.track = function (type, detail) {
    try { RP.api('/api/report/event', { body: { type: type, slug: S.slug, detail: detail || null }, keepalive: true }); } catch (e) { /* 紀錄失敗不影響使用 */ }
  };
  var toastEl = null, toastTimer = 0;
  RP.toast = function (msg) {
    if (toastEl) toastEl.remove();
    clearTimeout(toastTimer);
    toastEl = h('div', { class: 'toast', role: 'status', text: msg });
    document.body.appendChild(toastEl);
    toastTimer = setTimeout(function () { if (toastEl) { toastEl.remove(); toastEl = null; } }, 2800);
  };
  RP.overlay = function (title, build) {
    var box = h('div', { class: 'sheetbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
    var ov = h('div', { class: 'ov' }, box);
    var prev = document.activeElement;
    function close() { ov.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.focus) prev.focus(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    var closeBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('close'), onclick: close }, icon('x'));
    box.appendChild(h('div', { class: 'sh' }, h('h2', { text: title }), closeBtn));
    build(box, close);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(ov);
    closeBtn.focus();
    return close;
  };
  function deltaChip(d) {
    if (d === null || d === undefined) return null;
    var cls = d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
    return h('span', { class: 'delta ' + cls, title: t('vsLast') }, d > 0 ? '▲ ' + d : d < 0 ? '▼ ' + Math.abs(d) : '— 0');
  }
  function scope() { return S.model.scopes[S.sid] || S.model.scopes['']; }
  function scopeLabel(sc) { return sc.id ? sc.label : t('all'); }

  /* ---------- 網址 ↔ 狀態 ---------- */
  function readUrl() {
    var q = new URLSearchParams(window.location.search);
    if (q.get('lang')) RP.setLang(q.get('lang'));
    S.slug = (q.get('u') || RP.store('rp_unit') || 'west2').toLowerCase();
    S.want = { w: q.get('w'), s: q.get('s'), m: q.get('m') };
  }
  function shareUrl() {
    var q = new URLSearchParams();
    q.set('u', S.slug);
    var m = S.model;
    if (m && m.weeks.length && S.wi !== m.weeks.length - 1) q.set('w', m.weeks[S.wi].start);
    if (S.sid) q.set('s', S.sid);
    return window.location.origin + '/report/?' + q.toString();
  }
  function syncUrl() {
    try { window.history.replaceState(null, '', shareUrl().replace(window.location.origin, '') + window.location.hash); } catch (e) { /* ignore */ }
  }

  /* ---------- 各區塊 ---------- */
  var B = {};

  B.top = function () {
    return h('header', { class: 'top span2' },
      h('div', { class: 'brand' }, icon('bars', 30, '#3b5bfe'),
        h('div', { class: 'brand-t' }, h('small', { text: t('app') }), h('h1', { text: S.model.unit.name }))),
      h('button', { class: 'icon-btn no-shot', type: 'button', 'aria-label': t('more'), onclick: openMenu }, icon('menu')));
  };

  B.weekbar = function () {
    var m = S.model, w = m.weeks[S.wi];
    var go = function (d) { return function () { S.wi += d; S.heatTip = S.trendTip = ''; syncUrl(); render(true); }; };
    var asOf = w.asOf ? t('asOf') + ' ' + RP.md(w.asOf) + (w.asOf.indexOf('T') > 0 ? ' ' + w.asOf.split('T')[1] : '') : (S.wi === m.weeks.length - 1 ? t('thisWeek') : '');
    return h('div', { class: 'weekbar span2' },
      h('button', { class: 'icon-btn no-shot', type: 'button', 'aria-label': t('prevWeek'), disabled: S.wi <= 0, onclick: go(-1) }, icon('left')),
      h('div', { class: 'pill', 'aria-live': 'polite' }, h('b', { text: RP.range(w) }), h('span', { text: w.derived ? t('derived') : asOf || ' ' })),
      h('button', { class: 'icon-btn no-shot', type: 'button', 'aria-label': t('nextWeek'), disabled: S.wi >= m.weeks.length - 1, onclick: go(1) }, icon('right')));
  };

  B.scopes = function () {
    var m = S.model, wrap = h('div', { class: 'chip-rows span2' });
    if (m.rows.length < 2) return wrap;
    var pick = function (id) { return function () { S.sid = id; S.heatTip = S.trendTip = ''; syncUrl(); render(true); }; };
    // 由上往下：全區＋第一層；選了某一層就再多一列它的下一層
    var chain = [''];
    if (S.sid) { var parts = S.sid.split('/'); for (var i = 1; i <= parts.length; i++) chain.push(parts.slice(0, i).join('/')); }
    chain.forEach(function (pid, depth) {
      var parent = m.scopes[pid];
      if (!parent || !parent.kids.length || (parent.kids.length === 1 && depth === 0 && m.scopes[parent.kids[0]].leaf)) return;
      var row = h('div', { class: 'chips', role: 'group', 'aria-label': m.hierarchy[depth] || t('scope') });
      if (depth === 0) row.appendChild(h('button', { class: 'chip', type: 'button', 'aria-pressed': String(S.sid === ''), text: t('all'), onclick: pick('') }));
      parent.kids.forEach(function (kid) {
        var on = S.sid === kid || S.sid.indexOf(kid + '/') === 0;
        row.appendChild(h('button', { class: 'chip' + (depth ? ' sm' : ''), type: 'button', 'aria-pressed': String(on), text: m.scopes[kid].label, onclick: pick(S.sid === kid && depth ? pid : kid) }));
      });
      wrap.appendChild(row);
    });
    return wrap;
  };

  function insightList(ins) {
    var ul = h('ul', { class: 'ins' });
    ins.good.forEach(function (x) { ul.appendChild(h('li', { class: 'good' }, h('span', { class: 'ic', 'aria-hidden': 'true', text: '▲' }), h('span', {}, h('span', { class: 'sr-only', text: t('good') + '：' }), x))); });
    ins.watch.forEach(function (x) { ul.appendChild(h('li', { class: 'watch' }, h('span', { class: 'ic', 'aria-hidden': 'true', text: '!' }), h('span', {}, h('span', { class: 'sr-only', text: t('watch') + '：' }), x))); });
    ins.note.forEach(function (x) { ul.appendChild(h('li', { class: 'note' }, h('span', { class: 'ic', 'aria-hidden': 'true', text: 'i' }), h('span', { text: x }))); });
    if (!ul.firstChild) ul.appendChild(h('li', { class: 'note' }, h('span', { class: 'ic', 'aria-hidden': 'true', text: 'i' }), h('span', { text: t('noInsight') })));
    return ul;
  }
  function heroBlock(key) {
    var m = S.model, ids = scope().rowIds, s = RP.stat(m, S.wi, ids, key);
    var isMain = key === m.targetMetric, target = isMain ? RP.steady(m, S.wi, ids, m.targetKey) : null;
    var frac = target ? s.cur / target : s.ratio, label = target ? t('target') : t('ofBase');
    var meta = h('div', { class: 'meta' }, deltaChip(s.delta));
    if (s.prev !== null) meta.appendChild(h('span', { text: t('lastWeek') + ' ' + s.prev }));
    if (target) meta.appendChild(h('span', { text: t('target') + ' ' + target }));
    if (s.base) meta.appendChild(h('span', { text: t('base') + ' ' + s.base }));
    return h('div', { class: 'hero' },
      frac !== null && isFinite(frac) ? h('div', { class: 'ring' }, h('div', { class: 'art' }, Ch.ring(frac, 88, 11, RP.name(key) + ' ' + RP.pct(frac))),
        h('div', { class: 'c' }, h('b', { text: RP.pct(frac) }), h('span', { text: label }))) : null,
      h('div', { class: 'hero-t' }, h('div', { class: 'lab', text: RP.name(key) + (S.sid ? '・' + scopeLabel(scope()) : '') }),
        h('div', { class: 'big' }, RP.num(s.cur), h('small', { text: t('people') })), meta));
  }

  B.focus = function () {
    var m = S.model;
    return h('section', { class: 'tile focus span2', 'aria-label': t('focus') },
      h('div', { class: 'tile-h' }, h('h2', { text: t('focus') }), h('span', { class: 'tag', text: RP.range(m.weeks[S.wi]) })),
      h('div', { class: 'fbody' }, m.main ? heroBlock(m.main) : null, insightList(RP.insights(m, S.wi, S.sid))));
  };

  function kpiTile(x, onPick, plain) {
    var m = S.model, ids = scope().rowIds, s = RP.stat(m, S.wi, ids, x.key);
    var sub = [];
    if (s.prev !== null) sub.push(t('lastWeek') + ' ' + s.prev);
    if (x.key === m.baseMetric) { if (s.base) sub.push(t('base') + ' ' + s.base); } else if (s.ratio !== null) sub.push(t('ofBase') + ' ' + RP.pct(s.ratio));
    return h('button', { class: 'kpi', type: 'button', 'aria-pressed': plain ? null : String(S.metric === x.key), onclick: function () { onPick(x.key); } },
      h('div', { class: 'r1' }, h('span', { class: 'lab', text: RP.name(x.key) }), deltaChip(s.delta)),
      h('div', { class: 'r2' }, h('span', { class: 'val', text: RP.num(s.cur) }), Ch.capsules(RP.series(m, ids, x.key).slice(0, S.wi + 1), RP.name(x.key))),
      h('div', { class: 'sub', text: sub.join('・') || t('noPrev') }));
  }
  B.kpis = function () {
    var grid = h('div', { class: 'kpis' });
    S.model.metrics.forEach(function (x) { grid.appendChild(kpiTile(x, function (key) { S.metric = key; refresh(['kpis', 'compare', 'trend', 'heat']); openDetail(key); })); });
    return h('section', { class: 'span2', 'aria-label': t('overview') }, grid);
  };

  function barRows(key, ids, mode) {
    var m = S.model, frag = [], list = ids.map(function (id) { return { id: id, s: RP.stat(m, S.wi, [id], key) }; });
    var val = function (s, which) { var v = which === 'prev' ? s.prev : s.cur; if (v === null) return null; return mode === 'ratio' ? (s.base ? v / s.base : null) : v; };
    var max = 0;
    list.forEach(function (r) { [val(r.s, 'cur'), val(r.s, 'prev')].forEach(function (v) { if (v !== null && v > max) max = v; }); });
    if (mode === 'ratio') max = Math.max(1, max);
    var lastGroup = null;
    list.forEach(function (r) {
      var path = r.id.split('/'), group = path.length > 1 ? path[path.length - 2] : null;
      if (group !== lastGroup && ids.length > 1 && group) { frag.push(h('div', { class: 'grp', text: group })); lastGroup = group; }
      var cur = val(r.s, 'cur'), prev = val(r.s, 'prev'), d = r.s.delta;
      var trk = h('div', { class: 'trk' });
      if (cur !== null && max > 0) trk.appendChild(h('div', { class: 'fill', style: 'width:' + Math.max(cur > 0 ? 4 : 0, (cur / max) * 100).toFixed(1) + '%' }));
      if (prev !== null && max > 0) trk.appendChild(h('div', { class: 'tick', style: 'left:' + Math.min(100, (prev / max) * 100).toFixed(1) + '%', title: t('lastWeek') + ' ' + (mode === 'ratio' ? RP.pct(prev) : prev) }));
      var dcls = d === null ? 'flat' : d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
      frag.push(h('div', { class: 'bar', role: 'img', 'aria-label': RP.rowName(m, r.id) + ' ' + RP.name(key) + ' ' + RP.num(r.s.cur) + (r.s.prev !== null ? '，' + t('lastWeek') + ' ' + r.s.prev : '') },
        h('span', { class: 'nm', text: RP.rowName(m, r.id) }), trk,
        h('span', { class: 'v' }, h('b', { text: mode === 'ratio' ? RP.pct(cur) : RP.num(cur) }),
          h('i', { class: dcls, text: mode === 'ratio' ? RP.num(r.s.cur) : d === null ? '' : d > 0 ? '▲' + d : d < 0 ? '▼' + Math.abs(d) : '—' }))));
    });
    return frag;
  }
  function barLegend() {
    return h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'sw' }), t('thisWeek')), h('span', {}, h('i', { class: 'tk' }), t('lastWeek')));
  }

  B.metricbar = function () {
    var row = h('div', { class: 'chips span2 no-shot', role: 'group', 'aria-label': t('overview') });
    S.model.metrics.forEach(function (x) {
      row.appendChild(h('button', { class: 'chip sm', type: 'button', 'aria-pressed': String(S.metric === x.key), text: RP.name(x.key), onclick: function () { S.metric = x.key; S.trendTip = ''; refresh(['metricbar', 'kpis', 'compare', 'trend', 'heat']); } }));
    });
    return row;
  };

  B.compare = function () {
    var ids = scope().rowIds;
    if (ids.length < 2) return h('div', { class: 'hide' });
    var seg = h('div', { class: 'seg no-shot', role: 'group' });
    [['count', t('count')], ['ratio', t('ratio')]].forEach(function (o) {
      seg.appendChild(h('button', { type: 'button', 'aria-pressed': String(S.mode === o[0]), text: o[1], onclick: function () { S.mode = o[0]; refresh(['compare']); } }));
    });
    return h('section', { class: 'tile', 'aria-label': t('compare') },
      h('div', { class: 'tile-h' }, h('h2', { text: t('compare') + '・' + RP.name(S.metric) }), S.model.baseKey ? seg : null),
      barRows(S.metric, ids, S.mode), barLegend());
  };

  B.heat = function () {
    var m = S.model, ids = scope().rowIds;
    if (ids.length < 2 || !m.baseKey) return h('div', { class: 'hide' });
    var cols = m.metrics, grid = h('div', { class: 'heat', style: 'grid-template-columns:4.2em repeat(' + cols.length + ',minmax(0,1fr))' });
    grid.appendChild(h('span', {}));
    cols.forEach(function (x) { grid.appendChild(h('span', { class: 'hh', title: RP.name(x.key), text: RP.short(x.key) })); });
    var tip = h('div', { class: 'tip no-shot', 'aria-live': 'polite', text: S.heatTip || t('heatNote') });
    var lastGroup = null;
    ids.forEach(function (id) {
      var path = id.split('/'), group = path.length > 1 ? path[path.length - 2] : null;
      if (group && group !== lastGroup) { grid.appendChild(h('div', { class: 'hg', text: group })); lastGroup = group; }
      grid.appendChild(h('span', { class: 'hn', text: RP.rowName(m, id) }));
      cols.forEach(function (x) {
        var s = RP.stat(m, S.wi, [id], x.key), c = Ch.heatColor(s.ratio);
        var full = RP.rowName(m, id) + '・' + RP.name(x.key) + '：' + RP.num(s.cur) + (s.ratio !== null ? '（' + t('ofBase') + ' ' + RP.pct(s.ratio) + (s.prev !== null ? '，' + t('lastWeek') + ' ' + s.prev : '') + '）' : '');
        grid.appendChild(h('button', {
          class: 'hc', type: 'button', style: 'background:' + c[0] + ';color:' + c[1], 'aria-label': full, title: full,
          'aria-pressed': String(S.heatTip === full),
          onclick: function () { S.heatTip = full; S.metric = x.key; refresh(['metricbar', 'kpis', 'compare', 'trend', 'heat']); }
        }, s.ratio === null ? '·' : String(Math.round(s.ratio * 100))));
      });
    });
    var ramp = h('div', { class: 'ramp', 'aria-hidden': 'true' }, '0%');
    Ch.RAMP.slice(1).forEach(function (c) { ramp.appendChild(h('i', { style: 'background:' + c[0] })); });
    ramp.appendChild(document.createTextNode('100%+'));
    return h('section', { class: 'tile', 'aria-label': t('heat') },
      h('div', { class: 'tile-h' }, h('h2', { text: t('heat') }), h('span', { class: 'tag', text: t('ofBase') + ' %' })), grid, ramp, tip);
  };

  function trendSeries(key) {
    var m = S.model, sc = scope();
    if (S.split && sc.kids.length > 1) {
      var kids = sc.kids.map(function (id) { return { name: m.scopes[id].label, values: RP.series(m, m.scopes[id].rowIds, key) }; });
      kids.sort(function (a, b) { return (b.values[b.values.length - 1] || 0) - (a.values[a.values.length - 1] || 0); });
      return kids.slice(0, 4);
    }
    return [{ name: scopeLabel(sc), values: RP.series(m, sc.rowIds, key) }];
  }
  B.trend = function () {
    var m = S.model, sc = scope(), series = trendSeries(S.metric), labels = m.weeks.map(function (w) { return RP.md(w.start); });
    var tip = h('div', { class: 'tip no-shot', 'aria-live': 'polite', text: S.trendTip || t('trendNote1', { n: m.weeks.length }) });
    var chart = Ch.line(series, labels, { label: RP.name(S.metric) + ' ' + t('trend') });
    chart.onPick(function (i) {
      if (i < 0) return;
      tip.textContent = RP.range(m.weeks[i]) + '：' + series.map(function (se) { return (series.length > 1 ? se.name + ' ' : '') + RP.num(se.values[i]); }).join('、');
    });
    var toggle = sc.kids.length > 1 ? h('button', { class: 'chip sm no-shot', type: 'button', 'aria-pressed': String(S.split), text: t('trendSplit'), onclick: function () { S.split = !S.split; refresh(['trend']); } }) : null;
    var legend = series.length > 1 ? h('div', { class: 'legend' }, series.map(function (se, k) { return h('span', {}, h('i', { class: 'sw', style: 'background:' + Ch.SERIES[k] }), se.name); })) : null;
    return h('section', { class: 'tile', 'aria-label': t('trend') },
      h('div', { class: 'tile-h' }, h('h2', { text: t('trend') + '・' + RP.name(S.metric) }), toggle),
      h('div', { class: 'well' }, chart.el), legend, tip);
  };

  B.goals = function () {
    var m = S.model, sc = scope();
    if (!m.goals.length) return h('div', { class: 'hide' });
    var sec = h('section', { class: 'tile', 'aria-label': t('goals') });
    m.goals.forEach(function (g) {
      var list = [{ label: scopeLabel(sc), ids: sc.rowIds }];
      if (sc.kids.length > 1 && sc.kids.length <= 8) sc.kids.forEach(function (id) { list.push({ label: m.scopes[id].label, ids: m.scopes[id].rowIds }); });
      var grid = h('div', { class: 'goals' });
      list.forEach(function (it) {
        var v = RP.steady(m, S.wi, it.ids, g.key + '/今年'), tg = RP.steady(m, S.wi, it.ids, g.key + '/目標');
        if (v === null && tg === null) return;
        var frac = tg ? (v || 0) / tg : 0;
        grid.appendChild(h('div', { class: 'goal' },
          h('div', { class: 'ring' }, h('div', { class: 'art' }, Ch.ring(frac, 70, 9, it.label + ' ' + RP.pct(frac))), h('div', { class: 'c' }, h('b', { text: RP.num(v) }), h('span', { text: '/ ' + RP.num(tg) }))),
          h('div', { class: 'gl', text: it.label }), h('div', { class: 'gs', text: RP.pct(frac) })));
      });
      sec.appendChild(h('div', { class: 'tile-h' }, h('h2', { text: t('goals') + '・' + RP.name(g.key) }), h('span', { class: 'tag', text: RP.name('今年') + ' / ' + t('target') })));
      sec.appendChild(grid);
    });
    return sec;
  };

  B.table = function () {
    var m = S.model, sc = scope(), cols = m.metrics;
    var tb = h('tbody');
    var line = function (label, ids, cls) {
      var tr = h('tr', { class: cls || '' }, h('th', { scope: 'row', text: label, title: label }));
      cols.forEach(function (x) {
        var s = RP.stat(m, S.wi, ids, x.key), d = s.delta;
        tr.appendChild(h('td', {}, h('b', { text: RP.num(s.cur) }), d === null ? null : h('small', { class: d > 0 ? 'up' : d < 0 ? 'down' : 'flat', text: '(' + RP.signed(d) + ')' })));
      });
      tb.appendChild(tr);
    };
    // 依最內層的上一層分組，各組後面加小計，最後加合計
    var groups = [], seen = {};
    sc.rowIds.forEach(function (id) { var p = id.split('/').slice(0, -1).join('/'); if (!seen[p]) { seen[p] = { id: p, ids: [] }; groups.push(seen[p]); } seen[p].ids.push(id); });
    groups.forEach(function (g) {
      g.ids.forEach(function (id) { line(RP.rowName(m, id), [id]); });
      if (groups.length > 1 && g.ids.length > 1) line(g.id ? g.id.split('/').pop() : t('subtotal'), g.ids, 'st');
    });
    if (sc.rowIds.length > 1) line(scopeLabel(sc) + ' ' + t('total'), sc.rowIds, 'tt');
    var table = h('table', { class: 'dt' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: m.hierarchy[m.hierarchy.length - 1] || '' }), cols.map(function (x) { return h('th', { scope: 'col', text: RP.name(x.key) }); }))), tb);
    var det = h('details', { class: 'fold tile span2' }, h('summary', {}, h('h2', { text: t('table') }), h('span', { class: 'chev' }, icon('down', 20))), h('div', { class: 'tw' }, table), h('p', { class: 'note', text: t('tableNote') }));
    det.open = S.tableOpen === true;
    det.addEventListener('toggle', function () { S.tableOpen = det.open; });
    return det;
  };

  B.foot = function () {
    var links = h('div', { class: 'links no-shot' },
      h('button', { type: 'button', text: t('manage'), onclick: function () { go('#/manage'); } }),
      h('button', { type: 'button', text: t('langSwitch'), onclick: toggleLang }),
      h('a', { href: '/', text: t('home') }));
    return h('footer', { class: 'foot span2' }, h('p', { text: t('footNote') }), links,
      h('p', { class: 'ver', text: t('app') + ' v' + RP.VERSION + '・chlife-stat.pages.dev/report' }));
  };

  var ORDER = ['top', 'weekbar', 'scopes', 'focus', 'kpis', 'metricbar', 'compare', 'trend', 'heat', 'goals', 'table', 'foot'];
  function render(animate) {
    RP.clear(app);
    sheet = h('main', { id: 'sheet', class: 'wide' + (animate ? ' enter' : '') });
    ORDER.forEach(function (n) { el[n] = B[n](); sheet.appendChild(el[n]); });
    app.appendChild(sheet);
    app.appendChild(dock());
    document.title = S.model.unit.name + '｜' + t('report');
  }
  function refresh(names) {
    names.forEach(function (n) { var fresh = B[n](); if (el[n] && el[n].parentNode) el[n].parentNode.replaceChild(fresh, el[n]); el[n] = fresh; });
  }
  RP.rerender = function () { if (S.model) render(false); };

  function dock() {
    var mk = function (name, label, fn, primary) { return h('button', { class: 'act' + (name === 'camera' || name === 'share' ? ' share-action' : name === 'copy' ? ' export-action' : ''), type: 'button', onclick: fn }, icon(name, 22, name === 'copy' ? '#fff' : name === 'camera' || name === 'share' ? '#3d1a00' : '#1b2233'), h('span', { text: label })); };
    return h('nav', { class: 'dock no-shot', 'aria-label': t('more') }, h('div', { class: 'dock-in' },
      mk('camera', t('shot'), function () { shoot(sheet); }, true), mk('cast', t('cast'), openCast), mk('copy', t('copy'), copyText), mk('share', t('share'), shareLink)));
  }

  /* ---------- 指標明細（點指標卡） ---------- */
  function openDetail(key) {
    var m = S.model, sc = scope(), x = m.metrics.filter(function (q) { return q.key === key; })[0];
    RP.track('detail', { metric: key });
    RP.overlay(t('detail', { m: RP.name(key) }) + (S.sid ? '・' + scopeLabel(sc) : ''), function (box) {
      box.appendChild(h('div', { class: 'tile', style: 'margin-bottom:14px' }, heroBlock(key)));
      var subs = (x.subs || []).filter(function (sname) { return sname !== '基數' && sname !== '目標'; });
      if (subs.length) {
        var grid = h('div', { class: 'stats', style: 'margin-bottom:14px' });
        subs.forEach(function (sname) {
          var s = RP.stat(m, S.wi, sc.rowIds, key + '/' + sname);
          if (s.cur === null) return;
          grid.appendChild(h('div', { class: 'stat' }, h('span', { text: RP.name(sname) }), h('b', { text: RP.num(s.cur) }), ' ', deltaChip(s.delta)));
        });
        if (grid.firstChild) box.appendChild(grid);
      }
      if (sc.rowIds.length > 1) box.appendChild(h('div', { class: 'tile' }, h('div', { class: 'tile-h' }, h('h2', { text: t('byRow') })), barRows(key, sc.rowIds, 'count'), barLegend()));
    });
  }

  /* ---------- 選單 ---------- */
  function go(hash) { window.location.hash = hash; }
  function toggleLang() { RP.setLang(RP.lang === 'en' ? 'zh' : 'en'); if (S.model) render(false); }
  function openMenu() {
    RP.overlay(t('more'), function (box, close) {
      var menu = h('div', { class: 'menu' });
      var item = function (ic, label, sub, fn) { return h('button', { type: 'button', onclick: function () { close(); fn(); } }, icon(ic), h('span', {}, label, sub ? h('small', { text: sub }) : null)); };
      menu.appendChild(item('unit', t('units'), S.model ? S.model.unit.name : '', openUnits));
      menu.appendChild(item('edit', t('manage'), null, function () { go('#/manage'); }));
      if (S.me.isAdmin) menu.appendChild(item('gear', t('admin'), null, function () { go('#/admin'); }));
      menu.appendChild(item('user', t('account'), S.me.authenticated && S.me.user ? S.me.user.displayName || S.me.user.email : null, function () { if (window.ChlifeAuth) window.ChlifeAuth.openAccountModal(); }));
      menu.appendChild(item('globe', t('langSwitch'), null, toggleLang));
      menu.appendChild(h('a', { href: '/' }, icon('home'), h('span', { text: t('home') })));
      box.appendChild(menu);
    });
  }
  function openUnits() {
    RP.overlay(t('units'), function (box, close) {
      var list = h('div', { class: 'menu' }, h('p', { class: 'note', text: t('loading') }));
      box.appendChild(list);
      RP.api('/api/report/units').then(function (r) {
        RP.clear(list);
        ((r.data && r.data.units) || []).forEach(function (u) {
          list.appendChild(h('button', { type: 'button', onclick: function () { close(); switchUnit(u.slug); } }, icon('unit'),
            h('span', {}, u.name, h('small', { text: (u.latest ? RP.md(u.latest) + '・' : '') + u.weeks + (RP.lang === 'en' ? ' weeks' : ' 週') + (u.isPublic ? '' : (RP.lang === 'en' ? '・private' : '・未公開')) }))));
        });
        if (!list.firstChild) list.appendChild(h('p', { class: 'note', text: t('offline') }));
      });
    });
  }
  function switchUnit(slug) { S.slug = slug; S.sid = ''; S.want = {}; RP.store('rp_unit', slug); load(); }
  RP.switchUnit = switchUnit;

  /* ---------- 一鍵複製／分享 ---------- */
  function writeClip(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = h('textarea', { style: 'position:fixed;left:-999px;top:0', 'aria-hidden': 'true' });
    ta.value = text; document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  RP.writeClip = writeClip;
  function copyText() {
    writeClip(RP.textReport(S.model, S.wi, S.sid, shareUrl())).then(function (ok) { RP.toast(ok ? t('copied') : t('copyFail')); });
    RP.track('copy');
  }
  function shareLink() {
    var url = shareUrl(), title = S.model.unit.name + ' ' + RP.range(S.model.weeks[S.wi]) + ' ' + t('weekly');
    RP.track('share');
    if (navigator.share) { navigator.share({ title: title, text: title, url: url }).catch(function () { /* 使用者取消 */ }); return; }
    writeClip(url).then(function (ok) { RP.toast(ok ? t('linkCopied') : url); });
  }

  /* ---------- 一鍵截圖 ---------- */
  var h2cPromise = null;
  function loadShotLib() {
    if (window.html2canvas) return Promise.resolve();
    if (!h2cPromise) h2cPromise = new Promise(function (res, rej) {
      var sc = document.createElement('script');
      sc.src = '/report/assets/vendor/html2canvas.min.js?v=1.4.1';
      sc.onload = res; sc.onerror = function () { h2cPromise = null; rej(new Error('load')); };
      document.head.appendChild(sc);
    });
    return h2cPromise;
  }
  function shoot(node, opts) {
    opts = opts || {};
    RP.toast(t('shotBusy'));
    RP.track('shot');
    var stampText = S.model.unit.name + '・' + RP.range(S.model.weeks[S.wi]) + '・' + shareUrl().replace(/^https?:\/\//, '');
    return loadShotLib().then(function () {
      return window.html2canvas(node, {
        scale: Math.min(3, Math.max(2, window.devicePixelRatio || 2)), backgroundColor: '#e9ecf2', logging: false, useCORS: true,
        windowWidth: opts.windowWidth || document.documentElement.clientWidth, windowHeight: opts.windowHeight || window.innerHeight,
        // 只改「複製出來拍照的那一份」：套平面樣式、藏按鈕、補一行出處；畫面上的報表不會閃動
        onclone: function (doc, cloned) {
          doc.body.classList.add('shooting');
          if (opts.stamp !== false) { var p = doc.createElement('p'); p.className = 'foot'; p.textContent = stampText; cloned.appendChild(p); }
          if (opts.onclone) opts.onclone(doc, cloned);
        }
      });
    }).then(function (canvas) {
      return new Promise(function (res) { canvas.toBlob(res, 'image/png'); });
    }).then(function (blob) {
      if (!blob) throw new Error('blob');
      showShot(blob);
    }).catch(function () { RP.toast(t('shotFail')); });
  }
  function showShot(blob) {
    var name = S.slug + '-' + S.model.weeks[S.wi].start + '.png', url = URL.createObjectURL(blob);
    var file = null;
    try { file = new File([blob], name, { type: 'image/png' }); } catch (e) { file = null; }
    RP.overlay(t('shotDone'), function (box) {
      box.appendChild(h('img', { class: 'shotimg', src: url, alt: S.model.unit.name + ' ' + RP.range(S.model.weeks[S.wi]) }));
      var row = h('div', { class: 'row' });
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        row.appendChild(h('button', { class: 'btn share-action', type: 'button', text: t('sendImg'), onclick: function () { navigator.share({ files: [file], title: S.model.unit.name }).catch(function () { /* 取消 */ }); } }));
      }
      row.appendChild(h('a', { class: 'btn share-action', href: url, download: name, text: t('save') }));
      box.appendChild(row);
      box.appendChild(h('p', { class: 'note', text: t('shotHint') }));
    });
  }

  /* ---------- 一鍵投影（16:9 簡報模式） ---------- */
  function openCast() {
    var m = S.model, sc = scope(), w = m.weeks[S.wi], i = 0, slides = [];
    RP.track('cast');
    slides.push(function (body) {
      body.className = 's-body s-two';
      body.appendChild(h('div', { class: 'tile', style: 'display:flex;flex-direction:column;justify-content:center' }, m.main ? heroBlock(m.main) : null));
      body.appendChild(h('div', { class: 'tile', style: 'display:flex;flex-direction:column;justify-content:center' }, insightList((function (ins) { ins.note = ins.note.slice(0, Math.max(0, 7 - ins.good.length - ins.watch.length)); return ins; })(RP.insights(m, S.wi, S.sid)))));
    });
    slides.push(function (body) {
      body.className = 's-body s-kpis';
      m.metrics.slice(0, 8).forEach(function (x) { body.appendChild(kpiTile(x, function () {}, true)); });
    });
    m.metrics.forEach(function (x) {
      slides.push(function (body) {
        body.className = 's-body s-two';
        var series = [{ name: scopeLabel(sc), values: RP.series(m, sc.rowIds, x.key) }];
        var chart = Ch.line(series, m.weeks.map(function (q) { return RP.md(q.start); }), { width: 400, height: 190, label: RP.name(x.key) });
        body.appendChild(h('div', { class: 'tile', style: 'display:flex;flex-direction:column;gap:18px;justify-content:space-between' }, heroBlock(x.key), h('div', { class: 'well' }, chart.el)));
        if (sc.rowIds.length > 1) body.appendChild(h('div', { class: 'tile' }, h('div', { class: 'bars' + (sc.rowIds.length > 16 ? ' two' : '') }, barRows(x.key, sc.rowIds, 'count').filter(function (n) { return n.className !== 'grp'; }))));
        else body.className = 's-body';
      });
    });
    if (sc.rowIds.length > 1 && m.baseKey) slides.push(function (body) {
      body.className = 's-body';
      var heat = B.heat();
      heat.style.cssText = 'display:flex;flex-direction:column;min-height:0';
      var grid = heat.querySelector('.heat');
      if (grid) { grid.style.flex = '1'; grid.style.gridTemplateColumns = '6em repeat(' + m.metrics.length + ',minmax(0,1fr))'; grid.style.gridAutoRows = '1fr'; }
      var tip = heat.querySelector('.tip'); if (tip) tip.remove();
      body.appendChild(heat);
    });

    var stage = h('div', { class: 'stage' });
    var hint = h('div', { class: 'cast-hint no-shot', text: t('castHint') });
    var ui = h('div', { class: 'cast-ui no-shot' });
    var root = h('div', { class: 'cast', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('cast') }, stage, ui, hint);
    function fit() { var sc2 = Math.min(window.innerWidth / 1280, window.innerHeight / 720); stage.style.transform = 'scale(' + sc2 + ')'; }
    function show(n) {
      i = (n + slides.length) % slides.length;
      RP.clear(stage);
      var body = h('div', { class: 's-body' });
      stage.appendChild(h('div', { class: 's-top' }, h('h1', { text: m.unit.name + (S.sid ? '・' + scopeLabel(sc) : '') }), h('span', { class: 'wk', text: RP.range(w) }), h('span', { class: 'pg', text: (i + 1) + ' / ' + slides.length })));
      stage.appendChild(body);
      slides[i](body);
    }
    var idle = 0;
    function wake() { ui.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(function () { ui.classList.add('idle'); }, 3500); }
    function close() {
      window.removeEventListener('resize', fit); document.removeEventListener('keydown', onKey);
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
      root.remove();
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); show(i + 1); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); show(i - 1); }
    }
    root.addEventListener('click', function (e) {
      if (e.target.closest('.cast-ui')) return;
      wake();
      show(i + (e.clientX > window.innerWidth / 2 ? 1 : -1));
    });
    root.addEventListener('pointermove', wake);
    ui.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { show(i - 1); } }, icon('left', 18)));
    ui.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { show(i + 1); } }, icon('right', 18)));
    ui.appendChild(h('button', { class: 'btn sm share-action', type: 'button', text: t('shot'), onclick: function () { shoot(stage, { windowWidth: 1280, windowHeight: 720, stamp: false, onclone: function (doc, cloned) { cloned.style.transform = 'none'; } }); } }));
    ui.appendChild(h('button', { class: 'btn sm primary', type: 'button', text: t('castExit'), onclick: close }));
    document.body.appendChild(root);
    window.addEventListener('resize', fit); document.addEventListener('keydown', onKey);
    fit(); show(0); wake();
    setTimeout(function () { hint.style.opacity = '0'; }, 4200);
    if (root.requestFullscreen) root.requestFullscreen().then(function () { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {}); }).catch(function () { /* iPhone 不支援全螢幕：仍以滿版覆蓋顯示 */ });
  }

  /* ---------- 載入 ---------- */
  function message(text, action) {
    RP.clear(app);
    app.appendChild(h('div', { class: 'tile', style: 'margin-top:22vh;text-align:center' }, h('p', { style: 'font-size:16px;font-weight:700;margin-bottom:14px', text: text }), action || null));
  }
  function load() {
    message(t('loading'));
    return RP.api('/api/report/public?u=' + encodeURIComponent(S.slug)).then(function (r) {
      if (r.status === 401) return message(t('needLogin'), h('button', { class: 'btn primary', type: 'button', text: t('account'), onclick: function () { if (window.ChlifeAuth) window.ChlifeAuth.openAccountModal(); } }));
      if (r.status === 403) return message(t('needLogin'), h('button', { class: 'btn', type: 'button', text: t('units'), onclick: openUnits }));
      if (r.status === 404) return message(t('notfound'), h('button', { class: 'btn primary', type: 'button', text: t('units'), onclick: function () { switchUnit('west2'); } }));
      if (!r.ok || !r.data || !r.data.unit) return message(t('offline'), h('button', { class: 'btn primary', type: 'button', text: t('retry'), onclick: load }));
      var m = (S.model = RP.build(r.data));
      RP.store('rp_unit', S.slug);
      if (!m.weeks.length) return message(t('empty'), h('button', { class: 'btn primary', type: 'button', text: t('goImport'), onclick: function () { go('#/manage'); } }));
      var want = S.want || {};
      S.wi = m.weeks.length - 1;
      m.weeks.forEach(function (w, i) { if (w.start === want.w) S.wi = i; });
      S.sid = want.s && m.scopes[want.s] ? want.s : (m.scopes[S.sid] ? S.sid : '');
      S.metric = m.metrics.some(function (x) { return x.key === (want.m || S.metric); }) ? (want.m || S.metric) : m.main;
      S.want = {};
      render(true);
      syncUrl();
      RP.track('view');
    });
  }
  RP.reload = load;

  /* ---------- 管理頁（另一支程式，用到才載入） ---------- */
  var managePromise = null;
  function route() {
    var hash = window.location.hash || '';
    if (hash.indexOf('#/manage') !== 0 && hash.indexOf('#/admin') !== 0) { if (RP.manageOpen) { RP.manageOpen = false; load(); } return; }
    if (!managePromise) managePromise = new Promise(function (res, rej) {
      var sc = document.createElement('script');
      sc.src = '/report/assets/manage.js?v=0.1.1';
      sc.onload = res; sc.onerror = function () { managePromise = null; rej(new Error('load')); };
      document.head.appendChild(sc);
    });
    managePromise.then(function () { RP.manageOpen = true; RP.manage.open(hash, app); }).catch(function () { RP.toast(t('offline')); });
  }

  function boot() {
    RP.setLang(RP.lang);
    readUrl();
    var auth = window.ChlifeAuth;
    if (auth) { auth.onChange(function (st) { S.me = st || S.me; if (RP.manageOpen && RP.manage) RP.manage.authChanged(); }); S.me = auth.getState() || S.me; }
    window.addEventListener('hashchange', route);
    if ((window.location.hash || '').indexOf('#/') === 0) route(); else load();
    if ('serviceWorker' in navigator && window.location.protocol === 'https:') navigator.serviceWorker.register('/report/sw.js', { scope: '/report/' }).catch(function () { /* 沒有也能用 */ });
    window.addEventListener('appinstalled', function () { RP.track('install'); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
