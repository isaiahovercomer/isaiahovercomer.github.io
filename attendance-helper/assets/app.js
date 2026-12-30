"use strict";
/* ============================================================
   點名小幫手 — 輔助點名 PWA  v0.8.0（Soft UI）
   - 第 1 頁「自己點名」（每一個人）／第 2 頁「全區點名」（區負責以上）
   - 召會 → 會所 → 小區 → 小排 四層聯動選單；「我的」頁預存個人所屬單位（依帳號隔離）
   - 點名切換為局部 DOM 更新（只改被點的那張卡與計數），不重建整頁
   - 覆核頁「一鍵同步全區資料到點名系統」：前端預檢＋後端 /api/sync/attendance 重新驗證
   - 所有使用者資料一律以 textContent 輸出；innerHTML 只用於程式內建的靜態圖示
   ============================================================ */
var VERSION="0.8.0";

/* ====== 登入設定（公開 ID；Channel Secret／Client Secret 不放前端） ====== */
var CONFIG={ LIFF_ID:"2013415240-CtGuRHpd", GOOGLE_CLIENT_ID:"189929465847-o6g05rptvpj8meqc5o08np6l2ul2q74q.apps.googleusercontent.com" };

/* ---------- i18n（中／英） ---------- */
function detectLang(){
  try{var saved=localStorage.getItem('att_lang'); if(saved==='zh'||saved==='en') return saved; if(saved==='"zh"') return 'zh'; if(saved==='"en"') return 'en';}catch(e){}
  var n=window.navigator||{};
  var first=(n.languages&&n.languages[0])||n.language||'';
  return /^zh/i.test(first)?'zh':'en';
}
var LANG=detectLang();
var I18N={
  zh:{app:"主恢復的烏陵土明",tagline:"點名系統前端介面小幫手",
    nav_check:"自己點名",nav_group:"全區點名",nav_scan:"掃聚會QR",nav_photo:"合照",nav_zone:"小區",nav_me:"我的",nav_overview:"管轄總覽",
    login_line:"用 LINE 登入",login_google:"用 Google 登入",demo:"示範身分（體驗不同權限）",
    week_this:"本週",week_last:"上週",done:"已同步",wait:"待上傳",notyet:"還沒點",
    my_check:"自己點名",overview:"總覽",qr:"聚會 QR code",review:"覆核與匯出",addmember:"新增聖徒",
    myinfo:"我的資料",export:"匯出給點名系統",upload_now:"現在上傳",
    permanent:"永久碼，換週繼續掃",nav_qr:"聚會QR",nav_review:"覆核匯出",nav_add:"新增聖徒",
    lang_aria:"切換語言 中 / EN",
    login_intro:"用 LINE 或 Google 登入，就能直接開始本週點名。",checking_auth:"正在確認登入狀態…",
    demo_show:"想先試用？展開示範身分",demo_hide:"收起示範身分",
    signed_in_as:"已登入身分",enter_roll:"進入自己點名",start_roll:"開始全區點名",roll_title:"全區點名",
    roll_area:"小區",roll_pai:"小排",roll_all:"全部",roll_done:"已點",roll_people:"人",roll_empty:"這個單位目前沒有名單",
    roll_empty_hint:"名單上沒有屬於這個單位的人。請換其他小區／小排，或到覆核頁新增聖徒。",
    roll_photo:"用合照點名",roll_qr:"產生聚會 QR",roll_scan:"掃描聚會 QR",roll_search:"快速篩選姓名",roll_meeting:"聚會類別",
    role_admin:"會所管理員",role_daq:"大區負責",role_xiao:"小區負責",role_member:"一般成員",src_demo:"示範身分",
    account_btn:"帳號與綁定",logout:"登出",switch_demo:"切換示範身分",my_identity:"目前身分",
    not_paired:"還沒配對名字",pair_hint:"先在名單上找到自己的名字，點名紀錄就會算在你的名字上。",go_pair:"去配對名字",
    linked_roster:"已連結名單",unlinked_roster:"尚未配對",
    u_church:"召會",u_hall:"會所",u_xiao:"小區",u_pai:"小排",u_all_hall:"全部會所",u_all_xiao:"全部小區",u_all_pai:"全部小排",
    u_pick_hall:"請選擇會所",u_pick_first:"先選上一層",my_unit:"我的召會單位",my_unit_hint:"由上往下選：召會 → 會所 → 小區 → 小排。儲存後，點名頁會自動帶入。",
    unit_save:"儲存我的單位",unit_saved:"已儲存我的單位",unit_need:"請先選擇會所",unit_unset:"還沒設定所屬單位",unit_go:"去「我的」設定單位",
    unit_synced:"已同步到帳號",unit_local:"已存在這台裝置",
    self_done_n:"本週已點",self_items:"項",self_tap:"點一下＝有參加，再點一次取消。",self_on:"已標記",self_off:"已取消",
    self_unpaired:"還沒配對名單上的名字：先記在你的帳號，配對後自動合併，不會重複計算。",
    sync_title:"一鍵同步全區資料到點名系統",sync_sub:"免下載上傳",sync_btn:"一鍵同步全區資料到點名系統（免下載上傳）",
    sync_checking:"正在打包與檢查…",sync_sending:"正在送出同步…",export_backup:"匯出本週（系統 Excel 匯入格式）",export_note:"備援：下載 Excel 匯入檔"},
  en:{app:"Urim & Thummim",tagline:"Attendance system front-end helper",
    nav_check:"Check in",nav_group:"Group roll",nav_scan:"Scan QR",nav_photo:"Photo",nav_zone:"Group",nav_me:"Me",nav_overview:"Overview",
    login_line:"Sign in with LINE",login_google:"Sign in with Google",demo:"Demo role (try each permission)",
    week_this:"This week",week_last:"Last week",done:"Synced",wait:"Pending",notyet:"Not yet",
    my_check:"My check-in",overview:"Overview",qr:"Meeting QR code",review:"Review & export",addmember:"Add a saint",
    myinfo:"My profile",export:"Export to system",upload_now:"Upload now",
    permanent:"It's a permanent code that keeps working every week",nav_qr:"QR code",nav_review:"Review",nav_add:"Add",
    lang_aria:"Switch language 中 / EN",
    login_intro:"Sign in with LINE or Google to start this week's check-in right away.",checking_auth:"Checking your sign-in…",
    demo_show:"Want to try first? Show demo roles",demo_hide:"Hide demo roles",
    signed_in_as:"Signed in as",enter_roll:"Go to my check-in",start_roll:"Start group roll call",roll_title:"Group roll call",
    roll_area:"Area",roll_pai:"Group",roll_all:"All",roll_done:"Checked",roll_people:"people",roll_empty:"No one on the roster for this unit",
    roll_empty_hint:"Nobody on the roster belongs to this unit. Pick another area or group, or add a saint on the Review page.",
    roll_photo:"Group photo check-in",roll_qr:"Make meeting QR",roll_scan:"Scan meeting QR",roll_search:"Filter by name",roll_meeting:"Meeting",
    role_admin:"Church admin",role_daq:"District leader",role_xiao:"Area leader",role_member:"Member",src_demo:"Demo role",
    account_btn:"Account & sign-in",logout:"Sign out",switch_demo:"Switch demo role",my_identity:"Current identity",
    not_paired:"Your name isn't linked yet",pair_hint:"Find your name on the roster so your check-ins count under your name.",go_pair:"Link my name",
    linked_roster:"Linked to roster",unlinked_roster:"Not linked",
    u_church:"Church",u_hall:"Hall",u_xiao:"Area",u_pai:"Group",u_all_hall:"All halls",u_all_xiao:"All areas",u_all_pai:"All groups",
    u_pick_hall:"Choose a hall",u_pick_first:"Choose the level above",my_unit:"My church unit",my_unit_hint:"Choose from top to bottom: church → hall → area → group. Check-in pages use it after you save.",
    unit_save:"Save my unit",unit_saved:"Your unit is saved",unit_need:"Please choose a hall first",unit_unset:"Your unit isn't set yet",unit_go:"Set my unit in Me",
    unit_synced:"Synced to your account",unit_local:"Saved on this device",
    self_done_n:"Checked this week",self_items:"items",self_tap:"Tap once to mark attended; tap again to undo.",self_on:"Marked",self_off:"Removed",
    self_unpaired:"Your roster name isn't linked yet. Check-ins are kept on your account and merged after you link, without double counting.",
    sync_title:"Sync the whole group to the attendance system",sync_sub:"No download or upload",sync_btn:"Sync the whole group to the attendance system (no download/upload)",
    sync_checking:"Packing and checking…",sync_sending:"Sending sync…",export_backup:"Export this week (system Excel import format)",export_note:"Backup: download the Excel import file"}
};
function t(k){return (I18N[LANG]&&I18N[LANG][k])||I18N.zh[k]||k;}
function L(zh,en){return LANG==='en'?en:zh;}
function applyLang(){
  var want=(LANG==='en'?'en':'zh-Hant');
  if(document.documentElement.lang!==want) document.documentElement.lang=want;
  if(document.title!==t('app')) document.title=t('app');
}
function toggleLang(){LANG=(LANG==='zh'?'en':'zh');try{localStorage.setItem('att_lang',LANG);}catch(e){} if(window.ChlifeAuth) window.ChlifeAuth.track('lang_switch',{target:LANG}); render();}

/* ---------- 資料層：localStorage ＋ 記憶體快取（同一分頁不重複 JSON.parse） ---------- */
var MEM={}, CACHE={};
var store={
  get:function(k,d){
    if(Object.prototype.hasOwnProperty.call(CACHE,k)) return CACHE[k]==null?d:CACHE[k];
    var v;
    try{var raw=localStorage.getItem(k); v=raw==null?null:JSON.parse(raw);}catch(e){v=(k in MEM)?MEM[k]:null;}
    CACHE[k]=v; return v==null?d:v;
  },
  set:function(k,v){CACHE[k]=v; try{localStorage.setItem(k,JSON.stringify(v));}catch(e){MEM[k]=v;}},
  del:function(k){delete CACHE[k]; delete MEM[k]; try{localStorage.removeItem(k);}catch(e){}}
};
/* 其他分頁改了資料：清掉快取 */
window.addEventListener('storage',function(e){ if(e.key) delete CACHE[e.key]; else CACHE={}; if(e.key==='att_session'||e.key===null) render(); });

var DL=null;
(function(){try{ if(window.claude&&window.claude.use){ Promise.resolve(window.claude.use("downloads")).then(function(d){DL=d;}).catch(function(){}); } }catch(e){}})();

/* 啟用中的點名項目（對齊點名系統） */
var MEETINGS=["主日","禱告","家聚會出訪","家聚會受訪","小排","晨興","福音出訪","生命讀經","兒童排"];
var MEETINGS_EN={"主日":"Lord's Day","禱告":"Prayer","家聚會出訪":"Visiting homes","家聚會受訪":"Visited at home","小排":"Small group","晨興":"Morning revival","福音出訪":"Gospel visit","生命讀經":"Life-study","兒童排":"Children's mtg"};
var GROUPS=["學齡前","國小","國中","高中","大學","青職","青壯","中壯","年長"];
var OPTION_EN={"學齡前":"Preschool","國小":"Elementary","國中":"Junior high","高中":"High school","大學":"College",
  "青職":"Young working","青壯":"Young adult","中壯":"Middle-aged","年長":"Senior",
  "弟兄":"Brother","姊妹":"Sister","聖徒":"Saint","福音朋友":"Gospel friend",
  "本地受浸":"Baptized locally","外地受浸":"Baptized elsewhere","台中市召會":"Taichung"};
function lbl(v){return LANG==='en'?(MEETINGS_EN[v]||OPTION_EN[v]||v):v;}
var DEFAULT_DAY={ "主日":0, "禱告":2 };

/* ISO 週（週一～週日），與點名系統一致 */
function isoWeek(dt){
  var d=new Date(Date.UTC(dt.getFullYear(),dt.getMonth(),dt.getDate()));
  var day=(d.getUTCDay()+6)%7; d.setUTCDate(d.getUTCDate()-day+3);
  var firstThu=new Date(Date.UTC(d.getUTCFullYear(),0,4));
  var fday=(firstThu.getUTCDay()+6)%7; firstThu.setUTCDate(firstThu.getUTCDate()-fday+3);
  return {year:d.getUTCFullYear(),week:1+Math.round((d-firstThu)/(7*86400000))};
}
function weekRange(year,week){
  var jan4=new Date(Date.UTC(year,0,4)); var j=(jan4.getUTCDay()+6)%7;
  var mon=new Date(jan4); mon.setUTCDate(jan4.getUTCDate()-j+(week-1)*7);
  var sun=new Date(mon); sun.setUTCDate(mon.getUTCDate()+6);
  return {mon:mon,sun:sun};
}
function fmtMD(d){return (d.getUTCMonth()+1)+"/"+d.getUTCDate();}
function weekLabel(y,w){var r=weekRange(y,w);return L("第 "+w+" 週 ","Week "+w+" · ")+fmtMD(r.mon)+"–"+fmtMD(r.sun);}
function nowWeek(){return isoWeek(new Date());}
function lastWeekOf(nw){var r=weekRange(nw.year,nw.week);var d=new Date(r.mon);d.setUTCDate(d.getUTCDate()-7);return isoWeek(d);}

/* ---------- 單位階層：召會 → 會所 → 小區 → 小排（assets/units.js） ---------- */
var UNITS=window.CHLIFE_UNITS||{church:'台中市召會',halls:[],paiGeneric:['1排','2排','3排']};
var _tree=null;
function getTree(){
  if(_tree) return _tree;
  var tree={id:'c1',name:UNITS.church,level:'church',children:[]};
  UNITS.halls.forEach(function(h){
    var hall={id:h.id,name:h.name,level:'hall',care:h.care,children:[]};
    h.xiaos.forEach(function(xn,xi){
      hall.children.push({id:h.id+'x'+(xi+1),name:xn,level:'xiao',hall:h.name,children:[]});
    });
    tree.children.push(hall);
  });
  _tree=tree; return tree;
}
var _nodeIndex=null;
function findNode(id){
  if(!_nodeIndex){ _nodeIndex={}; (function walk(n){ _nodeIndex[n.id]=n; (n.children||[]).forEach(walk); })(getTree()); }
  return _nodeIndex[id]||null;
}
function hallByName(name){var hs=getTree().children;for(var i=0;i<hs.length;i++) if(hs[i].name===name) return hs[i];return null;}
function hallOfXiao(xiao){var hs=getTree().children;for(var i=0;i<hs.length;i++){for(var j=0;j<hs[i].children.length;j++) if(hs[i].children[j].name===xiao) return hs[i].name;}return '';}
/* 小排選項：通用排號＋名單中這個小區實際出現的排（只跟著上一層小區變化） */
function paiOptions(hall,xiao){
  var set={}, out=[];
  (UNITS.paiGeneric||[]).forEach(function(p){ if(!set[p]){set[p]=1;out.push(p);} });
  getMembers().forEach(function(m){ if(m.hall===hall&&m.xiao===xiao&&m.pai&&!set[m.pai]){set[m.pai]=1;out.push(m.pai);} });
  return out.sort(function(a,b){var na=parseInt(a,10),nb=parseInt(b,10);if(!isNaN(na)&&!isNaN(nb)) return na-nb;if(!isNaN(na)) return -1;if(!isNaN(nb)) return 1;return a<b?-1:a>b?1:0;});
}

