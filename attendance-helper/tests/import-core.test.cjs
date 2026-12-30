const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const core=require('../assets/import-core.js');
const ctx={window:{}};vm.runInNewContext(fs.readFileSync(__dirname+'/../assets/units.js','utf8'),ctx);
const units=ctx.window.CHLIFE_UNITS;
test('attendance marks are explicit',()=>{
 for(const v of ['✓','V','v','○','Ｏ','1','是','出席','有']) assert.equal(core.attended(v),true,v);
 for(const v of ['','✗','X','0','否','缺席']) assert.equal(core.attended(v),false,v);
});
test('statistics tables keep every item column, detect base columns and skip totals',()=>{
 const r=core.parseTable([['會所','小區','主日','主日基數','禱告','福音','受浸','大學'],['一會所','復興1','30','40','10','2','1','4'],['','國城','20','25','8','0','0','3'],['一會所合計','','50','65','18','2','1','7'],['二會所','自立','15','20','5','1','0','2']],{units});
 assert.equal(r.kind,'statistics');
 assert.deepEqual(r.metrics.map(m=>m.key),['主日','禱告','福音','受浸','大學']);
 assert.deepEqual(r.metrics[0].subs,['基數']);
 assert.deepEqual(r.rows.map(x=>x.path),[['一會所','復興1'],['一會所','國城'],['二會所','自立']]);
 assert.equal(r.rows[1].values['主日/基數'],25);
 assert.equal(r.skipped.totals,1);
 assert.deepEqual(r.hierarchy,['會所','小區']);
});
test('two-row headers map 本週／基數／目標 sub columns',()=>{
 const r=core.parseTable([['小區','主日','','禱告',''],['','本週','基數','本週','目標'],['長春','12','20','4','6']],{units});
 assert.deepEqual(r.metrics,[{key:'主日',subs:['基數']},{key:'禱告',subs:['目標']}]);
 assert.deepEqual(r.rows[0],{path:['一會所','長春'],values:{'主日':12,'主日/基數':20,'禱告':4,'禱告/目標':6}});
});
test('name lists are totalled by unit and names are discarded',()=>{
 const r=core.parseTable([['說明'],['小區','小排','姓名','主日','禱告','晨興'],['復興1','1','王小明','✓','','1'],['','1','陳大華','v','✓',''],['國城','2','林美麗','','○','']],{units});
 assert.equal(r.kind,'people');assert.equal(r.people,3);
 assert.deepEqual(r.rows,[{path:['一會所','復興1','1排'],values:{'主日':2,'禱告':1,'晨興':1}},{path:['一會所','國城','2排'],values:{'主日':0,'禱告':1,'晨興':0}}]);
 assert.doesNotMatch(JSON.stringify(r),/王小明|陳大華|林美麗/);
 const flat=core.parseTable([['姓名','主日'],['甲乙','✓'],['丙丁','1']],{units,defaultUnit:'全部'});
 assert.deepEqual(flat.rows,[{path:['全部'],values:{'主日':2}}]);
});
test('units are matched to CHLIFE_UNITS halls; unknown units keep their names',()=>{
 assert.deepEqual(core.resolvePath(['復興1'],units),['一會所','復興1']);
 assert.deepEqual(core.resolvePath(['國城','1排'],units),['一會所','國城','1排']);
 assert.deepEqual(core.resolvePath(['台中市召會','二會所','自立'],units),['二會所','自立']);
 assert.deepEqual(core.resolvePath(['西區','A組'],units),['西區','A組']);
 const r=core.parseTable([['項目','主日','禱告'],['大學','3','2'],['青職','5','1']],{units});
 assert.deepEqual(r.rows.map(x=>x.path),[['大學'],['青職']]);
 assert.deepEqual(r.hierarchy,['項目']);
});
test('subtotal rows nested inside other rows are dropped so totals are not doubled',()=>{
 const r=core.parseTable([['小區','小排','主日'],['國城','','9'],['國城','1','4'],['國城','2','5']],{units});
 assert.deepEqual(r.rows.map(x=>x.path.join('/')),['一會所/國城/1排','一會所/國城/2排']);
 assert.equal(r.skipped.subtotals,1);
});
test('recognized statistics tables become the same structure',()=>{
 const r=core.fromRecognized({title:'週報',weekHint:'12/21',metrics:['主日','主日目標'],rows:[{unit:'國城',values:{'主日':5,'主日目標':8}},{unit:'1',parentUnit:'長春',level:'小排',values:{'主日':2}},{unit:'合計',values:{'主日':7}}]},{units});
 assert.deepEqual(r.metrics,[{key:'主日',subs:['目標']}]);
 assert.deepEqual(r.rows.map(x=>x.path),[['一會所','國城'],['一會所','長春','1排']]);
 assert.equal(r.title,'週報');
});
test('ISO weeks, week hints and draft validation',()=>{
 assert.deepEqual(core.weekInfo('2026-12-30'),{key:'2026-W53',start:'2026-12-28',end:'2027-01-03'});
 assert.deepEqual(core.weekInfo('2027-01-04'),{key:'2027-W01',start:'2027-01-04',end:'2027-01-10'});
 assert.equal(core.weekInfo('2026-02-30'),null);
 assert.equal(core.guessWeekStart('2026/12/23 週報'),'2026-12-21');
 assert.equal(core.guessWeekStart('12/23 週報',new Date(2026,11,1)),'2026-12-21');
 const ok={weekStart:'2026-12-21',metrics:[{key:'主日',subs:[]}],rows:[{path:['一會所','國城'],values:{'主日':3}}]};
 assert.deepEqual(core.validateDraft(ok),[]);
 assert.deepEqual(core.validateDraft({...ok,rows:[...ok.rows,{path:['一會所'],values:{}}]}),['nested_unit']);
 assert.deepEqual(core.validateDraft({...ok,rows:[{path:['國城'],values:{'主日':-1}}]}),['invalid_number']);
 assert.deepEqual(core.validateDraft({...ok,weekStart:'x'}),['invalid_week']);
 assert.ok(core.looksLikePersonName('王小明',units));
 for(const u of ['復興1','長春','一會所','大學','西區','A組','1排']) assert.equal(core.looksLikePersonName(u,units),false,u);
 assert.deepEqual(core.personLikeLabels({rows:[{path:['一會所','王小明']}]},units),['王小明']);
});
test('multi-week payload matches RP.build structure and the latest copy wins',()=>{
 const a={title:'舊',weekStart:'2026-12-14',metrics:[{key:'主日',subs:['基數']}],hierarchy:['會所','小區'],rows:[{path:['一會所','國城'],values:{'主日':4,'主日/基數':9}}]};
 const b={title:'新',weekStart:'2026-12-23',metrics:[{key:'主日',subs:[]},{key:'禱告',subs:[]}],hierarchy:['會所','小區'],rows:[{path:['一會所','國城'],values:{'主日':6,'禱告':2}},{path:['一會所','長春'],values:{'主日':3}}]};
 const p=core.buildPayload([a,b]);
 assert.deepEqual(p.unit,{name:'新',slug:'import'});
 assert.deepEqual(p.rows,[{id:'一會所/國城',path:['一會所','國城']},{id:'一會所/長春',path:['一會所','長春']}]);
 assert.deepEqual(p.metrics,[{key:'主日',kind:'metric',subs:['基數']},{key:'禱告',kind:'metric',subs:[]}]);
 assert.deepEqual(p.weeks.map(w=>[w.start,w.end]),[['2026-12-14','2026-12-20'],['2026-12-21','2026-12-27']]);
 assert.equal(p.weeks[1].values['一會所/國城']['主日'],6);
 const same=core.buildPayload([a,{...a,title:'改',rows:[{path:['一會所','國城'],values:{'主日':5}}]}]);
 assert.equal(same.weeks.length,1);assert.equal(same.weeks[0].values['一會所/國城']['主日'],5);
});
test('spreadsheet export neutralizes formulas',()=>{
 for(const v of ['=1+1','+A1','-2','@SUM(A1)']) assert.equal(core.safeCell(v),"'"+v);
 assert.equal(core.safeCell('國城'),'國城');assert.equal(core.safeCell(5),5);
});
