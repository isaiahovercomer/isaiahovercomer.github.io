/* 召會生活週報表 — 我的單位、資料匯入、管理後台（登入後才用得到；用到才載入）
   路徑：#/manage（單位列表）、#/manage/<代號>（單位管理）、#/admin（管理後台） */
(function () {
  'use strict';
  var RP = window.RP, h = RP.h, S = RP.state, icon = RP.icon;
  var L = function (zh, en) { return RP.lang === 'en' && en ? en : zh; };
  var root = null, hashNow = '';
  var EVENT = { view: ['瀏覽報表', 'Viewed'], shot: ['截圖', 'Image'], cast: ['投影', 'Presented'], copy: ['複製文字', 'Copied text'], share: ['分享', 'Shared'], detail: ['看指標明細', 'Opened details'], install: ['加到主畫面', 'Installed'],
    unit_create: ['建立單位', 'Created unit'], unit_update: ['改單位設定', 'Updated unit'], week_save: ['儲存一週資料', 'Saved a week'], week_delete: ['刪除一週資料', 'Deleted a week'], sheet_sync: ['試算表同步', 'Sheet sync'], parse: ['轉換檔案', 'Converted a file'], admin_keys: ['改 AI 金鑰設定', 'Changed AI keys'] };
  var KIND = { image: ['圖片', 'Image'], pdf: ['PDF', 'PDF'], text: ['文字', 'Text'] };

  function time(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var p = function (n) { return String(n).padStart(2, '0'); };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function who(r) { return r.display_name || r.email || (r.user_id ? String(r.user_id).slice(0, 8) : L('未登入訪客', 'Guest')); }
  function msg(kind, text) { return h('p', { class: 'msg ' + kind, role: kind === 'err' ? 'alert' : 'status', text: text }); }
  function busyBtn(btn, on) { btn.disabled = on; if (on) { btn._t = btn.textContent; btn.textContent = L('處理中…', 'Working…'); } else if (btn._t) btn.textContent = btn._t; }
  function errText(r) {
    var d = r.data || {};
    var map = { login_required: L('請先登入', 'Please sign in'), forbidden: L('這個帳號沒有權限', 'No permission'), slug_taken: L('這個網址代號已經有人用了', 'That short name is taken'), invalid_slug: L('網址代號只能用小寫英文、數字和 -，2–31 個字', 'Use 2–31 lowercase letters, digits or -'),
      name_required: L('請填單位名稱（至少 2 個字）', 'Enter a unit name'), invalid_period: L('日期不對：結束日要在開始日之後，且不超過兩週', 'Check the dates'), empty_values: L('還沒有填任何數字', 'No numbers entered'), invalid_sheet_url: L('請貼 docs.google.com 的試算表連結', 'Paste a docs.google.com spreadsheet link'),
      no_api_key: L('管理後台還沒有設定 AI 金鑰，圖片和 PDF 暫時無法辨識；可以先用「貼上文字」或「手動填寫」。', 'No AI key is set yet. Use paste or manual entry for now.'), file_too_large: L('檔案太大（PDF、Word 上限約 6 MB）', 'File too large (about 6 MB for PDF or Word)'), storage_unavailable: L('資料庫暫時連不上', 'Storage unavailable') };
    return d.message || map[d.error] || (r.status === 0 ? L('連線失敗，請檢查網路', 'Network error') : L('操作失敗', 'Failed') + (d.error ? '（' + d.error + '）' : ''));
  }

  function page(title, backHash) {
    RP.clear(root);
    var main = h('main', { id: 'sheet', class: 'enter' });
    main.appendChild(h('header', { class: 'top' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': L('返回', 'Back'), onclick: function () { if (backHash === null) { window.history.replaceState(null, '', window.location.pathname + window.location.search); window.dispatchEvent(new HashChangeEvent('hashchange')); } else window.location.hash = backHash; } }, icon('left')),
      h('div', { class: 'brand' }, h('div', { class: 'brand-t' }, h('small', { text: RP.t('app') }), h('h1', { text: title })))));
    root.appendChild(main);
    return main;
  }
  function needLogin(main) {
    main.appendChild(h('section', { class: 'tile col' },
      h('p', { style: 'font-weight:700', text: L('建立單位、匯入資料都需要先登入。可以用 LINE 或 Google 登入，兩個帳號也能互相綁定。', 'Sign in with LINE or Google to create a unit or import data. The two accounts can be linked.') }),
      h('button', { class: 'btn primary', type: 'button', text: L('登入／帳號綁定', 'Sign in / link accounts'), onclick: function () { if (window.ChlifeAuth) window.ChlifeAuth.openAccountModal(); } })));
  }

  /* ================= 單位列表與建立 ================= */
  function viewHome() {
    var main = page(L('我的單位', 'My units'), null);
    if (!S.me.authenticated) return needLogin(main);
    var listBox = h('section', { class: 'tile col' }, h('div', { class: 'tile-h', style: 'margin:0' }, h('h2', { text: L('我能管理的單位', 'Units I manage') })), h('p', { class: 'note', style: 'margin:0', text: RP.t('loading') }));
    main.appendChild(listBox);
    RP.api('/api/report/units').then(function (r) {
      listBox.lastChild.remove();
      var mine = ((r.data && r.data.units) || []).filter(function (u) { return u.canEdit; });
      if (!mine.length) listBox.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('還沒有單位。在下面建立一個，就可以把現在在看的報表圖片傳上來。', 'No units yet. Create one below, then upload the report you already use.') }));
      var list = h('div', { class: 'list' });
      mine.forEach(function (u) {
        list.appendChild(h('div', { class: 'item' },
          h('div', { class: 'gr' }, h('b', { text: u.name }), h('small', { text: '/report/?u=' + u.slug + '・' + u.weeks + L(' 週', ' weeks') })),
          h('span', { class: 'badge ' + (u.isPublic ? 'on' : 'off'), text: u.isPublic ? L('公開', 'Public') : L('未公開', 'Private') }),
          h('a', { class: 'btn sm primary', href: '#/manage/' + u.slug, text: L('管理', 'Manage') })));
      });
      listBox.appendChild(list);
      if (r.data && r.data.me && r.data.me.isAdmin) listBox.appendChild(h('a', { class: 'btn sm', href: '#/admin', text: RP.t('admin') }));
    });

    var name = h('input', { class: 'in', type: 'text', maxlength: 40, placeholder: L('例如：台中市召會東一照顧區', 'e.g. East 1 care area'), autocomplete: 'off' });
    var slug = h('input', { class: 'in', type: 'text', maxlength: 31, placeholder: L('可不填，例如 east1', 'optional, e.g. east1'), autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
    var rows = h('textarea', { class: 'in', placeholder: L('可不填。每行一個，用 / 分層，例如：\n二十會所/二十大區/沙鹿\n二十會所/二十大區/龍井', 'Optional. One per line, use / for levels') });
    var pub = h('input', { type: 'checkbox', checked: true });
    var out = h('div', {});
    var btn = h('button', { class: 'btn primary wide', type: 'button', text: L('建立單位', 'Create unit') });
    btn.addEventListener('click', function () {
      busyBtn(btn, true); RP.clear(out);
      RP.api('/api/report/units', { body: { name: name.value, slug: slug.value.trim().toLowerCase(), rowsText: rows.value, isPublic: pub.checked, template: 'standard' } }).then(function (r) {
        busyBtn(btn, false);
        if (!r.ok) return out.appendChild(msg('err', errText(r)));
        window.location.hash = '#/manage/' + r.data.slug;
      });
    });
    main.appendChild(h('section', { class: 'tile col' },
      h('div', { class: 'tile-h', style: 'margin:0' }, h('h2', { text: L('建立新單位', 'Create a unit') })),
      h('label', { class: 'field' }, h('span', { text: L('單位名稱', 'Unit name') }), name),
      h('label', { class: 'field' }, h('span', { text: L('網址代號', 'Short name for the link') }), slug, h('small', { text: L('報表網址會是 chlife-stat.pages.dev/report/?u=代號。不填就自動產生。', 'The report link will be chlife-stat.pages.dev/report/?u=name.') })),
      h('label', { class: 'field' }, h('span', { text: L('小區名單', 'Districts') }), rows, h('small', { text: L('也可以先不填：之後上傳報表圖片時，系統會自動認出各區和欄位。', 'You can skip this. Uploading a report image later detects them.') })),
      h('label', { class: 'check' }, pub, h('span', { text: L('公開：有網址的人都能看（不用登入）', 'Public: anyone with the link can view') })),
      btn, out));
  }

  /* ================= 讀檔工具 ================= */
  function readDataUrl(file) {
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result)); }; fr.onerror = rej; fr.readAsDataURL(file); });
  }
  // 圖片：小檔原樣送出（保留清晰度）；超過約 1 MB 就等比例縮到長邊 2400px 轉 JPEG，上傳快、後端也省運算
  function imagePayload(file) {
    if (file.size < 1000000 && /^image\/(png|jpeg|webp)$/.test(file.type)) return readDataUrl(file).then(function (u) { return { mime: file.type, data: u.split(',')[1] }; });
    return readDataUrl(file).then(function (u) {
      return new Promise(function (res, rej) {
        var img = new Image();
        img.onload = function () {
          var k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          res({ mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.88).split(',')[1] });
        };
        img.onerror = rej; img.src = u;
      });
    });
  }
  // Word（.docx）：在手機上直接解開壓縮檔，取出表格文字（Tab 分隔），不必上傳整份檔案
  function docxText(file) {
    return file.arrayBuffer().then(function (ab) {
      var b = new Uint8Array(ab), dv = new DataView(ab), eocd = -1;
      for (var i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
      if (eocd < 0) throw new Error('zip');
      var n = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), hit = null, td = new TextDecoder();
      for (var k = 0; k < n && p + 46 <= b.length; k++) {
        var nameLen = dv.getUint16(p + 28, true), extra = dv.getUint16(p + 30, true), cm = dv.getUint16(p + 32, true);
        if (td.decode(b.subarray(p + 46, p + 46 + nameLen)) === 'word/document.xml') hit = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), at: dv.getUint32(p + 42, true) };
        p += 46 + nameLen + extra + cm;
      }
      if (!hit) throw new Error('docx');
      var start = hit.at + 30 + dv.getUint16(hit.at + 26, true) + dv.getUint16(hit.at + 28, true), raw = b.subarray(start, start + hit.size);
      if (hit.method === 0) return td.decode(raw);
      if (typeof DecompressionStream === 'undefined') throw new Error('inflate');
      return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }).then(function (xml) {
      var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', doc = new DOMParser().parseFromString(xml, 'application/xml');
      var body = doc.getElementsByTagNameNS(W, 'body')[0], lines = [];
      var textOf = function (node) { return Array.prototype.map.call(node.getElementsByTagNameNS(W, 't'), function (x) { return x.textContent; }).join('').trim(); };
      Array.prototype.forEach.call(body ? body.children : [], function (node) {
        if (node.localName === 'p') { var tx = textOf(node); if (tx) lines.push(tx); return; }
        if (node.localName !== 'tbl') return;
        Array.prototype.forEach.call(node.getElementsByTagNameNS(W, 'tr'), function (tr) {
          var cells = [];
          Array.prototype.forEach.call(tr.children, function (tc) {
            if (tc.localName !== 'tc') return;
            cells.push(textOf(tc));
            var span = tc.getElementsByTagNameNS(W, 'gridSpan')[0], nspan = span ? Number(span.getAttributeNS(W, 'val') || span.getAttribute('w:val')) : 1;
            for (var j = 1; j < nspan; j++) cells.push('');
          });
          lines.push(cells.join('\t'));
        });
      });
      return lines.join('\n');
    });
  }
  function parseFile(file, slug) {
    var name = file.name || '', lower = name.toLowerCase(), send = function (body) { body.slug = slug; body.name = name; return RP.api('/api/report/parse', { body: body }); };
    if (file.size > (/^image\//.test(file.type) ? 25000000 : 6000000)) return Promise.resolve({ ok: false, status: 413, data: { error: 'file_too_large' } });
    if (/\.docx$/.test(lower)) return docxText(file).then(function (tx) { return send({ kind: 'text', text: tx }); }).catch(function () { return { ok: false, status: 0, data: { message: L('這台裝置讀不了這份 Word 檔，請改存成 PDF 或直接截圖上傳。', 'Could not read this Word file here. Save it as PDF or upload a screenshot.') } }; });
    if (/\.doc$/.test(lower)) return Promise.resolve({ ok: false, status: 0, data: { message: L('舊版 .doc 讀不了，請另存成 .docx 或 PDF。', 'Old .doc files are not supported. Save as .docx or PDF.') } });
    if (file.type === 'application/pdf' || /\.pdf$/.test(lower)) return readDataUrl(file).then(function (u) { return send({ kind: 'pdf', mime: 'application/pdf', data: u.split(',')[1] }); });
    if (/^image\//.test(file.type)) return imagePayload(file).then(function (p) { return send({ kind: 'image', mime: p.mime, data: p.data }); });
    return file.text().then(function (tx) { return send({ kind: 'text', text: tx }); });
  }
  function mergeImp(a, b) {
    if (!a) return b;
    b.rows.forEach(function (r) { if (!a.values[r.id]) { a.rows.push(r); a.values[r.id] = {}; } Object.assign(a.values[r.id], b.values[r.id]); if (b.prev[r.id]) a.prev[r.id] = Object.assign(a.prev[r.id] || {}, b.prev[r.id]); });
    b.metrics.forEach(function (m) { var hit = a.metrics.filter(function (x) { return x.key === m.key; })[0]; if (!hit) a.metrics.push(m); else m.subs.forEach(function (s) { if (hit.subs.indexOf(s) < 0) hit.subs.push(s); }); });
    a.checks = a.checks.concat(b.checks);
    if (!a.period) { a.period = b.period; a.periodText = b.periodText; }
    if (!a.title) a.title = b.title;
    if (b.hierarchy.length > a.hierarchy.length) a.hierarchy = b.hierarchy;
    return a;
  }
  function keysOf(metrics, values) {
    var keys = [];
    metrics.forEach(function (m) { if (m.kind !== 'goal') keys.push(m.key); (m.subs || []).forEach(function (s) { keys.push(m.key + '/' + s); }); });
    Object.keys(values || {}).forEach(function (id) { Object.keys(values[id]).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
    return keys;
  }
  function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

  /* ================= 確認數字（可編輯的格子）→ 儲存 ================= */
  function reviewGrid(box, slug, imp, opts) {
    RP.clear(box);
    var keys = keysOf(imp.metrics, imp.values), rows = imp.rows.slice(), inputs = {};
    var start = h('input', { class: 'in', type: 'date', value: imp.period ? imp.period.start : '' });
    var end = h('input', { class: 'in', type: 'date', value: imp.period ? imp.period.end : '' });
    start.addEventListener('change', function () { if (start.value && (!end.value || end.value < start.value)) end.value = addDays(start.value, 6); });
    var out = h('div', {});
    box.appendChild(h('div', { class: 'tile-h', style: 'margin:0' }, h('h2', { text: L('確認數字後儲存', 'Check the numbers, then save') }), h('span', { class: 'tag', text: rows.length + L(' 列', ' rows') + '・' + keys.length + L(' 欄', ' cols') })));
    if (imp.title) box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('讀到的標題：', 'Title found: ') + imp.title + (imp.periodText ? '｜' + imp.periodText : '') }));
    if (!imp.period) box.appendChild(msg('warn', L('讀不出這份報表的日期，請自己選這一週的開始日和結束日。', 'The dates could not be read. Pick the week below.')));
    box.appendChild(h('div', { class: 'row' }, h('label', { class: 'field', style: 'flex:1;min-width:140px' }, h('span', { text: L('這一週開始日', 'Week starts') }), start), h('label', { class: 'field', style: 'flex:1;min-width:140px' }, h('span', { text: L('結束日', 'Week ends') }), end)));
    if (imp.checks && imp.checks.length) {
      box.appendChild(msg('warn', L('有 ' + imp.checks.length + ' 處「小計」和各列加起來對不上，可能是辨識錯字，請對照原表檢查：', imp.checks.length + ' subtotals do not match the rows. Please compare with the original: ') +
        imp.checks.slice(0, 6).map(function (c) { return c.where + ' ' + c.key.replace('/', '·') + '（' + L('原表 ', 'sheet ') + c.expected + L('，加總 ', ', sum ') + c.got + '）'; }).join('；')));
    }
    if (!rows.length) box.appendChild(msg('info', L('這個單位還沒有任何區的名單。請用格子下面的「新增一列」一個一個加入（可用 / 分層），或改用上傳報表圖片，系統會自動認出各區。', 'This unit has no districts yet. Add them one by one below (use / for levels), or upload a report image instead.')));
    var thead = h('tr', {}, h('th', { text: (imp.hierarchy && imp.hierarchy[imp.hierarchy.length - 1]) || '' }));
    keys.forEach(function (k) { var p = k.split('/'); thead.appendChild(h('th', { title: k }, RP.name(p[0]), p[1] ? h('br') : null, p[1] ? RP.name(p[1]) : null)); });
    var tbody = h('tbody');
    function addRow(r) {
      var tr = h('tr', {}, h('th', { scope: 'row', title: r.id, text: r.path[r.path.length - 1] }));
      inputs[r.id] = {};
      keys.forEach(function (k) {
        var v = imp.values[r.id] && imp.values[r.id][k];
        var inp = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': r.path[r.path.length - 1] + ' ' + k, value: v === undefined || v === null ? '' : String(v) });
        inp.addEventListener('input', function () { inp.classList.toggle('bad', inp.value.trim() !== '' && !/^\d+(\.\d+)?$/.test(inp.value.trim())); });
        inputs[r.id][k] = inp;
        tr.appendChild(h('td', {}, inp));
      });
      tbody.appendChild(tr);
    }
    rows.forEach(addRow);
    box.appendChild(h('div', { class: 'grid-ed' }, h('table', {}, h('thead', {}, thead), tbody)));
    var newRow = h('input', { class: 'in', type: 'text', placeholder: L('新增一列，例如：二十會所/二十大區/沙鹿', 'Add a row, e.g. Hall 20/District 20/Shalu'), style: 'flex:1;min-width:180px' });
    box.appendChild(h('div', { class: 'row' }, newRow, h('button', { class: 'btn sm', type: 'button', text: L('加入', 'Add'), onclick: function () {
      var path = newRow.value.split(/[\/／]/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (!path.length || inputs[path.join('/')]) return;
      var r = { id: path.join('/'), path: path }; rows.push(r); addRow(r); newRow.value = '';
    } })));
    var hasPrev = imp.prev && Object.keys(imp.prev).length > 0;
    var fill = h('input', { type: 'checkbox', checked: true });
    if (hasPrev) box.appendChild(h('label', { class: 'check' }, fill, h('span', { text: L('順便用「上週」欄補上一週（已經有的數字不會被蓋掉）', 'Also fill the previous week from the "last week" column (existing numbers are kept)') })));
    var save = h('button', { class: 'btn primary wide', type: 'button', text: L('儲存到報表', 'Save to the report') });
    save.addEventListener('click', function () {
      RP.clear(out);
      var values = {}, badCell = false;
      rows.forEach(function (r) {
        var v = {};
        keys.forEach(function (k) { var tx = inputs[r.id][k].value.trim(); if (tx === '') return; if (!/^\d+(\.\d+)?$/.test(tx)) { badCell = true; return; } v[k] = Number(tx); });
        if (Object.keys(v).length) values[r.id] = v;
      });
      if (badCell) return out.appendChild(msg('err', L('紅色的格子不是數字，請修正後再存。', 'Fix the cells marked in red first.')));
      busyBtn(save, true);
      RP.api('/api/report/units/' + slug + '/weeks', { body: { start: start.value, end: end.value, asOf: imp.period && imp.period.start === start.value ? imp.period.asOf : null, values: values, prev: hasPrev && fill.checked ? imp.prev : {}, metrics: imp.metrics, hierarchy: imp.hierarchy, source: opts.source || 'manual' } }).then(function (r) {
        busyBtn(save, false);
        if (!r.ok) return out.appendChild(msg('err', errText(r)));
        RP.toast(L('已儲存 ' + RP.md(start.value) + '–' + RP.md(end.value), 'Saved'));
        if (opts.done) opts.done();
      });
    });
    box.appendChild(save);
    if (opts.cancel) box.appendChild(h('button', { class: 'btn wide', type: 'button', text: L('取消', 'Cancel'), onclick: opts.cancel }));
    box.appendChild(out);
  }

  /* ================= 單位管理 ================= */
  function viewUnit(slug) {
    var main = page(L('單位管理', 'Manage unit'), '#/manage');
    if (!S.me.authenticated) return needLogin(main);
    var holder = h('div', { class: 'col', style: 'gap:18px' }, h('p', { class: 'note', text: RP.t('loading') }));
    main.appendChild(holder);
    var tab = 'import';
    function load() {
      RP.api('/api/report/units/' + slug + '/manage').then(function (r) {
        RP.clear(holder);
        if (!r.ok) return holder.appendChild(msg('err', errText(r)));
        draw(r.data);
      });
    }
    function draw(d) {
      RP.clear(holder);
      var url = window.location.origin + '/report/?u=' + slug;
      holder.appendChild(h('section', { class: 'tile col' },
        h('div', { class: 'item', style: 'box-shadow:none;border:0;padding:0;background:none' }, h('div', { class: 'gr' }, h('b', { style: 'font-size:18px', text: d.unit.name }), h('small', { text: url.replace(/^https?:\/\//, '') })), h('span', { class: 'badge ' + (d.unit.isPublic ? 'on' : 'off'), text: d.unit.isPublic ? L('公開', 'Public') : L('未公開', 'Private') })),
        h('div', { class: 'row' },
          h('button', { class: 'btn sm primary', type: 'button', text: L('看報表', 'Open report'), onclick: function () { RP.state.slug = slug; RP.store('rp_unit', slug); window.history.replaceState(null, '', '/report/?u=' + slug); window.dispatchEvent(new HashChangeEvent('hashchange')); } }),
          h('button', { class: 'btn sm export-action', type: 'button', text: L('複製公開網址', 'Copy link'), onclick: function () { RP.writeClip(url).then(function (ok) { RP.toast(ok ? RP.t('linkCopied') : url); }); } }))));
      var tabs = h('div', { class: 'tabs', role: 'tablist' });
      [['import', L('匯入資料', 'Import')], ['auto', L('自動帶入', 'Auto update')], ['weeks', L('已存的週', 'Saved weeks') + ' ' + d.weeks.length], ['set', L('設定', 'Settings')]].forEach(function (o) {
        tabs.appendChild(h('button', { class: 'chip', type: 'button', role: 'tab', 'aria-selected': String(tab === o[0]), 'aria-pressed': String(tab === o[0]), text: o[1], onclick: function () { tab = o[0]; draw(d); } }));
      });
      holder.appendChild(tabs);
      var box = h('section', { class: 'tile col' });
      holder.appendChild(box);
      ({ import: tabImport, auto: tabAuto, weeks: tabWeeks, set: tabSet })[tab](box, d);
    }

    function tabImport(box, d) {
      var out = h('div', {});
      var done = function () { tab = 'weeks'; load(); };
      var back = function () { draw(d); };
      var file = h('input', { type: 'file', multiple: true, accept: 'image/*,application/pdf,.pdf,.docx,.txt,.csv,.tsv', class: 'sr-only', id: 'rp-file', 'aria-label': L('上傳報表圖片／PDF／Word', 'Upload image / PDF / Word') });
      var pick = h('label', { class: 'btn import-action wide', for: 'rp-file', text: L('上傳報表圖片／PDF／Word', 'Upload image / PDF / Word') });
      file.addEventListener('change', function () {
        var files = Array.prototype.slice.call(file.files || []).slice(0, 6);
        if (!files.length) return;
        RP.clear(out);
        out.appendChild(h('p', { class: 'msg info' }, h('span', { class: 'spin dark', style: 'display:inline-block;vertical-align:-4px;margin-right:8px' }), L('正在讀取 ' + files.length + ' 個檔案，圖片辨識約需 10–40 秒…', 'Reading ' + files.length + ' file(s). Images take 10–40 seconds…')));
        var merged = null, fails = [], kind = 'image';
        files.reduce(function (p, f) {
          return p.then(function () { return parseFile(f, slug); }).then(function (r) {
            if (r.ok && r.data && r.data.import) { merged = mergeImp(merged, r.data.import); kind = /\.docx$/i.test(f.name) ? 'docx' : /pdf/i.test(f.type) ? 'pdf' : /^image/.test(f.type) ? 'image' : 'text'; }
            else fails.push((f.name || L('檔案', 'file')) + '：' + errText(r));
          });
        }, Promise.resolve()).then(function () {
          file.value = '';
          RP.clear(out);
          if (fails.length) out.appendChild(msg('err', fails.join('\n')));
          if (merged) reviewGrid(box, slug, merged, { source: kind, done: done, cancel: back });
        });
      });
      var ta = h('textarea', { class: 'in', placeholder: L('從 Google 試算表或 Excel 把整張報表（含表頭兩列）複製後貼在這裏', 'Copy the whole report from Sheets or Excel (including both header rows) and paste it here') });
      var pasteBtn = h('button', { class: 'btn wide', type: 'button', text: L('解析貼上的文字', 'Read the pasted text') });
      pasteBtn.addEventListener('click', function () {
        RP.clear(out); busyBtn(pasteBtn, true);
        RP.api('/api/report/parse', { body: { kind: 'text', text: ta.value, slug: slug, name: L('貼上文字', 'pasted text') } }).then(function (r) {
          busyBtn(pasteBtn, false);
          if (!r.ok) return out.appendChild(msg('err', r.data && r.data.error === 'empty_text' ? L('請先貼上內容', 'Paste something first') : errText(r)));
          reviewGrid(box, slug, r.data.import, { source: 'text', done: done, cancel: back });
        });
      });
      var manual = h('button', { class: 'btn wide', type: 'button', text: L('手動填寫一週', 'Enter a week by hand') });
      manual.addEventListener('click', function () {
        reviewGrid(box, slug, blankImport(d), { source: 'manual', done: done, cancel: back });
      });
      box.appendChild(h('div', { class: 'tile-h', style: 'margin:0' }, h('h2', { text: L('匯入這一週的資料', 'Import this week') })));
      box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('三種方式擇一。兩個會所各一張圖可以一次選兩張，會合成同一週。上傳後會先讓你核對數字，按儲存才會寫進報表。', 'Pick one of three ways. You can select several images at once; they are merged into one week. You check the numbers before anything is saved.') }));
      box.appendChild(file); box.appendChild(pick);
      box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('圖片與 PDF 用管理後台設定的 AI 辨識；Word（.docx）和貼上的試算表文字直接解析，不耗 AI 額度。', 'Images and PDFs use the AI key set in the admin console. Word (.docx) and pasted spreadsheet text are parsed directly at no AI cost.') }));
      box.appendChild(ta); box.appendChild(pasteBtn); box.appendChild(manual); box.appendChild(out);
    }
    function blankImport(d, week) {
      var latest = d.weeks[d.weeks.length - 1], values = {};
      if (week) values = JSON.parse(JSON.stringify(week.values));
      else if (latest) d.rows.forEach(function (r) { // 基數、目標這類不常變的欄先帶上一週的值
        var src = latest.values[r.id] || {}, v = {};
        Object.keys(src).forEach(function (k) { if (/\/(基數|目標)$/.test(k)) v[k] = src[k]; });
        values[r.id] = v;
      });
      var period = week ? { start: week.start, end: week.end, asOf: week.asOf } : latest ? { start: addDays(latest.start, 7), end: addDays(latest.end, 7), asOf: null } : null;
      return { title: '', periodText: '', period: period, hierarchy: d.hierarchy, rows: d.rows.slice(), metrics: d.metrics, values: values, prev: {}, checks: [] };
    }

    function tabAuto(box, d) {
      var out = h('div', {});
      var ta = h('textarea', { class: 'in', style: 'min-height:90px', placeholder: 'https://docs.google.com/spreadsheets/d/…/edit#gid=0' });
      ta.value = (d.source.sheets || []).join('\n');
      var btn = h('button', { class: 'btn primary wide', type: 'button', text: L('儲存連結並立即同步', 'Save links and sync now') });
      btn.addEventListener('click', function () {
        RP.clear(out); busyBtn(btn, true);
        var sheets = ta.value.split(/\s+/).filter(Boolean);
        RP.api('/api/report/units/' + slug, { body: { sheets: sheets } }).then(function (r) {
          if (!r.ok) { busyBtn(btn, false); return out.appendChild(msg('err', errText(r))); }
          if (!sheets.length) { busyBtn(btn, false); return out.appendChild(msg('ok', L('已清除連結，不再自動同步。', 'Links removed. Auto sync is off.'))); }
          return RP.api('/api/report/units/' + slug + '/sync', { body: {} }).then(function (r2) {
            busyBtn(btn, false);
            out.appendChild(msg(r2.ok ? 'ok' : 'err', (r2.data && r2.data.message) || errText(r2)));
          });
        });
      });
      box.appendChild(h('div', { class: 'tile-h', style: 'margin:0' }, h('h2', { text: L('方式一：貼試算表連結，每週自動更新', 'Option 1: spreadsheet link, updates itself') })));
      box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('把現在在看的 Google 試算表連結貼上（一行一個分頁，最多 6 個）。試算表的共用設定要是「知道連結的任何人」可檢視。之後只要有人打開報表，系統每 3 小時會自動重新讀一次，照表上的日期存成那一週，不用存任何密碼。', 'Paste the link to the Google Sheet you already use (one tab per line, up to 6). Sharing must be "anyone with the link can view". After that the report re-reads the sheet every 3 hours when someone opens it. No password is stored.') }));
      box.appendChild(ta); box.appendChild(btn);
      if (d.source.lastSyncAt) box.appendChild(msg(d.source.lastSyncStatus === 'error' ? 'warn' : 'info', L('上次同步 ', 'Last sync ') + time(d.source.lastSyncAt) + (d.source.lastSyncMessage ? '：' + d.source.lastSyncMessage : '')));
      box.appendChild(out);
      box.appendChild(h('div', { class: 'tile-h', style: 'margin:8px 0 0' }, h('h2', { text: L('方式二：點名系統帳號連線', 'Option 2: attendance-system account') }), h('span', { class: 'badge off', text: L('準備中', 'Coming soon') })));
      box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('輸入點名系統的帳號密碼後，每週自動登入抓最新數字。這個功能要先對照點名系統的報表頁面才能接上，接好之前這裏不會收任何密碼（先收了卻用不到，只會多一份風險）。上線時密碼會加密保存，管理後台也看不到明碼。', 'Enter the attendance-system account and the report fetches new numbers every week. This still has to be wired to that system\'s report page. Until then no password is collected here. When it opens, passwords are stored encrypted and are never shown in the admin console.') }));
      box.appendChild(h('input', { class: 'in', type: 'text', disabled: true, placeholder: L('帳號（準備中）', 'Account (coming soon)') }));
      box.appendChild(h('input', { class: 'in', type: 'password', disabled: true, placeholder: L('密碼（準備中）', 'Password (coming soon)'), autocomplete: 'off' }));
    }

    function tabWeeks(box, d) {
      box.appendChild(h('div', { class: 'tile-h', style: 'margin:0' }, h('h2', { text: L('已存的週', 'Saved weeks') })));
      if (!d.weeks.length) return box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('還沒有資料。', 'Nothing yet.') }));
      var SRC = { seed: L('內建', 'built-in'), manual: L('手動', 'manual'), image: L('圖片', 'image'), pdf: 'PDF', text: L('貼上文字', 'pasted'), docx: 'Word', sheet: L('試算表', 'sheet') };
      var list = h('div', { class: 'list' });
      d.weeks.slice().reverse().forEach(function (w) {
        var del = h('button', { class: 'btn sm danger', type: 'button', text: L('刪除', 'Delete') }), armed = false;
        del.addEventListener('click', function () {
          if (!armed) { armed = true; del.textContent = L('確定刪除？', 'Really delete?'); return; }
          del.disabled = true;
          RP.api('/api/report/units/' + slug + '/weeks/delete', { body: { start: w.start } }).then(function (r) { if (r.ok) { RP.toast(L('已刪除', 'Deleted')); load(); } else { del.disabled = false; RP.toast(errText(r)); } });
        });
        list.appendChild(h('div', { class: 'item' },
          h('div', { class: 'gr' }, h('b', { text: RP.md(w.start) + '–' + RP.md(w.end) + '（' + w.start.slice(0, 4) + '）' }), h('small', { text: Object.keys(w.values).length + L(' 列', ' rows') + '・' + (SRC[w.source] || w.source || '') + (w.derived ? L('・由上週欄回推', '・from last-week column') : '') })),
          h('button', { class: 'btn sm', type: 'button', text: L('修改', 'Edit'), onclick: function () { reviewGrid(box, slug, blankImport(d, w), { source: 'manual', done: load, cancel: function () { draw(d); } }); } }), del));
      });
      box.appendChild(list);
      box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('修改時把格子清空不會刪掉原本的數字；要歸零請填 0。', 'Clearing a cell keeps the old number. Type 0 to set it to zero.') }));
    }

    function tabSet(box, d) {
      var out = h('div', {});
      var name = h('input', { class: 'in', type: 'text', maxlength: 40, value: d.unit.name });
      var pub = h('input', { type: 'checkbox' });
      pub.checked = d.unit.isPublic;
      var btn = h('button', { class: 'btn primary wide', type: 'button', text: L('儲存設定', 'Save settings') });
      btn.addEventListener('click', function () {
        RP.clear(out); busyBtn(btn, true);
        RP.api('/api/report/units/' + slug, { body: { name: name.value, isPublic: pub.checked } }).then(function (r) {
          busyBtn(btn, false);
          if (!r.ok) return out.appendChild(msg('err', errText(r)));
          RP.toast(L('已儲存', 'Saved')); load();
        });
      });
      box.appendChild(h('div', { class: 'tile-h', style: 'margin:0' }, h('h2', { text: L('單位設定', 'Unit settings') })));
      box.appendChild(h('label', { class: 'field' }, h('span', { text: L('單位名稱', 'Unit name') }), name));
      box.appendChild(h('label', { class: 'check' }, pub, h('span', { text: L('公開：有網址的人都能看（不用登入）', 'Public: anyone with the link can view') })));
      box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('關掉公開後，只有你和管理員登入才看得到。', 'When private, only you and the admins can see it after signing in.') }));
      box.appendChild(btn); box.appendChild(out);
    }
    load();
  }

  /* ================= 管理後台 ================= */
  function logLine(e, onClick) {
    var label = EVENT[e.event_type] ? L(EVENT[e.event_type][0], EVENT[e.event_type][1]) : e.event_type;
    var detail = e.detail ? Object.keys(e.detail).map(function (k) { return k + '=' + (typeof e.detail[k] === 'object' ? JSON.stringify(e.detail[k]) : e.detail[k]); }).join('，') : '';
    return h(onClick ? 'button' : 'div', { class: 'ln', type: onClick ? 'button' : null, onclick: onClick || null }, h('time', { text: time(e.created_at) }),
      h('div', {}, h('b', { text: (e.display_name !== undefined ? who(e) + '・' : '') + label + (e.unit_slug ? '・' + e.unit_slug : '') }), detail ? h('span', { text: detail }) : null));
  }
  function importLine(i, showUser) {
    var kind = KIND[i.kind] ? L(KIND[i.kind][0], KIND[i.kind][1]) : i.kind;
    return h('button', { class: 'ln', type: 'button', onclick: function () { openImport(i.id); } }, h('time', { text: time(i.created_at) }),
      h('div', {}, h('b', { text: (showUser ? who(i) + '・' : '') + kind + (i.file_name ? '・' + i.file_name : '') }),
        h('span', { text: (i.status === 'ok' ? L('成功', 'OK') : L('失敗', 'Failed')) + (i.provider ? '・' + i.provider + ' ' + (i.model || '') : L('・直接解析', '・parsed directly')) + (i.unit_slug ? '・' + i.unit_slug : '') + (i.message ? '・' + i.message : '') })));
  }
  function openImport(id) {
    RP.overlay(L('轉換內容', 'Converted content'), function (box) {
      var hold = h('div', { class: 'col' }, h('p', { class: 'note', text: RP.t('loading') }));
      box.appendChild(hold);
      RP.api('/api/report/admin/import?id=' + encodeURIComponent(id)).then(function (r) {
        RP.clear(hold);
        if (!r.ok) return hold.appendChild(msg('err', errText(r)));
        var imp = r.data.import.result;
        if (!imp) return hold.appendChild(msg('warn', r.data.import.message || L('這次沒有轉出內容。', 'Nothing was produced.')));
        var keys = keysOf(imp.metrics, imp.values);
        hold.appendChild(h('p', { class: 'note', style: 'margin:0', text: (imp.title || '') + (imp.periodText ? '｜' + imp.periodText : '') + '｜' + imp.rows.length + L(' 列', ' rows') }));
        var thead = h('tr', {}, h('th', {}));
        keys.forEach(function (k) { thead.appendChild(h('th', { text: k.replace('/', '·') })); });
        var tb = h('tbody');
        imp.rows.forEach(function (row) {
          var tr = h('tr', {}, h('th', { scope: 'row', text: row.path[row.path.length - 1], title: row.id }));
          keys.forEach(function (k) { var v = imp.values[row.id][k]; tr.appendChild(h('td', { text: v === undefined ? '' : String(v) })); });
          tb.appendChild(tr);
        });
        hold.appendChild(h('div', { class: 'tw' }, h('table', { class: 'dt' }, h('thead', {}, thead), tb)));
      });
    });
  }
  function openTrail(p) {
    RP.overlay(who(p) + L(' 的使用軌跡', ' — activity'), function (box) {
      var hold = h('div', { class: 'col' }, h('p', { class: 'note', text: RP.t('loading') }));
      box.appendChild(hold);
      RP.api('/api/report/admin/trail?user=' + encodeURIComponent(p.user_id)).then(function (r) {
        RP.clear(hold);
        if (!r.ok) return hold.appendChild(msg('err', errText(r)));
        if (p.email) hold.appendChild(h('p', { class: 'note', style: 'margin:0', text: p.email }));
        if (r.data.units.length) hold.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('建立的單位：', 'Units: ') + r.data.units.map(function (u) { return u.name + '（' + u.slug + '）'; }).join('、') }));
        if (r.data.imports.length) { hold.appendChild(h('div', { class: 'ins-lab', text: L('上傳／轉換的內容（點開看數字）', 'Uploads (tap to see the numbers)') })); hold.appendChild(h('div', { class: 'log' }, r.data.imports.map(function (i) { return importLine(i, false); }))); }
        hold.appendChild(h('div', { class: 'ins-lab', text: L('操作紀錄', 'Actions') }));
        hold.appendChild(h('div', { class: 'log' }, r.data.events.length ? r.data.events.map(function (e) { return logLine(e); }) : h('p', { class: 'note', text: L('沒有紀錄', 'None') })));
      });
    });
  }

  function viewAdmin() {
    var main = page(RP.t('admin'), null);
    if (!S.me.authenticated) return needLogin(main);
    var holder = h('div', { class: 'col', style: 'gap:18px' }, h('p', { class: 'note', text: RP.t('loading') }));
    main.appendChild(holder);
    var tab = 'people';
    RP.api('/api/report/admin/overview').then(function (r) {
      if (!r.ok) { RP.clear(holder); return holder.appendChild(msg('err', r.status === 403 ? L('這個帳號不是管理員。', 'This account is not an admin.') : errText(r))); }
      draw(r.data);
    });
    function draw(d) {
      RP.clear(holder);
      var c = d.counts || {};
      holder.appendChild(h('div', { class: 'stats' }, [[L('單位', 'Units'), c.units], [L('已存週數', 'Weeks'), c.weeks], [L('7 天瀏覽', 'Views 7d'), c.views7d], [L('7 天操作', 'Actions 7d'), c.events7d], [L('7 天轉檔', 'Imports 7d'), c.imports7d]].map(function (x) { return h('div', { class: 'stat' }, h('span', { text: x[0] }), h('b', { text: String(x[1] || 0) })); })));
      var tabs = h('div', { class: 'tabs', role: 'tablist' });
      [['people', L('使用者軌跡', 'People')], ['keys', L('AI 金鑰', 'AI keys')], ['imports', L('轉換內容', 'Imports')], ['events', L('全部紀錄', 'All activity')], ['units', L('單位', 'Units')]].forEach(function (o) {
        tabs.appendChild(h('button', { class: 'chip', type: 'button', role: 'tab', 'aria-selected': String(tab === o[0]), 'aria-pressed': String(tab === o[0]), text: o[1], onclick: function () { tab = o[0]; draw(d); } }));
      });
      holder.appendChild(tabs);
      var box = h('section', { class: 'tile col' });
      holder.appendChild(box);
      if (tab === 'people') {
        box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('點一位使用者，看他建立的單位、上傳轉換的內容和每一步操作。', 'Tap a person to see their units, uploads and every action.') }));
        box.appendChild(h('div', { class: 'list' }, d.people.length ? d.people.map(function (p) {
          return h('button', { class: 'item', type: 'button', style: 'text-align:left;width:100%', onclick: function () { openTrail(p); } }, h('div', { class: 'gr' }, h('b', { text: who(p) }), h('small', { text: (p.email || '') + '・' + p.events + L(' 筆・最近 ', ' actions・last ') + time(p.last_at) })), icon('right', 18));
        }) : h('p', { class: 'note', text: L('還沒有登入使用者的紀錄。', 'No signed-in activity yet.') })));
        box.appendChild(h('button', { class: 'btn sm', type: 'button', text: L('帳號總管理（停用／恢復、雙綁定狀態）', 'Accounts (revoke / restore, linked status)'), onclick: function () { if (window.ChlifeAuth) window.ChlifeAuth.openAdminModal(); } }));
      } else if (tab === 'imports') {
        box.appendChild(h('div', { class: 'log' }, d.imports.length ? d.imports.map(function (i) { return importLine(i, true); }) : h('p', { class: 'note', text: L('還沒有人上傳或轉換檔案。', 'No imports yet.') })));
      } else if (tab === 'events') {
        box.appendChild(h('div', { class: 'log' }, d.events.length ? d.events.map(function (e) { return logLine(e, e.user_id ? function () { openTrail(e); } : null); }) : h('p', { class: 'note', text: L('還沒有紀錄。', 'Nothing yet.') })));
      } else if (tab === 'units') {
        box.appendChild(h('div', { class: 'list' }, d.units.map(function (u) {
          return h('div', { class: 'item' }, h('div', { class: 'gr' }, h('b', { text: u.name }), h('small', { text: u.slug + '・' + u.weeks + L(' 週・', ' weeks・') + (u.owner_name || u.owner_email || L('內建', 'built-in')) })),
            h('span', { class: 'badge ' + (Number(u.is_public) === 1 ? 'on' : 'off'), text: Number(u.is_public) === 1 ? L('公開', 'Public') : L('未公開', 'Private') }), h('a', { class: 'btn sm', href: '#/manage/' + u.slug, text: L('管理', 'Manage') }));
        })));
      } else drawKeys(box, d);
    }
    function drawKeys(box, d) {
      if (!d.isOwner) return box.appendChild(msg('warn', L('AI 金鑰只有站長本人可以查看和設定。', 'Only the site owner can view or set the AI keys.')));
      box.appendChild(h('p', { class: 'note', style: 'margin:0', text: L('使用者上傳圖片或 PDF 時，會依下面的順序用第一個有金鑰的供應商辨識（一位使用者每天上限 40 次）。金鑰加密後存在資料庫，存好之後連這個頁面也只顯示末 4 碼。', 'When someone uploads an image or PDF, the first provider below that has a key is used (40 per person per day). Keys are stored encrypted; after saving, only the last 4 characters are shown.') }));
      var hold = h('div', { class: 'col' }, h('p', { class: 'note', text: RP.t('loading') }));
      box.appendChild(hold);
      var paint = function (list) {
        RP.clear(hold);
        list.forEach(function (p) {
          var out = h('div', {});
          var key = h('input', { class: 'in', type: 'password', autocomplete: 'off', placeholder: p.hasKey ? L('已設定（末 4 碼 ' + p.last4 + '）；要更換再貼新的', 'Set (ends in ' + p.last4 + '). Paste a new one to replace') : L('貼上 API 金鑰', 'Paste the API key') });
          var listId = 'rp-models-' + p.provider, dl = h('datalist', { id: listId });
          var model = h('input', { class: 'in', type: 'text', list: listId, value: p.model || '', placeholder: L('模型名稱（可按「讀取模型清單」選）', 'Model name (use "List models")'), autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
          var post = function (path, body, btn, then) { RP.clear(out); busyBtn(btn, true); RP.api('/api/report/admin/' + path, { body: body }).then(function (r) { busyBtn(btn, false); then(r); }); };
          var save = h('button', { class: 'btn sm primary', type: 'button', text: L('儲存', 'Save') });
          save.addEventListener('click', function () { post('keys', { provider: p.provider, apiKey: key.value.trim() || undefined, model: model.value }, save, function (r) { if (!r.ok) return out.appendChild(msg('err', errText(r))); RP.toast(L('已儲存', 'Saved')); paint(r.data.providers); }); });
          var test = h('button', { class: 'btn sm', type: 'button', text: L('測試連線', 'Test') });
          test.addEventListener('click', function () { post('keys/test', { provider: p.provider }, test, function (r) { var dd = r.data || {}; out.appendChild(msg(dd.ok ? 'ok' : 'err', (dd.ok ? L('連線正常：', 'Works: ') : L('連線失敗：', 'Failed: ')) + (dd.message || '') + (dd.model ? '（' + dd.model + '）' : ''))); }); });
          var models = h('button', { class: 'btn sm', type: 'button', text: L('讀取模型清單', 'List models') });
          models.addEventListener('click', function () { post('keys/models', { provider: p.provider }, models, function (r) { var dd = r.data || {}; RP.clear(dl); (dd.models || []).forEach(function (mm) { dl.appendChild(h('option', { value: mm })); }); out.appendChild(msg(dd.ok ? 'ok' : 'err', dd.ok ? L('找到 ' + dd.models.length + ' 個模型，點上面的模型欄位就能選。', dd.models.length + ' models found. Tap the model field to choose.') : (dd.message || L('讀取失敗', 'Failed')))); }); });
          var clear = h('button', { class: 'btn sm danger', type: 'button', text: L('清除金鑰', 'Remove key') });
          clear.addEventListener('click', function () { post('keys', { provider: p.provider, clear: true }, clear, function (r) { if (r.ok) paint(r.data.providers); }); });
          hold.appendChild(h('div', { class: 'well col' },
            h('div', { class: 'row' }, h('b', { style: 'flex:1;font-size:15.5px', text: p.label }), h('span', { class: 'badge ' + (p.hasKey ? 'on' : ''), text: p.hasKey ? L('已設定 ••••', 'Set ••••') + p.last4 : L('未設定', 'Not set') }), p.pdf ? null : h('span', { class: 'badge', text: L('不支援 PDF', 'no PDF') })),
            key, model, dl, h('div', { class: 'row' }, save, p.hasKey ? test : null, p.hasKey ? models : null, p.hasKey ? clear : null), out));
        });
      };
      RP.api('/api/report/admin/keys').then(function (r) { if (!r.ok) { RP.clear(hold); return hold.appendChild(msg('err', errText(r))); } paint(r.data.providers); });
    }
  }

  RP.manage = {
    open: function (hash, app) {
      root = app; hashNow = hash;
      window.scrollTo(0, 0);
      var m = hash.match(/^#\/manage\/([a-z0-9][a-z0-9-]{1,30})$/);
      if (hash.indexOf('#/admin') === 0) viewAdmin(); else if (m) viewUnit(m[1]); else viewHome();
    },
    authChanged: function () { if (root && hashNow) RP.manage.open(hashNow, root); }
  };
})();
