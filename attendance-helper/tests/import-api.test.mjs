import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createSessionCookie} from '../functions/api/_lib/auth.js';
import {onRequestPost,imageType,statisticsTable,PROMPT} from '../functions/api/import/recognize.js';
import * as snaps from '../functions/api/import/snapshots.js';
import * as one from '../functions/api/import/snapshots/[id].js';
const secret='test-only-session-value-with-enough-length';
function makeDb(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../migrations/0001_auth_usage.sql',import.meta.url),'utf8'));function wrap(sql,bind=[]){return {bind(...v){return wrap(sql,v);},async first(){const x=sqlite.prepare(sql).get(...bind);return x?{...x}:null;},async all(){return {results:sqlite.prepare(sql).all(...bind)};},async run(){return {meta:{changes:sqlite.prepare(sql).run(...bind).changes}};}};}return {sqlite,prepare(sql){return wrap(sql);}};}
async function setup(){const db=makeDb();const now=new Date().toISOString();for(const [id,email] of [['a','isaiah.overcomer@gmail.com'],['b','member@example.test']])db.sqlite.prepare('INSERT INTO users (id,provider,provider_sub,email,status,session_version,created_at,last_login_at,last_active_at) VALUES (?,?,?,?,?,?,?,?,?)').run(id,'google',id,email,'active',1,now,now,now);const env={DB:db,SESSION_SECRET:secret};async function cookie(id){return (await createSessionCookie({id,session_version:1},new Request('https://site.test/'),env)).split(';')[0];}return {env,admin:await cookie('a'),member:await cookie('b')};}
function req(cookie,body={},headers={}){return new Request('https://site.test/api/import/recognize',{method:'POST',headers:{'Content-Type':'application/json','X-Chlife-Request':'1',...(cookie?{cookie}:{}),...headers},body:JSON.stringify(body)});}
const png=Buffer.from([137,80,78,71,13,10,26,10,0]).toString('base64');
test('requires authentication, admin, and CSRF',async()=>{const {env,admin,member}=await setup();assert.equal((await onRequestPost({request:req('',{image:png}),env})).status,401);assert.equal((await onRequestPost({request:req(member,{image:png}),env})).status,403);assert.equal((await onRequestPost({request:req(admin,{image:png},{'X-Chlife-Request':'0'}),env})).status,403);});
test('enforces size, magic bytes and AI binding',async()=>{const {env,admin}=await setup();assert.equal((await onRequestPost({request:req(admin,{image:png},{'Content-Length':'15000000'}),env})).status,413);assert.equal((await onRequestPost({request:req(admin,{image:'A'.repeat(14000000)}),env})).status,413);assert.equal((await onRequestPost({request:req(admin,{image:'A'.repeat(Math.ceil(10*1024*1024/3)*4+4)}),env})).status,413);assert.equal((await onRequestPost({request:req(admin,{image:Buffer.from('not image').toString('base64')}),env})).status,415);assert.equal((await onRequestPost({request:req(admin,{image:png}),env})).status,503);assert.equal(imageType(new Uint8Array([255,216,255])),'image/jpeg');});
const aiTable=JSON.stringify({title:'週報',weekHint:'12/21',metrics:['主日','主日基數'],rows:[{unit:'國城',parentUnit:'一會所',level:'小區',values:{'主日':5,'主日基數':'8'}},{unit:'王小明',values:{'主日':1}},{unit:'合計',values:{'主日':6}}]});
test('returns only unit statistics, drops person-like rows and rate limits per user',async()=>{const {env,admin}=await setup();env.AI={run:async(model,input)=>{assert.equal(model,'@cf/meta/llama-3.2-11b-vision-instruct');assert.match(input.image,/^data:image\/png;base64,/);assert.match(input.messages[0].content,/do NOT output any person name/);return {response:'```json\n'+aiTable+'\u0000\n```'};}};for(let i=0;i<6;i++){const response=await onRequestPost({request:req(admin,{image:png}),env});assert.equal(response.status,200);const body=await response.json();assert.deepEqual(body.table.rows,[{unit:'國城',parentUnit:'一會所',level:'小區',values:{'主日':5,'主日基數':8}}]);assert.deepEqual(body.table.metrics,['主日','主日基數']);assert.equal(body.table.dropped,1);assert.doesNotMatch(JSON.stringify(body),/王小明/);}assert.equal((await onRequestPost({request:req(admin,{image:png}),env})).status,429);});
test('statistics table parser rejects non-JSON and bad numbers',()=>{assert.deepEqual(statisticsTable('姓名\t主日\n王小明\t✓').rows,[]);const t=statisticsTable(JSON.stringify({metrics:['主日'],rows:[{unit:'1排',values:{'主日':-1,'禱告':'abc','晨興':3}}]}));assert.deepEqual(t.rows,[{unit:'1排',parentUnit:'',level:'',values:{'晨興':3}}]);assert.deepEqual(t.metrics,['晨興']);assert.match(PROMPT,/JSON/);});
test('unreadable recognition output is reported as no_table',async()=>{const {env,admin}=await setup();env.AI={run:async()=>({response:'sorry'})};const res=await onRequestPost({request:req(admin,{image:png}),env});assert.equal(res.status,422);assert.deepEqual(await res.json(),{error:'no_table'});});
test('first screen does not load parsers or dashboard assets and references version 0.9.0',()=>{const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');assert.doesNotMatch(html,/vendor\/(?:xlsx|pdf|fflate)/i);assert.doesNotMatch(html,/import-(?:core|page|dashboard)|report\/assets/);assert.match(html,/app\.js\?v=0\.9\.0/);assert.match(readFileSync(new URL('../report/index.html',import.meta.url),'utf8'),/auth-admin\.js\?v=0\.9\.0/);});
test('falls back to Mistral vision when Llama license is not accepted, but not on other errors',async()=>{const {env,admin}=await setup();const calls=[];env.AI={run:async(model)=>{calls.push(model);if(model==='@cf/meta/llama-3.2-11b-vision-instruct')throw new Error("5016: Prior to using this model, you must submit the prompt 'agree'.");return {choices:[{message:{content:'```\n'+aiTable+'\n```'}}]};}};let res=await onRequestPost({request:req(admin,{image:png}),env});assert.equal(res.status,200);assert.equal((await res.json()).table.rows[0].unit,'國城');assert.deepEqual(calls,['@cf/meta/llama-3.2-11b-vision-instruct','@cf/mistralai/mistral-small-3.1-24b-instruct']);const {env:env2,admin:admin2}=await setup();const calls2=[];env2.AI={run:async(model)=>{calls2.push(model);throw new Error('network');}};res=await onRequestPost({request:req(admin2,{image:png}),env:env2});assert.equal(res.status,502);assert.equal(calls2.length,1);});
test('recognition failures expose only safe categories',async()=>{for(const [detail,expected] of [['quota exceeded PRIVATE','quota_exceeded'],['too many requests PRIVATE','rate_limited'],['internal PRIVATE','recognition_failed']]){const {env,admin}=await setup();env.AI={run:async()=>{throw new Error(detail)}};const res=await onRequestPost({request:req(admin,{image:png}),env});const body=await res.json();assert.deepEqual(body,{error:expected});}});

/* ---------- 儀表板快照 /api/import/snapshots ---------- */
async function snapSetup(){
  const db=makeDb();const now=new Date().toISOString();
  db.sqlite.exec(readFileSync(new URL('../migrations/0002_sync_queue_settings.sql',import.meta.url),'utf8'));
  const users=[['owner','isaiah.overcomer@gmail.com'],['a1','admin1@example.test'],['a2','admin2@example.test'],['m','member@example.test']];
  for(const [id,email] of users)db.sqlite.prepare('INSERT INTO users (id,provider,provider_sub,email,status,session_version,created_at,last_login_at,last_active_at) VALUES (?,?,?,?,?,?,?,?,?)').run(id,'google',id,email,'active',1,now,now,now);
  db.sqlite.prepare('INSERT INTO user_settings (user_id,unit_json,updated_at) VALUES (?,?,?)').run('a1',JSON.stringify({church:'台中市召會',hall:'一會所',xiao:'國城',pai:''}),now);
  db.sqlite.prepare('INSERT INTO user_settings (user_id,unit_json,updated_at) VALUES (?,?,?)').run('a2',JSON.stringify({church:'台中市召會',hall:'二會所',xiao:'',pai:''}),now);
  const env={DB:db,SESSION_SECRET:secret,ADMIN_EMAILS:'admin1@example.test,admin2@example.test'};
  const c={};for(const [id] of users)c[id]=(await createSessionCookie({id,session_version:1},new Request('https://site.test/'),env)).split(';')[0];
  return {env,c,db};
}
function sreq(cookie,method='GET',body,path='/api/import/snapshots',headers={}){const init={method,headers:{...(cookie?{cookie}:{}),...headers}};if(body!==undefined){init.headers['Content-Type']='application/json';init.headers['X-Chlife-Request']='1';init.body=typeof body==='string'?body:JSON.stringify(body);}Object.assign(init.headers,headers);return new Request('https://site.test'+path,init);}
const snap=(o={})=>({title:'國城週報',weekStart:'2026-12-23',sourceKind:'excel',hierarchy:['會所','小區','小排'],metrics:[{key:'主日',subs:['基數']},{key:'禱告',subs:[]}],rows:[{path:['一會所','國城','1排'],values:{'主日':5,'主日/基數':8,'禱告':2}},{path:['一會所','國城','2排'],values:{'主日':3}}],...o});
const post=(env,cookie,body,headers)=>snaps.onRequestPost({request:sreq(cookie,'POST',body,undefined,headers),env});
const list=async(env,cookie,q='')=>(await snaps.onRequestGet({request:sreq(cookie,'GET',undefined,'/api/import/snapshots'+q),env})).json();
const del=(env,cookie,id,headers)=>one.onRequestDelete({request:sreq(cookie,'DELETE',{},'/api/import/snapshots/'+id,headers),env,params:{id}});

test('migration 0005 creates dashboard_snapshots with the scope and user indexes',()=>{const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../migrations/0005_dashboard_snapshots.sql',import.meta.url),'utf8'));const cols=sqlite.prepare('PRAGMA table_info(dashboard_snapshots)').all().map(c=>c.name);assert.deepEqual(cols,['id','created_by','scope_key','scope_label','week_key','week_start','week_end','title','source_kind','metrics_json','rows_json','values_json','hierarchy_json','created_at','updated_at']);const idx=sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='dashboard_snapshots' AND name LIKE 'idx_%'").all().map(r=>r.name).sort();assert.deepEqual(idx,['idx_dashboard_snapshots_scope','idx_dashboard_snapshots_user']);});

test('snapshot endpoints require login, admin, CSRF and an active account',async()=>{const {env,c,db}=await snapSetup();
  assert.equal((await snaps.onRequestGet({request:sreq(''),env})).status,401);
  assert.equal((await snaps.onRequestGet({request:sreq(c.m),env})).status,403);
  assert.equal((await post(env,'',snap())).status,401);
  assert.equal((await post(env,c.m,snap())).status,403);
  assert.equal((await post(env,c.a1,snap(),{'X-Chlife-Request':'0'})).status,403);
  assert.equal((await post(env,c.a1,snap(),{'Origin':'https://evil.test'})).status,403);
  assert.equal((await one.onRequestGet({request:sreq(''),env,params:{id:'00000000-0000-0000-0000-000000000000'}})).status,401);
  assert.equal((await del(env,c.a1,'00000000-0000-0000-0000-000000000000',{'X-Chlife-Request':'0'})).status,403);
  db.sqlite.prepare("UPDATE users SET status='revoked' WHERE id='a1'").run();
  assert.equal((await snaps.onRequestGet({request:sreq(c.a1),env})).status,403);
});

test('saving stores only unit numbers under the user scope and lists them back',async()=>{const {env,c,db}=await snapSetup();
  const res=await post(env,c.a1,snap());assert.equal(res.status,201);const {snapshot}=await res.json();
  assert.equal(snapshot.weekKey,'2026-W52');assert.equal(snapshot.weekStart,'2026-12-21');assert.equal(snapshot.weekEnd,'2026-12-27');
  assert.equal(snapshot.scopeKey,'台中市召會/一會所/國城');assert.equal(snapshot.scopeLabel,'一會所 國城');assert.equal(snapshot.unitCount,2);
  const row=db.sqlite.prepare('SELECT * FROM dashboard_snapshots').get();assert.equal(row.created_by,'a1');assert.deepEqual(JSON.parse(row.values_json)['一會所/國城/1排'],{'主日':5,'主日/基數':8,'禱告':2});
  const got=await list(env,c.a1,'?full=1');assert.equal(got.snapshots.length,1);assert.deepEqual(got.snapshots[0].rows[1],{path:['一會所','國城','2排'],values:{'主日':3}});assert.deepEqual(got.snapshots[0].metrics[0],{key:'主日',subs:['基數']});
  const upd=await post(env,c.a1,snap({id:snapshot.id,title:'改過'}));assert.equal(upd.status,200);assert.equal((await list(env,c.a1)).snapshots[0].title,'改過');
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM dashboard_snapshots').get().n,1);
});

test('rejects personal names, raw file fields, oversize payloads and bad numbers',async()=>{const {env,c}=await snapSetup();
  const code=async(body)=>{const r=await post(env,c.a1,body);return [r.status,(await r.json()).error];};
  assert.deepEqual(await code(snap({rows:[{path:['一會所','國城','王小明'],values:{'主日':1}}]})),[422,'suspected_personal_name']);
  assert.deepEqual(await code({...snap(),names:['王小明']}),[422,'unexpected_field']);
  assert.deepEqual(await code({...snap(),lines:['姓名\t主日']}),[422,'unexpected_field']);
  assert.deepEqual(await code(snap({rows:[{path:['一會所','國城'],values:{'主日':1},name:'王小明'}]})),[422,'unexpected_field']);
  assert.deepEqual(await code(snap({rows:[{path:['一會所','國城'],values:{'姓名':1}}]})),[422,'unexpected_field']);
  assert.deepEqual(await code(snap({rows:[{path:['一會所','國城'],values:{'主日':-1}}]})),[422,'invalid_number']);
  assert.deepEqual(await code(snap({rows:[{path:['一會所','國城'],values:{'主日':'3'}}]})),[422,'invalid_number']);
  assert.deepEqual(await code(snap({rows:[{path:['一會所','國城'],values:{}},{path:['一會所','國城','1排'],values:{}}]})),[422,'nested_unit']);
  assert.deepEqual(await code(snap({weekStart:'2026-13-01'})),[422,'invalid_week']);
  assert.deepEqual(await code(snap({rows:Array.from({length:501},(_,i)=>({path:['一會所','國城',(i+1)+'排'],values:{}}))})),[422,'too_many_units']);
  assert.deepEqual(await code(snap({metrics:Array.from({length:61},(_,i)=>({key:'項目'+i,subs:[]}))})),[422,'too_many_metrics']);
  const big=JSON.stringify({...snap(),title:'x'.repeat(600*1024)});
  assert.equal((await post(env,c.a1,big)).status,413);
});

test('non-owners only see and delete their own snapshots in their own scope; the owner sees everything',async()=>{const {env,c,db}=await snapSetup();
  const s1=(await (await post(env,c.a1,snap())).json()).snapshot;
  const s2=(await (await post(env,c.a2,snap({title:'二會所',rows:[{path:['二會所','自立'],values:{'主日':4}}]}))).json()).snapshot;
  assert.deepEqual((await list(env,c.a1)).snapshots.map(s=>s.id),[s1.id]);
  assert.deepEqual((await list(env,c.a2)).snapshots.map(s=>s.id),[s2.id]);
  assert.equal((await one.onRequestGet({request:sreq(c.a2,'GET',undefined,'/api/import/snapshots/'+s1.id),env,params:{id:s1.id}})).status,404);
  assert.equal((await del(env,c.a2,s1.id)).status,404);
  assert.equal((await post(env,c.a2,snap({id:s1.id}))).status,404);
  // 範圍變更後，舊範圍的快照不再可見
  db.sqlite.prepare("UPDATE user_settings SET unit_json=? WHERE user_id='a1'").run(JSON.stringify({hall:'一會所',xiao:'長春'}));
  assert.equal((await list(env,c.a1)).snapshots.length,0);
  db.sqlite.prepare("UPDATE user_settings SET unit_json=? WHERE user_id='a1'").run(JSON.stringify({hall:'一會所',xiao:'國城'}));
  const owner=await list(env,c.owner);assert.equal(owner.isOwner,true);assert.equal(owner.snapshots.length,2);
  assert.deepEqual((await list(env,c.owner,'?scope='+encodeURIComponent('台中市召會/二會所'))).snapshots.map(s=>s.id),[s2.id]);
  const full=await (await one.onRequestGet({request:sreq(c.owner,'GET',undefined,'/api/import/snapshots/'+s1.id),env,params:{id:s1.id}})).json();assert.equal(full.snapshot.rows.length,2);
  assert.equal((await del(env,c.a1,s1.id)).status,200);
  assert.equal((await del(env,c.owner,s2.id)).status,200);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM dashboard_snapshots').get().n,0);
});

test('snapshot writes are rate limited per user',async()=>{const {env,c}=await snapSetup();let last;for(let i=0;i<21;i++)last=await post(env,c.a1,snap());assert.equal(last.status,429);});

test('all snapshot SQL is parameterized',()=>{for(const f of ['../functions/api/import/snapshots.js','../functions/api/import/snapshots/[id].js','../functions/api/_lib/dashboard-snapshots.js']){const src=readFileSync(new URL(f,import.meta.url),'utf8');assert.doesNotMatch(src,/prepare\(`[^`]*\$\{(?!access\.sql)/,f);assert.doesNotMatch(src,/prepare\([^)]*\+\s*(?:id|body|scope|url)/,f);}});
