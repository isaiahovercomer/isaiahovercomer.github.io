/* 上傳檔案轉儀表板 v0.9.0 — 純運算（不碰 DOM），瀏覽器與 Node 測試共用。
   - 自動找出表頭、單位層級欄、統計項目欄與「基數／目標」子欄；項目完全依檔案實際欄位，不寫死。
   - 逐人點名名單：依單位彙總各項目人數後立即丟棄姓名，輸出只剩單位與數字。
   - 依 CHLIFE_UNITS 自動補上所屬會所；不在清單內的單位保留原名稱。 */
(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory();
  else root.ChlifeImportCore=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  var LIMITS={rows:500,metrics:60,depth:6,label:30,metric:20,title:60};
  var UNIT_HEADER=/^(召會|會所|大區|區|小區|排|小排|單位|區別|區名|組|組別|群組|年齡群組|hall|district|area|subdistrict|small group|group|unit)$/i;
  var NAME_HEADER=/^(姓名|名字|聖徒姓名|人名|中文姓名|name|full ?name)$/i;
  var IGNORE_HEADER=/^(序|序號|編號|no\.?|#|備註|說明|性別|電話|手機|身分|身份|身分別|身份別|年齡|生日|地址|email|e-mail|uuid|id|line|職業|學校|日期|週次|百分比|比例|%)$/i;
  var TOTAL_LABEL=/(合計|總計|小計|總和|^total$|^subtotal$|^sum$)/i;
  var SUBS=['基數','目標'];
  var MAIN_SUB=/^(本週|人數|實到|出席|count|this week)$/i;
  var MARK=/^(?:✓|✔|☑|v|○|o|〇|●|1|是|出席|有|y|yes)$/i;
  var NO_MARK=/^(?:✗|✘|☐|x|0|否|缺席|無|n|no|-|—|－)$/i;
  var NUMBER=/^-?\d{1,7}(?:\.\d+)?$/;
  var AGE_GROUPS=['學齡前','國小','國中','高中','大學','大專','青職','青壯','中壯','年長','兒童','青少年','新人'];
  var UNIT_SUFFIX=/(召會|會所|大區|小區|區|排|組|隊|班|群|部|團|所|處|站|堂|中心|全區|合計)$/;

  function clean(value,max){
    var s=String(value==null?'':value).normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').replace(/\s+/g,' ').trim();
    return max&&s.length>max?s.slice(0,max):s;
  }
  function attended(value){return MARK.test(clean(value));}
  function toNumber(value){var s=clean(value).replace(/,/g,'');return NUMBER.test(s)?Number(s):null;}

  /* ---------- 單位對照（CHLIFE_UNITS） ---------- */
  function unitIndex(units){
    units=units||(typeof globalThis!=='undefined'?globalThis.CHLIFE_UNITS:null);
    var idx={church:'',halls:{},xiaos:{}};
    if(!units||!Array.isArray(units.halls)) return idx;
    idx.church=units.church||'';
    units.halls.forEach(function(h){idx.halls[h.name]=true;(h.xiaos||[]).forEach(function(x){if(!idx.xiaos[x]) idx.xiaos[x]=h.name;});});
    return idx;
  }
  function isUnitLike(label,units){
    var s=clean(label);if(!s) return false;var idx=unitIndex(units);
    return !!(idx.halls[s]||idx.xiaos[s]||s===idx.church||AGE_GROUPS.indexOf(s)>=0||UNIT_SUFFIX.test(s)||/[0-9A-Za-z]/.test(s));
  }
  /* 2～4 個中文字、又不像任何單位名稱：視為疑似個人姓名（存檔前會擋下） */
  function looksLikePersonName(label,units){var s=clean(label);return /^[一-鿿]{2,4}$/.test(s)&&!isUnitLike(s,units);}
  function cleanLabel(value){return clean(value,LIMITS.label).replace(/[\/／]/g,'-');}
  function resolvePath(path,units){
    var idx=unitIndex(units),p=(path||[]).map(cleanLabel).filter(Boolean);
    if(idx.church&&p.length>1&&p[0]===idx.church) p=p.slice(1);
    if(!p.length||idx.halls[p[0]]) return p;
    var hall=idx.xiaos[p[0]];
    return hall?[hall].concat(p):p;
  }

  /* ---------- 表頭 ---------- */
  function splitHeader(cell){
    var s=clean(cell,40);
    if(SUBS.indexOf(s)>=0) return {metric:null,sub:s};
    var m=s.match(/^(.+?)[\s\/／\-－_・·(（]*(基數|目標)[)）]?$/);
    if(m&&clean(m[1])) return {metric:clean(m[1]).replace(/[\/／]/g,'-').slice(0,LIMITS.metric),sub:m[2]};
    return {metric:s.replace(/[\/／]/g,'-').slice(0,LIMITS.metric),sub:null};
  }
  function isSubHeaderRow(row){
    var cells=(row||[]).map(function(c){return clean(c);});
    return cells.some(function(c){return SUBS.indexOf(c)>=0||MAIN_SUB.test(c);})&&!cells.some(function(c){return toNumber(c)!==null;});
  }
  function headerCells(table,i){
    var top=(table[i]||[]).map(function(c){return clean(c,40);});
    if(!isSubHeaderRow(table[i+1])) return {cells:top,start:i+1};
    var second=(table[i+1]||[]).map(function(c){return clean(c,40);}),carry='',out=[];
    for(var j=0;j<Math.max(top.length,second.length);j++){
      var t=top[j]||'',s=second[j]||'';
      if(t&&!UNIT_HEADER.test(t)&&!NAME_HEADER.test(t)) carry=t;
      else if(t) carry='';
      var base=t||carry;
      if(!s||MAIN_SUB.test(s)) out.push(base);
      else if(SUBS.indexOf(s)>=0) out.push(base?base+s:s);
      else out.push(base?base+'・'+s:s);
    }
    return {cells:out,start:i+2};
  }
  function columnKind(values,people){
    var nonEmpty=values.filter(function(v){return v!=='';});
    if(!nonEmpty.length) return 'empty';
    if(people){
      var marks=nonEmpty.filter(function(v){return MARK.test(v)||NO_MARK.test(v);}).length;
      return nonEmpty.some(function(v){return MARK.test(v);})&&marks>=nonEmpty.length*0.8?'metric':'text';
    }
    if(nonEmpty.some(function(v){return /%$/.test(v);})) return 'text';
    var nums=nonEmpty.filter(function(v){return toNumber(v)!==null||NO_MARK.test(v);}).length;
    return nums>=nonEmpty.length*0.6&&nonEmpty.some(function(v){return toNumber(v)!==null;})?'metric':'text';
  }
  function analyzeHeader(table,i){
    var h=headerCells(table,i),cells=h.cells,data=table.slice(h.start).filter(Array.isArray);
    var name=cells.findIndex(function(c){return NAME_HEADER.test(c);}),people=name>=0;
    var units=[];cells.forEach(function(c,j){if(j!==name&&UNIT_HEADER.test(c)) units.push({index:j,label:c});});
    var col=function(j){return data.map(function(r){return clean(r[j]);});};
    if(!units.length&&!people){
      // 沒有明寫「單位」欄：第一個以文字為主的欄當單位名稱
      for(var k=0;k<cells.length;k++){if(IGNORE_HEADER.test(cells[k])) continue;if(columnKind(col(k),false)==='text'){units.push({index:k,label:cells[k]||''});}break;}
    }
    var metrics=[],used={};
    cells.forEach(function(c,j){
      if(j===name||units.some(function(u){return u.index===j;})||!c||IGNORE_HEADER.test(c)) return;
      if(columnKind(col(j),people)!=='metric') return;
      var parts=splitHeader(c);
      if(!parts.metric){var prev=metrics.filter(function(m){return !m.sub;}).pop();if(!prev||people) return;parts.metric=prev.metric;}
      if(people&&parts.sub) return;
      var id=parts.metric+'/'+(parts.sub||'');if(used[id]) return;used[id]=true;
      metrics.push({index:j,metric:parts.metric,sub:parts.sub});
    });
    if(!metrics.some(function(m){return !m.sub;})||(!units.length&&!people)) return null;
    return {people:people,name:name,units:units,metrics:metrics,data:data,headerRow:i};
  }
  function findHeader(table){
    for(var i=0;i<Math.min(table.length,40);i++){
      if(!Array.isArray(table[i])||table[i].filter(function(c){return clean(c);}).length<2) continue;
      var a=analyzeHeader(table,i);if(a) return a;
    }
    return null;
  }

  /* ---------- 彙總 ---------- */
  function finalize(list){
    var byId={},rows=[];
    list.forEach(function(r){
      var id=r.path.join('/');
      if(!byId[id]){byId[id]={path:r.path,values:{}};rows.push(byId[id]);}
      Object.keys(r.values).forEach(function(k){var v=r.values[k];if(typeof v==='number') byId[id].values[k]=(byId[id].values[k]||0)+v;});
    });
    var ids=rows.map(function(r){return r.path.join('/');}),subtotals=0;
    rows=rows.filter(function(r){var id=r.path.join('/');var parent=ids.some(function(o){return o.indexOf(id+'/')===0;});if(parent) subtotals++;return !parent;});
    return {rows:rows,subtotals:subtotals};
  }
  function hierarchyFor(rows,labels,units){
    var idx=unitIndex(units),depth=rows.reduce(function(n,r){return Math.max(n,r.path.length);},0);
    var std=rows.length&&rows.every(function(r){return idx.halls[r.path[0]];});
    var out=[];for(var i=0;i<depth;i++) out.push(std?(['會所','小區','小排'][i]||labels[i-(depth-labels.length)]||('層級'+(i+1))):(labels[i]||('層級'+(i+1))));
    return out;
  }
  function metricList(found){
    var out=[],map={};
    found.forEach(function(m){if(!map[m.metric]){map[m.metric]={key:m.metric,subs:[]};out.push(map[m.metric]);}if(m.sub&&map[m.metric].subs.indexOf(m.sub)<0) map[m.metric].subs.push(m.sub);});
    return out;
  }
  function parseTable(table,opts){
    opts=opts||{};
    if(!Array.isArray(table)) return {kind:'unknown',rows:[],metrics:[]};
    var a=findHeader(table);if(!a) return {kind:'unknown',rows:[],metrics:[]};
    var carry=[],list=[],totals=0,people=0;
    a.data.forEach(function(row){
      var raw=a.units.map(function(u){return clean(row[u.index],LIMITS.label);});
      if(raw.some(function(c){return TOTAL_LABEL.test(c);})){totals++;carry=[];return;}
      var last=raw.length-1;
      // Excel 合併儲存格：上層欄留白時沿用上一列
      raw=raw.map(function(c,j){if(c){carry[j]=c;carry.length=j+1;return c;}return j<last&&raw.slice(j+1).some(Boolean)?(carry[j]||''):'';});
      raw=raw.map(function(c,j){return c&&/^\d{1,3}$/.test(c)&&/排/.test(a.units[j].label)?c+'排':c;});
      var path=raw.filter(Boolean);
      if(a.people){
        if(!clean(row[a.name])) return;
        people++;
        if(!path.length) path=[cleanLabel(opts.defaultUnit||'全部')];
        var marks={};a.metrics.forEach(function(m){var v=clean(row[m.index]),n=toNumber(v);marks[m.metric]=MARK.test(v)||(n!==null&&n>=1)?1:0;});
        list.push({path:resolvePath(path,opts.units),values:marks});
        return;
      }
      if(!path.length) return;
      var values={},any=false;
      a.metrics.forEach(function(m){var n=toNumber(row[m.index]);if(n===null&&NO_MARK.test(clean(row[m.index]))&&clean(row[m.index])!=='') n=0;if(n!==null&&n>=0){values[m.sub?m.metric+'/'+m.sub:m.metric]=n;any=true;}});
      if(any) list.push({path:resolvePath(path,opts.units),values:values});
    });
    var fin=finalize(list.filter(function(r){return r.path.length;}));
    return {
      kind:a.people?'people':'statistics',
      metrics:metricList(a.metrics),
      rows:fin.rows,
      hierarchy:hierarchyFor(fin.rows,a.units.map(function(u){return u.label;}),opts.units),
      skipped:{totals:totals,subtotals:fin.subtotals},
      people:people
    };
  }

  /* 照片辨識（後端回傳的統計表 JSON）→ 同一種結構 */
  function fromRecognized(table,opts){
    opts=opts||{};
    if(!table||!Array.isArray(table.rows)) return {kind:'unknown',rows:[],metrics:[]};
    var found=[],seen={};
    (Array.isArray(table.metrics)?table.metrics:[]).forEach(function(m){var p=splitHeader(m);if(!p.metric) return;var id=p.metric+'/'+(p.sub||'');if(!seen[id]){seen[id]=true;found.push({metric:p.metric,sub:p.sub,raw:clean(m,40)});}});
    var list=[];
    table.rows.forEach(function(r){
      if(!r||typeof r!=='object') return;
      var unit=cleanLabel(r.unit),parent=cleanLabel(r.parentUnit);
      if(!unit||TOTAL_LABEL.test(unit)) return;
      var values={};
      Object.keys(r.values||{}).forEach(function(k){var p=splitHeader(k),n=r.values[k];if(!p.metric||typeof n!=='number'||!isFinite(n)||n<0) return;var id=p.metric+'/'+(p.sub||'');if(!seen[id]){seen[id]=true;found.push({metric:p.metric,sub:p.sub});}values[p.sub?p.metric+'/'+p.sub:p.metric]=n;});
      var unitName=/^\d{1,3}$/.test(unit)&&/排/.test(clean(r.level))?unit+'排':unit;
      list.push({path:resolvePath(parent&&parent!==unit?[parent,unitName]:[unitName],opts.units),values:values});
    });
    var fin=finalize(list.filter(function(r){return r.path.length;}));
    return {kind:'statistics',metrics:metricList(found),rows:fin.rows,hierarchy:hierarchyFor(fin.rows,[],opts.units),skipped:{totals:0,subtotals:fin.subtotals},people:0,title:clean(table.title,LIMITS.title),weekHint:clean(table.weekHint,40)};
  }

  /* ---------- 週次 ---------- */
  function pad(n){return (n<10?'0':'')+n;}
  function iso(d){return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate());}
  function weekInfo(value){
    var m=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m) return null;
    var d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));if(iso(d)!==m[0]) return null;
    var mon=new Date(d);mon.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
    var sun=new Date(mon);sun.setUTCDate(mon.getUTCDate()+6);
    var thu=new Date(mon);thu.setUTCDate(mon.getUTCDate()+3);
    var jan1=new Date(Date.UTC(thu.getUTCFullYear(),0,1));var week=1+Math.floor((thu-jan1)/86400000/7);
    return {key:thu.getUTCFullYear()+'-W'+pad(week),start:iso(mon),end:iso(sun)};
  }
  function guessWeekStart(text,today){
    var s=clean(text),base=today instanceof Date?today:new Date(),m;
    if((m=s.match(/(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/))){var a=+m[1]+'-'+pad(+m[2])+'-'+pad(+m[3]);return weekInfo(a)?weekInfo(a).start:null;}
    if((m=s.match(/(\d{1,2})[\/月](\d{1,2})/))){var y=base.getFullYear(),b=y+'-'+pad(+m[1])+'-'+pad(+m[2]);var w=weekInfo(b);return w?w.start:null;}
    return null;
  }

  /* ---------- 檢查與輸出 ---------- */
  function validateDraft(d){
    var errors=[];
    if(!d||!Array.isArray(d.rows)||!d.rows.length) return ['no_rows'];
    if(d.rows.length>LIMITS.rows) errors.push('too_many_units');
    if(!Array.isArray(d.metrics)||!d.metrics.length) errors.push('no_metrics');
    else if(d.metrics.length>LIMITS.metrics) errors.push('too_many_metrics');
    if(!weekInfo(d.weekStart)) errors.push('invalid_week');
    var ids={};
    d.rows.forEach(function(r){
      var p=r.path||[];
      if(!p.length||p.length>LIMITS.depth||p.some(function(x){return !x||x.length>LIMITS.label||/[\/／]/.test(x);})){errors.push('invalid_path');return;}
      var id=p.join('/');if(ids[id]) errors.push('duplicate_unit');ids[id]=true;
      Object.keys(r.values||{}).forEach(function(k){var v=r.values[k];if(v!==null&&(typeof v!=='number'||!isFinite(v)||v<0||v>1e6)) errors.push('invalid_number');});
    });
    Object.keys(ids).forEach(function(id){if(Object.keys(ids).some(function(o){return o.indexOf(id+'/')===0;})) errors.push('nested_unit');});
    return errors.filter(function(e,i){return errors.indexOf(e)===i;});
  }
  function personLikeLabels(d,units){
    var out=[];(d.rows||[]).forEach(function(r){(r.path||[]).forEach(function(x){if(looksLikePersonName(x,units)&&out.indexOf(x)<0) out.push(x);});});return out;
  }
  function valueKeys(metrics){var out=[];(metrics||[]).forEach(function(m){out.push(m.key);(m.subs||[]).forEach(function(s){out.push(m.key+'/'+s);});});return out;}
  /* 多週存檔 → RP.build 的標準結構；同一週以後面的那份為準 */
  function buildPayload(list,opts){
    opts=opts||{};
    var weeks={},order=[];
    list.forEach(function(s){var w=weekInfo(s.weekStart);if(!w) return;if(!weeks[w.start]) order.push(w.start);weeks[w.start]={w:w,s:s};});
    order.sort();
    var latest=list[list.length-1]||{},rowMap={},rows=[],metricMap={},metrics=[];
    function addRows(s){(s.rows||[]).forEach(function(r){var id=r.path.join('/');if(!rowMap[id]){rowMap[id]=true;rows.push({id:id,path:r.path.slice()});}});}
    function addMetrics(s){(s.metrics||[]).forEach(function(m){if(!metricMap[m.key]){metricMap[m.key]={key:m.key,kind:'metric',subs:[]};metrics.push(metricMap[m.key]);}(m.subs||[]).forEach(function(x){if(metricMap[m.key].subs.indexOf(x)<0) metricMap[m.key].subs.push(x);});});}
    addRows(latest);addMetrics(latest);order.slice().reverse().forEach(function(k){addRows(weeks[k].s);addMetrics(weeks[k].s);});
    return {
      unit:{name:clean(latest.title,LIMITS.title)||opts.fallbackTitle||'',slug:'import'},
      hierarchy:(latest.hierarchy||[]).slice(),
      rows:rows,metrics:metrics,
      weeks:order.map(function(k){var e=weeks[k],values={};(e.s.rows||[]).forEach(function(r){var v={};Object.keys(r.values||{}).forEach(function(key){if(typeof r.values[key]==='number') v[key]=r.values[key];});values[r.path.join('/')]=v;});return {start:e.w.start,end:e.w.end,asOf:e.s.updatedAt||null,values:values};})
    };
  }
  /* 試算表防公式注入 */
  function safeCell(v){if(typeof v!=='string') return v;return /^[=+\-@\t\r]/.test(v)?"'"+v:v;}

  return {LIMITS:LIMITS,attended:attended,toNumber:toNumber,splitHeader:splitHeader,parseTable:parseTable,fromRecognized:fromRecognized,resolvePath:resolvePath,
    isUnitLike:isUnitLike,looksLikePersonName:looksLikePersonName,personLikeLabels:personLikeLabels,weekInfo:weekInfo,guessWeekStart:guessWeekStart,
    validateDraft:validateDraft,valueKeys:valueKeys,buildPayload:buildPayload,safeCell:safeCell};
});