/* ---------- 種子資料（假資料，示範用）；v3 → v4 相容升級 ---------- */
var LEGACY_XIAO={'民生':['一會所','復興1'],'復興':['一會所','國城'],'東山':['四會所','樂群'],'太平':['十一會所','太平']};
function uuid(){return 'm-'+Math.random().toString(36).slice(2,10);}
function seed(){
  var v=store.get('att_seed_v');
  if(v===4) return;
  if(v===3){ migrateV3(); return; }
  var surnames=["陳","林","黃","張","李","王","吳","劉","蔡","楊","許","鄭","謝","郭","洪","曾","廖","賴","周","徐"];
  var given=["恩典","信實","盼望","喜樂","溫柔","良善","忠信","平安","光明","得勝","美好","和平","仁愛","穩固","清心","柔和","堅定","榮耀","活水","生命"];
  var units=[['一會所','復興1'],['一會所','國城'],['四會所','樂群'],['十一會所','太平']];
  var members=[], mi=0;
  units.forEach(function(u){
    for(var pi=1;pi<=2;pi++){
      var cnt=6+Math.floor(Math.random()*4);
      for(var k=0;k<cnt;k++){
        var isFriend=(mi+k)%11===0;
        members.push({id:uuid(),uuid:"U"+(10000+members.length),name:surnames[mi%surnames.length]+given[(mi*7+k)%given.length],
          sex:(mi+k)%2?"姊妹":"弟兄",hall:u[0],xiao:u[1],pai:pi+"排",group:GROUPS[(mi+k)%GROUPS.length],
          identity:isFriend?"福音朋友":"聖徒",birth:(1950+((mi*13+k*7)%70))+"-0"+(1+(k%9))+"-1"+(k%9),
          baptism:isFriend?"":(1990+((mi+k)%35))+"-06-05",status:"啟用",bound:false,face:0});
        mi++;
      }
    }
  });
  members.forEach(function(m,ix){ if(ix%5!==0) m.bound=true; if(ix%4===0) m.face=3; });
  setMembers(members);
  var att={}, lw=lastWeekOf(nowWeek());
  function hash(str){var h=0;for(var i=0;i<str.length;i++)h=(h*31+str.charCodeAt(i))>>>0;return (h%100)/100;}
  members.forEach(function(m){
    function mk(ty,p){ if(hash(m.id+ty)<p) att[attKey(m.id,ty,lw.year,lw.week)]={status:'done',by:'seed',ts:0}; }
    mk('主日',m.identity==='福音朋友'?0.5:0.82); mk('禱告',0.42); mk('小排',0.6); mk('晨興',0.46); mk('生命讀經',0.34);
    if(['學齡前','國小','國中','高中'].indexOf(m.group)>=0) mk('兒童排',0.65);
    mk('家聚會出訪',0.16); mk('家聚會受訪',0.2); mk('福音出訪',0.12);
  });
  setAtt(att);
  store.set('att_pending',[
    {kind:'pair',memberId:members[0].id,memberName:members[0].name,pai:members[0].xiao+' '+members[0].pai,from:'LINE「恩典 Grace」',ts:Date.now()},
    {kind:'pair',memberId:members[1].id,memberName:members[1].name,pai:members[1].xiao+' '+members[1].pai,from:'Google「Peter Lin」',ts:Date.now()}
  ]);
  store.set('att_syncmode','instant');
  store.del('att_tree');
  store.set('att_seed_v',4);
}
/* v0.6 的名單：保留成員 id 與所有點名紀錄，只把舊的示範小區換成新的四層單位 */
function migrateV3(){
  var ms=getMembers().map(function(m){
    var n={}; for(var k in m) n[k]=m[k];
    var map=LEGACY_XIAO[m.xiao];
    if(map){ n.hall=map[0]; n.xiao=map[1]; }
    else if(!n.hall){ n.hall=hallOfXiao(m.xiao); }
    delete n.daq; delete n.paiId;
    return n;
  });
  setMembers(ms);
  store.del('att_tree'); store.del('att_roll_filter');
  store.set('att_seed_v',4);
}
function getMembers(){return store.get('att_members',[]);}
function setMembers(m){store.set('att_members',m); _memberIndex=null;}
var _memberIndex=null;
function memberById(id){
  if(!_memberIndex||_memberIndex.src!==getMembers()){ var idx={src:getMembers(),map:{}}; idx.src.forEach(function(m){idx.map[m.id]=m;}); _memberIndex=idx; }
  return _memberIndex.map[id]||null;
}
function getAtt(){return store.get('att_att',{});}
function setAtt(a){store.set('att_att',a);}
function attKey(mid,type,y,w){return mid+"|"+type+"|"+y+"|"+w;}

/* ---------- 示範帳號（不同層級＝不同權限） ---------- */
var DEMO_ACCOUNTS=[
  {id:"a1",name:"簡晨光（會所管理員）",level:"church",scopeId:"c1",role:"admin"},
  {id:"a2",name:"大區負責（一會所）",level:"hall",scopeId:"h1",role:"admin"},
  {id:"a3",name:"小區負責（復興1）",level:"xiao",scopeId:"h1x1",role:"admin"},
  {id:"a4",name:"陳恩典（弟兄，只點自己）",level:"member",scopeId:null,role:"member"}
];
var DEMO_EN={a1:"簡晨光 (church admin)",a2:"District leader (一會所)",a3:"Area leader (復興1)",a4:"陳恩典 (brother, self check-in only)"};
function session(){
  var s=store.get('att_session',null);
  // 舊版示範身分（大區 d1／小區 x11）：換成目前的示範帳號定義
  if(s&&!s.authUser&&/^a[1-4]$/.test(s.id||'')){
    var d=DEMO_ACCOUNTS.filter(function(a){return a.id===s.id;})[0];
    if(d&&(s.level!==d.level||s.scopeId!==d.scopeId)){ var n={}; for(var k in s) n[k]=s[k]; n.level=d.level; n.scopeId=d.scopeId; n.name=d.name; n.role=d.role; store.set('att_session',n); return n; }
  }
  if(s&&s.level==='daq'){ var n2={}; for(var k2 in s) n2[k2]=s[k2]; n2.level='hall'; if(!findNode(n2.scopeId)) n2.scopeId='h1'; return n2; }
  return s;
}
function setSession(s){store.set('att_session',s);}
function clearLocalSession(){store.del('att_session');store.del('att_me_member');}
function pairKey(s){return s&&s.authUser&&s.userId?('auth:'+s.userId):bindKey(s&&s.provider,s&&s.extId);}
/* 帳號隔離用的 key：真實帳號＝後端 userId；示範＝示範帳號 id；離線登入＝provider＋外部 ID */
function accountKey(s){
  if(!s) return '';
  if(s.authUser&&s.userId) return 'auth:'+s.userId;
  if(s.provider) return bindKey(s.provider,s.extId||s.id);
  return 'demo:'+(s.id||'');
}
var ADMIN_ROUTES=['group','qr','review','add','zone','import'];
function isAdminSession(s){return !!(s&&s.role==='admin'&&s.level!=='member');}
function landingRoute(s){
  if(!s) return 'login';
  if(isAdminSession(s)) return 'check';
  return store.get('att_me_member',null)?'check':'pair';
}
function roleLabel(s){
  if(!s) return '';
  if(s.level==='church') return t('role_admin');
  if(s.level==='hall'||s.level==='daq') return t('role_daq');
  if(s.level==='xiao'||s.level==='pai') return t('role_xiao');
  return t('role_member');
}

