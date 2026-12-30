import { requireAdmin, jsonResponse } from '../_lib/auth.js';
import { checkCsrf } from '../_lib/request.js';
import { HALL_XIAOS } from '../_lib/units.js';

const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_JSON = Math.ceil(MAX_IMAGE / 3) * 4 + 2048;
// 模型只回傳各單位的統計數字；逐人點名表要先依單位彙總，不得回傳任何個人姓名。
export const PROMPT='This image is a church attendance or statistics table. Return ONLY one JSON object, no markdown, in this exact shape: {"title":string,"weekHint":string,"metrics":string[],"rows":[{"unit":string,"parentUnit":string,"level":string,"values":{"<metric>":number}}]}. '
  +'"metrics" lists every statistics column header exactly as printed, character by character (for example 主日, 禱告, 小排, 晨興, 福音出訪, 生命讀經, 兒童排, 受浸, age groups such as 大學 or 青職, and base/goal columns such as 主日基數 or 主日目標). Do not replace a header with a similar word. NEVER include unit-label columns (such as 會所, 大區, 小區, 小排, 單位, 群組) in "metrics"—only numeric statistic columns belong in "metrics", and each number in "values" must match its own column header without shifting left or right. '
  +'Each row is one unit (會所, 小區, 小排 or group). "unit" is the unit name, "parentUnit" is the unit it belongs to if printed (otherwise ""), "level" is the column header of the unit (otherwise ""). "values" maps each metric to the number printed in that row; omit empty cells. Skip total rows (合計, 總計, 小計). '
  +'If the table lists individual people with attendance marks, do NOT output any person name: count the people marked present for each metric and output one row per unit with those counts. "title" is the table title and "weekHint" is any date or week printed on the table (otherwise ""). Do not infer missing numbers.';
