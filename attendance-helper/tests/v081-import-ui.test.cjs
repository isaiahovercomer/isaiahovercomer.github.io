const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('import requires explicit analysis and returns to overview',()=>{const s=fs.readFileSync(__dirname+'/../assets/import-page.js','utf8');assert.match(s,/開始分析/);assert.match(s,/AbortController/);assert.match(s,/go\('zone'\)/);});
test('review has no import entry and import highlights overview',()=>{const s=fs.readFileSync(__dirname+'/../assets/app.js','utf8');assert.doesNotMatch(s,/data-import-entry':'review/);assert.match(s,/import:'zone'/);});
test('report overview has a clear bilingual name and distinct action categories',()=>{const s=fs.readFileSync(__dirname+'/../assets/app.js','utf8');assert.ok(s.includes('nav_overview:"報表總覽"'));assert.ok(s.includes('nav_overview:"Report overview"'));assert.ok(s.includes("btn('amber',L('做成分享圖'"));assert.ok(s.includes("btn('export-action',L('複製數字報表'"));assert.ok(s.includes("btn('import-action',L('上傳檔案轉報表'"));});