/* ---------- 我的召會單位（依帳號隔離；真實帳號另同步到 /api/settings/unit） ---------- */
function unitKey(s){return 'att_unit:'+accountKey(s);}
function validUnit(u){
  if(!u||typeof u!=='object') return null;
  var h=hallByName(u.hall); if(!h) return null;
  var out={church:UNITS.church,hall:h.name,xiao:'',pai:''};
  if(u.xiao&&h.children.some(function(x){return x.name===u.xiao;})){ out.xiao=u.xiao; if(typeof u.pai==='string'&&/^[0-9A-Za-z一-鿿]{1,12}排?$/.test(u.pai)) out.pai=u.pai; }
  return out;
}
function myUnit(s){
  s=s||session(); if(!s) return null;
  var u=validUnit(store.get(unitKey(s),null));
  if(u) return u;
  var me=memberById(store.get('att_me_member',null));
  if(me&&me.hall) return {church:UNITS.church,hall:me.hall,xiao:me.xiao||'',pai:me.pai||'',fromRoster:true};
  return null;
}
function unitText(u){ if(!u) return ''; return [u.hall,u.xiao,u.pai].filter(Boolean).join(' · '); }
var _unitFetched={};
function fetchServerUnit(s){
  if(!s||!s.authUser||_unitFetched[s.userId]) return;
  _unitFetched[s.userId]=true;
  try{
    fetch('/api/settings/unit',{credentials:'same-origin',headers:{'Accept':'application/json'}}).then(function(r){return r.ok?r.json():null;}).then(function(d){
      var cur=session(); if(!d||!cur||cur.userId!==s.userId) return;
      var u=validUnit(d.unit); if(!u) return;
      var local=store.get(unitKey(cur),null);
      if(!local||JSON.stringify(validUnit(local))!==JSON.stringify(u)){ store.set(unitKey(cur),u); if(['check','group','me'].indexOf(currentRoute().name)>=0) render(); }
    }).catch(function(){});
  }catch(e){}
}
function saveServerUnit(s,u){
  if(!s||!s.authUser) return Promise.resolve(false);
  try{
    return fetch('/api/settings/unit',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Chlife-Request':'1'},body:JSON.stringify(u)})
      .then(function(r){return r.ok;}).catch(function(){return false;});
  }catch(e){return Promise.resolve(false);}
}

/* ---------- 帳號系統（ChlifeAuth）↔ 點名介面（att_session）同步 ----------
   - /api/auth/me 確認登入（status==='auth'）才寫入真實身分；權限以後端 isAdmin 為準
   - 換了不同真實帳號：不沿用前一個帳號的權限、配對與單位設定
   - anon／offline／停權：清掉殘留的真實 att_session（示範身分不受影響） */
function authSnap(){return window.ChlifeAuth?window.ChlifeAuth.getState():{status:'offline',authenticated:false,user:null,isAdmin:false};}
var _authWaitExpired=!window.ChlifeAuth;
setTimeout(function(){_authWaitExpired=true; if(authSnap().status==='loading') render();},4000);
function authUserOk(snap){return !!(snap&&snap.status==='auth'&&snap.authenticated&&snap.user&&snap.user.id&&snap.user.status!=='revoked');}
function syncAuthSession(snap){
  var u=snap.user, cur=session(), admin=!!snap.isAdmin;
  var next={id:'auth:'+u.id,userId:u.id,authUser:true,name:u.displayName||u.email||L('使用者','User'),email:u.email||'',
    provider:u.provider||'',level:admin?'church':'member',role:admin?'admin':'member',scopeId:admin?'c1':null};
  var same=!!(cur&&cur.authUser&&cur.userId===u.id);
  if(same&&cur.pendingName) next.pendingName=cur.pendingName;
  if(!same){
    var map=store.get('att_bindmap',{});
    store.set('att_me_member',map[pairKey(next)]||null);
  }
  if(JSON.stringify(cur)!==JSON.stringify(next)) setSession(next);
  return !same;
}
function goReplace(hash){
  try{history.replaceState(null,'','#'+hash);}catch(e){location.replace('#'+hash);return;}
  render();
}
var _lastAuthKey='';
function handleAuth(snap){
  if(!snap||snap.status==='loading') return;
  var route=currentRoute().name;
  var before=JSON.stringify(session());
  var key=[snap.status,snap.isAdmin,snap.user?snap.user.id:''].join('|');
  if(authUserOk(snap)){
    if(_signingOut) return;
    syncAuthSession(snap);
    fetchServerUnit(session());
    if(CONFIG.LIFF_ID) window.__liffResumed=true;
    if(route==='login'){ _lastAuthKey=key; goReplace(landingRoute(session())); return; }
  } else {
    var s=session();
    if(s&&s.authUser){ clearLocalSession(); if(route!=='login'){ _lastAuthKey=key; goReplace('login'); return; } }
  }
  if(key!==_lastAuthKey||JSON.stringify(session())!==before){ _lastAuthKey=key; render(); }
}
var _signingOut=false;
function signOutAll(){
  clearLocalSession();
  _demoOpen=false;
  var st=authSnap();
  if(window.ChlifeAuth&&st.status!=='offline'){
    _signingOut=true;
    try{ Promise.resolve(window.ChlifeAuth.logout()).then(function(){_signingOut=false;},function(){_signingOut=false;}); }catch(e){_signingOut=false;}
  }
  if(currentRoute().name==='login') render(); else go('login');
}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

/* 範圍內的成員 */
function memberUnitMatch(m,f){
  if(!f) return true;
  if(f.hall&&m.hall!==f.hall) return false;
  if(f.xiao&&m.xiao!==f.xiao) return false;
  if(f.pai&&m.pai!==f.pai) return false;
  return true;
}
function scopeFilter(acc){
  if(!acc||acc.level==='church') return {};
  var node=findNode(acc.scopeId);
  if(!node) return null;
  if(node.level==='hall') return {hall:node.name};
  if(node.level==='xiao') return {hall:node.hall,xiao:node.name};
  return null;
}
function membersInScope(acc){
  var all=getMembers();
  if(!acc||acc.level==="church") return all;
  if(acc.level==="member"){
    var me=memberById(store.get('att_me_member',null));
    return me?[me]:[];
  }
  var f=scopeFilter(acc);
  if(!f) return [];
  return all.filter(function(m){return memberUnitMatch(m,f);});
}
function scopeName(acc){
  if(!acc||acc.level==='church') return UNITS.church;
  var node=findNode(acc.scopeId); if(!node) return L('我的範圍','My scope');
  return node.level==='xiao'?node.hall+' · '+node.name:node.name;
}

/* ---------- 同步轉接器：點名紀錄狀態（instant＝已同步；batch＝待上傳） ---------- */
var syncAdapter={ mode:function(){return store.get('att_syncmode','instant');} };
function newRec(by){return {status:syncAdapter.mode()==='instant'?'done':'wait',by:by,ts:Date.now()};}

/* ---------- 真實登入：LINE(LIFF) + Google(GIS)；帳號服務離線時才用 ---------- */
function loadScript(src,cb){var s=document.createElement('script');s.src=src;s.async=true;s.onload=function(){cb&&cb();};s.onerror=function(){cb&&cb(new Error('load'));};document.head.appendChild(s);}
function bindKey(provider,id){return provider+':'+(id||'');}
function onRealLogin(provider,info){
  if(authUserOk(authSnap())) return;
  setSession({id:"user-"+(info.id||provider),name:info.name||(provider==='line'?'LINE 使用者':'Google 使用者'),
    level:"member",role:"member",provider:provider,email:info.email||"",extId:info.id||""});
  var map=store.get('att_bindmap',{});
  var mid=map[bindKey(provider,info.id)];
  if(mid){ store.set('att_me_member',mid); go('check'); }
  else { store.set('att_me_member',null); go('pair'); }
}
var _gTokenClient=null;
function googleLogin(){
  if(!CONFIG.GOOGLE_CLIENT_ID){ doLogin('google'); return; }
  function run(){ try{
    if(!_gTokenClient){
      _gTokenClient=google.accounts.oauth2.initTokenClient({client_id:CONFIG.GOOGLE_CLIENT_ID,scope:'openid email profile',
        callback:function(resp){
          if(!resp||!resp.access_token) return;
          fetch('https://www.googleapis.com/oauth2/v3/userinfo',{headers:{Authorization:'Bearer '+resp.access_token}})
            .then(function(r){return r.json();})
            .then(function(info){ onRealLogin('google',{name:info.name,email:info.email,id:info.sub}); })
            .catch(function(){ toast(L('Google 登入失敗','Google sign-in failed')); });
        }});
    }
    _gTokenClient.requestAccessToken();
  }catch(e){ toast(L('Google 登入失敗，改用示範','Google sign-in failed. Using demo sign-in instead.')); doLogin('google'); } }
  if(window.google&&google.accounts&&google.accounts.oauth2) run();
  else loadScript('https://accounts.google.com/gsi/client',run);
}
function liffLogin(){
  if(!CONFIG.LIFF_ID){ doLogin('line'); return; }
  function run(){ try{
    liff.init({liffId:CONFIG.LIFF_ID}).then(function(){
      if(!liff.isLoggedIn()){ liff.login({redirectUri:location.href}); return; }
      liff.getProfile().then(function(pf){ onRealLogin('line',{name:pf.displayName,id:pf.userId}); });
    }).catch(function(){ toast(L('LINE 登入失敗，改用示範','LINE sign-in failed. Using demo sign-in instead.')); doLogin('line'); });
  }catch(e){ doLogin('line'); } }
  if(window.liff) run(); else loadScript('https://static.line-scdn.net/liff/edge/2/sdk.js',run);
}
function liffAutoResume(){
  if(!CONFIG.LIFF_ID) return;
  function run(){ try{
    liff.init({liffId:CONFIG.LIFF_ID}).then(function(){
      if(liff.isLoggedIn()){ liff.getProfile().then(function(pf){ onRealLogin('line',{name:pf.displayName,id:pf.userId}); }); }
    }).catch(function(){});
  }catch(e){} }
  if(window.liff) run(); else loadScript('https://static.line-scdn.net/liff/edge/2/sdk.js',run);
}

/* ---------- 路由 ---------- */
function go(hash){location.hash=hash;}
function currentRoute(){
  var h=(location.hash||"#login").slice(1);
  var parts=h.split("/");
  return {name:parts[0]||"login",args:parts.slice(1)};
}
window.addEventListener('hashchange',function(){render();});

/* ---------- DOM 小工具：第三個參數一律當純文字（textContent） ---------- */
function el(tag,attrs,text){
  var e=document.createElement(tag);
  if(attrs)for(var k in attrs){
    var v=attrs[k]; if(v==null||v===false) continue;
    if(k==='class')e.className=v;
    else if(k==='html')e.innerHTML=v; // 只給程式內建的靜態圖示／標記
    else if(k==='text')e.textContent=v;
    else e.setAttribute(k,v===true?'':v);
  }
  if(text!=null)e.textContent=text;
  return e;
}
function add(parent){for(var i=1;i<arguments.length;i++){var c=arguments[i]; if(c!=null&&c!==false) parent.appendChild(typeof c==='string'?document.createTextNode(c):c);} return parent;}
var _toast,_toastTimer;
function toast(msg){
  if(_toast)_toast.remove();
  _toast=el('div',{class:'toast',role:'status','aria-live':'polite'},msg);
  document.body.appendChild(_toast);
  clearTimeout(_toastTimer);
  _toastTimer=setTimeout(function(){if(_toast){_toast.remove();_toast=null;}},2200);
}
function tick(color){return '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" stroke="'+(color||'#fff')+'" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';}
var TICK_ON=tick('#2a56c6');
function emblem(px){return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="'+px+'" height="'+px+'" style="display:block" role="img" aria-label="主恢復的烏陵土明"><defs><linearGradient id="uv-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a68dc"/><stop offset="1" stop-color="#1d3f99"/></linearGradient></defs><rect width="512" height="512" rx="112" fill="url(#uv-bg)"/><circle cx="200" cy="110" r="13" fill="none" stroke="#E7C98A" stroke-width="9"/><circle cx="312" cy="110" r="13" fill="none" stroke="#E7C98A" stroke-width="9"/><rect x="146" y="122" width="220" height="268" rx="26" fill="#F4E8CB" stroke="#C39A4E" stroke-width="9"/><g stroke="rgba(0,0,0,0.12)" stroke-width="1.5"><rect x="174" y="151" width="46" height="42" rx="10" fill="#E05B52"/><rect x="233" y="151" width="46" height="42" rx="10" fill="#F3C457"/><rect x="292" y="151" width="46" height="42" rx="10" fill="#37B07A"/><rect x="174" y="207" width="46" height="42" rx="10" fill="#3FBEC6"/><rect x="233" y="207" width="46" height="42" rx="10" fill="#3E7CE4"/><rect x="292" y="207" width="46" height="42" rx="10" fill="#EAF0FA"/><rect x="174" y="263" width="46" height="42" rx="10" fill="#E98A3A"/><rect x="233" y="263" width="46" height="42" rx="10" fill="#EFE7D2"/><rect x="292" y="263" width="46" height="42" rx="10" fill="#9B74D8"/><rect x="174" y="319" width="46" height="42" rx="10" fill="#2FA78E"/><rect x="233" y="319" width="46" height="42" rx="10" fill="#C26233"/><rect x="292" y="319" width="46" height="42" rx="10" fill="#63BE46"/></g></svg>';}
function btn(cls,label,onclick,attrs){var b=el('button',Object.assign({type:'button',class:'btn '+(cls||'')},attrs||{}),label||null);if(onclick)b.addEventListener('click',onclick);return b;}
function versionFoot(){return el('p',{class:'foot'},L('輔助介面，非點名系統官方功能','A helper interface, not an official feature of the attendance system')+' · v'+VERSION);}

/* ---------- 畫面 render ---------- */
var _lastRouteTracked='';
function render(){
  seed();
  var app=document.getElementById('app');
  var nav=document.getElementById('nav');
  applyLang();
  var r=currentRoute();
  var s=session();
  var st=authSnap();
  if(authUserOk(st) && !_signingOut){
    if(!(s&&s.authUser&&s.userId===st.user.id&&s.role===(st.isAdmin?'admin':'member'))){ syncAuthSession(st); s=session(); }
  } else if(s && s.authUser){
    if(st.status==='loading' && !_authWaitExpired){ s=null; r={name:'authwait',args:[]}; }
    else { clearLocalSession(); s=null; }
  } else if(!s && r.name!=='login' && st.status==='loading' && !_authWaitExpired){
    r={name:'authwait',args:[]};
  }
  if(r.name!=='authwait'){
    if(!s && r.name!=='login'){ goReplace('login'); return; }
    if(s && s.authUser && r.name==='login'){ goReplace(landingRoute(s)); return; }
    if(s && !isAdminSession(s) && ADMIN_ROUTES.indexOf(r.name)>=0){ goReplace(landingRoute(s)); return; }
    if(s && KNOWN_ROUTES.indexOf(r.name)<0){ goReplace(landingRoute(s)); return; }
  }
  var frag=document.createDocumentFragment();
  var bar=el('div',{class:'langbar'});
  if(st.status==='auth' || st.status==='anon'){
    if(st.isAdmin){
      var admBtn=el('button',{type:'button',class:'ca-bar-btn ca-bar-admin'},window.ChlifeAuth.t('admin'));
      admBtn.addEventListener('click',function(){window.ChlifeAuth.openAdminModal();});
      bar.appendChild(admBtn);
    }
    var accBtn=el('button',{type:'button',class:'ca-bar-btn'},window.ChlifeAuth.t('account'));
    accBtn.addEventListener('click',function(){window.ChlifeAuth.openAccountModal();});
    bar.appendChild(accBtn);
  }
  var lang=el('button',{type:'button',class:'langbtn','data-lang-toggle':'','aria-label':t('lang_aria')},'中 / EN');
  lang.addEventListener('click',toggleLang); bar.appendChild(lang); frag.appendChild(bar);
  // 使用紀錄：只在換頁時記一次（舊版每次重繪都送 route_view）
  var routeKey=r.name+'|'+(s?accountKey(s):'');
  if(window.ChlifeAuth && routeKey!==_lastRouteTracked){ _lastRouteTracked=routeKey; window.ChlifeAuth.track('route_view',{route:r.name}); }
  var views={login:vLogin,pair:vPair,check:vCheck,group:vGroup,scan:vScan,photo:vPhoto,me:vMe,
    zone:vZone,qr:vQR,review:vReview,add:vAdd,import:vImport,authwait:vAuthWait};
  (views[r.name]||vLogin)(frag,r.args);
  app.replaceChildren(frag);
  var hasNav=!!(s && r.name!=='login' && r.name!=='authwait');
  document.body.classList.toggle('has-nav',hasNav);
  if(hasNav) buildNav(nav,r.name,s); else { nav.replaceChildren(); _navKey=''; }
}
var KNOWN_ROUTES=['login','pair','check','group','scan','photo','me','zone','qr','review','add','import'];

function vAuthWait(app){
  var sc=el('div',{class:'screen col',style:'align-items:center;justify-content:center;text-align:center;gap:14px'});
  sc.appendChild(el('div',{class:'emblem60',html:emblem(64)}));
  sc.appendChild(el('p',{class:'muted',role:'status','aria-live':'polite'},t('checking_auth')));
  app.appendChild(sc);
}

/* ===== 登入 ===== */
var _demoOpen=false;
function vLogin(app){
  var st=authSnap();
  var s=session();
  if(CONFIG.LIFF_ID && !window.__liffResumed && st.status==='offline'){ window.__liffResumed=true; liffAutoResume(); }
  var sc=el('div',{class:'screen'});
  var hd=el('div',{class:'col',style:'align-items:center;text-align:center;gap:10px;margin:18px 0 6px'});
  hd.appendChild(el('div',{class:'emblem60',html:emblem(64)}));
  hd.appendChild(el('h1',{style:'font-size:29px;line-height:37px'},t('app')));
  hd.appendChild(el('p',{style:'font-size:15px;letter-spacing:2px;color:#33507f;font-weight:800'},t('tagline')));
  sc.appendChild(hd);
  if(s && s.authUser && authUserOk(st)){
    sc.appendChild(el('div',{style:'height:14px'}));
    sc.appendChild(identityCard(s,false));
    var go1=btn('primary',t('enter_roll'),function(){ goReplace(landingRoute(session())); },{style:'margin-top:16px;min-height:58px;font-size:18px'});
    sc.appendChild(go1);
    sc.appendChild(versionFoot());
    app.appendChild(sc); return;
  }
  if(st.status==='loading' && !_authWaitExpired){
    sc.appendChild(el('p',{class:'muted center',role:'status','aria-live':'polite',style:'margin-top:24px'},t('checking_auth')));
    app.appendChild(sc); return;
  }
  var card=el('div',{class:'card col gap12',style:'margin-top:14px'});
  card.appendChild(el('p',{class:'muted center'},t('login_intro')));
  var line=el('button',{type:'button',class:'btn line',html:'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5c0 4.1-4 7.5-9 7.5-1 0-2-.1-2.9-.4L4 21l1.3-3.6C3.9 16 3 13.9 3 11.5 3 7.4 7 4 12 4s9 3.4 9 7.5z"/></svg>'});
  line.appendChild(el('span',null,t('login_line')));
  line.addEventListener('click',function(){
    var st2=authSnap();
    if(window.ChlifeAuth && st2.status!=='offline'){ location.href='/api/auth/line/start?return_to='+encodeURIComponent((location.pathname||'/')+(location.search||'')+(location.hash||'')); return; }
    CONFIG.LIFF_ID?liffLogin():doLogin('line');
  });
  var g=el('button',{type:'button',class:'btn',html:googleG()});
  g.appendChild(el('span',null,t('login_google')));
  g.addEventListener('click',function(){
    var st2=authSnap();
    if(window.ChlifeAuth && st2.status!=='offline'){ location.href='/api/auth/google/start?return_to='+encodeURIComponent((location.pathname||'/')+(location.search||'')+(location.hash||'')); return; }
    CONFIG.GOOGLE_CLIENT_ID?googleLogin():doLogin('google');
  });
  add(card,line,g);
  sc.appendChild(card);

  var panelId='demo-panel';
  var toggle=el('button',{type:'button',class:'demo-toggle','aria-expanded':_demoOpen?'true':'false','aria-controls':panelId,'data-demo-toggle':''});
  var panel=el('div',{id:panelId,class:'demo-panel col'+(_demoOpen?'':' hide')});
  function setToggle(){ toggle.textContent=(_demoOpen?t('demo_hide'):t('demo_show'))+(_demoOpen?' ▴':' ▾'); toggle.setAttribute('aria-expanded',_demoOpen?'true':'false'); panel.classList.toggle('hide',!_demoOpen); }
  setToggle();
  var demo=el('div',{class:'card col gap10'});
  demo.appendChild(el('label',null,t('demo')));
  DEMO_ACCOUNTS.forEach(function(a){
    var b=el('button',{type:'button',class:'btn sm','data-demo':a.id,style:'justify-content:space-between'});
    add(b,el('span',null,LANG==='en'?DEMO_EN[a.id]:a.name),el('span',{'aria-hidden':'true',style:'color:#5d6b84'},'›'));
    b.addEventListener('click',function(){ pickDemo(a); });
    demo.appendChild(b);
  });
  panel.appendChild(demo);
  var reset=el('button',{type:'button',class:'tiny',style:'margin-top:14px;min-height:44px;text-decoration:underline;align-self:center'},L('重設示範資料','Reset demo data'));
  reset.addEventListener('click',function(){ store.set('att_seed_v',0); clearLocalSession(); seed(); toast(L('已重設','Demo data reset')); });
  panel.appendChild(reset);
  toggle.addEventListener('click',function(){ _demoOpen=!_demoOpen; setToggle(); });
  add(sc,toggle,panel);
  var pv=el('p',{class:'foot'}); pv.appendChild(el('a',{href:'help.html'},L('使用說明','Help'))); pv.appendChild(document.createTextNode(' · ')); pv.appendChild(el('a',{href:'privacy.html'},L('隱私權政策','Privacy policy'))); sc.appendChild(pv);
  sc.appendChild(versionFoot());
  app.appendChild(sc);
}
function googleG(){return '<svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';}
function doLogin(provider){
  setSession({id:"guest",name:provider==='line'?"恩典 Grace":"Grace Chen",level:"member",role:"member",provider:provider,scopeId:null});
  store.set('att_me_member',null);
  go('pair');
}
function identityCard(s,withActions){
  var card=el('div',{class:'card col gap12','data-identity':''});
  card.appendChild(el('label',null,s&&s.authUser?t('signed_in_as'):t('my_identity')));
  var who=el('div',{class:'whoami'});
  who.appendChild(el('div',{class:'av','aria-hidden':'true'},String((s&&s.name)||'?').slice(0,1).toUpperCase()));
  var txt=el('div',{class:'col',style:'min-width:0;flex:1'});
  txt.appendChild(el('div',{class:'nm'},(s&&!s.authUser&&LANG==='en'&&DEMO_EN[s.id])||(s&&s.name)||''));
  var src=s&&s.authUser?(s.provider==='line'?'LINE':s.provider==='google'?'Google':''):t('src_demo');
  txt.appendChild(el('div',{class:'tiny',style:'overflow-wrap:anywhere'},[roleLabel(s),src,s&&s.authUser?s.email:''].filter(Boolean).join(' · ')));
  add(who,txt); card.appendChild(who);
  if(withActions){
    var g=el('div',{class:'grid2'});
    if(s&&s.authUser) g.appendChild(btn('sm',t('account_btn'),function(){ if(window.ChlifeAuth) window.ChlifeAuth.openAccountModal(); }));
    else g.appendChild(btn('sm',t('switch_demo'),function(){ clearLocalSession(); _demoOpen=true; go('login'); }));
    g.appendChild(btn('sm danger',t('logout'),signOutAll,{'data-signout':''}));
    card.appendChild(g);
  }
  return card;
}
function pickDemo(a){
  if(authUserOk(authSnap())) return;
  setSession(a);
  if(a.level==="member") store.set('att_me_member',getMembers()[0].id);
  else store.set('att_me_member',null);
  go('check');
}

/* ===== 配對名字 ===== */
function vPair(app){
  var s=session();
  var sc=el('div',{class:'screen col gap16'});
  sc.appendChild(el('p',{class:'kicker'},L('配對名字','Link your name')));
  sc.appendChild(el('h1',null,L('名單上哪一位是你？','Which one on the roster is you?')));
  sc.appendChild(el('p',{class:'muted'},L('依你的名稱「'+(s.name||'')+'」找到這幾位，請選一位。','We found these people matching your name “'+(s.name||'')+'”. Please pick one.')));
  var all=getMembers();
  var cand=all.slice(0,3);
  var picked={id:cand[0]&&cand[0].id};
  var box=el('div',{class:'col gap10'});
  function draw(list){
    box.replaceChildren();
    list.forEach(function(m,i){
      var on=picked.id===m.id;
      var b=el('button',{type:'button',class:'tile'+(on?' on':''),'aria-pressed':on?'true':'false'});
      b.appendChild(el('span',{class:'mark',html:on?TICK_ON:''}));
      var c=el('span',{class:'col',style:'flex:1;min-width:0'});
      add(c,el('span',{class:'tname'},m.name),el('span',{class:'tsub'},[m.hall,m.xiao,m.pai,lbl(m.sex)].filter(Boolean).join(' · ')));
      b.appendChild(c);
      if(list===cand) b.appendChild(el('span',{class:'pill'},i===0?L('名字相同','Same name'):L('名字相近','Similar name')));
      b.addEventListener('click',function(){picked.id=m.id;draw(list);});
      box.appendChild(b);
    });
    if(!list.length) box.appendChild(el('div',{class:'empty'},L('找不到符合的名字','No matching names')));
  }
  draw(cand);
  sc.appendChild(box);
  var searchWrap=el('div',{class:'col gap8 hide'});
  var q=el('input',{type:'search',placeholder:L('輸入名字搜尋','Type a name to search'),'aria-label':L('搜尋名字','Search names'),autocomplete:'off'});
  q.addEventListener('input',function(){ var v=q.value.trim(); draw(v?all.filter(function(m){return m.name.indexOf(v)>=0;}).slice(0,8):cand); });
  searchWrap.appendChild(q);
  var g=el('div',{class:'grid2'});
  g.appendChild(btn('sm',L('搜尋其他名字','Search other names'),function(){ searchWrap.classList.remove('hide'); q.focus(); }));
  g.appendChild(btn('sm',L('名單上沒有我','I’m not listed'),function(){go('me');}));
  add(sc,g,searchWrap);
  var info=el('div',{class:'card col gap12'});
  var r1=el('div',{class:'row'}); add(r1,el('span',{class:'pill ok'},L('你確認','You confirm')),el('span',{class:'muted'},L('選出自己的名字','Pick your own name')));
  var r2=el('div',{class:'row'}); add(r2,el('span',{class:'pill warn'},L('區負責覆核','Leader reviews')),el('span',{class:'muted'},L('通過後才算連結成功','The link is complete once approved')));
  add(info,r1,r2); sc.appendChild(info);
  sc.appendChild(btn('primary',L('就是我，送出確認','That’s me — submit'),function(){
    var m=memberById(picked.id); if(!m) return;
    var ss=session();
    var pend=store.get('att_pending',[]).slice();
    pend.push({kind:'pair',memberId:m.id,memberName:m.name,pai:m.xiao+' '+m.pai,from:(ss.provider==='google'?'Google':'LINE')+'「'+ss.name+'」',ts:Date.now()});
    store.set('att_pending',pend);
    mergeSelfRecords(ss,m.id);
    store.set('att_me_member',m.id);
    if(ss&&(ss.authUser||ss.provider)){var map=Object.assign({},store.get('att_bindmap',{}));map[pairKey(ss)]=m.id;store.set('att_bindmap',map);}
    var next={}; for(var k in ss) next[k]=ss[k];
    if(!isAdminSession(ss)){ next.level="member"; next.role="member"; }
    next.pendingName=m.name;
    setSession(next);
    toast(L('已送出，等區負責弟兄覆核','Submitted. Waiting for a leader to review.'));
    go('check');
  }));
  sc.appendChild(el('p',{class:'tiny center'},L('這裏只會看到姓名和所在的排，看不到別人的電話、生日等資料。','You can only see names and groups here — not other people’s phone numbers, birthdays, or other details.')));
  app.appendChild(sc);
}
/* 配對前記在帳號上的自己點名：合併到名單上的名字（同一聚會同一週不重複） */
function selfAcctId(s){return 'acct:'+accountKey(s);}
function mergeSelfRecords(s,memberId){
  var from=selfAcctId(s)+'|', a=getAtt(), next={}, changed=false;
  Object.keys(a).forEach(function(k){
    if(k.indexOf(from)===0){ changed=true; var nk=memberId+'|'+k.slice(from.length); if(!a[nk]&&!next[nk]) next[nk]=a[k]; }
    else if(!(k in next)) next[k]=a[k];
  });
  if(changed) setAtt(next);
}

/* ===== 共用：週切換 ===== */
function weekSeg(stateKey,onChange){
  var nw=nowWeek(), lw=lastWeekOf(nw);
  var wk=store.get(stateKey,null);
  if(!wk||!((wk.y===nw.year&&wk.w===nw.week)||(wk.y===lw.year&&wk.w===lw.week))) wk={y:nw.year,w:nw.week};
  var box=el('div',{class:'col gap6'});
  var seg=el('div',{class:'seg',role:'group','aria-label':L('週次','Week')});
  var bLast=el('button',{type:'button'},t('week_last'));
  var bThis=el('button',{type:'button'},t('week_this'));
  var label=el('div',{class:'tiny center'});
  var warn=el('div',{class:'card warn',style:'font-size:14px;line-height:21px;padding:12px 14px'});
  add(warn,el('b',null,L('正在補點上週。','You’re filling in last week. ')),L('補點會改到已統計的數字，區負責弟兄會收到通知。','This changes numbers already counted, so your leader will be notified.'));
  function paint(){
    var isThis=(wk.y===nw.year&&wk.w===nw.week);
    bThis.className=isThis?'sel':''; bLast.className=isThis?'':'sel';
    bThis.setAttribute('aria-pressed',isThis?'true':'false'); bLast.setAttribute('aria-pressed',isThis?'false':'true');
    label.textContent=weekLabel(wk.y,wk.w);
    warn.classList.toggle('hide',isThis);
  }
  bLast.addEventListener('click',function(){ wk={y:lw.year,w:lw.week}; store.set(stateKey,wk); paint(); onChange(wk); });
  bThis.addEventListener('click',function(){ wk={y:nw.year,w:nw.week}; store.set(stateKey,wk); paint(); onChange(wk); });
  add(seg,bLast,bThis); add(box,seg,label,warn); paint();
  return {el:box,get:function(){return wk;}};
}

/* ===== 共用：四層聯動選單（召會 → 會所 → 小區 → 小排） =====
   mode 'filter'：可選「全部」，上層由權限鎖定；mode 'mine'：個人單位，上層變動時下層重設為第一個有效選項 */
function makeCascade(opts){
  var mode=opts.mode||'filter';
  var lock=opts.lock||{};
  var val={hall:'',xiao:'',pai:''};
  var wrap=el('div',{class:'cascade','data-cascade':mode});
  function fld(key,labelText){
    var f=el('div',{class:'fld'});
    var id='cs-'+mode+'-'+key;
    f.appendChild(el('label',{'for':id},labelText));
    var s=el('select',{id:id,'data-level':key});
    f.appendChild(s); wrap.appendChild(f); return s;
  }
  var sChurch=fld('church',t('u_church')), sHall=fld('hall',t('u_hall')), sXiao=fld('xiao',t('u_xiao')), sPai=fld('pai',t('u_pai'));
  function fill(s,list,value){
    var frag=document.createDocumentFragment();
    list.forEach(function(o){ var op=el('option',{value:o[0]},o[1]); if(o[0]===value) op.selected=true; frag.appendChild(op); });
    s.replaceChildren(frag); s.value=value;
  }
  function hallList(){return getTree().children.filter(function(h){return !lock.hall||h.name===lock.hall;});}
  function xiaoList(){var h=hallByName(val.hall);return h?h.children.filter(function(x){return !lock.xiao||x.name===lock.xiao;}):[];}
  function recompute(){
    fill(sChurch,[[UNITS.church,lbl(UNITS.church)]],UNITS.church);
    var hs=hallList().map(function(h){return [h.name,h.name];});
    if(lock.hall){ val.hall=lock.hall; }
    else if(mode==='filter') hs.unshift(['',t('u_all_hall')]);
    else if(!val.hall) hs.unshift(['',t('u_pick_hall')]);
    if(val.hall&&!hs.some(function(o){return o[0]===val.hall;})) val.hall=hs[0]?hs[0][0]:'';
    fill(sHall,hs,val.hall); sHall.disabled=!!lock.hall;
    var xs=xiaoList().map(function(x){return [x.name,x.name];});
    if(!val.hall){ fill(sXiao,[['',mode==='filter'?t('u_all_xiao'):t('u_pick_first')]],''); sXiao.disabled=true; val.xiao=''; }
    else{
      if(lock.xiao) val.xiao=lock.xiao;
      else if(mode==='filter') xs.unshift(['',t('u_all_xiao')]);
      if(!xs.some(function(o){return o[0]===val.xiao;})) val.xiao=xs[0]?xs[0][0]:'';
      fill(sXiao,xs,val.xiao); sXiao.disabled=!!lock.xiao||xs.length<1;
    }
    if(!val.xiao){ fill(sPai,[['',mode==='filter'?t('u_all_pai'):t('u_pick_first')]],''); sPai.disabled=true; val.pai=''; }
    else{
      var ps=paiOptions(val.hall,val.xiao).map(function(p){return [p,p];});
      if(mode==='filter') ps.unshift(['',t('u_all_pai')]);
      if(!ps.some(function(o){return o[0]===val.pai;})) val.pai=ps[0]?ps[0][0]:'';
      fill(sPai,ps,val.pai); sPai.disabled=false;
    }
  }
  function onSel(level){
    return function(e){
      var v=e.target.value;
      if(level==='hall'){ val.hall=v; val.xiao=''; val.pai=''; }
      else if(level==='xiao'){ val.xiao=v; val.pai=''; }
      else if(level==='pai'){ val.pai=v; }
      recompute();
      if(opts.onChange) opts.onChange(get());
    };
  }
  sHall.addEventListener('change',onSel('hall'));
  sXiao.addEventListener('change',onSel('xiao'));
  sPai.addEventListener('change',onSel('pai'));
  function get(){return {church:UNITS.church,hall:val.hall,xiao:val.xiao,pai:val.pai};}
  function set(v){ v=v||{}; val.hall=v.hall||''; val.xiao=v.xiao||''; val.pai=v.pai||''; recompute(); }
  set(opts.value);
  return {el:wrap,get:get,set:set};
}

/* ===== 第 1 頁：自己點名（每一個人，包含區負責、大區負責、會所管理員） ===== */
function vCheck(app){
  var s=session();
  var meId=store.get('att_me_member',null);
  var me=memberById(meId);
  var selfId=me?me.id:selfAcctId(s);
  var unit=myUnit(s);
  var sc=el('div',{class:'screen col gap14','data-page':'self'});
  // 頁首：自己的名字與所屬單位
  var head=el('div',{class:'pagehead'});
  var hc=el('div',{class:'col gap6'});
  hc.appendChild(el('p',{class:'kicker'},t('my_check')));
  hc.appendChild(el('h1',{'data-self-name':''},me?me.name:((LANG==='en'&&!s.authUser&&DEMO_EN[s.id])||s.name||'')));
  if(unit) hc.appendChild(el('div',{class:'unitline','data-self-unit':''},unitText(unit)));
  head.appendChild(hc);
  var countPill=el('span',{class:'pill badge-live','data-self-count':'','aria-live':'polite'});
  head.appendChild(countPill);
  sc.appendChild(head);
  if(!unit){
    var uc=el('div',{class:'card warn row','data-unit-missing':'',style:'padding:12px 14px'});
    add(uc,el('div',{style:'flex:1;font-weight:800;font-size:14px'},t('unit_unset')),btn('sm auto',t('unit_go'),function(){go('me');}));
    sc.appendChild(uc);
  }
  if(!me){
    var pc=el('div',{class:'card col gap10'});
    add(pc,el('h2',null,t('not_paired')),el('p',{class:'muted'},t('self_unpaired')));
    pc.appendChild(btn('sm',t('go_pair'),function(){go('pair');}));
    sc.appendChild(pc);
  }
  var week=weekSeg('att_check_week',function(){ paintAll(); });
  sc.appendChild(week.el);
  // 聚會勾選卡（9 種）＋即時已點數
  var grid=el('div',{class:'grid2','data-self-list':'',role:'group','aria-label':L('本週聚會','This week’s meetings')});
  var tiles={};
  MEETINGS.forEach(function(ty){
    var tile=el('button',{type:'button',class:'tile big','data-type':ty,'aria-pressed':'false'});
    var mark=el('span',{class:'mark'});
    var c=el('span',{class:'col',style:'min-width:0'});
    var nm=el('span',{class:'tname'},lbl(ty)), sub=el('span',{class:'tsub'});
    add(c,nm,sub); add(tile,mark,c);
    tiles[ty]={el:tile,mark:mark,sub:sub};
    grid.appendChild(tile);
  });
  var sum=el('div',{class:'tile sum big','aria-hidden':'true'});
  var sumN=el('div',{class:'n'}); add(sum,sumN,el('div',{class:'tsub'},t('self_done_n')));
  grid.appendChild(sum);
  sc.appendChild(grid);
  var live=el('p',{class:'sr-only',role:'status','aria-live':'polite'});
  sc.appendChild(live);
  function paintTile(ty,rec){
    var T=tiles[ty], on=!!rec;
    if(T.el.classList.contains('on')!==on){ T.el.classList.toggle('on',on); T.mark.innerHTML=on?TICK_ON:''; }
    T.el.setAttribute('aria-pressed',on?'true':'false');
    T.sub.textContent=rec?(rec.status==='done'?t('done'):t('wait')):t('notyet');
  }
  var count=0;
  function paintCount(){
    sumN.textContent=L(count+' 項',count+(count===1?' item':' items'));
    countPill.textContent=t('self_done_n')+' '+count+' '+t('self_items');
    countPill.className='pill badge-live'+(count?' ok':'');
  }
  function paintAll(){
    var a=getAtt(), wk=week.get(); count=0;
    MEETINGS.forEach(function(ty){ var rec=a[attKey(selfId,ty,wk.y,wk.w)]; if(rec) count++; paintTile(ty,rec); });
    paintCount();
  }
  // 事件委派：一個監聽器處理 9 張卡；點名只更新那一張卡與計數
  grid.addEventListener('click',function(e){
    var tile=e.target.closest('.tile[data-type]'); if(!tile) return;
    var ty=tile.getAttribute('data-type'), wk=week.get(), k=attKey(selfId,ty,wk.y,wk.w);
    var a=getAtt(), nextOn=!a[k];
    if(nextOn){ a[k]=newRec('self'); count++; } else { delete a[k]; count--; }
    setAtt(a);
    paintTile(ty,a[k]); paintCount();
    live.textContent=lbl(ty)+' '+(nextOn?t('self_on'):t('self_off'));
    if(window.ChlifeAuth) window.ChlifeAuth.track('check_toggle',{route:'check',target:ty,on:nextOn});
  });
  paintAll();
  sc.appendChild(el('p',{class:'tiny center'},t('self_tap')));
  sc.appendChild(actionPair());
  sc.appendChild(versionFoot());
  app.appendChild(sc);
}
/* 底部兩個前往其他頁的按鈕：合照（暖琥珀）／聚會 QR（靛紫），功能不同、顏色不同 */
function actionPair(){
  var admin=isAdminSession(session());
  var g=el('div',{class:'actions2','data-actions':''});
  var ph=btn('amber',null,function(){go('photo');},{'data-action':'photo',html:icCam()});
  ph.appendChild(el('span',null,t('roll_photo')));
  var qr=btn('indigo','',function(){go(admin?'qr':'scan');},{'data-action':admin?'qr':'scan',html:icQ(22)});
  qr.appendChild(el('span',null,admin?t('roll_qr'):t('roll_scan')));
  add(g,ph,qr);
  return g;
}

/* ===== 第 2 頁：全區點名（區負責／大區負責／會所管理員） ===== */
function defaultMeeting(){
  var d=new Date().getDay();
  for(var k in DEFAULT_DAY){ if(DEFAULT_DAY[k]===d) return k; }
  return "主日";
}
function groupFilterKey(s){return 'att_group_filter:'+accountKey(s);}
function vGroup(app){
  var acc=session();
  var sf=scopeFilter(acc)||{hall:'\u0000'};
  var lock={hall:sf.hall||'',xiao:sf.xiao||''};
  var saved=store.get(groupFilterKey(acc),null);
  var mine=myUnit(acc);
  var start=saved||(mine?{hall:mine.hall,xiao:mine.xiao,pai:mine.pai}:{});
  var type=store.get('att_roll_type',null); if(MEETINGS.indexOf(type)<0) type=defaultMeeting();
  var sc=el('div',{class:'screen col gap12','data-page':'group'});
  var head=el('div',{class:'pagehead'});
  var hc=el('div',{class:'col gap6'});
  add(hc,el('p',{class:'kicker'},scopeName(acc)+' · '+roleLabel(acc)),el('h1',null,t('roll_title')));
  head.appendChild(hc);
  var pill=el('span',{class:'pill badge-live','data-roll-count':'','aria-live':'polite'});
  head.appendChild(pill);
  sc.appendChild(head);
  // 四層聯動篩選（預設帶入「我的」設定）
  var unitCard=el('div',{class:'card col gap10',style:'padding:14px'});
  var cascade=makeCascade({mode:'filter',lock:lock,value:start,onChange:function(v){ store.set(groupFilterKey(acc),{hall:v.hall,xiao:v.xiao,pai:v.pai}); buildList(); }});
  unitCard.appendChild(cascade.el);
  sc.appendChild(unitCard);
  var week=weekSeg('att_roll_week',function(){ repaintStates(); });
  sc.appendChild(week.el);
  var chips=el('div',{class:'chipbar scroll',role:'group','aria-label':t('roll_meeting')});
  MEETINGS.forEach(function(ty){
    var c=el('button',{type:'button',class:'chip'+(type===ty?' on':''),'aria-pressed':type===ty?'true':'false','data-meeting':ty},lbl(ty));
    chips.appendChild(c);
  });
  chips.addEventListener('click',function(e){
    var c=e.target.closest('.chip[data-meeting]'); if(!c) return;
    type=c.getAttribute('data-meeting'); store.set('att_roll_type',type);
    Array.prototype.forEach.call(chips.children,function(x){ var on=x===c; x.classList.toggle('on',on); x.setAttribute('aria-pressed',on?'true':'false'); });
    repaintStates();
    try{ c.scrollIntoView({block:'nearest',inline:'nearest'}); }catch(err){}
  });
  sc.appendChild(chips);
  // 目前選的聚會捲進可視範圍
  setTimeout(function(){ var on=chips.querySelector('.chip.on'); if(on&&on.offsetLeft>chips.clientWidth-40) chips.scrollLeft=on.offsetLeft-12; },0);
  var search=el('div',{class:'search'});
  search.appendChild(el('span',{html:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4a5872" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>'}));
  var q=el('input',{type:'search',placeholder:t('roll_search'),'aria-label':t('roll_search'),autocomplete:'off','data-roll-search':''});
  search.appendChild(q);
  sc.appendChild(search);
  var listBox=el('div',{class:'col gap10'});
  var grid=el('div',{class:'grid2','data-roll-list':''});
  var empty=el('div',{class:'empty hide','data-roll-empty':''});
  add(empty,el('b',null,t('roll_empty')),t('roll_empty_hint'));
  add(listBox,empty,grid);
  sc.appendChild(listBox);
  var live=el('p',{class:'sr-only',role:'status','aria-live':'polite'});
  sc.appendChild(live);

  var mem=[], byId={}, tileOf={}, done=0;
  function tsubText(m,f){ return [f.xiao?'':m.xiao,f.pai?'':m.pai,lbl(m.group)].filter(Boolean).join(' · '); }
  function buildList(){
    var f=cascade.get();
    var base=membersInScope(acc);
    mem=base.filter(function(m){return memberUnitMatch(m,f);});
    byId={}; tileOf={};
    var frag=document.createDocumentFragment();
    mem.forEach(function(m){
      byId[m.id]=m;
      var tile=el('button',{type:'button',class:'tile','data-mid':m.id,'aria-pressed':'false'});
      var mark=el('span',{class:'mark'});
      var c=el('span',{class:'col',style:'min-width:0'});
      add(c,el('span',{class:'tname'},m.name),el('span',{class:'tsub'},tsubText(m,f)));
      add(tile,mark,c);
      tileOf[m.id]=tile;
      frag.appendChild(tile);
    });
    grid.replaceChildren(frag);
    empty.classList.toggle('hide',mem.length>0);
    repaintStates();
    applySearch();
  }
  function setTile(tile,on){
    if(tile.classList.contains('on')===on) return;
    tile.classList.toggle('on',on);
    tile.setAttribute('aria-pressed',on?'true':'false');
    tile.firstChild.innerHTML=on?TICK_ON:'';
  }
  function repaintStates(){
    var a=getAtt(), wk=week.get(); done=0;
    mem.forEach(function(m){ var on=!!a[attKey(m.id,type,wk.y,wk.w)]; if(on) done++; setTile(tileOf[m.id],on); });
    paintCount();
  }
  function paintCount(){
    pill.textContent=t('roll_done')+' '+done+' / '+mem.length+' '+t('roll_people');
    pill.className='pill badge-live'+(done?' ok':'');
  }
  function applySearch(){
    var v=q.value.trim().toLowerCase();
    mem.forEach(function(m){ tileOf[m.id].classList.toggle('hide',!!v&&String(m.name).toLowerCase().indexOf(v)<0); });
  }
  q.addEventListener('input',applySearch);
  // 點名：事件委派＋只更新被點的卡與計數（O(1)），不重繪整頁、不跳回頂端
  grid.addEventListener('click',function(e){
    var tile=e.target.closest('.tile[data-mid]'); if(!tile) return;
    var mid=tile.getAttribute('data-mid'), wk=week.get(), k=attKey(mid,type,wk.y,wk.w);
    var a=getAtt(), nextOn=!a[k];
    if(nextOn){ a[k]=newRec('leader'); done++; } else { delete a[k]; done--; }
    setAtt(a);
    setTile(tile,nextOn); paintCount();
    var m=byId[mid]; live.textContent=(m?m.name:'')+' '+(nextOn?t('self_on'):t('self_off'));
    if(window.ChlifeAuth) window.ChlifeAuth.track('check_toggle',{route:'group',target:type,on:nextOn});
  });
  buildList();
  sc.appendChild(actionPair());
  sc.appendChild(versionFoot());
  app.appendChild(sc);
}

/* ===== 掃碼（永久 QR：只編類型＋範圍，掃時落到當週） ===== */
function vScan(app,args){
  var sc=el('div',{class:'screen col gap16'});
  if(!args || !args[0]){
    sc.appendChild(el('p',{class:'kicker'},t('nav_scan')));
    sc.appendChild(el('h1',null,t('roll_scan')));
    sc.appendChild(el('p',{class:'muted'},L('對準聚會的 QR code，掃到就自動點名。','Point at the meeting’s QR code and you’re checked in automatically. ')+t('permanent')+L('。','.')));
    var frame=el('div',{class:'card flat',style:'aspect-ratio:1;display:flex;align-items:center;justify-content:center;text-align:center'});
    frame.appendChild(el('div',{class:'tiny'},L('相機畫面（示範：點下面任一聚會模擬掃到永久碼）','Camera view (Demo: tap a meeting below to simulate scanning its permanent code)')));
    sc.appendChild(frame);
    var sim=el('div',{class:'chipbar'});
    ["主日","禱告","小排","晨興"].forEach(function(ty){
      var c=el('button',{type:'button',class:'chip'},L('掃到：','Scan: ')+lbl(ty));
      c.addEventListener('click',function(){go('scan/'+encodeURIComponent(ty));});
      sim.appendChild(c);
    });
    sc.appendChild(sim);
    app.appendChild(sc); return;
  }
  var type; try{ type=decodeURIComponent(args[0]); }catch(e){ type=''; }
  if(MEETINGS.indexOf(type)<0){ sc.appendChild(el('div',{class:'empty'},L('這不是有效的聚會 QR code','This is not a valid meeting QR code'))); sc.appendChild(btn('primary',L('回自己點名','Back to my check-in'),function(){go('check');})); app.appendChild(sc); return; }
  var s=session();
  var me=memberById(store.get('att_me_member',null));
  var selfId=me?me.id:selfAcctId(s);
  var nw=nowWeek();
  var a=getAtt(), k=attKey(selfId,type,nw.year,nw.week);
  if(!a[k]){a[k]=newRec('qr');setAtt(a);if(window.ChlifeAuth)window.ChlifeAuth.track('qr_scan',{route:'scan',target:type});}
  var top=el('div',{class:'col',style:'align-items:center;text-align:center;gap:10px;margin-top:10px'});
  top.appendChild(el('div',{html:'<svg width="88" height="88" viewBox="0 0 96 96" fill="none" aria-hidden="true"><circle cx="48" cy="48" r="48" fill="#2a56c6"/><path d="M28 50l14 14 26-30" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>'}));
  add(top,el('h1',null,L('點名完成','You’re checked in')),el('p',{class:'muted'},L('永久碼解析為本週，已幫你點上','The permanent code was applied to this week.')));
  sc.appendChild(top);
  var card=el('div',{class:'card col gap10'});
  var r=el('div',{class:'row'}); add(r,el('div',{style:'flex:1;font-size:22px;font-weight:900'},lbl(type)),el('span',{class:'pill ok'},t('done')));
  card.appendChild(r);
  var sep=L('　',': ');
  var info=el('div',{class:'tiny',style:'line-height:24px'});
  [[L('姓名','Name'),me?me.name:(s.name||'-')],[L('時間','Time'),new Date().toLocaleString(L('zh-TW','en-US'),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})],
   [L('週次','Week'),weekLabel(nw.year,nw.week)],[L('單位','Unit'),me?unitText({hall:me.hall,xiao:me.xiao,pai:me.pai}):(unitText(myUnit(s))||'-')]].forEach(function(p){ info.appendChild(el('div',null,p[0]+sep+p[1])); });
  card.appendChild(info);
  sc.appendChild(card);
  sc.appendChild(btn('primary',L('看我這一週','See my week'),function(){go('check');}));
  sc.appendChild(btn('danger',L('點錯了，取消這一筆','Wrong one — cancel this check-in'),function(){var aa=getAtt();delete aa[k];setAtt(aa);toast(L('已取消','Canceled'));go('scan');}));
  sc.appendChild(el('p',{class:'tiny center'},L('這是永久碼：下週再掃，會自動落到下一週的「'+type+'」。','This is a permanent code: scan it again next week and it will count for next week’s “'+lbl(type)+'”.')));
  app.appendChild(sc);
}

/* ===== 合照辨識（示範） ===== */
function vPhoto(app){
  var s=session();
  var sc=el('div',{class:'screen col gap12'});
  var tb=el('div',{class:'topbar'});
  var back=el('button',{type:'button',class:'back','aria-label':L('返回','Back')},'‹'); back.addEventListener('click',function(){ history.length>1?history.back():go('check'); });
  add(tb,back,el('h1',null,L('合照點名','Group photo check-in')));
  sc.appendChild(tb);
  sc.appendChild(el('p',{class:'muted'},L('主日 · 本週 · ','Lord’s Day · This week · ')+(isAdminSession(s)?scopeName(s):L('只有自己','Only me'))));
  sc.appendChild(el('div',{class:'card flat',style:'aspect-ratio:2;display:flex;align-items:center;justify-content:center;color:#4a5872;font-weight:800'},L('上傳合照（示範）','Upload a group photo (demo)')));
  var found=membersInScope(s).slice(0,6);
  var unsure={ok:false};
  sc.appendChild(el('p',{style:'font-weight:800'},L('找到 8 張臉：認出 '+found.length+' 位、1 位請確認、1 位認不出','Found 8 faces: '+found.length+' recognized, 1 needs your confirmation, 1 not recognized')));
  var chips=el('div',{class:'chipbar'});
  found.forEach(function(m){chips.appendChild(el('span',{class:'chip on static'},m.name));});
  sc.appendChild(chips);
  if(found.length){
    var uc=el('div',{class:'card warn'});
    var row=el('div',{class:'row'});
    var txt=el('div',{style:'flex:1;min-width:0'}); add(txt,el('div',{class:'tiny',style:'color:#7a3b0a;font-weight:800'},L('右上這位不太確定','Not sure about the person at top right')),el('div',{style:'font-weight:800;font-size:17px'},L('是 '+found[0].name+' 嗎？','Is this '+found[0].name+'?')));
    var yes=btn('sm auto primary',L('是','Yes'),function(){unsure.ok=true;yes.setAttribute('aria-pressed','true');no.setAttribute('aria-pressed','false');toast(L('已確認','Confirmed'));});
    var no=btn('sm auto',L('不是','No'),function(){unsure.ok=false;no.setAttribute('aria-pressed','true');yes.setAttribute('aria-pressed','false');toast(L('已略過','Skipped'));});
    add(row,txt,yes,no); uc.appendChild(row); sc.appendChild(uc);
  }
  sc.appendChild(btn('amber',L('確認 '+found.length+' 位，點上主日','Confirm '+found.length+' and check in for Lord’s Day'),function(){
    var a=getAtt(), nw=nowWeek();
    found.forEach(function(m){ var k=attKey(m.id,"主日",nw.year,nw.week); if(!a[k]) a[k]=newRec('face'); });
    setAtt(a); if(window.ChlifeAuth) window.ChlifeAuth.track('photo_checkin',{route:'photo',count:found.length});
    toast(L('已點上 '+found.length+' 位','Checked in '+found.length+' people')); go(isAdminSession(session())?'group':'check');
  },{disabled:found.length?null:true}));
  sc.appendChild(el('p',{class:'tiny center'},L('只比對自己同意登錄臉部的人。合照比對完就刪除，不會留存。未成年需家長同意。','Only people who opted in to face matching are compared. The photo is deleted right after matching and never kept. Minors need a parent’s consent.')));
  app.appendChild(sc);
}

/* ===== 我的資料（含「我的召會單位」四層設定） ===== */
function vMe(app){
  var s=session();
  var meId=store.get('att_me_member',null);
  var linkedMember=memberById(meId);
  var me=linkedMember||{name:s.name,sex:"姊妹",group:"青職",identity:"聖徒",birth:"",baptism:"",face:0};
  var sc=el('div',{class:'screen col gap16'});
  var h=el('div',{class:'row'}); h.appendChild(el('h1',{style:'flex:1'},t('myinfo')));
  if(!isAdminSession(s)) h.appendChild(el('span',{class:'pill '+(linkedMember?'ok':'warn')},linkedMember?t('linked_roster'):t('unlinked_roster')));
  sc.appendChild(h);
  sc.appendChild(identityCard(s,true));
  // 我的召會單位
  var uc=el('div',{class:'card col gap12','data-my-unit':''});
  var ut=el('div',{class:'card-title'}); ut.appendChild(el('h2',null,t('my_unit')));
  var status=el('span',{class:'pill','data-unit-status':''});
  ut.appendChild(status); uc.appendChild(ut);
  uc.appendChild(el('p',{class:'tiny'},t('my_unit_hint')));
  var cur=myUnit(s);
  var cascade=makeCascade({mode:'mine',value:cur||{}});
  uc.appendChild(cascade.el);
  function paintStatus(){ var u=validUnit(store.get(unitKey(s),null)); status.textContent=u?unitText(u):t('unit_unset'); status.className='pill'+(u?' ok':' warn'); }
  paintStatus();
  uc.appendChild(btn('primary',t('unit_save'),function(){
    var u=validUnit(cascade.get());
    if(!u){ toast(t('unit_need')); return; }
    store.set(unitKey(s),u);
    store.del(groupFilterKey(s)); // 全區點名改用新的預設單位
    paintStatus();
    if(window.ChlifeAuth) window.ChlifeAuth.track('unit_save',{route:'me',target:u.hall});
    if(s.authUser){ saveServerUnit(s,u).then(function(ok){ toast(t('unit_saved')+' · '+(ok?t('unit_synced'):t('unit_local'))); }); }
    else toast(t('unit_saved')+' · '+t('unit_local'));
  },{'data-unit-save':''}));
  sc.appendChild(uc);
  if(!linkedMember) sc.appendChild(btn('',t('go_pair'),function(){go('pair');}));
  // 人臉（示範）
  var face=el('div',{class:'card col gap12'});
  var faceN=Math.max(0,Math.min(5,me.face||0));
  var fr=el('div',{class:'row'}); add(fr,el('h2',{style:'flex:1'},L('用合照幫我點名','Check me in from group photos')),el('span',{class:'pill '+(faceN?'ok':'')},faceN?L('已開','On'):L('未開','Off')));
  face.appendChild(fr);
  face.appendChild(el('p',{class:'muted'},L('自願開啟。拍 5 個角度，只存比對數值、不存照片；隨時可關掉並刪除。未成年需家長同意。','Optional. Take 5 angles; only matching data is stored, never the photos. You can turn it off and delete it anytime. Minors need a parent’s consent.')));
  var angles=LANG==='en'?["Front","Left","Right","Chin up","Glasses"]:["正面","偏左","偏右","抬頭","戴眼鏡"];
  var fg=el('div',{class:'grid3',style:'grid-template-columns:repeat(5,minmax(0,1fr));text-align:center'});
  angles.forEach(function(a,i){ var done=i<faceN; var c=el('div',{class:'col',style:'align-items:center;gap:6px;font-size:12px;color:#2b3a58'}); add(c,el('div',{class:'facecircle '+(done?'done':'todo'),html:done?tick('#fff'):''}),a); fg.appendChild(c); });
  face.appendChild(fg);
  function setFace(n){ if(!linkedMember){ toast(L('請先配對名字','Please link your name first')); return; } var ms=getMembers().map(function(m){return m.id===linkedMember.id?Object.assign({},m,{face:n}):m;}); setMembers(ms); render(); }
  var fb=el('div',{class:'grid2'});
  add(fb,btn('sm primary',L('繼續拍（'+faceN+'／5）','Continue ('+faceN+'/5)'),function(){setFace(Math.min(5,faceN+1));}),btn('sm danger',L('刪除臉部資料','Delete face data'),function(){setFace(0);toast(L('已刪除臉部資料','Face data deleted'));}));
  face.appendChild(fb);
  sc.appendChild(face);
  // 基本資料
  function field(label,val,ph){var w=el('div',{class:'col gap8',style:'min-width:0'});var i=el('input',{value:val||'',placeholder:ph||'','aria-label':label});add(w,el('label',null,label),i);return w;}
  function sel(label,opts,val){var w=el('div',{class:'col gap8',style:'min-width:0'});var s2=el('select',{'aria-label':label});opts.forEach(function(x){var o=el('option',{value:x},lbl(x));if(x===val)o.selected=true;s2.appendChild(o);});add(w,el('label',null,label),s2);return w;}
  var basic=el('div',{class:'card col gap12'});
  add(basic,el('h2',null,L('基本資料','Basic info')),field(L('姓名（必填）','Name (required)'),me.name));
  var bg=el('div',{class:'grid2'});
  add(bg,sel(L('性別（必填）','Gender (required)'),["弟兄","姊妹"],me.sex),sel(L('群組（必填）','Age group (required)'),GROUPS,me.group),
    field(L('出生日期（必填）','Date of birth (required)'),me.birth,'1995-03-21'),sel(L('身分（必填）','Status (required)'),["聖徒","福音朋友"],me.identity),
    field(L('受浸日期（聖徒必填）','Baptism date (required for saints)'),me.baptism),sel(L('受浸狀態','Baptism'),["本地受浸","外地受浸"],"本地受浸"));
  add(basic,bg,el('p',{class:'tiny'},L('只記得出生年份也可以；福音朋友不用填受浸日期。','The birth year alone is fine. Gospel friends don’t need a baptism date.')));
  sc.appendChild(basic);
  var contact=el('div',{class:'card col gap12'});
  var cg=el('div',{class:'grid2'}); add(cg,field(L('手機','Mobile'),'','09XX-XXX-XXX'),field('Email','',L('電子信箱','Email address')));
  add(contact,el('h2',null,L('聯絡方式','Contact')),cg,field(L('住家地址','Home address'),'',L('縣市、郵遞區號、地址','City, postal code, address')),
    el('p',{class:'tiny'},L('其他可補欄位：婚姻、學歷、學校、公司、緊急聯絡人…','More optional fields: marital status, education, school, workplace, emergency contact…')));
  sc.appendChild(contact);
  sc.appendChild(btn('primary',L('送出給區負責弟兄確認','Send to a leader for confirmation'),function(){
    var pend=store.get('att_pending',[]).slice();
    pend.push({kind:'newinfo',memberName:me.name,ts:Date.now()});
    store.set('att_pending',pend); if(window.ChlifeAuth) window.ChlifeAuth.track('profile_save',{route:'me'}); toast(L('已送出，待覆核','Submitted for review'));
  }));
  sc.appendChild(el('p',{class:'tiny center'},L('確認後才會新增或更新到點名系統的名單。這裏不收身分證字號。','The attendance system roster is only added to or updated after confirmation. National ID numbers are not collected here.')));
  var pv=el('p',{class:'foot'}); pv.appendChild(el('a',{href:'help.html'},L('使用說明','Help'))); pv.appendChild(document.createTextNode(' · ')); pv.appendChild(el('a',{href:'privacy.html'},L('隱私權政策','Privacy policy'))); sc.appendChild(pv);
  app.appendChild(sc);
}

var importPagePromise;
function vImport(app){
  var holder=el('div',{class:'screen col gap12', 'data-page':'import'}); app.appendChild(holder);
  if(!importPagePromise) importPagePromise=new Promise(function(resolve,reject){var script=document.createElement('script');script.src='assets/import-page.js?v='+VERSION;script.onload=resolve;script.onerror=reject;document.head.appendChild(script);});
  holder.appendChild(el('p',{role:'status'},L('載入中…','Loading…')));
  importPagePromise.then(function(){if(holder.isConnected) window.ChlifeImportPage(holder);}).catch(function(){holder.replaceChildren(el('p',null,L('載入失敗，請重新整理。','Loading failed; please reload.')));});
}

/* ===== 管轄總覽（依權限限定範圍） ===== */
function vZone(app){
  var acc=session();
  var sc=el('div',{class:'screen col gap12'});
  var mem=membersInScope(acc);
  var lw=lastWeekOf(nowWeek());
  var a=getAtt();
  var head=el('div',{class:'row'});
  head.appendChild(el('h1',{style:'flex:1;min-width:0;overflow-wrap:anywhere'},scopeName(acc)));
  var pending=store.get('att_pending',[]).length;
  var rv=el('button',{type:'button',class:'pill warn',style:'min-height:44px;cursor:pointer'},L('覆核 ','To review: ')+pending);
  rv.addEventListener('click',function(){go('review');});
  head.appendChild(rv);
  sc.appendChild(head);
  sc.appendChild(el('div',{class:'tiny'},L('名單 '+mem.length+' 人','Roster: '+mem.length)+' · '+scopeLabel(acc)+' · '+L('上週資料','Last week’s data')));
  sc.appendChild(btn('primary',t('start_roll'),function(){go('group');},{style:'min-height:56px;font-size:18px'}));
  var counts={}; MEETINGS.forEach(function(ty){counts[ty]=0;});
  mem.forEach(function(m){ MEETINGS.forEach(function(ty){ if(a[attKey(m.id,ty,lw.year,lw.week)]) counts[ty]++; }); });
  var hero=el('div',{class:'grid3'});
  [["主日",true],["禱告",false],["小排",false]].forEach(function(p){
    var s=el('div',{class:'stat'+(p[1]?' hero':'')});
    add(s,el('div',{class:'t'},lbl(p[0])),el('div',{class:'n'},String(counts[p[0]])),el('div',{class:'d'},p[1]?L('上週範圍','Last week'):L('人','people')));
    hero.appendChild(s);
  });
  sc.appendChild(hero);
  var g2=el('div',{class:'grid3'});
  ["晨興","生命讀經","兒童排","家聚會出訪","家聚會受訪","福音出訪"].forEach(function(ty){
    var s=el('div',{class:'stat small'}); add(s,el('div',{class:'t'},lbl(ty)),el('div',{class:'n'},String(counts[ty]))); g2.appendChild(s);
  });
  sc.appendChild(g2);
  var wait=0,done=0; mem.forEach(function(m){ MEETINGS.forEach(function(ty){ [lw,nowWeek()].forEach(function(w){ var r=a[attKey(m.id,ty,w.year,w.week)]; if(r){ if(r.status==='wait')wait++; else done++; } }); }); });
  var up=el('div',{class:'card row'});
  var ut=el('div',{class:'muted',style:'flex:1'}); add(ut,el('b',null,L('已同步 '+done+' 筆','Synced '+done)),L('，待上傳 '+wait+' 筆',', pending '+wait));
  up.appendChild(ut);
  up.appendChild(btn('sm auto',L('去覆核匯出','Go to review'),function(){go('review');}));
  sc.appendChild(up);
  var tbl=el('div',{class:'card',style:'padding:12px 8px 8px'});
  tbl.appendChild(el('h2',{style:'padding:0 10px 6px'},L('各群組人數（主日）','Attendance by age group (Lord’s Day)')));
  var table=el('table'); var thead=el('thead'); var trh=el('tr'); add(trh,el('th',null,L('群組','Age group')),el('th',null,lbl('主日'))); thead.appendChild(trh);
  var tbody=el('tbody');
  GROUPS.forEach(function(gp){ var c=mem.filter(function(m){return m.group===gp && a[attKey(m.id,"主日",lw.year,lw.week)];}).length; var tr=el('tr'); add(tr,el('th',null,lbl(gp)),el('td',null,String(c))); tbody.appendChild(tr); });
  var tfoot=el('tfoot'); var trf=el('tr'); add(trf,el('th',null,L('合計','Total')),el('td',null,String(counts['主日']))); tfoot.appendChild(trf);
  add(table,thead,tbody,tfoot); tbl.appendChild(table);
  sc.appendChild(tbl);
  var g=el('div',{class:'grid2'});
  add(g,btn('',L('做成分享圖','Make share image'),function(){toast(L('分享圖：以總覽數字產生 1080×1350（正式版輸出 PNG）','Share image: a 1080×1350 card built from the overview numbers (the full version exports a PNG)'));}),
    btn('',L('複製數字報表','Copy report'),function(){copyReport(scopeName(acc),lw,mem);}));
  sc.appendChild(g);
  sc.appendChild(btn('',L('上傳檔案轉報表','Upload a file to create a report'),function(){go('import');},{'data-import-entry':'zone'}));
  app.appendChild(sc);
}
function scopeLabel(acc){
  return (LANG==='en'?{church:'Whole church',hall:'Hall',daq:'Hall',xiao:'Area',member:'Only me'}:{church:'全召會',hall:'會所範圍',daq:'會所範圍',xiao:'小區範圍',member:'只有自己'})[acc.level]||'';
}

/* ===== 永久 QR 產生 ===== */
function vQR(app){
  var acc=session();
  var sc=el('div',{class:'screen col gap12'});
  var tb=el('div',{class:'topbar'});
  var back=el('button',{type:'button',class:'back','aria-label':L('返回','Back')},'‹'); back.addEventListener('click',function(){ history.length>1?history.back():go('check'); });
  add(tb,back,el('h1',null,t('qr')));
  sc.appendChild(tb);
  sc.appendChild(el('p',{class:'muted'},L('選聚會，產生這個範圍的永久碼。','Pick a meeting to create a permanent code for this scope. ')+t('permanent')+L('。','.')));
  var sel=store.get('att_qr_sel','小排'); if(MEETINGS.indexOf(sel)<0) sel='小排';
  var chips=el('div',{class:'chipbar'});
  var card=el('div',{class:'card col','data-qr-card':'',style:'align-items:center;gap:10px'});
  var title=el('div',{style:'font-size:20px;font-weight:900;text-align:center'});
  var qrBox=el('div');
  function paint(){
    var payload={v:1,type:sel,scopeId:acc.scopeId||'c1',scope:scopeName(acc)};
    qrBox.replaceChildren(qrSvg(JSON.stringify(payload)));
    title.textContent=lbl(sel)+' · '+scopeName(acc);
    Array.prototype.forEach.call(chips.children,function(c){ var on=c.getAttribute('data-meeting')===sel; c.classList.toggle('on',on); c.setAttribute('aria-pressed',on?'true':'false'); });
    note.textContent=L('這張碼永久不變：下週、下下週繼續掃，都會點進當週的「'+sel+'」。','This code never changes: scan it next week or the week after, and it counts for that week’s “'+lbl(sel)+'”.');
  }
  MEETINGS.forEach(function(ty){ chips.appendChild(el('button',{type:'button',class:'chip','data-meeting':ty},lbl(ty))); });
  chips.addEventListener('click',function(e){ var c=e.target.closest('.chip'); if(!c) return; sel=c.getAttribute('data-meeting'); store.set('att_qr_sel',sel); paint(); });
  sc.appendChild(chips);
  add(card,qrBox,title,el('div',{class:'muted center'},L('永久有效，不含日期。到了就掃，自動點當週','Valid permanently, with no date. Scan on arrival to check in for that week.')));
  sc.appendChild(card);
  var opt=el('label',{class:'card radio-row',style:'padding:14px'});
  add(opt,el('input',{type:'checkbox',checked:true}),el('span',{class:'muted'},L('投影時每 30 秒換一次顯示碼（印出來的那張維持永久）','When projected, refresh the displayed code every 30 seconds (printed copies stay permanent)')));
  sc.appendChild(opt);
  var g=el('div',{class:'grid3'});
  add(g,btn('sm indigo',L('全螢幕','Full screen'),function(){ try{ (card.requestFullscreen||card.webkitRequestFullscreen).call(card); }catch(e){ toast(L('這個瀏覽器不支援全螢幕','Full screen isn’t supported here')); } }),
    btn('sm',L('存成圖片','Save image'),function(){ toast(L('示範版：請先用截圖保存（正式版輸出 PNG）','Demo: please take a screenshot for now (the full version exports a PNG)')); }),
    btn('sm',L('列印 A4','Print A4'),function(){ window.print(); }));
  sc.appendChild(g);
  var note=el('p',{class:'tiny center'});
  sc.appendChild(note);
  paint();
  app.appendChild(sc);
}
function qrSvg(text){
  // 示範用的 QR 樣式圖（非真實可解碼 QR；上線時接真正的 QR 產生器）
  var n=25, sd=0;
  for(var i=0;i<text.length;i++)sd=(sd*31+text.charCodeAt(i))>>>0;
  function rnd(){sd=(sd*1103515245+12345)>>>0;return (sd>>>16)&255;}
  function finder(r,c){return r===0||r===6||c===0||c===6||(r>=2&&r<=4&&c>=2&&c<=4);}
  var rects=[];
  for(var r=0;r<n;r++)for(var c=0;c<n;c++){
    var on;
    if(r<7&&c<7)on=finder(r,c);
    else if(r<7&&c>=n-7)on=finder(r,c-(n-7));
    else if(r>=n-7&&c<7)on=finder(r-(n-7),c);
    else if((r<8&&c<8)||(r<8&&c>=n-8)||(r>=n-8&&c<8))on=false;
    else on=(rnd()%5)<2;
    if(on) rects.push('<rect x="'+c+'" y="'+r+'" width="1" height="1"/>');
  }
  return el('div',{class:'qr',role:'img','aria-label':L('聚會 QR code','Meeting QR code'),html:'<svg viewBox="0 0 '+n+' '+n+'" width="208" height="208" shape-rendering="crispEdges" fill="#101828">'+rects.join('')+'</svg>'});
}

/* ===== 覆核與匯出（含一鍵同步） ===== */
var _reviewWeek=null;
function vReview(app){
  var acc=session();
  var sc=el('div',{class:'screen col gap12','data-page':'review'});
  var tb=el('div',{class:'topbar'});
  var back=el('button',{type:'button',class:'back','aria-label':L('返回','Back')},'‹'); back.addEventListener('click',function(){go('zone');});
  add(tb,back,el('h1',null,t('review')));
  sc.appendChild(tb);
  sc.appendChild(el('p',{class:'muted'},scopeName(acc)+' · '+L('只有區負責弟兄看得到','Visible to leaders only')));

  sc.appendChild(btn('',L('上傳檔案轉報表','Upload a file to create a report'),function(){go('import');},{'data-import-entry':'review'}));

  // 一鍵同步（翡翠綠，放在最上方）
  var syncCard=el('div',{class:'card col gap10','data-sync-card':''});
  var st=el('div',{class:'card-title'}); add(st,el('h2',null,t('sync_title')),el('span',{class:'pill ok'},t('sync_sub')));
  syncCard.appendChild(st);
  var nw=_reviewWeek||nowWeek();
  var weekYear=el('input',{type:'number',min:'2020',max:'2100',value:String(nw.year),'aria-label':L('年份','Year'),style:'min-height:44px;width:100%'});
  var weekNum=el('input',{type:'number',min:'1',max:'53',value:String(nw.week),'aria-label':L('週次','Week'),style:'min-height:44px;width:100%'});
  var weekInputs=el('div',{class:'grid2'});add(weekInputs,weekYear,weekNum);syncCard.appendChild(el('p',{class:'tiny'},L('同步／匯出週次','Week to sync / export')));syncCard.appendChild(weekInputs);
  function selectedWeek(){var y=Number(weekYear.value),w=Number(weekNum.value);if(!Number.isInteger(y)||y<2020||y>2100||!Number.isInteger(w)||w<1||w>53||isoWeek(new Date(weekRange(y,w).sun)).year!==y)return null;return {year:y,week:w};}
  var pre=buildSyncPackage(acc,{y:nw.year,w:nw.week});
  var preBox=el('div',{class:'syncbox','data-sync-preview':''});
  paintPreflight(preBox,pre);
  syncCard.appendChild(preBox);
  function updateWeek(){var w=selectedWeek();if(w){_reviewWeek=w;paintPreflight(preBox,buildSyncPackage(acc,{y:w.year,w:w.week}));}else{preBox.replaceChildren(el('b',null,L('請輸入有效週次','Enter a valid week')));}}
  weekYear.addEventListener('change',updateWeek);weekNum.addEventListener('change',updateWeek);
  var result=el('div',{class:'syncbox hide','data-sync-result':'',role:'status','aria-live':'polite'});
  var syncBtn=el('button',{type:'button',class:'btn emerald','data-sync-btn':'',style:'min-height:60px'});
  var sb=el('span',{class:'btn-stack'}); add(sb,el('span',null,L('一鍵同步全區資料到點名系統','Sync the whole group to the attendance system')),el('span',{class:'sub'},L('匯出並匯入・免下載上傳','Export + import · no download/upload')));
  syncBtn.appendChild(sb);
  syncBtn.setAttribute('aria-label',t('sync_btn'));
  syncBtn.addEventListener('click',function(){ var w=selectedWeek();if(!w){toast(L('請輸入有效週次','Enter a valid week'));return;}runSync(acc,syncBtn,preBox,result,w); });
  add(syncCard,syncBtn,result);
  var exp=btn('',t('export_backup'),function(){var w=selectedWeek();if(!w){toast(L('請輸入有效週次','Enter a valid week'));return;}exportWeek(acc,w);},{'data-export':''});
  syncCard.appendChild(exp);
  syncCard.appendChild(el('p',{class:'tiny'},L('同步會先在這台裝置檢查，再由雲端伺服器重新驗證與去重；只有接上官方點名系統的寫入授權後，才會真的寫進官方系統。','Sync is checked on this device first, then re-validated and de-duplicated by the server. It only writes to the official system once write access to that system is connected.')));
  sc.appendChild(syncCard);

  var pend=store.get('att_pending',[]);
  var card=el('div',{class:'card col gap12'});
  var ch=el('div',{class:'card-title'}); add(ch,el('h2',null,L('等你確認','Waiting for you')),el('span',{class:'pill warn'},String(pend.length)));
  card.appendChild(ch);
  if(pend.length===0) card.appendChild(el('p',{class:'muted'},L('目前沒有待覆核項目。','Nothing to review right now.')));
  pend.forEach(function(p,idx){
    var row=el('div',{class:'col gap8',style:'border-bottom:1px solid rgba(146,163,190,.3);padding-bottom:12px'});
    if(p.kind==='pair'){
      row.appendChild(el('div',{class:'tiny',style:'font-weight:800'},L('連結名字','Name link')));
      var d=el('div',{style:'font-size:16px;overflow-wrap:anywhere'}); add(d,el('b',null,p.memberName),L('（'+p.pai+'）',' ('+p.pai+') '),el('span',{class:'tiny'},'← '+p.from));
      row.appendChild(d);
    } else {
      row.appendChild(el('div',{class:'tiny',style:'font-weight:800'},L('新朋友資料','New friend info')));
      var d2=el('div',{style:'font-size:16px;overflow-wrap:anywhere'}); add(d2,el('b',null,p.memberName||L('新朋友','New friend')),' '+L('自己填了資料','filled in their own info'));
      row.appendChild(d2);
    }
    var g=el('div',{class:'grid2'});
    add(g,btn('sm primary',L('通過','Approve'),function(){approve(idx,true);}),btn('sm',L('退回','Return'),function(){approve(idx,false);}));
    row.appendChild(g);
    card.appendChild(row);
  });
  sc.appendChild(card);

  var mode=syncAdapter.mode();
  var sync=el('div',{class:'card col gap10'});
  sync.appendChild(el('h2',null,L('點名紀錄的上傳方式','How check-ins are uploaded')));
  function radio(val,title,desc){
    var r=el('label',{class:'radio-row'});
    var inp=el('input',{type:'radio',name:'sync',checked:mode===val?true:null});
    inp.addEventListener('change',function(){store.set('att_syncmode',val);mode=val;toast(L('已切換','Switched'));});
    var tx=el('span'); add(tx,el('b',null,title),el('br'),el('span',{class:'tiny'},desc));
    add(r,inp,tx); return r;
  }
  sync.appendChild(radio('instant',L('點了就上傳','Upload on check-in'),L('大家一點名，系統裏馬上看得到（需官方介面核准後生效）','Check-ins show up in the system right away (takes effect once the official API is approved)')));
  sync.appendChild(radio('batch',L('每週固定時間一次上傳','Upload once a week'),L('週日 21:00，上傳前可以先看過','Sundays at 21:00; you can look it over first')));
  sc.appendChild(sync);

  // 管理捷徑（聚會 QR 已移到自己點名／全區點名頁的靛紫按鈕，這裏不再重複）
  sc.appendChild(btn('',t('addmember'),function(){go('add');},{'data-add-member':''}));
  app.appendChild(sc);
}
function approve(idx,pass){
  var pend=store.get('att_pending',[]).slice();
  var p=pend[idx];
  if(p && p.kind==='pair' && pass){
    setMembers(getMembers().map(function(m){return m.id===p.memberId?Object.assign({},m,{bound:true}):m;}));
  }
  pend.splice(idx,1);store.set('att_pending',pend);
  if(window.ChlifeAuth) window.ChlifeAuth.track('review_action',{route:'review',approved:!!pass});
  toast(pass?L('已通過','Approved'):L('已退回','Returned'));render();
}

/* ---------- 一鍵同步：打包、去重、欄位完整性驗證 ---------- */
var SYNC_REQUIRED=[['uuid','UUID'],['name','姓名'],['hall','會所'],['xiao','小區'],['pai','小排']];
function buildSyncPackage(acc,wk){
  var mem=membersInScope(acc), a=getAtt();
  var seen={}, records=[], problems=[], xiaos={}, people={}, dup=0;
  mem.forEach(function(m){
    var types=MEETINGS.filter(function(ty){return a[attKey(m.id,ty,wk.y,wk.w)];});
    if(!types.length) return;
    var miss=SYNC_REQUIRED.filter(function(f){return !String(m[f[0]]==null?'':m[f[0]]).trim();}).map(function(f){return f[1];});
    if(miss.length){ problems.push({name:m.name||m.id,miss:miss,count:types.length}); return; }
    types.forEach(function(ty){
      var key=m.uuid+'|'+ty;
      if(seen[key]){ dup++; return; }
      seen[key]=1;
      records.push({uuid:String(m.uuid),name:String(m.name),hall:m.hall,xiao:m.xiao,pai:m.pai,meeting:ty});
      xiaos[m.hall+'/'+m.xiao]=1; people[m.uuid]=1;
    });
  });
  return {year:wk.y,week:wk.w,records:records,problems:problems,duplicates:dup,xiaoCount:Object.keys(xiaos).length,peopleCount:Object.keys(people).length,recordCount:records.length};
}
function paintPreflight(box,pkg){
  box.replaceChildren();
  box.className='syncbox';
  box.appendChild(el('b',null,weekLabel(pkg.year,pkg.week)));
  box.appendChild(el('div',{'data-sync-summary':''},L('共 '+pkg.xiaoCount+' 個小區、'+pkg.peopleCount+' 人、'+pkg.recordCount+' 筆出席紀錄通過檢查','Passed checks: '+pkg.xiaoCount+' areas, '+pkg.peopleCount+' people, '+pkg.recordCount+' attendance records')));
  if(pkg.duplicates) box.appendChild(el('div',null,L('已去除重複 '+pkg.duplicates+' 筆','Removed '+pkg.duplicates+' duplicates')));
  if(pkg.problems.length){
    box.appendChild(el('div',{style:'color:#b42318;font-weight:800'},L(pkg.problems.length+' 人缺少必要欄位，暫不送出：','Missing required fields for '+pkg.problems.length+' people (not sent): ')+pkg.problems.slice(0,5).map(function(p){return p.name+'（'+p.miss.join('、')+'）';}).join('、')));
  }
}
function pkgHash(pkg){
  var s=pkg.year+'W'+pkg.week+'|'+pkg.records.map(function(r){return r.uuid+'|'+r.meeting;}).sort().join(',');
  var h=0x811c9dc5; for(var i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619)>>>0; }
  return 'b'+h.toString(16)+'-'+pkg.recordCount;
}
var _syncInFlight=false;
function runSync(acc,syncBtn,preBox,result,selected){
  if(_syncInFlight) return;
  var nw=selected||nowWeek();
  syncBtn.disabled=true; _syncInFlight=true;
  result.className='syncbox'; result.replaceChildren(el('b',null,t('sync_checking')));
  var pkg=buildSyncPackage(acc,{y:nw.year,w:nw.week});
  paintPreflight(preBox,pkg);
  function done(cls,title,lines){
    _syncInFlight=false; syncBtn.disabled=false;
    result.className='syncbox '+cls; result.replaceChildren(el('b',null,title));
    (lines||[]).forEach(function(x){ if(x) result.appendChild(el('div',null,x)); });
  }
  if(!pkg.recordCount){ done('err',L('本週還沒有可同步的出席紀錄','No attendance records to sync this week yet'),[L('先到自己點名或全區點名點名，再回來同步。','Check people in first, then come back to sync.')]); return; }
  result.replaceChildren(el('b',null,t('sync_sending')));
  if(window.ChlifeAuth) window.ChlifeAuth.track('sync_attendance',{route:'review',count:pkg.recordCount});
  var body={batchId:pkgHash(pkg),year:pkg.year,week:pkg.week,records:pkg.records};
  var f;
  try{ f=fetch('/api/sync/attendance',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Chlife-Request':'1'},body:JSON.stringify(body)}); }
  catch(e){ f=Promise.reject(e); }
  f.then(function(r){ return r.text().then(function(txt){ var d=null; try{d=txt?JSON.parse(txt):null;}catch(e){} return {status:r.status,ok:r.ok,data:d}; }); })
   .then(function(r){
     var d=r.data||{};
     if(r.ok&&d.ok){
       var n=d.accepted!=null?d.accepted:pkg.recordCount;
       var stats=L('伺服器重新驗證：'+(d.xiaoCount!=null?d.xiaoCount:pkg.xiaoCount)+' 個小區、'+(d.peopleCount!=null?d.peopleCount:pkg.peopleCount)+' 人、'+n+' 筆','Server re-checked: '+(d.xiaoCount!=null?d.xiaoCount:pkg.xiaoCount)+' areas, '+(d.peopleCount!=null?d.peopleCount:pkg.peopleCount)+' people, '+n+' records');
       var dupLine=d.duplicate?L('這批資料先前已送出過，沒有重複建立。','This batch was already sent; nothing was duplicated.'):'';
       if(d.status==='sent'){
         var a=getAtt();
         membersInScope(acc).forEach(function(m){ MEETINGS.forEach(function(ty){ var k=attKey(m.id,ty,nw.year,nw.week); if(a[k]) a[k]=Object.assign({},a[k],{status:'done'}); }); });
         setAtt(a);
         done('ok',L('已同步到點名系統（共 '+n+' 筆）','Synced to the attendance system ('+n+' records)'),[stats,dupLine]);
       } else if(d.status==='queued'){
         done('queued',L('全區同步封包已驗證並暫存於雲端待傳佇列（共 '+n+' 筆）','The group sync package is verified and held in the cloud queue ('+n+' records)'),
           [L('因本環境尚未接上官方點名系統寫入授權，尚未寫入官方系統（接入授權後即可一鍵直傳；目前仍可一鍵下載 Excel 備援）。','This environment isn’t connected to write access for the official attendance system yet, so nothing has been written there. Once access is connected, it will send directly; for now you can still download the Excel backup.'),stats,dupLine]);
       } else {
         done('err',L('官方點名系統沒有接受這批資料','The official attendance system did not accept this batch'),[d.message?String(d.message).slice(0,200):'',L('資料仍保存在雲端佇列，可稍後重試或下載 Excel 備援。','The data is still kept in the cloud queue. Try again later or download the Excel backup.')]);
       }
     } else if(r.status===401){
       done('err',L('需要用真實帳號登入（管理員）才能同步','You need to sign in with a real admin account to sync'),[L('示範身分無法同步到雲端；後端會拒絕未登入的請求。','Demo roles can’t sync to the cloud; the server rejects requests without sign-in.')]);
     } else if(r.status===403){
       done('err',L('沒有同步權限（需要管理員）','No permission to sync (admin only)'),[]);
     } else if(r.status===400||r.status===413||r.status===422){
       done('err',L('雲端檢查沒有通過','The server check failed'),[d.message?String(d.message).slice(0,200):String(d.error||'')]);
     } else if(r.status===429||r.status===409){
       done('err',L('剛剛已經送出過，請稍候再試','It was just sent. Please wait a moment and try again'),[]);
     } else {
       done('err',L('目前連不到同步服務','The sync service is unreachable right now'),[L('可能是靜態預覽環境或網路中斷。請先用下方「匯出本週」Excel 備援。','This may be a static preview or a network problem. Please use the Excel export below as a backup.')]);
     }
   }).catch(function(){
     done('err',L('目前連不到同步服務','The sync service is unreachable right now'),[L('可能是靜態預覽環境或網路中斷。請先用下方「匯出本週」Excel 備援。','This may be a static preview or a network problem. Please use the Excel export below as a backup.')]);
   });
}

/* ===== 新增聖徒 ===== */
function vAdd(app){
  var sc=el('div',{class:'screen col gap12'});
  var tb=el('div',{class:'topbar'});var back=el('button',{type:'button',class:'back','aria-label':L('返回','Back')},'‹');back.addEventListener('click',function(){go('review');});
  add(tb,back,el('h1',null,t('addmember')));sc.appendChild(tb);
  sc.appendChild(el('p',{class:'muted'},L('欄位與檢查規則，和點名系統的三步表單一致。','Fields and validation rules match the attendance system’s three-step form.')));
  var f={};
  function field(key,lb,ph){var w=el('div',{class:'col gap8',style:'min-width:0'});var i=el('input',{placeholder:ph||'','aria-label':lb,maxlength:'40'});f[key]=i;add(w,el('label',null,lb),i);return w;}
  function sel(key,lb,opts){var w=el('div',{class:'col gap8',style:'min-width:0'});var s=el('select',{'aria-label':lb});opts.forEach(function(o){s.appendChild(el('option',{value:o},lbl(o)));});f[key]=s;add(w,el('label',null,lb),s);return w;}
  var card=el('div',{class:'card col gap12'});
  card.appendChild(field('name',L('姓名（必填）','Name (required)')));
  var g=el('div',{class:'grid2'});
  add(g,sel('sex',L('性別（必填）','Gender (required)'),["弟兄","姊妹"]),sel('group',L('群組（必填）','Age group (required)'),GROUPS),
    field('birth',L('出生日期（必填）','Date of birth (required)'),'1995-03-21'),sel('identity',L('身分（必填）','Status (required)'),["聖徒","福音朋友"]));
  card.appendChild(g);
  // 單位：同一套四層聯動（預設帶入全區點名目前的篩選或我的單位；權限範圍鎖定）
  var acc=session();
  var sf=scopeFilter(acc)||{};
  var startU=store.get(groupFilterKey(acc),null)||myUnit(acc)||{};
  var cas=makeCascade({mode:'mine',lock:{hall:sf.hall||'',xiao:sf.xiao||''},value:startU});
  var rr=el('div',{class:'col gap8'}); add(rr,el('div',{class:'lbl'},L('單位（召會／會所／小區／小排）','Unit (church / hall / area / group)')),cas.el);
  card.appendChild(rr);
  card.appendChild(field('baptism',L('受浸日期（聖徒必填）','Baptism date (required for saints)'),L('聖徒必填；福音朋友不填','Saints: required. Gospel friends: leave blank')));
  card.appendChild(el('p',{class:'tiny'},L('只記得出生年份也可以。這裏不收身分證字號。','The birth year alone is fine. National ID numbers are not collected here.')));
  sc.appendChild(card);
  sc.appendChild(btn('primary',L('新增到名單','Add to roster'),function(){
    var name=f.name.value.trim();
    if(!name){toast(L('請填姓名','Please enter a name'));return;}
    if(!f.birth.value.trim()){toast(L('出生日期必填','Date of birth is required'));return;}
    if(f.identity.value==='聖徒'&&!f.baptism.value.trim()){toast(L('聖徒必填受浸日期','A baptism date is required for saints'));return;}
    var u=cas.get(); if(!u.hall||!u.xiao||!u.pai){toast(L('請選完會所、小區、小排','Please choose a hall, area and group'));return;}
    var ms=getMembers().slice();
    ms.unshift({id:uuid(),uuid:"U"+(10000+ms.length+1),name:name.slice(0,40),sex:f.sex.value,
      hall:u.hall,xiao:u.xiao,pai:u.pai,group:f.group.value,identity:f.identity.value,
      birth:f.birth.value.trim().slice(0,20),baptism:f.baptism.value.trim().slice(0,20),status:"啟用",bound:true,face:0});
    setMembers(ms);
    if(window.ChlifeAuth) window.ChlifeAuth.track('member_add',{route:'add'});
    toast(L('已新增（同步或匯出後寫回系統）','Added. It will be written back after a sync or export.'));
    go('group');
  }));
  app.appendChild(sc);
}

/* ===== 匯出：系統 Excel 匯入格式（CSV，含 UUID；一鍵同步的備援） ===== */
function csvCell(x){ var s=String(x==null?'':x); if(/^[=+\-@\t\r]/.test(s)) s="'"+s; return '"'+s.replace(/"/g,'""')+'"'; }
function exportWeek(acc,selected){
  if(window.ChlifeAuth) window.ChlifeAuth.track('export',{route:'review'});
  var mem=membersInScope(acc);
  var nw=selected||nowWeek();var a=getAtt();
  var cols=["UUID","姓名","會所","小區","小排","身分","群組"].concat(MEETINGS);
  var lines=[cols.map(csvCell).join(",")];
  mem.forEach(function(m){
    var row=[m.uuid,m.name,m.hall,m.xiao,m.pai,m.identity,m.group];
    MEETINGS.forEach(function(ty){row.push(a[attKey(m.id,ty,nw.year,nw.week)]?"1":"");});
    lines.push(row.map(csvCell).join(","));
  });
  var csv="﻿"+lines.join("\r\n");
  var fn="點名匯入_"+nw.year+"W"+nw.week+".csv";
  var okMsg=L('已匯出 '+mem.length+' 人本週點名','Exported this week’s check-ins for '+mem.length+' people');
  if(DL){
    DL.save({filename:fn,data:csv}).then(function(){toast(okMsg);})
      .catch(function(err){ toast(err&&err.code==='declined'?L('已取消下載','Download canceled'):L('匯出失敗，請稍後再試','Export failed. Please try again later.')); });
  } else {
    try{
      var blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
      var url=URL.createObjectURL(blob);
      var a2=document.createElement('a');a2.href=url;a2.download=fn;
      document.body.appendChild(a2);a2.click();a2.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);
      toast(okMsg);
    }catch(e){ toast(L('此環境不能下載；請在正式網站或電腦開啟','Downloads aren’t available here. Please open the official site or use a computer.')); }
  }
}
function copyReport(name,lw,mem){
  var a=getAtt();
  function c(ty){return mem.filter(function(m){return a[attKey(m.id,ty,lw.year,lw.week)];}).length;}
  var bar=L("｜"," | ");
  var txt=name+bar+weekLabel(lw.year,lw.week)+"\n"+
    ["主日","禱告","小排","晨興"].map(function(ty){return lbl(ty)+" "+c(ty);}).join(bar)+"\n"+
    L("主日各群組：","Lord’s Day by age group: ")+GROUPS.map(function(g){return lbl(g)+" "+mem.filter(function(m){return m.group===g&&a[attKey(m.id,"主日",lw.year,lw.week)];}).length;}).join(L(" ",", "));
  try{ Promise.resolve(navigator.clipboard.writeText(txt)).then(function(){toast(L('數字報表已複製','Report copied'));},function(){toast(txt);}); }catch(e){toast(txt);}
}

/* ===== 底部導覽（依權限；同一身分同一頁不重建） ===== */
var _navKey='';
function buildNav(nav,route,s){
  var items;
  if(!isAdminSession(s)){
    items=[["check","nav_check",icC()],["scan","nav_scan",icS()],["me","nav_me",icM()]];
  } else {
    items=[["check","nav_check",icC()],["group","nav_group",icG()],["zone","nav_overview",icZ()],["review","nav_review",icR()],["me","nav_me",icM()]];
  }
  var activeOf={import:'review',add:'review',qr:'group',photo:'check',pair:'me'};
  var active=route; if(!items.some(function(it){return it[0]===route;})) active=activeOf[route]||'';
  if(route==='photo'&&isAdminSession(s)) active='group';
  if(route==='qr') active=isAdminSession(s)?'group':'scan';
  var key=LANG+'|'+(isAdminSession(s)?'a':'m')+'|'+active;
  if(key===_navKey&&nav.firstChild) return;
  _navKey=key;
  var wrap=el('nav',{class:'tab','aria-label':L('主要功能','Main navigation')});wrap.style.setProperty('--n',items.length);
  items.forEach(function(it){
    var on=active===it[0];
    var a=el('a',{href:'#'+it[0],class:on?'on':null,'aria-current':on?'page':null,html:it[2]});
    a.appendChild(el('span',null,t(it[1])));
    wrap.appendChild(a);
  });
  var holder=el('div',{class:'navwrap'});holder.appendChild(wrap);nav.replaceChildren(holder);
}
function svgwrap(p,size){return '<svg viewBox="0 0 24 24" width="'+(size||23)+'" height="'+(size||23)+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>';}
function icC(){return svgwrap('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 12.5l3 3 5-6"/>');}
function icG(){return svgwrap('<circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9" r="2.6"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.2c3.2-.4 6 1.8 6 5.3"/>');}
function icS(){return svgwrap('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8"/>');}
function icZ(){return svgwrap('<path d="M5 20V10M12 20V4M19 20v-7"/>');}
function icM(){return svgwrap('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>');}
function icQ(size){return svgwrap('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 21v.01M17 21v.01M21 17v.01"/>',size);}
function icR(){return svgwrap('<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>');}
function icCam(){return svgwrap('<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>',22);}

/* ---------- 啟動 ---------- */
render();
if(window.ChlifeAuth){
  window.ChlifeAuth.onChange(handleAuth);
  handleAuth(window.ChlifeAuth.getState());
  window.addEventListener('chlife-auth-logout',function(){
    clearLocalSession(); _demoOpen=false;
    if(currentRoute().name==='login') render(); else goReplace('login');
  });
}