const AGE_GROUPS=new Set(['學齡前','國小','國中','高中','大學','大專','青職','青壯','中壯','年長','兒童','青少年','新人']);
const UNIT_SUFFIX=/(召會|會所|大區|小區|區|排|組|隊|班|群|部|團|所|處|站|堂|中心|全區|合計)$/;
const KNOWN_UNITS=new Set([...HALL_XIAOS.keys(),...[...HALL_XIAOS.values()].flat()]);
function cleanCell(value,max){
  if(typeof value!=='string'&&typeof value!=='number') return '';
  const s=String(value).normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim();
  return s.length>max?s.slice(0,max):s;
}
function personLike(s){return /^[\u4e00-\u9fff]{2,4}$/.test(s)&&!(KNOWN_UNITS.has(s)||AGE_GROUPS.has(s)||UNIT_SUFFIX.test(s));}
/** 把模型輸出整理成統計表；只保留單位名稱與非負數字，疑似個人姓名的列一律丟棄 */
export function statisticsTable(text){
  const raw=String(text||'').replace(/^\s*```[a-z]*\s*\n?/i,'').replace(/\n?\s*```\s*$/,'');
  let data=null;const a=raw.indexOf('{'),b=raw.lastIndexOf('}');
  if(a>=0&&b>a){try{data=JSON.parse(raw.slice(a,b+1));}catch{data=null;}}
  const out={title:'',weekHint:'',metrics:[],rows:[],dropped:0};
  if(!data||typeof data!=='object'||!Array.isArray(data.rows)) return out;
  out.title=cleanCell(data.title,60);
  out.weekHint=cleanCell(data.weekHint,40);
  const metrics=[];
  for(const m of Array.isArray(data.metrics)?data.metrics:[]){const k=cleanCell(m,20).replace(/\//g,'-');if(k&&!metrics.includes(k)&&metrics.length<60) metrics.push(k);}
  for(const r of data.rows.slice(0,500)){
    if(!r||typeof r!=='object') continue;
    const unit=cleanCell(r.unit,30).replace(/\//g,'-'),parentUnit=cleanCell(r.parentUnit,30).replace(/\//g,'-'),level=cleanCell(r.level,10);
    if(!unit||/(合計|總計|小計|total)/i.test(unit)) continue;
    if(personLike(unit)||(parentUnit&&personLike(parentUnit))){out.dropped++;continue;}
    const values={};
    if(r.values&&typeof r.values==='object'&&!Array.isArray(r.values)){
      for(const [key,val] of Object.entries(r.values)){
        const k=cleanCell(key,20).replace(/\//g,'-');const n=typeof val==='number'?val:(typeof val==='string'&&/^\d{1,7}(\.\d+)?$/.test(val.trim())?Number(val):NaN);
        if(!k||!Number.isFinite(n)||n<0||n>1e6) continue;
        if(!metrics.includes(k)){if(metrics.length>=60) continue;metrics.push(k);}
        values[k]=n;
      }
    }
    if(Object.keys(values).length) out.rows.push({unit,parentUnit,level,values});
  }
  out.metrics=metrics.filter((m)=>out.rows.some((r)=>Object.prototype.hasOwnProperty.call(r.values,m)));
  return out;
}
export function imageType(b) {
  if (b.length >= 3 && b[0]===0xff && b[1]===0xd8 && b[2]===0xff) return 'image/jpeg';
  if (b.length >= 8 && [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)) return 'image/png';
  if (b.length >= 12 && String.fromCharCode(...b.subarray(0,4))==='RIFF' && String.fromCharCode(...b.subarray(8,12))==='WEBP') return 'image/webp';
  return null;
}
export async function onRequestPost({request,env}) {
  const guard=await requireAdmin(request,env);
  if (!guard.ok) return guard.response;
  const csrf=checkCsrf(request); if(csrf) return csrf;
  if(Number(request.headers.get('Content-Length')||0)>MAX_JSON) return jsonResponse({error:'payload_too_large'},413);
  let data, chunks=[], total=0; const reader=request.body?.getReader();
  if(!reader) return jsonResponse({error:'invalid_body'},400);
  try { for (;;) { const part=await reader.read(); if(part.done) break; total+=part.value.length; if(total>MAX_JSON){await reader.cancel(); return jsonResponse({error:'payload_too_large'},413);} chunks.push(part.value); }
    const joined=new Uint8Array(total); let offset=0; for(const chunk of chunks){joined.set(chunk,offset);offset+=chunk.length;} data=JSON.parse(new TextDecoder().decode(joined));
  } catch { return jsonResponse({error:'invalid_json'},400); }
  const encoded=data?.image;
  if(typeof encoded==='string' && encoded.length>Math.ceil(MAX_IMAGE/3)*4) return jsonResponse({error:'payload_too_large'},413);
  if(typeof encoded!=='string' || !encoded || encoded.length%4!==0 || /[^A-Za-z0-9+/=]/.test(encoded) || /=/.test(encoded.slice(0,-2)) || !/^[A-Za-z0-9+/]{0,2}={0,2}$/.test(encoded.slice(-2))) return jsonResponse({error:'invalid_image'},400);
  let bytes;
  try { const raw=atob(encoded); if(raw.length>MAX_IMAGE) return jsonResponse({error:'payload_too_large'},413); bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)); } catch { return jsonResponse({error:'invalid_image'},400); }
  const mime=imageType(bytes); if(!mime) return jsonResponse({error:'unsupported_image_type'},415);
  if(!env.AI || typeof env.AI.run!=='function') return jsonResponse({error:'ai_unavailable'},503);
  // Only account ID and a request counter are stored; no image or recognition text.
  const bucket=Math.floor(Date.now()/60000);
  try {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS import_rate_limits (user_id TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(user_id,bucket))').run();
    const rate=await env.DB.prepare('INSERT INTO import_rate_limits (user_id,bucket,count) VALUES (?,?,1) ON CONFLICT(user_id,bucket) DO UPDATE SET count=count+1 WHERE count<6 RETURNING count').bind(guard.auth.user.id,bucket).first();
    if(!rate) return jsonResponse({error:'rate_limited'},429);
    await env.DB.prepare('DELETE FROM import_rate_limits WHERE bucket < ?').bind(bucket-2).run();
  } catch { return jsonResponse({error:'rate_limit_unavailable'},503); }
  try {
    let text='';
    try {
      const result=await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct',{
        messages:[{role:'user',content:PROMPT}],image:`data:${mime};base64,${encoded}`,max_tokens:2048,temperature:0
      });
      text=typeof result?.response==='string'?result.response:'';
    } catch (e) {
      // 帳戶尚未接受 Meta 模型授權（錯誤 5016）時，改用免授權的 Workers AI 視覺模型
      if (!/5016|submit the prompt 'agree'|must submit/i.test(String(e?.message||''))) throw e;
      let alt=await env.AI.run('@cf/mistralai/mistral-small-3.1-24b-instruct',{
        messages:[{role:'user',content:[{type:'text',text:PROMPT},{type:'image_url',image_url:{url:`data:${mime};base64,${encoded}`}}]}],max_tokens:2048,temperature:0
      });
      if (alt && typeof alt.getReader === 'function') alt = await new Response(alt).text();
      if (typeof alt === 'string') { try { alt = JSON.parse(alt); } catch { alt = null; } }
      const content = alt?.choices?.[0]?.message?.content;
      text = typeof alt?.response === 'string' ? alt.response : (typeof content === 'string' ? content : '');
    }
    const table=statisticsTable(text);
    if(!table.rows.length) return jsonResponse({error:'no_table'},422);
    return jsonResponse({table});
  } catch (e) { const detail=String(e?.message||''); if (/quota|allocation|neurons/i.test(detail)) return jsonResponse({error:'quota_exceeded'},429); if (/rate.?limit|too many requests/i.test(detail)) return jsonResponse({error:'rate_limited'},429); return jsonResponse({error:'recognition_failed'},502); }
}
export async function onRequest(context){return context.request.method==='POST'?onRequestPost(context):jsonResponse({error:'method_not_allowed'},405,{Allow:'POST'});}
