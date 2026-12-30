import { requireAdmin, jsonResponse } from '../_lib/auth.js';
import { checkCsrf } from '../_lib/request.js';

const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_JSON = Math.ceil(MAX_IMAGE / 3) * 4 + 2048;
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
  if(!env.AI || typeof env.AI.run!=='function') return jsonResponse({error:'ai_unavailable',message:'Workers AI 尚未設定 / Workers AI is not configured'},503);
  // Only account ID and a request counter are stored; no image or recognition text.
  const bucket=Math.floor(Date.now()/60000);
  try {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS import_rate_limits (user_id TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(user_id,bucket))').run();
    const rate=await env.DB.prepare('INSERT INTO import_rate_limits (user_id,bucket,count) VALUES (?,?,1) ON CONFLICT(user_id,bucket) DO UPDATE SET count=count+1 WHERE count<6 RETURNING count').bind(guard.auth.user.id,bucket).first();
    if(!rate) return jsonResponse({error:'rate_limited'},429);
    await env.DB.prepare('DELETE FROM import_rate_limits WHERE bucket < ?').bind(bucket-2).run();
  } catch { return jsonResponse({error:'rate_limit_unavailable'},503); }
  try {
    const result=await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct',{
      messages:[{role:'user',content:'Transcribe this attendance table exactly as tab-separated rows, preserving the header, names and attendance marks. Output only the table. Do not infer missing entries.'}],image:`data:${mime};base64,${encoded}`,max_tokens:2048,temperature:0
    });
    const raw=typeof result?.response==='string'?result.response:'';
    const text=raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g,'').slice(0,50000);
    return jsonResponse({lines:text.split(/\r?\n/).slice(0,2000).map(s=>s.slice(0,2000))});
  } catch { return jsonResponse({error:'recognition_failed',message:'辨識失敗，請稍後再試 / Recognition failed; please try again'},502); }
}
export async function onRequest(context){return context.request.method==='POST'?onRequestPost(context):jsonResponse({error:'method_not_allowed'},405,{Allow:'POST'});}
