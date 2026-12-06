import {managementTrial} from './gerencia-teste-20261204.candidate.mjs';
import base from './worker-atendimento-gerencia-teste-20261204.candidate.mjs';
import {createFirebase} from './firebase-auth-persist-v3.candidate.mjs';
import {createSessions} from './firebase-sessions-persist-v3.candidate.mjs';
import {createInitialGate} from './firebase-initial-gate-r72.mjs';
import {criarCadastro} from './cadastro-access.mjs';
import cfg from './firebase-config-lab.json';
import {renderSourcePage} from './fontes-reais-view.mjs';
import {createReceiver} from './receiver-dois-leitores-v1.mjs';
const out=(status,x)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const hex=/^[a-f0-9]{64}$/;
async function owner(req,env){
 const identity=await createFirebase({apiKey:cfg.apiKey,sessions:createSessions(env.ACCESS_DB)}).identity(req);
 if(!await createInitialGate(env.ACCESS_DB).admits(identity))return false;
 const a=await criarCadastro({db:env.ACCESS_DB,ctx:{access:{getIdentity:async()=>identity}}}).identity(req);
 return (a?.account?.username==='cesar'&&a.account.sector==='gerencia'&&a.account.kind==='individual'&&a.account.status==='active') || (req.method==='GET' && managementTrial(a?.account));
}
export function createBridgeWorker({original=base,authorize=owner}={}){
 return {async fetch(req,env,ctx){
  const u=new URL(req.url),p=u.pathname;
  if(p!=='/api/reader-bridge/ingest'&&p!=='/api/fontes-reais'&&p!=='/fontes-reais'){
   const response=await original.fetch(req,env,ctx);
   if(req.method==='GET'&&(p==='/'||p==='/index.html')&&response.status===200&&response.headers.get('Content-Type')?.includes('text/html')){
    const html=await response.clone().text(),marker='<a href="/eventos" style=';
    if(html.includes('class="demo-session-exit"')&&html.includes(marker)&&!html.includes('href="/fontes-reais"')){
     const headers=new Headers(response.headers);headers.delete('Content-Length');headers.delete('ETag');
     return new Response(html.replace(marker,'<a href="/fontes-reais" style="color:#d9e8d9;padding:8px 14px;font:600 13px system-ui">Fontes reais</a>'+marker),{status:response.status,headers});
    }
   }
   return response;
  }
  if(p==='/api/fontes-reais'||p==='/fontes-reais'){
   if(req.method!=='GET')return out(405,{error:'METHOD'});
   const site=req.headers.get('Sec-Fetch-Site'),origin=req.headers.get('Origin'),ref=req.headers.get('Referer');
   if(site==='cross-site'||site==='same-site'||(origin&&origin!==u.origin))return out(403,{error:'ORIGIN'});
   if(ref){try{if(new URL(ref).origin!==u.origin)return out(403,{error:'ORIGIN'})}catch{return out(403,{error:'ORIGIN'})}}
   try{if(!await authorize(req,env))return out(401,{error:'AUTH_REQUIRED'})}catch{return out(401,{error:'AUTH_REQUIRED'})}
   const response=await createReceiver({db:env.ACCESS_DB}).readAuthorized(true);
   if(p==='/fontes-reais')return renderSourcePage(response.status===200?await response.json():null);
   return response;
  }
  if(req.method!=='POST')return out(405,{error:'METHOD'});
  if(!hex.test(env.READER_BRIDGE_PUBLIC_KEY??''))return out(503,{error:'NOT_CONFIGURED'});
  try{const key=await crypto.subtle.importKey('raw',Uint8Array.from(env.READER_BRIDGE_PUBLIC_KEY.match(/../g),v=>parseInt(v,16)),{name:'Ed25519'},false,['verify']);
   return createReceiver({db:env.ACCESS_DB,key}).ingest(req);
  }catch{return out(503,{error:'UNAVAILABLE'})}
 }};
}
export default createBridgeWorker();
