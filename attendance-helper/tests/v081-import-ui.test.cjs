const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=(f)=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const page=read('assets/import-page.js');
test('import requires explicit analysis and returns to overview',()=>{assert.match(page,/開始分析/);assert.match(page,/AbortController/);assert.match(page,/go\('zone'\)/);});
test('review has no import entry and import highlights overview',()=>{const s=read('assets/app.js');assert.doesNotMatch(s,/data-import-entry':'review/);assert.match(s,/import:'zone'/);assert.equal((s.match(/data-import-entry/g)||[]).length,1);assert.ok(s.includes("{'data-import-entry':'zone'}"));});
test('report overview has a clear bilingual name and distinct action categories',()=>{const s=read('assets/app.js');assert.ok(s.includes('nav_overview:"報表總覽"'));assert.ok(s.includes('nav_overview:"Report overview"'));assert.ok(s.includes("btn('amber',L('做成分享圖'"));assert.ok(s.includes("btn('export-action',L('複製數字報表'"));assert.ok(s.includes("btn('import-action',L('上傳檔案轉報表'"));});

/* ---------- v0.9.0：各單位互動儀表板 ---------- */
test('v0.9.0 lazily loads the /report/ model, charts and scoped dashboard assets only on the import page',()=>{
  for(const s of ["'/report/assets/core.js?v='+REPORT_VER","'/report/assets/charts.js?v='+REPORT_VER","'assets/import-dashboard.css?v='+VERSION","'assets/import-core.js?v='+VERSION","'assets/vendor/xlsx.full.min.js?v='+VERSION"]) assert.ok(page.includes(s),s);
  assert.match(page,/var REPORT_VER='0\.1\.0'/);
  const html=read('index.html');assert.doesNotMatch(html,/import-|report\/assets|xlsx/);
  assert.match(read('assets/app.js'),/assets\/import-page\.js\?v='\+VERSION/);
});
test('person-by-person review and attendance writes are gone',()=>{
  for(const re of [/逐人核對/,/matchName/,/data-import-write/,/setAtt\(/,/setMembers\(/,/確認寫入/,/membersInScope/,/__new/]) assert.doesNotMatch(page,re);
  assert.doesNotMatch(read('assets/import-core.js'),/matchName|normalizeName|roster/);
});
test('dashboard has every /report/ section plus the interactive table and actions',()=>{
  for(const s of ["'weekbar'","class:'chips'","'tile focus span2'","RP.insights(","class:'kpis'","RP.chart.capsules(","RP.chart.ring(","RP.chart.line(","RP.chart.heatColor(","RP.chart.RAMP","RP.build(","RP.stat(","RP.steady(","RP.series(","RP.textReport(","t('trendSplit')","t('trendOne')","class:'dt'","aria-sort","'aria-expanded'","data-import-search","data-import-level","t('subtotal')","t('total')","整表核對","產生儀表板","編輯數字","已存週次"]) assert.ok(page.includes(s),s);
  assert.ok(page.includes("btn('amber',L('做成分享圖（PNG）'"));
  assert.ok(page.includes("btn('primary',L('下載 Excel'"));
  assert.ok(page.includes("btn('indigo',L('儲存本週報表'"));
  assert.ok(page.includes("btn('import-action',L('開始分析'"));
  assert.ok(page.includes("btn('import-action wide',L('上傳新檔案'"));
  assert.ok(page.includes("btn('import-action wide',L('產生儀表板'"));
  assert.ok(page.includes("btn('danger sm',L('刪除'"));
  assert.match(page,/toBlob\(/);assert.match(page,/download:'report-'/);assert.match(page,/core\.safeCell/);
  assert.match(page,/confirmDialog\(/);
});
test('parsed and user data never go through innerHTML',()=>{
  for(const f of ['assets/import-page.js','assets/import-core.js']){const s=read(f).replace(/\/\*[\s\S]*?\*\//g,'');assert.doesNotMatch(s,/innerHTML|outerHTML|insertAdjacentHTML|document\.write/,f);assert.doesNotMatch(s,/\bhtml:/,f);}
});
test('dashboard stylesheet is fully scoped to .rp-dash and never touches #app pages or /report/',()=>{
  const css=read('assets/import-dashboard.css').replace(/\/\*[\s\S]*?\*\//g,'');
  const selectors=[];css.replace(/(?:^|})\s*([^{}@]+)\{/g,(m,sel)=>{selectors.push(...sel.split(',').map(x=>x.trim()).filter(Boolean));return m;});
  const allowed=/^(\.rp-dash\b|\.rp-share\b|\[data-page="import"\]|body:has\(\[data-page="import"\]\) #app$|from$|to$|\d+%$)/;
  for(const s of selectors) assert.match(s,allowed,s);
  assert.ok(selectors.length>150);
  for(const s of ['.rp-dash .weekbar','.rp-dash .kpis','.rp-dash .heat .hc','.rp-dash table.dt','.rp-dash .grid-ed']) assert.ok(css.includes(s),s);
  assert.match(css,/\.rp-dash \.heat \.hc\{height:44px\}/);
  assert.match(css,/\.rp-dash \.chip,\.rp-dash \.chip\.sm,\.rp-dash \.seg button,\.rp-dash \.icon-btn\{min-height:44px\}/);
  assert.doesNotMatch(read('report/assets/report.css'),/rp-dash/);
});
// 禁用字與十字架符號以字碼組成，避免測試檔本身含有
const BAD_WORD=String.fromCharCode(0x501f,0x8457);
const CROSSES=new RegExp('['+[0x271d,0x271e,0x271f,0x2020,0x2021,0x2626,0x2719,0x271a,0x271b,0x271c].map(c=>String.fromCharCode(c)).join('')+']','u');
test('wording rules: 藉著 only, no cross symbols, bilingual labels',()=>{
  for(const f of ['assets/import-page.js','assets/import-core.js','assets/import-dashboard.css','functions/api/import/recognize.js','functions/api/import/snapshots.js','functions/api/_lib/dashboard-snapshots.js','CHANGELOG.md','help.html']){const s=read(f);assert.ok(!s.includes(BAD_WORD),f);assert.ok(!CROSSES.test(s),f);}
  const zh=(page.match(/L\('/g)||[]).length;assert.ok(zh>80);
});
test('uploaded data feeds RP.build from /report/ and produces scopes, stats and insights',()=>{
  const core=require('../assets/import-core.js');
  const ctx={window:{},navigator:{language:'zh-TW'},document:{documentElement:{}},console};ctx.window.localStorage={getItem(){return null;},setItem(){}};
  vm.runInNewContext(read('assets/units.js'),ctx);vm.runInNewContext(read('report/assets/core.js'),ctx);
  const RP=ctx.window.RP,units=ctx.window.CHLIFE_UNITS;
  const w1=core.parseTable([['小區','小排','主日','主日基數','禱告'],['國城','1','5','8','2'],['國城','2','3','6','1'],['自立','1','6','9','3']],{units});
  const w2=core.parseTable([['小區','小排','主日','主日基數','禱告'],['國城','1','9','8','2'],['國城','2','2','6','1'],['自立','1','6','9','0']],{units});
  const m=RP.build(core.buildPayload([{...w1,title:'上週',weekStart:'2026-12-14'},{...w2,title:'本週',weekStart:'2026-12-21'}]));
  assert.equal(m.unit.name,'本週');assert.equal(m.baseKey,'主日/基數');assert.equal(m.main,'主日');
  assert.equal(JSON.stringify(m.scopes[''].kids),JSON.stringify(['一會所','二會所']));
  assert.equal(JSON.stringify(m.scopes['一會所'].kids),JSON.stringify(['一會所/國城']));
  const s=RP.stat(m,1,m.scopes['一會所/國城'].rowIds,'主日');
  assert.equal(s.cur,11);assert.equal(s.prev,8);assert.equal(s.delta,3);assert.equal(s.base,14);
  const ins=RP.insights(m,1,'');assert.ok(ins.good.length+ins.watch.length>0);
  assert.match(RP.textReport(m,1,''),/【本週】/);
});
