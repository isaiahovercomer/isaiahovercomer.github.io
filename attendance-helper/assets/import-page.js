/* 上傳檔案轉「/report/ 同款各單位互動儀表板」v0.9.0
   上傳 → 整表核對（可編輯統計表）→ 互動儀表板。只處理各單位的統計數字：逐人名單會先依單位彙總，姓名當場丟棄。
   所有解析或使用者資料都以 textContent／DOM API 輸出，不經 innerHTML。 */
(function(){'use strict';
var REPORT_VER='0.1.0';
var loaded={};
function script(src,ready){if(ready())return Promise.resolve(ready());if(!loaded[src]) loaded[src]=new Promise(function(resolve,reject){var s=document.createElement('script');s.src=src;s.onload=function(){resolve(ready());};s.onerror=function(){delete loaded[src];s.remove();reject(new Error('dependency_load_failed'));};document.head.appendChild(s);});return loaded[src];}
function style(href){if(document.querySelector('link[data-import-css]'))return;var l=document.createElement('link');l.rel='stylesheet';l.href=href;l.setAttribute('data-import-css','');document.head.appendChild(l);}
function loadCore(){return script('assets/import-core.js?v='+VERSION,function(){return window.ChlifeImportCore;});}
function loadXlsx(){return script('assets/vendor/xlsx.full.min.js?v='+VERSION,function(){return window.XLSX;});}
/* 儀表板沿用 /report/ 的資料模型與圖表；進到這一頁才載入，不放首屏 */
function loadDashboard(){
  style('assets/import-dashboard.css?v='+VERSION);
  return loadCore().then(function(){return script('/report/assets/core.js?v='+REPORT_VER,function(){return window.RP&&window.RP.build?window.RP:null;});})
    .then(function(){return script('/report/assets/charts.js?v='+REPORT_VER,function(){return window.RP&&window.RP.chart?window.RP.chart:null;});})
    .then(function(){var RP=window.RP;if(!RP._chlifeName){var base=RP.name;RP.name=function(k){var x=lbl(k);return x!==k?x:base(k);};RP._chlifeName=true;}return RP;});
}
function localText(s){return String(s==null?'':s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,2000);}
function inspectZip(bytes, onlyDocument){
  var v=new DataView(bytes),start=Math.max(0,v.byteLength-65557),end=-1;
  for(var i=v.byteLength-22;i>=start;i--){if(v.getUint32(i,true)===0x06054b50){end=i;break;}}
  if(end<0)throw new Error('invalid_zip');var count=v.getUint16(end+10,true), pos=v.getUint32(end+16,true), total=0, found=0;
  if(count>10000||count===0xffff)throw new Error('document_too_large');
  for(var n=0;n<count;n++){if(pos+46>v.byteLength||v.getUint32(pos,true)!==0x02014b50)throw new Error('invalid_zip');var len=v.getUint16(pos+28,true),extra=v.getUint16(pos+30,true),comment=v.getUint16(pos+32,true),size=v.getUint32(pos+24,true),compressed=v.getUint32(pos+20,true),flags=v.getUint16(pos+8,true);if(pos+46+len+extra+comment>v.byteLength||size===0xffffffff||compressed===0xffffffff||(flags&1))throw new Error('invalid_zip');var name=new TextDecoder().decode(new Uint8Array(bytes,pos+46,len));total+=size;if(name==='word/document.xml'){found++;if(size>10*1024*1024)throw new Error('document_too_large');}if(total>50*1024*1024)throw new Error('document_too_large');pos+=46+len+extra+comment;}
  if(onlyDocument&&found!==1)throw new Error('invalid_docx');
}
function zipDocument(bytes){
  inspectZip(bytes,true);
  var files=window.fflate.unzipSync(new Uint8Array(bytes),{filter:function(f){return f.name==='word/document.xml';}});var doc=files['word/document.xml'];if(!doc||doc.length>10*1024*1024)throw new Error('invalid_docx');
  var xml=new DOMParser().parseFromString(new TextDecoder().decode(doc),'application/xml');if(xml.querySelector('parsererror'))throw new Error('invalid_docx');
  var rows=Array.from(xml.getElementsByTagNameNS('*','tr')).map(function(tr){return Array.from(tr.getElementsByTagNameNS('*','tc')).map(function(tc){return Array.from(tc.getElementsByTagNameNS('*','t')).map(function(t){return t.textContent;}).join('');});});
  if(!rows.length)rows=Array.from(xml.getElementsByTagNameNS('*','p')).map(function(p){return Array.from(p.getElementsByTagNameNS('*','t')).map(function(t){return t.textContent;}).join('').split(/\t| {2,}/);});return rows;
}
var HEADER_WORD=/^(姓名|名字|會所|大區|區|小區|排|小排|單位|群組|組別|項目|name|group|unit|hall|district|area)$/i;
/* PDF：有文字層就依座標排成表格；掃描頁轉成圖片送 Workers AI 辨識為統計表 */
async function pdfTables(file,recognize,progress,signal){
  var pdfjs=await import('./vendor/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc='assets/vendor/pdf.worker.min.mjs?v='+VERSION;
  var pdf=await pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise;if(pdf.numPages>30)throw new Error('too_many_pages');var all=[],tables=[];
  try {for(var p=1;p<=pdf.numPages;p++) {if(signal.aborted)throw new DOMException('Cancelled','AbortError');progress(p,pdf.numPages);var page=await pdf.getPage(p);var content=await page.getTextContent();var items=content.items.filter(function(i){return i.str&&i.str.trim();});
    if(items.map(function(i){return i.str;}).join('').trim().length>=20){
      var lines=[];items.forEach(function(it){var y=it.transform[5];var row=lines.find(function(r){return Math.abs(r.y-y)<=5;});if(!row){row={y:y,items:[]};lines.push(row);}row.items.push(it);});lines.sort(function(a,b){return b.y-a.y;});
      var columnXs=null;lines.forEach(function(line){line.items.sort(function(a,b){return a.transform[4]-b.transform[4];});if(!columnXs&&line.items.length>=2&&line.items.some(function(it){return HEADER_WORD.test(it.str.trim());}))columnXs=line.items.map(function(it){return it.transform[4];});var cells=[];if(columnXs){cells=columnXs.map(function(){return '';});line.items.forEach(function(it){var x=it.transform[4];var idx=0;for(var j=1;j<columnXs.length;j++)if(x>=(columnXs[j-1]+columnXs[j])/2)idx=j;cells[idx]+=(cells[idx]?' ':'')+it.str;});}else{var prev=null;line.items.forEach(function(it){var gap=prev?it.transform[4]-(prev.transform[4]+prev.width):999;if(prev&&gap<8)cells[cells.length-1]+=' '+it.str;else cells.push(it.str);prev=it;});}all.push(cells);});
    }else{var vp=page.getViewport({scale:1.5});var scale=Math.min(1,2200/Math.max(vp.width,vp.height));if(scale<1)vp=page.getViewport({scale:1.5*scale});var canvas=document.createElement('canvas');canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);await page.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise;var blob=await new Promise(function(resolve){canvas.toBlob(resolve,'image/jpeg',0.85);});tables.push(await recognize(blob));canvas.width=canvas.height=0;}
  }} finally {await pdf.destroy();}return {rows:all,tables:tables};
}
/* CSV 先以 UTF-8 解碼（Excel 存的 BOM 也可），不是 UTF-8 時改用 Big5 */
function csvText(bytes){try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');}catch(e){return new TextDecoder('big5').decode(bytes);}}
function mergeTables(list){var out={title:'',weekHint:'',metrics:[],rows:[]};list.forEach(function(t){if(!t)return;out.title=out.title||t.title||'';out.weekHint=out.weekHint||t.weekHint||'';out.metrics=out.metrics.concat(t.metrics||[]);out.rows=out.rows.concat(t.rows||[]);});return out;}

window.ChlifeImportPage=function(holder){
  holder.replaceChildren();var sequence=0,core=null,RP=null,draft=null,saved=[],savedState='idle',D=null;
  var header=el('div',{class:'topbar'});var back=el('button',{type:'button',class:'back','aria-label':L('返回','Back')},'‹');back.onclick=function(){go('zone');};add(header,back,el('h1',null,L('上傳檔案轉報表','Upload to report')));holder.appendChild(header);
  var upload=el('div',{class:'col gap12'});holder.appendChild(upload);
  upload.appendChild(el('p',{class:'muted'},L('上傳整區或各單位的統計表，產生和週報表相同的各單位互動儀表板。逐人點名名單會自動依單位彙總人數，姓名不會保存；照片會傳到 Workers AI 免費辨識。','Upload a statistics table for the whole area or its units to get the same interactive dashboard as the weekly report. Name lists are totalled by unit and names are never kept; photos are recognized by Workers AI.')));
  var selected=null,controller=null;
  var drop=el('div',{class:'import-drop'});var input=el('input',{type:'file',accept:'.xlsx,.xls,.csv,.docx,.pdf,.jpg,.jpeg,.png,.webp,.heic','aria-label':L('選擇檔案','Choose a file'),class:'import-file'});var choose=el('label',{class:'btn import-action import-choose'});var chooseText=el('span',null,L('選擇檔案','Choose file'));add(choose,chooseText,input);add(drop,choose,el('p',{class:'tiny'},L('或將檔案拖放到此處（Excel、CSV、Word、PDF、照片）','Or drop a file here (Excel, CSV, Word, PDF, photo)')));upload.appendChild(drop);
  var info=el('p',{class:'tiny',role:'status'});upload.appendChild(info);
  var actions=el('div',{class:'col gap8'}),start=btn('import-action',L('開始分析','Start analysis'),analyze,{'data-import-start':''}),cancel=btn('',L('取消','Cancel'),stop,{'data-import-cancel':''}),retry=btn('',L('重試','Retry'),analyze,{'data-import-retry':''});start.hidden=cancel.hidden=retry.hidden=true;add(actions,start,cancel,retry);upload.appendChild(actions);
  var status=el('p',{class:'tiny',role:'status','aria-live':'polite'});holder.appendChild(status);
  var body=el('div',{class:'rp-dash col gap12','data-import-body':''});holder.appendChild(body);
  function stop(){sequence++;if(controller)controller.abort();controller=null;cancel.hidden=true;start.hidden=!selected;status.textContent=selected?L('已取消分析。','Analysis cancelled.'):'';}
  var observer=new MutationObserver(function(){if(!holder.isConnected){stop();observer.disconnect();}});observer.observe(document.body,{childList:true,subtree:true});
  function showUpload(){upload.hidden=false;body.replaceChildren();status.textContent='';draft=null;start.hidden=!selected;retry.hidden=true;}
  function selectFile(file){stop();selected=file;showUpload();retry.hidden=true;input.value='';if(!file){info.textContent='';start.hidden=true;return;}var ext=file.name.includes('.')?file.name.split('.').pop().toUpperCase():'';var size=file.size>=1024*1024?(file.size/1024/1024).toFixed(2)+' MB':(file.size/1024).toFixed(1)+' KB';info.textContent=file.name+' · '+size+' · '+(ext?ext+L(' 檔案',' file'):(file.type||L('未知類型','Unknown type')));chooseText.textContent=L('重新選擇檔案','Choose another file');start.hidden=false;}
  input.onchange=function(){var f=input.files&&input.files[0];if(f)selectFile(f);};
  drop.ondragover=function(e){e.preventDefault();};drop.ondrop=function(e){e.preventDefault();var fs=e.dataTransfer.files;if(!fs||!fs.length)return;if(fs.length>1){stop();retry.hidden=true;status.textContent=L('一次只能分析一個檔案，請只拖放一個檔案。','Only one file can be analyzed at a time. Drop a single file.');return;}selectFile(fs[0]);};
  var MSGS={too_large:['檔案超過 10 MB。','File exceeds 10 MB.'],payload_too_large:['檔案超過 10 MB。','File exceeds 10 MB.'],unsupported_file:['不支援此檔案格式，請改用 Excel、CSV、Word（DOCX）、PDF 或 JPG／PNG／WebP。','Unsupported file format. Use Excel, CSV, Word (DOCX), PDF, or JPG/PNG/WebP.'],unsupported_image_type:['不支援此圖片格式，請改用 JPG、PNG 或 WebP。','Unsupported image format. Use JPG, PNG, or WebP.'],unsupported_media_type:['不支援此檔案格式。','Unsupported file format.'],document_too_large:['檔案內容太大，請拆成較小的檔案再上傳。','The document content is too large. Split it into smaller files and upload again.'],too_many_pages:['PDF 超過 30 頁，請拆成較小的檔案再上傳。','The PDF has more than 30 pages. Split it into smaller files and upload again.'],too_many_rows:['表格超過 5,000 列，請拆成較小的檔案再上傳。','The table has more than 5,000 rows. Split it into smaller files and upload again.'],too_many_units:['單位超過 500 個，請拆成較小的檔案。','More than 500 units. Split the file.'],too_many_metrics:['統計項目超過 60 個，請刪掉不需要的欄位。','More than 60 items. Remove columns you do not need.'],empty_file:['檔案是空的，請重新選擇檔案。','The file is empty. Choose another file.'],rate_limit_unavailable:['服務暫時無法使用，請稍後再試。','The service is temporarily unavailable.'],dependency_load_failed:['分析元件載入失敗，請檢查網路後按「重試」。','Could not load the analysis components. Check your connection and select Retry.'],network_error:['網路連線失敗，請檢查網路後按「重試」。','Network connection failed. Check your connection and select Retry.'],heic:['不支援 HEIC，請先轉為 JPG 或 PNG。','HEIC is not supported; convert to JPG or PNG first.'],no_table:['讀不到統計表：請確認檔案有單位欄（會所／小區／小排）或姓名欄，以及各項目的數字或出席記號。','No statistics table found. The file needs a unit column (hall / area / group) or a name column, plus numbers or attendance marks for each item.'],invalid_image:['無法讀取這張圖片，請改用 JPG、PNG 或 WebP。','Could not read this image. Use JPG, PNG, or WebP.'],rate_limited:['請求太頻繁，請稍後再試。','Too many requests; try again later.'],quota_exceeded:['辨識額度已用完。','Recognition quota has been exhausted.'],unauthorized:['請先登入。','Please sign in.'],forbidden:['權限不足。','You do not have permission.'],ai_unavailable:['辨識服務暫時無法使用。','Recognition service is temporarily unavailable.'],recognition_failed:['辨識服務暫時無法使用。','Recognition service is temporarily unavailable.'],
    suspected_personal_name:['有單位名稱看起來像個人姓名，請改成單位名稱後再儲存。','A unit name looks like a personal name. Rename it to a unit before saving.'],invalid_week:['請輸入有效的週次起始日（YYYY-MM-DD）。','Enter a valid week start date (YYYY-MM-DD).'],no_rows:['至少要有一列單位。','Add at least one unit row.'],no_metrics:['至少要有一個統計項目。','At least one item is required.'],invalid_path:['單位層級不可空白，每層最多 30 字。','Unit levels cannot be empty and are limited to 30 characters.'],duplicate_unit:['有重複的單位，請合併或改名。','Some units are listed twice. Merge or rename them.'],nested_unit:['同一份表裏不可同時有上層單位與它的下層單位（例如小區與它的小排），請刪掉小計列。','A unit and one of its own sub-units cannot both be rows (for example an area and its groups). Remove the subtotal row.'],invalid_number:['請在每一格填入 0 以上的數字。','Enter a number of 0 or more in each cell.'],not_found:['找不到這份報表，可能已被刪除。','This report was not found; it may have been deleted.'],unexpected_field:['資料格式不符，請重新產生儀表板後再儲存。','Unexpected data. Rebuild the dashboard and save again.']};
  function errorMessage(code){var m=Object.prototype.hasOwnProperty.call(MSGS,code)?MSGS[code]:['檔案損毀或無法讀取，請檢查後重試。','The file is damaged or unreadable. Check it and try again.'];return L(m[0],m[1]);}
  async function recognize(blob,signal){if(blob.size>10*1024*1024)throw new Error('too_large');var arr=new Uint8Array(await blob.arrayBuffer());var chunks=[];for(var i=0;i<arr.length;i+=0x8000)chunks.push(String.fromCharCode.apply(null,arr.subarray(i,i+0x8000)));if(signal.aborted)throw new DOMException('Cancelled','AbortError');var res;try{res=await fetch('/api/import/recognize',{method:'POST',credentials:'same-origin',signal:signal,headers:{'Content-Type':'application/json','X-Chlife-Request':'1'},body:JSON.stringify({image:btoa(chunks.join(''))})});}catch(e){if(signal.aborted)throw e;throw new Error('network_error');}var result=null;try{result=await res.json();}catch(e){if(signal.aborted)throw e;}if(!res.ok){if(res.status===401)throw new Error('unauthorized');if(res.status===403)throw new Error('forbidden');if(res.status===413)throw new Error('payload_too_large');var known=['payload_too_large','unsupported_image_type','unsupported_media_type','invalid_image','rate_limited','quota_exceeded','ai_unavailable','rate_limit_unavailable','no_table'];var code=result&&result.error;throw new Error(known.includes(code)?code:res.status===429?'rate_limited':'recognition_failed');}if(!result||!result.table||!Array.isArray(result.table.rows))throw new Error('recognition_failed');return result.table;}
  async function analyze(){var file=selected;if(!file)return;stop();var generation=++sequence;controller=new AbortController();var signal=controller.signal;start.hidden=true;retry.hidden=true;cancel.hidden=false;body.replaceChildren();draft=null;var ext=file.name.split('.').pop().toLowerCase();
    try{if(file.size===0)throw new Error('empty_file');if(file.size>10*1024*1024)throw new Error('too_large');if(ext==='heic'||ext==='heif')throw new Error('heic');}catch(e){status.textContent=errorMessage(e.message);cancel.hidden=true;retry.hidden=false;start.hidden=true;controller=null;return;}
    status.textContent=L('正在讀取檔案…','Reading file…');
    try{core=await loadCore();var units=window.CHLIFE_UNITS,opts={units:units,defaultUnit:L('全部','All')},parsed=null,kind='manual',rows=null,tables=[];
      if(['xlsx','xls','csv'].includes(ext)){kind=ext==='csv'?'csv':'excel';var X=await loadXlsx();var sheetBytes=await file.arrayBuffer();if(ext==='xlsx')inspectZip(sheetBytes,false);var readOpts={cellFormula:false,cellHTML:false,bookVBA:false,WTF:false};var book=ext==='csv'?X.read(csvText(sheetBytes),Object.assign({type:'string'},readOpts)):X.read(sheetBytes,Object.assign({type:'array'},readOpts));for(var name of book.SheetNames){var r=X.utils.sheet_to_json(book.Sheets[name],{header:1,raw:false,defval:'',blankrows:false});if(r.length>5001)throw new Error('too_many_rows');if(core.parseTable(r.slice(0,5001).map(function(row){return row.slice(0,100).map(localText);}),opts).rows.length){rows=r;break;}}}
      else if(ext==='docx'){kind='word';await script('assets/vendor/fflate.js?v='+VERSION,function(){return window.fflate;});rows=zipDocument(await file.arrayBuffer());}
      else if(ext==='pdf'){kind='pdf';var out=await pdfTables(file,function(blob){if(signal.aborted)throw new DOMException('Cancelled','AbortError');return recognize(blob,signal);},function(p,n){if(signal.aborted)return;status.textContent=L('正在分析 PDF 第 '+p+'／'+n+' 頁…','Analyzing PDF page '+p+' of '+n+'…');},signal);rows=out.rows;tables=out.tables;}
      else if(['jpg','jpeg','png','webp'].includes(ext)){kind='photo';if(generation!==sequence||!holder.isConnected)return;status.textContent=L('正在辨識照片，請稍候…','Recognizing photo…');tables=[await recognize(file,signal)];}
      else throw new Error('unsupported_file');
      if(generation!==sequence||!holder.isConnected)return;
      if(rows){if(rows.length>5001)throw new Error('too_many_rows');parsed=core.parseTable(rows.slice(0,5001).map(function(row){return (Array.isArray(row)?row:[]).slice(0,100).map(localText);}),opts);rows=null;}
      if((!parsed||!parsed.rows.length)&&tables.length)parsed=core.fromRecognized(mergeTables(tables),opts);
      if(!parsed||!parsed.rows.length)throw new Error('no_table');
      if(parsed.rows.length>core.LIMITS.rows)throw new Error('too_many_units');if(parsed.metrics.length>core.LIMITS.metrics)throw new Error('too_many_metrics');
      var wk=core.guessWeekStart([parsed.title,parsed.weekHint,file.name].filter(Boolean).join(' '))||core.weekInfo(isoDate(new Date())).start;
      draft={title:parsed.title||L('召會生活週報表','Church life weekly report'),weekStart:wk,sourceKind:kind,hierarchy:parsed.hierarchy,metrics:parsed.metrics,rows:parsed.rows,snapshotId:null};
      var notes=[];
      if(parsed.kind==='people')notes.push(L('已依單位彙總 '+parsed.people+' 人的出席人數；姓名已捨棄，不會顯示或保存。','Attendance for '+parsed.people+' people was totalled by unit; names were discarded and are never shown or saved.'));
      if(parsed.skipped&&(parsed.skipped.totals||parsed.skipped.subtotals))notes.push(L('已略過合計／小計列，儀表板會自動重新加總。','Total and subtotal rows were skipped; the dashboard adds them up again.'));
      if(kind==='photo'||(kind==='pdf'&&tables.length))notes.push(L('照片／PDF 辨識可能有誤，請在下方整表核對每一格數字。','Photo / PDF recognition may be inaccurate. Check every number in the table below.'));
      status.textContent=notes.join(' ')||L('請在下方核對數字，再按「產生儀表板」。','Check the numbers below, then select Create dashboard.');
      RP=await loadDashboard();if(generation!==sequence||!holder.isConnected)return;upload.hidden=true;showReview();
    }catch(e){if(generation!==sequence||!holder.isConnected)return;draft=null;status.textContent=errorMessage(e&&e.message);retry.hidden=false;}
    finally {if(generation===sequence){cancel.hidden=true;start.hidden=true;controller=null;}}
  }
  function isoDate(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
  function keyLabel(k){var p=k.split('/');return lbl(p[0])+(p[1]?' '+(p[1]==='基數'?L('基數','base'):L('目標','goal')):'');}
  function weekText(ws){var w=core.weekInfo(ws);return w?w.key+' · '+RP.md(w.start)+'–'+RP.md(w.end):L('週次無效','Invalid week');}

  /* ================= 整表核對 ================= */
  function showReview(){
    body.replaceChildren();window.scrollTo(0,0);
    var tile=el('section',{class:'tile','aria-label':L('整表核對','Review the table')});
    var head=el('div',{class:'tile-h'});add(head,el('h2',null,L('整表核對','Review the table')),el('span',{class:'tag'},L(draft.rows.length+' 個單位',draft.rows.length+' units')));tile.appendChild(head);
    tile.appendChild(el('p',{class:'note',style:'margin:0 0 12px'},L('每一列是一個單位。單位層級用「/」分隔（例如 一會所/復興1/1排），可直接修改數字、刪除或新增列；小區、小排會自動補上所屬會所。','Each row is one unit. Separate unit levels with “/” (for example 一會所/復興1/1排). Edit numbers, delete or add rows; the hall is filled in automatically for known areas and groups.')));
    var meta=el('div',{class:'ed-meta'});
    var tf=el('label',{class:'field'});var titleIn=el('input',{class:'in',maxlength:'60',value:draft.title,'data-import-title':''});titleIn.oninput=function(){draft.title=titleIn.value;};add(tf,el('span',null,L('報表標題','Report title')),titleIn);
    var wf=el('label',{class:'field'});var weekIn=el('input',{class:'in',type:'date',value:draft.weekStart,'data-import-week':''});var weekNote=el('small',null,weekText(draft.weekStart));weekIn.onchange=function(){var w=core.weekInfo(weekIn.value);if(w){draft.weekStart=w.start;weekIn.value=w.start;weekIn.classList.remove('bad');}else weekIn.classList.add('bad');weekNote.textContent=weekText(weekIn.value);};add(wf,el('span',null,L('週次起始日（自動對齊到週一）','Week start (aligned to Monday)')),weekIn,weekNote);
    add(meta,tf,wf);tile.appendChild(meta);
    var keys=core.valueKeys(draft.metrics);
    var grid=el('div',{class:'grid-ed',style:'margin-top:14px'});var table=el('table');var thead=el('thead'),hr=el('tr');hr.appendChild(el('th',{scope:'col'},L('單位層級','Unit levels')));keys.forEach(function(k){hr.appendChild(el('th',{scope:'col'},keyLabel(k)));});hr.appendChild(el('th',{scope:'col'},L('刪除','Delete')));thead.appendChild(hr);table.appendChild(thead);
    var tbody=el('tbody');
    draft.rows.forEach(function(r,ri){
      var tr=el('tr');var th=el('th',{scope:'row'});var pathIn=el('input',{class:'path',value:r.path.join('/'),'aria-label':L('單位層級','Unit levels')+' '+(ri+1),maxlength:'120'});
      pathIn.onchange=function(){var parts=pathIn.value.split(/[\/／>＞]/).map(function(x){return x.trim();}).filter(Boolean);r.path=core.resolvePath(parts,window.CHLIFE_UNITS);pathIn.value=r.path.join('/');pathIn.classList.toggle('bad',!r.path.length);};
      th.appendChild(pathIn);tr.appendChild(th);
      keys.forEach(function(k){var td=el('td');var v=r.values[k];var f=el('input',{type:'number',inputmode:'decimal',min:'0',step:'any',value:typeof v==='number'?String(v):'','aria-label':r.path.join('/')+' '+keyLabel(k)});f.onchange=function(){if(f.value===''){delete r.values[k];f.classList.remove('bad');return;}var n=Number(f.value);if(!isFinite(n)||n<0||n>1e6){f.classList.add('bad');return;}f.classList.remove('bad');r.values[k]=n;};td.appendChild(f);tr.appendChild(td);});
      var del=el('td');del.appendChild(btn('danger sm',L('刪除','Delete'),function(){draft.rows.splice(ri,1);showReview();},{'aria-label':L('刪除','Delete')+' '+r.path.join('/'),'data-import-delete-row':''}));tr.appendChild(del);tbody.appendChild(tr);
    });
    table.appendChild(tbody);grid.appendChild(table);tile.appendChild(grid);
    var msg=el('p',{class:'msg err',role:'alert',hidden:''});
    var acts=el('div',{class:'acts',style:'margin-top:14px'});
    add(acts,btn('sm',L('新增一列','Add a row'),function(){draft.rows.push({path:[L('新單位','New unit')+' '+(draft.rows.length+1)],values:{}});showReview();var ins=body.querySelectorAll('input.path');if(ins.length)ins[ins.length-1].focus();},{'data-import-add-row':''}),
      btn('sm',L('上傳新檔案','Upload a new file'),function(){showUpload();}),
      btn('import-action wide',L('產生儀表板','Create dashboard'),function(){
        if(body.querySelector('.grid-ed input.bad')||weekIn.classList.contains('bad')){msg.hidden=false;msg.textContent=errorMessage(weekIn.classList.contains('bad')?'invalid_week':'invalid_number');return;}
        var errs=core.validateDraft(draft);if(errs.length){msg.hidden=false;msg.textContent=errs.map(errorMessage).join(' ');return;}
        D=null;showDashboard();
      },{'data-import-dashboard':''}));
    tile.appendChild(msg);tile.appendChild(acts);body.appendChild(tile);
  }

  /* ================= 互動儀表板（版面與 /report/ 一致） ================= */
  var M=null,sheet=null,parts={};
  function h(){return RP.h.apply(null,arguments);}
  function t(k,v){return RP.t(k,v);}
  function scope(){return M.scopes[D.sid]||M.scopes[''];}
  function scopeLabel(sc){return sc.id?sc.label:t('all');}
  function deltaChip(d){if(d===null||d===undefined)return null;var cls=d>0?'up':d<0?'down':'flat';return h('span',{class:'delta '+cls,title:t('vsLast')},d>0?'▲ '+RP.num(d):d<0?'▼ '+RP.num(Math.abs(d)):'— 0');}
  function overlaps(s){var ids={};draft.rows.forEach(function(r){ids[r.path.join('/')]=true;});return (s.rows||[]).some(function(r){return ids[(r.path||[]).join('/')];});}
  function buildModel(){
    var list=saved.filter(function(s){return s.id!==draft.snapshotId&&s.rows&&overlaps(s);}).slice().sort(function(a,b){return a.weekStart<b.weekStart?-1:a.weekStart>b.weekStart?1:0;});
    list.push(draft);
    M=RP.build(core.buildPayload(list,{fallbackTitle:L('召會生活週報表','Church life weekly report')}));
    var start=core.weekInfo(draft.weekStart).start;M.draftIndex=M.weeks.findIndex(function(w){return w.start===start;});
  }
  function showDashboard(keep){
    RP.lang=LANG==='en'?'en':'zh';buildModel();
    if(!D||!keep)D={wi:M.draftIndex,sid:'',metric:M.main,mode:'count',split:false,heatTip:'',sort:{key:'',dir:'asc'},q:'',level:0,hidden:{},open:{}};
    if(!M.scopes[D.sid])D.sid='';if(D.wi<0||D.wi>=M.weeks.length)D.wi=M.draftIndex;if(!M.metrics.some(function(x){return x.key===D.metric;}))D.metric=M.main;
    render(true);if(savedState==='idle')loadSaved();
  }
  var ORDER=['top','weekbar','scopes','focus','kpis','compare','heat','trend','table','actions'];
  function render(animate){
    body.replaceChildren();sheet=h('div',{class:'sheet wide'+(animate?' enter':''),'data-import-result':''});
    ORDER.forEach(function(n){parts[n]=B[n]();sheet.appendChild(parts[n]);});body.appendChild(sheet);
  }
  function refresh(names){names.forEach(function(n){var fresh=B[n]();if(parts[n]&&parts[n].parentNode)parts[n].parentNode.replaceChild(fresh,parts[n]);parts[n]=fresh;});}
  var B={};
  B.top=function(){
    return h('header',{class:'top span2'},h('div',{class:'brand-t'},h('small',{text:L('上傳檔案轉報表・各單位儀表板','Upload to report · unit dashboard')}),h('h1',{text:M.unit.name})),
      btn('sm',L('編輯數字','Edit numbers'),function(){if(D.wi!==M.draftIndex){toast(L('正在編輯本次上傳的週次','Editing the uploaded week'));}showReview();},{'data-import-edit':''}));
  };
  B.weekbar=function(){
    var w=M.weeks[D.wi];var go1=function(d){return function(){D.wi+=d;D.heatTip='';render(false);};};
    var sub=(core.weekInfo(w.start)||{}).key+'・'+(D.wi===M.draftIndex?L('本次報表','This report'):L('已存週次','Saved week'));
    return h('div',{class:'weekbar span2'},
      h('button',{class:'icon-btn',type:'button','aria-label':t('prevWeek'),disabled:D.wi<=0,onclick:go1(-1),text:'‹'}),
      h('div',{class:'pill','aria-live':'polite'},h('b',{text:RP.range(w)}),h('span',{text:sub})),
      h('button',{class:'icon-btn',type:'button','aria-label':t('nextWeek'),disabled:D.wi>=M.weeks.length-1,onclick:go1(1),text:'›'}));
  };
  B.scopes=function(){
    var wrap=h('div',{class:'chip-rows span2'});if(M.rows.length<2)return wrap;
    var pick=function(id){return function(){D.sid=id;D.heatTip='';D.open={};render(false);};};
    var chain=[''];if(D.sid){var p=D.sid.split('/');for(var i=1;i<=p.length;i++)chain.push(p.slice(0,i).join('/'));}
    chain.forEach(function(pid,depth){
      var parent=M.scopes[pid];if(!parent||!parent.kids.length||(parent.kids.length===1&&depth===0&&M.scopes[parent.kids[0]].leaf))return;
      var row=h('div',{class:'chips',role:'group','aria-label':M.hierarchy[depth]||t('scope')});
      if(depth===0)row.appendChild(h('button',{class:'chip',type:'button','aria-pressed':String(D.sid===''),text:t('all'),onclick:pick('')}));
      parent.kids.forEach(function(kid){var on=D.sid===kid||D.sid.indexOf(kid+'/')===0;row.appendChild(h('button',{class:'chip'+(depth?' sm':''),type:'button','aria-pressed':String(on),text:M.scopes[kid].label,onclick:pick(D.sid===kid&&depth?pid:kid)}));});
      wrap.appendChild(row);
    });
    return wrap;
  };
  function insightList(ins){
    var ul=h('ul',{class:'ins'});
    ins.good.forEach(function(x){ul.appendChild(h('li',{class:'good'},h('span',{class:'ic','aria-hidden':'true',text:'▲'}),h('span',{},h('span',{class:'sr-only',text:t('good')+'：'}),x)));});
    ins.watch.forEach(function(x){ul.appendChild(h('li',{class:'watch'},h('span',{class:'ic','aria-hidden':'true',text:'!'}),h('span',{},h('span',{class:'sr-only',text:t('watch')+'：'}),x)));});
    ins.note.forEach(function(x){ul.appendChild(h('li',{class:'note'},h('span',{class:'ic','aria-hidden':'true',text:'i'}),h('span',{text:x})));});
    if(!ul.firstChild)ul.appendChild(h('li',{class:'note'},h('span',{class:'ic','aria-hidden':'true',text:'i'}),h('span',{text:t('noInsight')})));
    return ul;
  }
  function heroInfo(key){var ids=scope().rowIds,s=RP.stat(M,D.wi,ids,key),target=key===M.targetMetric?RP.steady(M,D.wi,ids,M.targetKey):null;return {s:s,target:target,frac:target?s.cur/target:s.ratio};}
  function heroBlock(key){
    var hi=heroInfo(key),s=hi.s,label=hi.target?t('target'):t('ofBase');
    var meta=h('div',{class:'meta'},deltaChip(s.delta));
    if(s.prev!==null)meta.appendChild(h('span',{text:t('lastWeek')+' '+RP.num(s.prev)}));
    if(hi.target)meta.appendChild(h('span',{text:t('target')+' '+RP.num(hi.target)}));
    if(s.base)meta.appendChild(h('span',{text:t('base')+' '+RP.num(s.base)}));
    return h('div',{class:'hero'},
      hi.frac!==null&&isFinite(hi.frac)?h('div',{class:'ring'},h('div',{class:'art'},RP.chart.ring(hi.frac,88,11,RP.name(key)+' '+RP.pct(hi.frac))),h('div',{class:'c'},h('b',{text:RP.pct(hi.frac)}),h('span',{text:label}))):null,
      h('div',{class:'hero-t'},h('div',{class:'lab',text:RP.name(key)+(D.sid?'・'+scopeLabel(scope()):'')}),h('div',{class:'big'},RP.num(s.cur),h('small',{text:t('people')})),meta));
  }
  B.focus=function(){
    return h('section',{class:'tile focus span2','aria-label':t('focus')},h('div',{class:'tile-h'},h('h2',{text:t('focus')}),h('span',{class:'tag',text:RP.range(M.weeks[D.wi])})),
      h('div',{class:'fbody'},M.main?heroBlock(M.main):null,insightList(RP.insights(M,D.wi,D.sid))));
  };
  B.kpis=function(){
    var grid=h('div',{class:'kpis'}),ids=scope().rowIds;
    M.metrics.forEach(function(x){
      var s=RP.stat(M,D.wi,ids,x.key),sub=[];
      if(s.prev!==null)sub.push(t('lastWeek')+' '+RP.num(s.prev));
      if(x.key===M.baseMetric){if(s.base)sub.push(t('base')+' '+RP.num(s.base));}else if(s.ratio!==null)sub.push(t('ofBase')+' '+RP.pct(s.ratio));
      grid.appendChild(h('button',{class:'kpi',type:'button','aria-pressed':String(D.metric===x.key),onclick:function(){D.metric=x.key;D.heatTip='';refresh(['kpis','compare','heat','trend']);}},
        h('div',{class:'r1'},h('span',{class:'lab',text:RP.name(x.key)}),deltaChip(s.delta)),
        h('div',{class:'r2'},h('span',{class:'val',text:RP.num(s.cur)}),RP.chart.capsules(RP.series(M,ids,x.key).slice(0,D.wi+1),RP.name(x.key))),
        h('div',{class:'sub',text:sub.join('・')||t('noPrev')})));
    });
    return h('section',{class:'span2','aria-label':L('指標總覽','All indicators')},h('div',{class:'tile-h'},h('h2',{text:L('指標總覽','All indicators')}),h('span',{class:'tag',text:L('點卡片切換比較項目','Tap a card to compare')})),grid);
  };
  function compareIds(){var sc=scope();return sc.kids.length>1?sc.kids:sc.rowIds;}
  function idsOf(id){return M.scopes[id]?M.scopes[id].rowIds:[id];}
  function labelOf(id){return M.scopes[id]?M.scopes[id].label:RP.rowName(M,id);}
  B.compare=function(){
    var ids=compareIds();if(ids.length<2)return h('div',{class:'hide'});
    var key=D.metric,mode=M.baseKey?D.mode:'count';
    var list=ids.map(function(id){return {id:id,s:RP.stat(M,D.wi,idsOf(id),key)};});
    var val=function(s,which){var v=which==='prev'?s.prev:s.cur;if(v===null)return null;return mode==='ratio'?(s.base?v/s.base:null):v;};
    var max=0;list.forEach(function(r){[val(r.s,'cur'),val(r.s,'prev')].forEach(function(v){if(v!==null&&v>max)max=v;});});if(mode==='ratio')max=Math.max(1,max);
    var bars=list.map(function(r){
      var cur=val(r.s,'cur'),prev=val(r.s,'prev'),d=r.s.delta,trk=h('div',{class:'trk'});
      if(cur!==null&&max>0)trk.appendChild(h('div',{class:'fill',style:'width:'+Math.max(cur>0?4:0,(cur/max)*100).toFixed(1)+'%'}));
      if(prev!==null&&max>0)trk.appendChild(h('div',{class:'tick',style:'left:'+Math.min(100,(prev/max)*100).toFixed(1)+'%',title:t('lastWeek')+' '+(mode==='ratio'?RP.pct(prev):RP.num(prev))}));
      var dcls=d===null?'flat':d>0?'up':d<0?'down':'flat';
      return h('div',{class:'bar',role:'img','aria-label':labelOf(r.id)+' '+RP.name(key)+' '+RP.num(r.s.cur)+(r.s.prev!==null?'，'+t('lastWeek')+' '+RP.num(r.s.prev):'')},
        h('span',{class:'nm',text:labelOf(r.id),title:labelOf(r.id)}),trk,
        h('span',{class:'v'},h('b',{text:mode==='ratio'?RP.pct(cur):RP.num(cur)}),h('i',{class:dcls,text:mode==='ratio'?RP.num(r.s.cur):d===null?'':d>0?'▲'+RP.num(d):d<0?'▼'+RP.num(Math.abs(d)):'—'})));
    });
    var seg=h('div',{class:'seg',role:'group','aria-label':L('顯示方式','Display')});
    [['count',t('count')],['ratio',t('ratio')]].forEach(function(o){seg.appendChild(h('button',{type:'button','aria-pressed':String(mode===o[0]),text:o[1],onclick:function(){D.mode=o[0];refresh(['compare']);}}));});
    return h('section',{class:'tile','aria-label':L('各單位比較','Compare units')},h('div',{class:'tile-h'},h('h2',{text:L('各單位比較','Compare units')+'・'+RP.name(key)}),M.baseKey?seg:null),bars,
      h('div',{class:'legend'},h('span',{},h('i',{class:'sw'}),t('thisWeek')),h('span',{},h('i',{class:'tk'}),t('lastWeek'))));
  };
  B.heat=function(){
    var ids=compareIds();if(ids.length<2||!M.baseKey)return h('div',{class:'hide'});
    var cols=M.metrics,grid=h('div',{class:'heat',style:'grid-template-columns:4.2em repeat('+cols.length+',minmax(2.6em,1fr))'});
    grid.appendChild(h('span',{}));cols.forEach(function(x){grid.appendChild(h('span',{class:'hh',title:RP.name(x.key),text:RP.short(x.key)}));});
    var tip=h('div',{class:'tip','aria-live':'polite',text:D.heatTip||t('heatNote')});
    ids.forEach(function(id){
      grid.appendChild(h('span',{class:'hn',text:labelOf(id),title:labelOf(id)}));
      cols.forEach(function(x){
        var s=RP.stat(M,D.wi,idsOf(id),x.key),c=RP.chart.heatColor(s.ratio);
        var full=labelOf(id)+'・'+RP.name(x.key)+'：'+RP.num(s.cur)+(s.ratio!==null?'（'+t('ofBase')+' '+RP.pct(s.ratio)+(s.prev!==null?'，'+t('lastWeek')+' '+RP.num(s.prev):'')+'）':'');
        grid.appendChild(h('button',{class:'hc',type:'button',style:'background:'+c[0]+';color:'+c[1],'aria-label':full,title:full,'aria-pressed':String(D.heatTip===full),onclick:function(){D.heatTip=full;D.metric=x.key;refresh(['kpis','compare','heat','trend']);}},s.ratio===null?'·':String(Math.round(s.ratio*100))));
      });
    });
    var ramp=h('div',{class:'ramp','aria-hidden':'true'},'0%');RP.chart.RAMP.slice(1).forEach(function(c){ramp.appendChild(h('i',{style:'background:'+c[0]}));});ramp.appendChild(document.createTextNode('100%+'));
    return h('section',{class:'tile','aria-label':t('heat')},h('div',{class:'tile-h'},h('h2',{text:t('heat')}),h('span',{class:'tag',text:t('ofBase')+' %'})),h('div',{style:'overflow-x:auto'},grid),ramp,tip);
  };
  function trendSeries(key){
    var sc=scope();
    if(D.split&&sc.kids.length>1){var kids=sc.kids.map(function(id){return {name:M.scopes[id].label,values:RP.series(M,M.scopes[id].rowIds,key)};});kids.sort(function(a,b){return (b.values[b.values.length-1]||0)-(a.values[a.values.length-1]||0);});return kids.slice(0,4);}
    return [{name:scopeLabel(sc),values:RP.series(M,sc.rowIds,key)}];
  }
  B.trend=function(){
    var sc=scope(),series=trendSeries(D.metric),labels=M.weeks.map(function(w){return RP.md(w.start);});
    var tip=h('div',{class:'tip','aria-live':'polite',text:L('目前有 '+M.weeks.length+' 週；儲存每週報表後，趨勢線會自動延伸。',M.weeks.length+' week(s) so far. Save each week and the trend grows.')});
    var chart=RP.chart.line(series,labels,{label:RP.name(D.metric)+' '+L('各週趨勢','weekly trend')});
    chart.onPick(function(i){if(i<0)return;tip.textContent=RP.range(M.weeks[i])+'：'+series.map(function(se){return (series.length>1?se.name+' ':'')+RP.num(se.values[i]);}).join('、');});
    var seg=sc.kids.length>1?h('div',{class:'seg',role:'group','aria-label':L('趨勢範圍','Trend scope')},
      h('button',{type:'button','aria-pressed':String(!D.split),text:t('trendOne'),onclick:function(){D.split=false;refresh(['trend']);}}),
      h('button',{type:'button','aria-pressed':String(D.split),text:t('trendSplit'),onclick:function(){D.split=true;refresh(['trend']);}})):null;
    var legend=series.length>1?h('div',{class:'legend'},series.map(function(se,k){return h('span',{},h('i',{class:'sw',style:'background:'+RP.chart.SERIES[k]}),se.name);})):null;
    return h('section',{class:'tile span2','aria-label':L('各週趨勢','Weekly trend')},h('div',{class:'tile-h'},h('h2',{text:L('各週趨勢','Weekly trend')+'・'+RP.name(D.metric)}),seg),
      h('div',{class:'well'},chart.el),legend,tip,snapshotList());
  };

  /* ---------- 已存週次（D1） ---------- */
  function api(path,opts){
    opts=opts||{};var init={method:opts.method||'GET',credentials:'same-origin',headers:{}};
    if(opts.method&&opts.method!=='GET'){init.headers['Content-Type']='application/json';init.headers['X-Chlife-Request']='1';init.body=JSON.stringify(opts.body||{});}
    return fetch(path,init).then(function(res){return res.json().catch(function(){return null;}).then(function(data){return {ok:res.ok,status:res.status,data:data};});}).catch(function(){return {ok:false,status:0,data:null};});
  }
  function apiError(r){if(r.status===0)return 'network_error';if(r.status===401)return 'unauthorized';if(r.status===403)return 'forbidden';return (r.data&&r.data.error)||'recognition_failed';}
  function loadSaved(){
    savedState='loading';
    return api('/api/import/snapshots?full=1&limit=26').then(function(r){
      if(!holder.isConnected)return;
      if(r.ok&&r.data&&Array.isArray(r.data.snapshots)){saved=r.data.snapshots;savedState='ready';}else{saved=[];savedState=apiError(r);}
      if(draft&&sheet&&sheet.isConnected)showDashboard(true);
    });
  }
  function snapshotList(){
    var box=h('div',{class:'snaps','data-import-snapshots':''});
    box.appendChild(h('div',{class:'tile-h',style:'margin:8px 0 0'},h('h2',{text:L('已存週次','Saved weeks')}),btn('indigo sm',L('儲存本週報表','Save this week'),saveDraft,{'data-import-save':''})));
    if(savedState==='loading'||savedState==='idle'){box.appendChild(h('p',{class:'note',text:L('正在讀取已存週次…','Loading saved weeks…')}));return box;}
    if(savedState!=='ready'){box.appendChild(h('p',{class:'note',text:savedState==='unauthorized'||savedState==='forbidden'?L('請以管理員帳號登入，才能儲存與查看已存週次。','Sign in with an admin account to save and view saved weeks.'):errorMessage(savedState)}));return box;}
    if(!saved.length){box.appendChild(h('p',{class:'note',text:L('還沒有存過任何一週。按「儲存本週報表」後，下次上傳就能看到各週趨勢。','No weeks saved yet. Save this week to build the weekly trend.')}));return box;}
    saved.forEach(function(s){
      var row=h('div',{class:'snap'+(s.id===draft.snapshotId?' on':'')});
      row.appendChild(h('button',{class:'load',type:'button','aria-label':L('載入','Load')+' '+s.title+' '+s.weekKey,onclick:function(){loadSnapshot(s);}},h('b',{text:s.title}),h('small',{text:s.weekKey+'・'+RP.md(s.weekStart)+'–'+RP.md(s.weekEnd)+'・'+L((typeof s.unitCount==='number'?s.unitCount:(Array.isArray(s.rows)?s.rows.length:0))+' 個單位',(typeof s.unitCount==='number'?s.unitCount:(Array.isArray(s.rows)?s.rows.length:0))+' units')+(s.scopeKey==='unset'?'・'+L('未設定單位','No unit set'):s.scopeLabel?'・'+s.scopeLabel:'')})));
      row.appendChild(btn('danger sm',L('刪除','Delete'),function(){removeSnapshot(s);},{'aria-label':L('刪除','Delete')+' '+s.title+' '+s.weekKey,'data-import-snapshot-delete':''}));
      box.appendChild(row);
    });
    return box;
  }
  function loadSnapshot(s){
    if(!s.rows){toast(errorMessage('not_found'));return;}
    draft={title:s.title,weekStart:s.weekStart,sourceKind:s.sourceKind||'manual',hierarchy:(s.hierarchy||[]).slice(),metrics:(s.metrics||[]).map(function(m){return {key:m.key,subs:(m.subs||[]).slice()};}),rows:s.rows.map(function(r){return {path:r.path.slice(),values:Object.assign({},r.values)};}),snapshotId:s.id};
    D=null;showDashboard();toast(L('已載入 ','Loaded ')+s.weekKey);
  }
  function confirmDialog(text,okLabel){
    return new Promise(function(resolve){
      var d=el('dialog',{class:'rp-share'});d.appendChild(el('h2',null,L('確認刪除','Confirm delete')));d.appendChild(el('p',{style:'margin:12px 0;overflow-wrap:anywhere'},text));
      var acts=el('div',{class:'rp-share-acts'});var done=function(v){d.close();d.remove();resolve(v);};
      add(acts,btn('',L('取消','Cancel'),function(){done(false);}),btn('danger',okLabel,function(){done(true);},{'data-import-confirm':''}));d.appendChild(acts);d.addEventListener('cancel',function(e){e.preventDefault();done(false);});document.body.appendChild(d);d.showModal();
    });
  }
  function removeSnapshot(s){
    confirmDialog(L('確定要刪除「'+s.title+'」（'+s.weekKey+'）這份已存報表嗎？刪除後無法復原。','Delete the saved report “'+s.title+'” ('+s.weekKey+')? This cannot be undone.'),L('刪除','Delete')).then(function(ok){
      if(!ok)return;
      api('/api/import/snapshots/'+encodeURIComponent(s.id),{method:'DELETE'}).then(function(r){
        if(!r.ok){toast(errorMessage(apiError(r)));return;}
        if(draft&&draft.snapshotId===s.id)draft.snapshotId=null;
        toast(L('已刪除','Deleted'));loadSaved();
      });
    });
  }
  function saveDraft(){
    var errs=core.validateDraft(draft);if(errs.length){toast(errs.map(errorMessage).join(' '));return;}
    var names=core.personLikeLabels(draft,window.CHLIFE_UNITS);
    if(names.length){toast(L('以下單位名稱看起來像個人姓名，請按「編輯數字」改成單位名稱後再儲存：','These unit names look like personal names. Use Edit numbers to rename them before saving: ')+names.slice(0,5).join('、'));return;}
    var bodyData={title:String(draft.title||'').trim().slice(0,60)||L('召會生活週報表','Church life weekly report'),weekStart:draft.weekStart,sourceKind:draft.sourceKind,hierarchy:draft.hierarchy,metrics:draft.metrics.map(function(m){return {key:m.key,subs:m.subs||[]};}),rows:draft.rows.map(function(r){var v={};Object.keys(r.values).forEach(function(k){if(typeof r.values[k]==='number')v[k]=r.values[k];});return {path:r.path,values:v};})};
    if(draft.snapshotId)bodyData.id=draft.snapshotId;
    api('/api/import/snapshots',{method:'POST',body:bodyData}).then(function(r){
      if(!r.ok){toast(errorMessage(apiError(r)));return;}
      draft.snapshotId=r.data.snapshot.id;toast(L('已儲存 ','Saved ')+r.data.snapshot.weekKey);loadSaved();
    });
  }

  /* ---------- 各單位 × 各項目互動明細表 ---------- */
  B.table=function(){
    var sc=scope(),maxDepth=M.rows.reduce(function(n,r){return Math.max(n,r.path.length);},0);
    var tools=h('div',{class:'dt-tools'});
    var search=h('input',{class:'in',type:'search',placeholder:L('搜尋單位','Search units'),'aria-label':L('搜尋單位','Search units'),value:D.q,'data-import-search':''});
    var level=h('select',{class:'in','aria-label':L('層級篩選','Filter by level'),'data-import-level':''});
    level.appendChild(h('option',{value:'0',text:L('全部層級','All levels')}));
    for(var d=sc.level+1;d<=maxDepth;d++)level.appendChild(h('option',{value:String(d),text:M.hierarchy[d-1]||L('第 '+d+' 層','Level '+d)}));
    level.value=String(D.level>sc.level?D.level:0);
    tools.appendChild(h('div',{class:'row2'},search,level));
    var colChips=h('div',{class:'chips',role:'group','aria-label':L('顯示項目','Columns')});
    M.metrics.forEach(function(x){var c=h('button',{class:'chip sm',type:'button','aria-pressed':String(!D.hidden[x.key]),text:RP.name(x.key),onclick:function(){var visible=M.metrics.filter(function(y){return !D.hidden[y.key];}).length;if(!D.hidden[x.key]&&visible<=1){toast(L('至少要顯示一個項目','Keep at least one column'));return;}D.hidden[x.key]=!D.hidden[x.key];c.setAttribute('aria-pressed',String(!D.hidden[x.key]));draw();}});colChips.appendChild(c);});
    tools.appendChild(colChips);
    var tw=h('div',{class:'tw'});
    function value(id,key){return RP.sum(M,D.wi,idsOf(id),key);}
    function sorted(ids){
      var k=D.sort.key,dir=D.sort.dir==='desc'?-1:1;
      return ids.slice().sort(function(a,b){
        if(!k)return dir*String(labelOf(a)).localeCompare(String(labelOf(b)),'zh-Hant',{numeric:true});
        var x=value(a,k),y=value(b,k);if(x===null&&y===null)return 0;if(x===null)return 1;if(y===null)return -1;return dir*(x-y);
      });
    }
    function draw(){
      var cols=M.metrics.filter(function(x){return !D.hidden[x.key];}),tb=h('tbody');
      var line=function(id,label,cls,depth,toggle){
        var first=h('th',{scope:'row',title:label});
        if(toggle){first.appendChild(h('button',{class:'tg',type:'button','aria-expanded':String(!!D.open[id]),'aria-label':(D.open[id]?L('收合','Collapse'):L('展開','Expand'))+' '+label,onclick:function(){D.open[id]=!D.open[id];draw();}},h('span',{class:'cv','aria-hidden':'true',text:'▸'}),h('span',{class:'nm',text:label})));}
        else first.appendChild(h('span',{text:label}));
        var tr=h('tr',{class:(cls||'')+' l'+Math.min(4,depth)},first);
        cols.forEach(function(x){var s=RP.stat(M,D.wi,id===null?sc.rowIds:idsOf(id),x.key),dd=s.delta;tr.appendChild(h('td',{},h('b',{text:RP.num(s.cur)}),dd===null?null:h('small',{class:dd>0?'up':dd<0?'down':'flat',text:'('+RP.signed(Math.round(dd*10)/10)+')'})));});
        tb.appendChild(tr);
      };
      var q=search.value.trim().toLocaleLowerCase(),lv=Number(level.value)||0;
      if(q||lv){
        var all=Object.keys(M.scopes).filter(function(id){var s=M.scopes[id];return id&&(sc.id===''||id.indexOf(sc.id+'/')===0)&&s.level>sc.level&&(!lv||s.level===lv)&&(!q||s.label.toLocaleLowerCase().indexOf(q)>=0);});
        if(!all.length)tb.appendChild(h('tr',{},h('td',{colspan:String(cols.length+1),style:'text-align:left',text:L('找不到符合的單位','No matching units')})));
        sorted(all).forEach(function(id){line(id,id.split('/').slice(sc.level).join(' / '),M.scopes[id].leaf?'leaf':'',1,false);});
      }else{
        var walk=function(ids,depth){sorted(ids).forEach(function(id){var s=M.scopes[id],kids=s?s.kids:[];line(id,labelOf(id),kids.length?'':'leaf',depth,kids.length>0);if(kids.length&&D.open[id]){walk(kids,depth+1);line(id,labelOf(id)+' '+t('subtotal'),'st',depth+1,false);}});};
        walk(sc.kids.length?sc.kids:sc.rowIds,1);
      }
      if(sc.rowIds.length>1)line(null,scopeLabel(sc)+' '+t('total'),'tt',1,false);
      var hr=h('tr');
      var sortTh=function(key,label){
        var on=D.sort.key===key,th=h('th',{scope:'col','aria-sort':on?(D.sort.dir==='asc'?'ascending':'descending'):'none'});
        th.appendChild(h('button',{class:'sort',type:'button','aria-label':L('依「'+label+'」排序','Sort by '+label),onclick:function(){if(D.sort.key===key)D.sort.dir=D.sort.dir==='asc'?'desc':'asc';else{D.sort.key=key;D.sort.dir=key?'desc':'asc';}draw();}},h('span',{text:label}),h('span',{class:'arrow','aria-hidden':'true',text:on?(D.sort.dir==='asc'?'▲':'▼'):'↕'})));
        hr.appendChild(th);
      };
      sortTh('',M.hierarchy[sc.level]||L('單位','Unit'));cols.forEach(function(x){sortTh(x.key,RP.name(x.key));});
      tw.replaceChildren(h('table',{class:'dt'},h('thead',{},hr),tb));
    }
    search.addEventListener('input',function(){D.q=search.value;draw();});
    level.addEventListener('change',function(){D.level=Number(level.value)||0;draw();});
    draw();
    return h('section',{class:'tile span2','aria-label':L('各單位 × 各項目明細','Units × items')},h('div',{class:'tile-h'},h('h2',{text:L('各單位 × 各項目明細','Units × items')}),h('span',{class:'tag',text:RP.range(M.weeks[D.wi])})),tools,tw,
      h('p',{class:'note',text:L('點欄標題排序；點有箭頭的單位展開下一層。括號內是和上週的差距；深色列是小計與合計。','Tap a column header to sort and a unit with an arrow to expand it. Brackets show the change from last week; shaded rows are subtotals and the total.')}));
  };

  /* ---------- 操作 ---------- */
  B.actions=function(){
    var g=h('div',{class:'acts'});
    add(g,btn('amber',L('做成分享圖（PNG）','Share image (PNG)'),sharePng,{'data-import-share':''}),
      btn('primary',L('下載 Excel','Download Excel'),downloadExcel,{'data-import-download':''}),
      btn('indigo',L('儲存本週報表','Save this week'),saveDraft,{'data-import-save':''}),
      btn('export-action',L('複製文字報表','Copy text report'),function(){var txt=RP.textReport(M,D.wi,D.sid);navigator.clipboard.writeText(txt).then(function(){toast(L('文字報表已複製','Text report copied'));}).catch(function(){toast(L('無法複製，請檢查瀏覽器權限','Unable to copy; check browser permissions'));});},{'data-import-copy':''}),
      btn('import-action wide',L('上傳新檔案','Upload a new file'),function(){showUpload();window.scrollTo(0,0);},{'data-import-new':''}));
    return h('section',{class:'span2','aria-label':L('操作','Actions')},g);
  };
  function downloadExcel(){
    loadXlsx().then(function(X){
      var sc=scope(),keys=core.valueKeys(M.metrics),depth=M.rows.reduce(function(n,r){return Math.max(n,r.path.length);},0),w=M.weeks[D.wi],s=core.safeCell;
      var head=[];for(var i=0;i<depth;i++)head.push(M.hierarchy[i]||L('層級 '+(i+1),'Level '+(i+1)));
      var rows=[head.concat(keys.map(keyLabel)).map(s)];
      sc.rowIds.forEach(function(id){var p=id.split('/');var line=[];for(var i=0;i<depth;i++)line.push(s(p[i]||''));keys.forEach(function(k){var v=w.values[id]&&w.values[id][k];line.push(typeof v==='number'?v:'');});rows.push(line);});
      var total=[];for(var j=0;j<depth;j++)total.push(j?'':s(scopeLabel(sc)+' '+t('total')));keys.forEach(function(k){var v=RP.sum(M,D.wi,sc.rowIds,k);total.push(v===null?'':v);});rows.push(total);
      var weeks=[[L('週次','Week'),L('起','Start'),L('迄','End')].concat(M.metrics.map(function(x){return s(RP.name(x.key));}))];
      M.weeks.forEach(function(wk,wi){weeks.push([s((core.weekInfo(wk.start)||{}).key||''),wk.start,wk.end].concat(M.metrics.map(function(x){var v=RP.sum(M,wi,sc.rowIds,x.key);return v===null?'':v;})));});
      var book=X.utils.book_new();X.utils.book_append_sheet(book,X.utils.aoa_to_sheet(rows),L('各單位','Units'));X.utils.book_append_sheet(book,X.utils.aoa_to_sheet(weeks),L('各週合計','Weekly totals'));
      X.writeFile(book,'dashboard-'+((core.weekInfo(w.start)||{}).key||'report')+'.xlsx');
    }).catch(function(){toast(L('下載失敗','Download failed'));});
  }

  /* ---------- 分享圖：瀏覽器 Canvas 繪製 Soft UI 週報卡（1080×1350 PNG） ---------- */
  function sharePng(){
    var W=1080,H=1350,c=document.createElement('canvas');c.width=W;c.height=H;var x=c.getContext('2d');if(!x){toast(L('這個瀏覽器無法產生圖片','This browser cannot create images'));return;}
    var FONT='-apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif';
    var C={bg:'#e9ecf2',tile:'#eef1f6',well:'#e3e7ee',ink:'#1b2233',sub:'#48526a',blue:'#3b5bfe',blueD:'#2743d6',track:'#dbe1ec',good:'#0b7a3b',goodBg:'#dff3e6',bad:'#c22f28',badBg:'#fbe4e2',warn:'#8a5200',warnBg:'#fdefd3'};
    function font(size,weight){x.font=(weight||700)+' '+size+'px '+FONT;}
    function rr(px,py,w,hh,r){x.beginPath();x.moveTo(px+r,py);x.arcTo(px+w,py,px+w,py+hh,r);x.arcTo(px+w,py+hh,px,py+hh,r);x.arcTo(px,py+hh,px,py,r);x.arcTo(px,py,px+w,py,r);x.closePath();}
    function card(px,py,w,hh,r){x.save();x.fillStyle=C.tile;x.shadowColor='rgba(140,152,178,.5)';x.shadowBlur=36;x.shadowOffsetX=14;x.shadowOffsetY=14;rr(px,py,w,hh,r);x.fill();x.shadowColor='rgba(255,255,255,.95)';x.shadowOffsetX=-12;x.shadowOffsetY=-12;rr(px,py,w,hh,r);x.fill();x.restore();}
    function fit(str,max){str=String(str);if(x.measureText(str).width<=max)return str;while(str.length>1&&x.measureText(str+'…').width>max)str=str.slice(0,-1);return str+'…';}
    function text(str,px,py,size,weight,color,align,max){font(size,weight);x.fillStyle=color;x.textAlign=align||'left';x.textBaseline='alphabetic';x.fillText(max?fit(str,max):String(str),px,py);}
    var sc=scope(),ids=sc.rowIds,key=D.metric||M.main,s=RP.stat(M,D.wi,ids,key),w=M.weeks[D.wi],info=core.weekInfo(w.start)||{};
    x.fillStyle=C.bg;x.fillRect(0,0,W,H);
    text(L('主恢復的烏陵土明・召會生活週報表','Urim & Thummim · Church life weekly report'),72,104,30,800,C.blueD,'left',936);
    text(M.unit.name,72,172,56,800,C.ink,'left',936);
    text(RP.range(w)+'  ·  '+(info.key||'')+'  ·  '+scopeLabel(sc),72,226,30,700,C.sub,'left',936);
    // 核心指標
    card(56,268,968,300,44);
    var hi=heroInfo(key),hasRing=hi.frac!==null&&isFinite(hi.frac);
    var tx=hasRing?330:104;
    if(hasRing){var cx=190,cy=418,r=104;x.lineWidth=26;x.lineCap='round';x.strokeStyle=C.track;x.beginPath();x.arc(cx,cy,r,0,Math.PI*2);x.stroke();var f=Math.max(0,Math.min(1,hi.frac));if(f>0){x.strokeStyle=C.blue;x.beginPath();x.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+f*Math.PI*2);x.stroke();}text(RP.pct(hi.frac),cx,cy+10,44,800,C.ink,'center');text(hi.target?t('target'):t('ofBase'),cx,cy+48,24,700,C.sub,'center');}
    text(RP.name(key),tx,340,34,800,C.sub,'left',1000-tx-40);
    text(RP.num(s.cur),tx,470,140,800,C.ink,'left',560);
    font(140,800);var bw=x.measureText(RP.num(s.cur)).width;text(t('people'),tx+bw+12,470,36,700,C.sub);
    if(s.delta!==null){var dt=(s.delta>0?'▲ ':s.delta<0?'▼ ':'— ')+RP.num(Math.abs(s.delta))+'  '+t('vsLast');font(28,800);var dw=x.measureText(dt).width+36;x.fillStyle=s.delta>0?C.goodBg:s.delta<0?C.badBg:C.well;rr(tx,500,dw,46,23);x.fill();text(dt,tx+18,533,28,800,s.delta>0?C.good:s.delta<0?C.bad:C.sub);}
    // 其他指標
    var others=M.metrics.filter(function(m){return m.key!==key;}).slice(0,6),kw=(968-2*24)/3;
    others.forEach(function(m,i){var px=56+(i%3)*(kw+24),py=600+Math.floor(i/3)*132,st=RP.stat(M,D.wi,ids,m.key);card(px,py,kw,108,28);text(RP.name(m.key),px+24,py+40,24,800,C.sub,'left',kw-48);text(RP.num(st.cur),px+24,py+90,46,800,C.ink,'left',kw-150);if(st.delta!==null)text((st.delta>0?'▲':st.delta<0?'▼':'—')+RP.num(Math.abs(st.delta)),px+kw-24,py+88,24,800,st.delta>0?C.good:st.delta<0?C.bad:C.sub,'right');});
    var by=others.length>3?880:others.length?748:600;
    // 前幾名單位
    var list=compareIds().map(function(id){return {label:labelOf(id),v:RP.sum(M,D.wi,idsOf(id),key)};}).filter(function(r){return r.v!==null;}).sort(function(a,b){return b.v-a.v;});
    var top=list.slice(0,list.length>1?Math.min(5,Math.floor((1150-by-90)/48)):0),bh=top.length?90+top.length*48:0;
    if(top.length){card(56,by,968,bh,36);text(L('各單位・','By unit · ')+RP.name(key),96,by+58,28,800,C.ink,'left',880);var max=Math.max.apply(null,top.map(function(r){return r.v;}).concat([1]));top.forEach(function(r,i){var py=by+92+i*48;text(r.label,96,py+22,26,700,C.ink,'left',200);x.fillStyle=C.well;rr(320,py,560,22,11);x.fill();x.fillStyle=C.blue;rr(320,py,Math.max(22,560*r.v/max),22,11);x.fill();text(RP.num(r.v),984,py+22,28,800,C.ink,'right');});}
    // 重點摘要
    var iy=by+bh+(bh?28:0),ins=RP.insights(M,D.wi,D.sid),items=ins.good.map(function(v){return ['good',v];}).concat(ins.watch.map(function(v){return ['watch',v];}));
    var room=Math.max(0,Math.floor((1260-iy-70)/46));items=items.slice(0,Math.min(4,room));
    if(items.length){card(56,iy,968,70+items.length*46,32);text(t('focus'),96,iy+50,26,800,C.ink);items.forEach(function(it,i){var py=iy+92+i*46;x.fillStyle=it[0]==='good'?C.good:C.warn;x.beginPath();x.arc(108,py-9,10,0,Math.PI*2);x.fill();text(it[1],132,py,25,700,C.ink,'left',860);});}
    text('chlife-stat.pages.dev',W/2,1310,24,700,C.sub,'center');
    c.toBlob(function(blob){
      if(!blob){toast(L('圖片產生失敗，請再試一次','Could not create the image. Please try again.'));return;}
      var url=URL.createObjectURL(blob),d=el('dialog',{class:'rp-share','aria-label':L('分享圖預覽','Share image preview')});
      d.appendChild(el('h2',null,L('分享圖預覽','Share image preview')));
      var img=el('img',{src:url,alt:M.unit.name+' '+RP.range(w)});d.appendChild(img);
      d.appendChild(el('p',{class:'tiny'},L('手機可長按圖片儲存或轉傳。','On a phone, press and hold the image to save or forward it.')));
      var acts=el('div',{class:'rp-share-acts'});var dl=el('a',{class:'btn amber',href:url,download:'report-'+(info.key||'week')+'.png','data-import-png':''},L('下載 PNG','Download PNG'));
      var close=function(){d.close();d.remove();URL.revokeObjectURL(url);};
      add(acts,dl,btn('',L('關閉','Close'),close));d.appendChild(acts);d.addEventListener('cancel',function(e){e.preventDefault();close();});
      document.body.appendChild(d);d.showModal();
    },'image/png');
  }
};
})();
