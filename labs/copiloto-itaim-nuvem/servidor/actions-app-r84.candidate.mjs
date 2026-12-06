// App command boundary, candidate only. Transport must use the existing authenticated owner and signed Mooca bridge.
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const validId=x=>typeof x==='string'&&/^[0-9a-f]{32}$/.test(x);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===keys;
const TYPES=['PRONTO','AVISO'],now=()=>Date.now();
export function requestValid(v){return exact(v,'code,id,n,type')&&validId(v.id)&&/^\d{4}$/.test(v.code)&&TYPES.includes(v.type)&&(v.type==='PRONTO'?v.n===null:Number.isInteger(v.n)&&v.n>=2&&v.n<=9)}
export function proofValid(v){return exact(v,'identity,revision,sourceAt')&&/^[a-f0-9]{64}$/.test(v.identity)&&/^[a-f0-9]{64}$/.test(v.revision)&&Number.isSafeInteger(v.sourceAt)}
// 06/12: AVISO de 2 a 9 sacolas; a frase carrega a contagem (para 2, a mesma de antes).
const confirmation=(t,n)=>t==='PRONTO'?'PEDIDO_INTEGRALMENTE_CONFERIDO':'MONTAGEM_'+n+'_SACOLAS_CONFIRMADA';
const publicState=r=>({id:r.id,code:r.code,type:r.type,state:r.state,expires:r.expires,...(r.state==='PREPARED'?{confirmation:confirmation(r.type,r.n)}:{}),...(r.result?{result:r.result}:{})});
export function createBroker({clock=now,store}){
 if(!store)throw Error('DURABLE_STORE_REQUIRED');
 return {
  async prepare(v){if(!requestValid(v))return {state:'INVALID'};return publicState(await store.prepare({...v,unit:'ITAIM',created:clock(),expires:clock()+90000,state:'PREPARING'}))},
  async prepared(id,proof){if(!validId(id)||!proofValid(proof)||proof.sourceAt>clock()||clock()-proof.sourceAt>90000)return {state:'INVALID'};return store.transition(id,'PREPARING',r=>({...r,proof,state:'PREPARED',expires:clock()+45000}),clock())},
  async preparationFailed(id){return store.transition(id,'PREPARING',r=>({...r,state:'FINAL',result:'BLOCKED'}),clock())},
  async confirm(id,phrase){const r=await store.get(id);if(!r||phrase!==confirmation(r.type,r.n))return {state:'INVALID'};const z=await store.transition(id,'PREPARED',q=>({...q,state:'AUTHORIZED',confirmedAt:clock(),expires:clock()+30000}),clock());return z?.id?publicState(z):z},
  async claim(id){const z=await store.transition(id,'AUTHORIZED',r=>({...r,state:'CLAIMED',claimedAt:clock()}),clock());return z?.state==='CLAIMED'?{id:z.id,code:z.code,type:z.type,n:z.n,unit:z.unit,proof:z.proof,confirmedAt:z.confirmedAt,expires:z.expires}:null},
  async finish(id,result){if(!validId(id)||!['CONFIRMED','ALREADY_READY','SENT','ALREADY_SENT','BLOCKED','UNCERTAIN'].includes(result))return {state:'INVALID'};const old=await store.get(id);if(old?.state==='FINAL'&&old.result===result)return old;return store.transition(id,'CLAIMED',r=>({...r,state:'FINAL',result}),clock(),true)},
  async status(id){const r=validId(id)?await store.get(id):null;return r?publicState(r):{state:'UNKNOWN'}}
 };
}
export function appActionRoute({authorize,broker,transportHealthy}){
 return async(req,env)=>{
  const u=new URL(req.url);if(!['/api/actions/capability','/api/actions/prepare','/api/actions/confirm','/api/actions/status'].includes(u.pathname))return null;
  const read=u.pathname.endsWith('/capability');if(req.method!==(read?'GET':'POST'))return reply(405,{state:'METHOD'});
  if(req.headers.get('Sec-Fetch-Site')==='cross-site'||req.headers.get('Sec-Fetch-Site')==='same-site'||(!read&&req.headers.get('Origin')!==u.origin))return reply(403,{state:'ORIGIN'});
  // Existing owner gate must be called for a write even when reading capability; never reuse the read-only management trial.
  const authReq=read?new Request(u.origin+'/api/actions/confirm',{method:'POST',headers:req.headers}):req;
  if(!await authorize(authReq,env))return reply(401,{state:'AUTH_REQUIRED'});
  if(read)return reply(200,{enabled:!!broker&&await transportHealthy(),unit:'ITAIM',types:TYPES,mode:'EXPLICIT_CONFIRMATION'});
  if(!broker||(!u.pathname.endsWith('/status')&&!await transportHealthy()))return reply(503,{state:'TRANSPORT_UNAVAILABLE'});
  if(req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return reply(415,{state:'TYPE'});
  let body;try{const raw=await req.text();if(raw.length>1024)return reply(413,{state:'SIZE'});body=JSON.parse(raw)}catch{return reply(400,{state:'INVALID'})}
  const result=u.pathname.endsWith('/prepare')?await broker.prepare(body):u.pathname.endsWith('/confirm')&&exact(body,'confirmation,id')?await broker.confirm(body.id,body.confirmation):u.pathname.endsWith('/status')&&exact(body,'id')?await broker.status(body.id):{state:'INVALID'};
  return reply(200,result);
 };
}