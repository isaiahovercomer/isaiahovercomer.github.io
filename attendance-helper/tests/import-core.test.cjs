const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('../assets/import-core.js');
const roster=[{id:'1',name:'Ａ 林'},{id:'2',name:'王明'},{id:'3',name:'王 明'},{id:'4',name:'陳恩典'}];
test('normalizes names and only maps unique exact matches',()=>{
 assert.equal(core.normalizeName(' ａ　林 '),'a林');
 assert.equal(core.matchName('a林',roster).matched.id,'1');
 assert.equal(core.matchName('王明',roster).matched,null);
 assert.equal(core.matchName('王明',roster).candidates.length,2);
 const fuzzy=core.matchName('陳恩',roster); assert.equal(fuzzy.matched,null); assert.equal(fuzzy.candidates[0].id,'4');
});
test('attendance marks are explicit',()=>{
 for(const v of ['✓','V','v','○','Ｏ','1','是','出席','有']) assert.equal(core.attended(v),true,v);
 for(const v of ['','✗','X','0','否','缺席']) assert.equal(core.attended(v),false,v);
});
test('parses person and aggregate tables and calculates report',()=>{
 const meetings=['主日','禱告','小排','晨興'];
 const p=core.parseTable([['說明'],['姓名','主日','禱告'],['甲','✓','X'],['乙','1','是']],meetings);
 assert.equal(p.kind,'people'); assert.equal(p.rows.length,2); assert.equal(p.rows[0].attendance['主日'],true);
 const s=core.summarize(p.rows.map((r,i)=>({...r,member:{group:i?'青職':'大學'}})),meetings,['大學','青職']);
 assert.equal(s.counts['主日'],2); assert.equal(s.counts['禱告'],1); assert.equal(s.groups['大學'],1);
 const aggregate=core.parseTable([['群組','主日','禱告'],['大學','3','2']],meetings);
 assert.equal(aggregate.kind,'statistics'); assert.equal(aggregate.rows[0].counts['主日'],3);
});
