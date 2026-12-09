import {routeForecast} from './forecast-app-r92b.candidate.mjs';
import {createActionStore} from './actions-app-r84-store.candidate.mjs';
import {createBroker,appActionRoute} from './actions-app-r84.candidate.mjs';
import {signedBridgeRoute} from './actions-app-r84-bridge.candidate.mjs';
import {historyReceiver} from './history-receiver-r76.candidate.mjs';
import {historyStore} from './history-store-r76.candidate.mjs';
import {closedHistoryPage} from './history-closed-r76-view.candidate.mjs';
import {managementTrial} from './gerencia-teste-20261204.candidate.mjs';
import {refinedHistoryPage} from './historico-r76-nav-view.mjs';
import {historyPage} from './previsao-r27-view.candidate.mjs';
import {referenceForToday} from './antecipacao-r29-adapter.candidate.mjs';
import base from './worker-bridge-gerencia-teste-20261204.candidate.mjs';
import {createFirebase} from './firebase-auth-persist-r101.candidate.mjs';
import {createSessions} from './firebase-sessions-persist-v3.candidate.mjs';
import {createInitialGate} from './firebase-initial-gate-r101.candidate.mjs';
import {criarCadastro} from './cadastro-access-r101.candidate.mjs';
import cfg from './firebase-config-lab.json';
import {detailReceiver} from './receiver-lente-20261205.mjs';
import {registrarCadeia,lerCadeia,vigenteComCadeia} from './delivery-cadeia-20261206.mjs';
import {salaoV120,deliveryObserved} from './adaptadores-salao-atores-r9.mjs';
const out=(status,x)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
async function owner(req,env){
 const strict=req.method==='GET'&&['/','/index.html','/operacao-real','/operacao-real.html','/api/operacao-real'].includes(new URL(req.url).pathname);
 const identity=await createFirebase({apiKey:cfg.apiKey,sessions:createSessions(env.ACCESS_DB)}).identity(req,{strict});
 if(!await createInitialGate(env.ACCESS_DB).admits(identity,{strict}))return false;
 const a=await criarCadastro({db:env.ACCESS_DB,ctx:{access:{getIdentity:async()=>identity}}}).identity({strict});
 return (a?.account?.username==='cesar'&&a.account.sector==='gerencia'&&a.account.kind==='individual'&&a.account.status==='active') || (req.method==='GET' && managementTrial(a?.account));
}
export function createFinalCandidate({original=base,authorize=owner,readyService=null,bancadaService=null,bancadaActor=null}={}){
 return {async fetch(req,env,ctx){
  const u=new URL(req.url),p=u.pathname;
  if(p.startsWith('/api/actions/'))return await routeR84(req,env,authorize);
  if(p==='/api/previsao-diaria'||p==='/api/previsao-diaria/ingest'||p==='/api/previsao-diaria/guia/ingest')return await routeForecast({authorize})(req,env);
  if(p==='/historico'){if(req.method!=='GET')return out(405,{error:'METHOD'});const site=req.headers.get('Sec-Fetch-Site'),origin=req.headers.get('Origin');if(site==='cross-site'||site==='same-site'||(origin&&origin!==u.origin))return out(403,{error:'ORIGIN'});try{if(!await authorize(req,env))return out(401,{error:'AUTH_REQUIRED'});return u.searchParams.get("refino")==="fechamentos"?closedHistoryPage(u,historyStore(env.ACCESS_DB)):refinedHistoryPage(u,historyPage)}catch{return out(503,{error:'UNAVAILABLE'})}}
  if(p==='/salao-historico-r7-private.json'||p==='/salao-historico-r7-view.mjs'||p.startsWith('/previsao-sku-r18-')||p.startsWith('/previsao-chegadas-r5-')||p.startsWith('/previsao-r26-')||p.startsWith('/previsao-r27-')||p.startsWith('/antecipacao-r29-'))return out(404,{error:'NOT_FOUND'});
  if(req.method==='GET'&&(p==='/'||p==='/index.html')){
   try{if(await authorize(req,env))return new Response(null,{status:303,headers:{Location:'/operacao-real','Cache-Control':'private, no-store'}})}catch{return out(503,{error:'SESSION_CHECK_UNAVAILABLE'})}
   const r=await original.fetch(req,env,ctx);
   if(r.status===200&&r.headers.get('Content-Type')?.includes('text/html')){
    const text=await r.clone().text();
    // A transient identity disagreement must not silently switch to fixtures.
    if(text.includes('class="demo-session-exit"'))return out(503,{error:'SESSION_RECHECK_REQUIRED'});
    if(text.includes('Homologação privada · pedidos fictícios, sem ações operacionais.')){const h=new Headers(r.headers);h.delete('Content-Length');h.delete('ETag');return new Response(text.replace('Homologação privada · pedidos fictícios, sem ações operacionais.','Acesso privado · operação observada, somente leitura. Demonstração separada.'),{status:r.status,headers:h})}
   }return r;
  }
  if(p==='/demonstracao'){
   if(req.method!=='GET')return out(405,{error:'METHOD'});
   try{if(!await authorize(req,env))return out(401,{error:'AUTH_REQUIRED'})}catch{return out(401,{error:'AUTH_REQUIRED'})}
   const r=await original.fetch(new Request(new URL('/index.html',u.origin),req),env,ctx);
   if(r.status!==200)return r;
   const html=await r.text(),marker='<a href="/fontes-reais"';const h=new Headers(r.headers);h.delete('Content-Length');h.delete('ETag');
   return new Response(html.replace(marker,'<a href="/operacao-real" style="color:#d9e8d9;padding:8px 14px;font:600 13px system-ui">Voltar à operação real</a>'+marker),{status:200,headers:h});
  }
  if(p==='/operacao-real'||p==='/operacao-real.html'){
   if(req.method!=='GET')return out(405,{error:'METHOD'});
   const noAccess=()=>req.headers.get('Sec-Fetch-Mode')==='navigate'||req.headers.get('Accept')?.includes('text/html') ? new Response(null,{status:303,headers:{Location:'/','Cache-Control':'private, no-store'}}) : out(401,{error:'AUTH_REQUIRED'});
   try{if(!await authorize(req,env))return noAccess()}catch{return out(503,{error:'SESSION_CHECK_UNAVAILABLE'})}
   const a=await env.ASSETS.fetch(new Request(new URL('/operacao-real.html',u.origin)));
   return new Response(a.body,{status:a.status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}});
  }
  if(['/api/bancada/capacidade','/api/bancada/consulta','/api/bancada/visto'].includes(p)){
   try{if(!await authorize(req,env))return out(401,{error:'AUTH_REQUIRED'})}catch{return out(401,{error:'AUTH_REQUIRED'})}
   const origin=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');if(site==='cross-site'||site==='same-site'||(origin&&origin!==u.origin))return out(403,{error:'ORIGIN'});
   if(p.endsWith('/capacidade'))return req.method==='GET'?out(200,bancadaService?.capability()??{enabled:false,mode:'LAB_ONLY',physicalAuthority:false,externalActions:false}):out(405,{error:'METHOD'});
   if(req.method!=='POST')return out(405,{error:'METHOD'});if(origin!==u.origin||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return out(403,{error:'ORIGIN_OR_TYPE'});
   if(!bancadaService?.capability()?.enabled||typeof bancadaActor!=='function')return out(409,{state:'BLOCKED'});
   try{const actor=await bancadaActor(req,env);if(!actor)return out(403,{error:'ACTOR'});const body=await req.text();if(body.length>1024)return out(413,{error:'BODY'});const x=JSON.parse(body);return out(200,p.endsWith('/consulta')?await bancadaService.inspect(x):await bancadaService.record(x,actor))}catch{return out(400,{state:'INVALID'})}
  }
  if(p==='/api/pronto/capacidade'||p==='/api/pronto'||p==='/api/pronto/status'){
   try{if(!await authorize(req,env))return out(401,{error:'AUTH_REQUIRED'})}catch{return out(401,{error:'AUTH_REQUIRED'})}
   if(req.headers.get('Sec-Fetch-Site')==='cross-site'||req.headers.get('Sec-Fetch-Site')==='same-site'||(req.headers.get('Origin')&&req.headers.get('Origin')!==u.origin))return out(403,{error:'ORIGIN'});
   if(p.endsWith('/capacidade'))return req.method==='GET'?out(200,readyService?.capability()??{enabled:false,unit:'ITAIM',action:'READY_TO_PICKUP',reason:'AUTHORIZED_CONNECTOR_NOT_BOUND'}):out(405,{error:'METHOD'});
   if(req.method!=='POST')return out(405,{error:'METHOD'});if(req.headers.get('Origin')!==u.origin||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return out(403,{error:'ORIGIN_OR_TYPE'});
   if(!readyService?.capability()?.enabled)return out(409,{state:'BLOCKED',confirmed:false});
   try{const body=await req.text();if(body.length>512)return out(413,{error:'BODY'});return out(200,await readyService.execute(JSON.parse(body),{statusOnly:p.endsWith('/status')}))}catch{return out(400,{state:'INVALID',confirmed:false})}
  }
  if(p==='/api/reader-history/ingest'){if(req.method!=='POST')return out(405,{error:'METHOD'});const k=env.READER_BRIDGE_PUBLIC_KEY;if(!/^[a-f0-9]{64}$/.test(k??''))return out(503,{error:'NOT_CONFIGURED'});try{const key=await crypto.subtle.importKey('raw',Uint8Array.from(k.match(/../g),x=>parseInt(x,16)),{name:'Ed25519'},false,['verify']);return historyReceiver({db:env.ACCESS_DB,key}).ingest(req)}catch{return out(503,{error:'UNAVAILABLE'})}}
  if(p!=='/api/reader-detail/ingest'&&p!=='/api/operacao-real'){
   const r=await original.fetch(req,env,ctx);
   return r;
  }
  if(p==='/api/operacao-real'){
   if(req.method!=='GET')return out(405,{error:'METHOD'});
   if(u.searchParams.get('unit_id')&&u.searchParams.get('unit_id')!=='ITAIM')return out(403,{error:'UNIT'});
   const site=req.headers.get('Sec-Fetch-Site'),origin=req.headers.get('Origin'),ref=req.headers.get('Referer');
   if(site==='cross-site'||site==='same-site'||(origin&&origin!==u.origin))return out(403,{error:'ORIGIN'});
   if(ref){try{if(new URL(ref).origin!==u.origin)return out(403,{error:'ORIGIN'})}catch{return out(403,{error:'ORIGIN'})}}
   try{if(!await authorize(req,env))return out(401,{error:'AUTH_REQUIRED'})}catch{return out(503,{error:'SESSION_CHECK_UNAVAILABLE'})}
   const r=await detailReceiver({db:env.ACCESS_DB}).read(true);
   const v=r.status===200?await r.json():null,vc=vigenteComCadeia(v,v?await lerCadeia(env.ACCESS_DB):null,Date.now());const referenceAt=Date.now(),setorial=referenceForToday(referenceAt);
   return out(r.status===200?200:503,{schema:'deliveryos-real-viewmodels@1',unit:'ITAIM',demonstracao:false,somente_leitura:true,operational_authority:false,coverage_complete:false,observed_at:v?.captured_at??null,delivery_health:v?.delivery_health??null,forecast:v?.forecast??null,setorial,setorial_reference_at:setorial?referenceAt:null,operational_daily:v?.operational_daily??null,channel_counts:v?.channel_counts??null,gestor_daily:v?.gestor_daily??null,gestor_status:v?.gestor_status??null,action_status:v?.action_status??null,order_context:vc.blocos?vc.blocos.order_context:(v?.order_context??null),packaging_advice:vc.blocos?vc.blocos.packaging_advice:(v?.packaging_advice??null),box_references:v?.box_references??null,revision_observations:v?.revision_observations??null,commercial_consultation:v?.commercial_consultation??null,motoboys_tv:v?.motoboys_tv??null,production_tv:v?.production_tv??null,dispatch_overview:v?.dispatch_overview??null,atendimento:v?.atendimento??null,salao:salaoV120(v),delivery:vc.delivery});
  }
  if(req.method!=='POST')return out(405,{error:'METHOD'});
  const k=env.READER_BRIDGE_PUBLIC_KEY;if(!/^[a-f0-9]{64}$/.test(k??''))return out(503,{error:'NOT_CONFIGURED'});
  try{const key=await crypto.subtle.importKey('raw',Uint8Array.from(k.match(/../g),x=>parseInt(x,16)),{name:'Ed25519'},false,['verify']);const copia=req.clone(),res=await detailReceiver({db:env.ACCESS_DB,key}).ingest(req);if(res.status===200)await registrarCadeia(env.ACCESS_DB,copia);return res}catch{return out(503,{error:'UNAVAILABLE'})}
 }};
}
const candidate=createFinalCandidate();export default {async fetch(req,env,ctx){const f=createFirebase({apiKey:cfg.apiKey,sessions:createSessions(env.ACCESS_DB)});const renewal=await f.renew(req);if(!renewal)return candidate.fetch(req,env,ctx);if(renewal.state==='unavailable')return new Response(new URL(req.url).pathname.startsWith('/api/')?JSON.stringify({error:'SESSION_RENEWAL_UNAVAILABLE'}):'Não foi possível renovar a sessão agora. Atualize a página para tentar novamente.',{status:503,headers:{'Cache-Control':'private, no-store','Content-Type':new URL(req.url).pathname.startsWith('/api/')?'application/json':'text/plain; charset=utf-8'}});if(renewal.state==='invalid'){if(req.headers.get('Sec-Fetch-Mode')==='navigate'&&new URL(req.url).pathname!=='/')return new Response(null,{status:303,headers:{Location:'/','Cache-Control':'private, no-store'}});return candidate.fetch(req,env,ctx)}const response=await candidate.fetch(renewal.req,env,ctx),headers=new Headers(response.headers);for(const c of renewal.cookies)headers.append('Set-Cookie',c);return new Response(response.body,{status:response.status,statusText:response.statusText,headers})}};

async function routeR84(req,env,authorize){
 const u=new URL(req.url),reply=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(!['/api/actions/capability','/api/actions/prepare','/api/actions/confirm','/api/actions/status','/api/actions/bridge'].includes(u.pathname))return reply(404,{state:'NOT_FOUND'});
 const enabled=env.APP_R84_ENABLE==='true';
 if(u.pathname==='/api/actions/bridge'){
  if(!enabled)return reply(503,{state:'TRANSPORT_DISABLED'});
  try{const raw=env.READER_BRIDGE_PUBLIC_KEY;if(!/^[0-9a-f]{64}$/.test(raw??''))return reply(503,{state:'NOT_CONFIGURED'});const key=await crypto.subtle.importKey('raw',Uint8Array.from(raw.match(/../g),x=>parseInt(x,16)),{name:'Ed25519'},false,['verify']),store=createActionStore(env.ACCESS_DB);return await signedBridgeRoute({broker:createBroker({store}),store,publicKey:key})(req)}catch{return reply(503,{state:'TRANSPORT_UNAVAILABLE'})}
 }
 try{const store=createActionStore(env.ACCESS_DB);return await appActionRoute({authorize,broker:enabled?createBroker({store}):null,transportHealthy:async()=>enabled&&await store.healthy(Date.now())})(req,env)}catch{return reply(503,{state:'UNAVAILABLE'})}
}