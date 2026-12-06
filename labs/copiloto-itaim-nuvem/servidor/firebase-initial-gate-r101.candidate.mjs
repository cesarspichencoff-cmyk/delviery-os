// Initial release: only the existing owner is admitted. Never expose operational data.
const authPosts=new Set(['/__login','/cadastro','/confirmar','/recuperar-senha']);
const H={'Cache-Control':'private, no-store','Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const page=(status,body)=>new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TATÁ OS</title><style>body{font:16px system-ui;background:#0a0c0b;color:#f1ebdd;max-width:440px;margin:50px auto;padding:24px}a,small{color:#20f02a}</style><small>TATÁ OS · ITAIM</small><h2>'+body+'</h2><p><a href="/">Voltar ao acesso</a></p></html>',{status,headers:H});
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
async function owner(db){const a=await db.prepare("SELECT email FROM accounts WHERE username='cesar' AND status='active' AND sector='gerencia' AND kind='individual'").first();return typeof a?.email==='string'&&a.email.length<=254?a.email.toLowerCase():null}
async function allowedEmail(db,e){if(typeof e!=='string'||e.length>254)return false;const email=e.toLowerCase();if(email===await owner(db))return true;if(email!=='atendimento@tatasushi.com.br')return false;const row=await db.prepare("SELECT 1 AS ok FROM accounts WHERE username='atendimento' AND email=? AND sector='delivery' AND kind='sector_station' AND status='active'").bind(email).first();return row?.ok===1}
export function createInitialGate(db,clock=()=>Date.now()){
 async function check(req){const p=new URL(req.url).pathname;if(req.method!=='POST'||!authPosts.has(p))return null;try{
 if(req.headers.get('Origin')!==new URL(req.url).origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('Content-Type')??''))return page(403,'Acesso não permitido');
 const ip=req.headers.get('CF-Connecting-IP');if(!ip||ip.length>64||!/^[0-9a-fA-F:.]+$/.test(ip))return page(503,'Acesso temporariamente indisponível');
 const bucket=Math.floor(clock()/300000),key=await hash(ip+'|'+bucket);
 const hit=await db.prepare("INSERT INTO firebase_attempts(bucket_key,bucket,hits) VALUES(?,?,1) ON CONFLICT(bucket_key) DO UPDATE SET hits=hits+1 WHERE hits<12 RETURNING hits").bind(key,bucket).first();
 if(!hit)return page(429,'Muitas tentativas. Aguarde alguns minutos.');
 const reader=req.clone().body?.getReader();if(!reader)return page(400,'Revise os dados');let n=0,s='',dec=new TextDecoder('utf8',{fatal:true});for(;;){const r=await reader.read();if(r.done)break;n+=r.value.length;if(n>4096){void reader.cancel();return page(400,'Revise os dados')}s+=dec.decode(r.value,{stream:true})}s+=dec.decode();const f=new URLSearchParams(s);if(new Set(f.keys()).size!==[...f.keys()].length)return page(400,'Revise os dados');const e=f.get('email');
 if(!await allowedEmail(db,e))return page(403,'Acesso ainda não liberado. Procure a gerência.');
 // Opportunistic bounded cleanup; this is not a source of authentication.
 if(hit.hits===1)await db.prepare("DELETE FROM firebase_attempts WHERE bucket_key IN (SELECT bucket_key FROM firebase_attempts WHERE bucket<? LIMIT 100)").bind(bucket-12).run();
 return null;
 }catch{return page(503,'Acesso temporariamente indisponível')}}
 async function admits(identity,{strict=false}={}){try{return !!identity&&await allowedEmail(db,identity.email)}catch(e){if(strict)throw e;return false}}
 return {check,admits};
}