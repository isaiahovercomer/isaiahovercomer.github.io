/* 召會生活週報表 — 圖表（純 SVG，自己畫，不載外部函式庫）
   顏色一律寫成實際色碼：截圖時 SVG 會被單獨轉成圖片，CSS 變數帶不過去。 */
(function () {
  'use strict';
  var RP = window.RP;
  var NS = 'http://www.w3.org/2000/svg';
  var C = { blue: '#3b5bfe', blueL: '#b9c5ff', track: '#dbe1ec', past: '#98a4c0', ink: '#1b2233', sub: '#48526a', grid: '#d3d9e5', surface: '#eef1f6', coal: '#2d3243' };
  var SERIES = ['#3b5bfe', '#f47230', '#00a383', '#8a5cf6'];
  var FONT = '-apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif';
  var Ch = (RP.chart = { C: C, SERIES: SERIES });

  function s(tag, attrs, kids) {
    var el = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] !== null && attrs[k] !== undefined) el.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (k) { if (k) el.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return el;
  }
  function root(w, h, label) {
    return s('svg', { xmlns: NS, viewBox: '0 0 ' + w + ' ' + h, width: w, height: h, role: 'img', 'aria-label': label || '', 'font-family': FONT });
  }
  function txt(x, y, str, o) {
    o = o || {};
    return s('text', { x: x, y: y, 'font-size': o.size || 11, 'font-weight': o.weight || 600, fill: o.fill || C.sub, 'text-anchor': o.anchor || 'start', 'font-family': FONT }, [String(str)]);
  }

  /* 迷你膠囊長條：最近幾週，最後一根（本週）是藍色 */
  Ch.capsules = function (values, label) {
    var vals = values.slice(-6), n = vals.length, bw = 9, gap = 6, h = 38, w = Math.max(1, n) * (bw + gap) - gap;
    var max = Math.max.apply(null, vals.map(function (v) { return v || 0; }).concat([1]));
    var svg = root(w, h, label);
    vals.forEach(function (v, i) {
      var x = i * (bw + gap);
      svg.appendChild(s('rect', { x: x, y: 0, width: bw, height: h, rx: bw / 2, fill: C.track }));
      if (v === null || v === undefined) return;
      var bh = Math.max(v > 0 ? bw : 0, Math.round((v / max) * h));
      if (bh > 0) svg.appendChild(s('rect', { x: x, y: h - bh, width: bw, height: bh, rx: bw / 2, fill: i === n - 1 ? C.blue : C.past, class: 'rp-grow' }));
    });
    return svg;
  };

  /* 進度環：frac 可超過 1（超過就畫滿）；mark 是第二個刻度（例如基數相對於目標的位置） */
  Ch.ring = function (frac, size, stroke, label, mark) {
    var r = (size - stroke) / 2, c = size / 2, len = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac || 0));
    var svg = root(size, size, label);
    svg.appendChild(s('circle', { cx: c, cy: c, r: r, fill: 'none', stroke: C.track, 'stroke-width': stroke }));
    if (f > 0) {
      svg.appendChild(s('circle', {
        cx: c, cy: c, r: r, fill: 'none', stroke: C.blue, 'stroke-width': stroke, 'stroke-linecap': 'round',
        'stroke-dasharray': (len * f).toFixed(1) + ' ' + len.toFixed(1), transform: 'rotate(-90 ' + c + ' ' + c + ')', class: 'rp-sweep'
      }));
    }
    if (mark !== null && mark !== undefined && mark > 0 && mark <= 1) {
      var a = mark * 2 * Math.PI - Math.PI / 2;
      svg.appendChild(s('line', {
        x1: c + (r - stroke / 2 - 1) * Math.cos(a), y1: c + (r - stroke / 2 - 1) * Math.sin(a), x2: c + (r + stroke / 2 + 1) * Math.cos(a), y2: c + (r + stroke / 2 + 1) * Math.sin(a),
        stroke: C.coal, 'stroke-width': 2.5, 'stroke-linecap': 'round'
      }));
    }
    return svg;
  };

  function niceMax(v) {
    if (v <= 5) return 5;
    var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)), n = v / p;
    return (n <= 1 ? 1 : n <= 1.5 ? 1.5 : n <= 2 ? 2 : n <= 3 ? 3 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 6 ? 6 : n <= 8 ? 8 : 10) * p;
  }

  /* 折線圖：series = [{ name, values:[…] }]，labels = 每週的日期。一條線時加面積與每點數值；多條線時右端直接標名字。
     回傳 { el, onPick(fn) }：點／滑過圖上任一週會回報那一週的索引。 */
  Ch.line = function (series, labels, opts) {
    opts = opts || {};
    var W = opts.width || 340, H = opts.height || 190, multi = series.length > 1;
    var padL = 30, padR = multi ? 62 : 20, padT = 18, padB = 24, pw = W - padL - padR, ph = H - padT - padB, n = labels.length;
    var maxV = 1;
    series.forEach(function (se) { se.values.forEach(function (v) { if (v !== null && v > maxV) maxV = v; }); });
    var top = niceMax(maxV * 1.08);
    var X = function (i) { return padL + (n <= 1 ? pw / 2 : (pw * i) / (n - 1)); };
    var Y = function (v) { return padT + ph - (v / top) * ph; };
    var svg = root(W, H, opts.label);
    svg.setAttribute('width', '100%');
    svg.removeAttribute('height');
    svg.setAttribute('style', 'display:block;height:auto;touch-action:pan-y');
    [0, 0.5, 1].forEach(function (f) {
      var y = padT + ph - f * ph;
      svg.appendChild(s('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: C.grid, 'stroke-width': 1 }));
      svg.appendChild(txt(padL - 6, y + 4, Math.round(top * f), { anchor: 'end', size: 10, fill: C.sub, weight: 500 }));
    });
    var step = Math.ceil(n / 6);
    labels.forEach(function (l, i) { if (i % step === 0 || i === n - 1) svg.appendChild(txt(X(i), H - 6, l, { anchor: i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle', size: 10, weight: 500 })); });
    var ends = [];
    series.forEach(function (se, k) {
      var color = multi ? SERIES[k % SERIES.length] : C.blue, pts = [];
      se.values.forEach(function (v, i) { if (v !== null && v !== undefined) pts.push([X(i), Y(v), v, i]); });
      if (!pts.length) return;
      var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
      if (!multi && pts.length > 1) {
        svg.appendChild(s('path', { d: d + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + (padT + ph) + ' L' + pts[0][0].toFixed(1) + ' ' + (padT + ph) + ' Z', fill: C.blue, 'fill-opacity': 0.1 }));
      }
      svg.appendChild(s('path', { d: d, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: 1, class: 'rp-draw' }));
      pts.forEach(function (p, i) {
        var last = i === pts.length - 1;
        svg.appendChild(s('circle', { cx: p[0], cy: p[1], r: last ? 5 : 4, fill: color, stroke: C.surface, 'stroke-width': 2 }));
        if (!multi && (pts.length <= 8 || last)) svg.appendChild(txt(p[0], p[1] - 9, p[2], { anchor: i === 0 && pts.length > 1 ? 'start' : last && pts.length > 1 ? 'end' : 'middle', size: 11, weight: 800, fill: C.ink }));
      });
      var e = pts[pts.length - 1];
      ends.push({ y: e[1], name: se.name, v: e[2], color: color });
    });
    if (multi) {
      // 右端直接標名字與數值；太擠就上下推開
      ends.sort(function (a, b) { return a.y - b.y; });
      for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
      ends.forEach(function (e) {
        svg.appendChild(s('rect', { x: W - padR + 8, y: e.y - 4, width: 8, height: 8, rx: 2, fill: e.color }));
        svg.appendChild(txt(W - padR + 19, e.y + 4, String(e.name).slice(0, 3) + ' ' + e.v, { size: 10, weight: 700, fill: C.ink }));
      });
    }
    var cross = s('line', { x1: 0, y1: padT, x2: 0, y2: padT + ph, stroke: C.coal, 'stroke-width': 1, opacity: 0 });
    svg.appendChild(cross);
    var picker = null;
    function pick(ev) {
      var box = svg.getBoundingClientRect();
      if (!box.width) return;
      var x = ((ev.clientX - box.left) / box.width) * W;
      var i = n <= 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((x - padL) / pw) * (n - 1))));
      cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('opacity', 0.35);
      if (picker) picker(i);
    }
    svg.addEventListener('pointermove', pick);
    svg.addEventListener('pointerdown', pick);
    svg.addEventListener('pointerleave', function () { cross.setAttribute('opacity', 0); if (picker) picker(-1); });
    return { el: svg, onPick: function (fn) { picker = fn; } };
  };

  /* 熱度圖色階：單一藍色由淺到深（比例 0 → 100% 以上），回傳 [底色, 字色] */
  var RAMP = [['#e4e8f0', '#48526a'], ['#cfd8ff', '#1b2233'], ['#a9b8ff', '#1b2233'], ['#7b90ff', '#10173a'], ['#4a66f5', '#ffffff'], ['#2a41c9', '#ffffff']];
  Ch.heatColor = function (ratio) {
    if (ratio === null || ratio === undefined) return ['#eef1f6', '#5c677d'];
    var i = ratio <= 0 ? 0 : ratio < 0.25 ? 1 : ratio < 0.5 ? 2 : ratio < 0.75 ? 3 : ratio < 1 ? 4 : 5;
    return RAMP[i];
  };
  Ch.RAMP = RAMP;
})();
