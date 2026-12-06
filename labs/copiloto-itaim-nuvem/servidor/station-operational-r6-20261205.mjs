// Operational projection. Additive; only allowlisted aggregates leave the Worker.
const PATH='/api/estacao-tata/operacional';
const scopes=['salao','delivery'];
const stationIds=['combinados','duplas','enrolados','enrolados_quentes','cozinha_quentes'];
const out=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const ts=v=>Number.isSafeInteger(v)&&v>0;
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000;
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const same=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
const fresh=(t,captured,now,age=90000)=>ts(t)&&t<=captured&&captured<=now&&now-t<=age&&day(t)===day(now);
export function project(raw,sector,now,{salaoV120,validGestorStatus,validProduction}){
 const captured=raw?.captured_at;
 if(raw?.unit!=='ITAIM'||raw?.operational_authority!==false||!fresh(captured,captured,now,46000))return null;
 const metrics={};const put=(key,value,t)=>{if(count(value)&&fresh(t,captured,now))metrics[key]={status:'observed',value,observed_at:new Date(t).toISOString()}};
 if(sector==='salao'){
  const s=salaoV120(raw,now);
  if(s?.schema==='deliveryos-salao-observacao@1'&&s.unit==='ITAIM'&&s.status==='OBSERVED_SHADOW'&&s.autoriza_producao===false&&fresh(s.observed_at,captured,now)&&Array.isArray(s.mesas)&&Array.isArray(s.linhas)){
   put('mesas_observadas',s.mesas.length,s.observed_at);put('linhas_observadas',s.linhas.length,s.observed_at);
  }
 }else if(sector==='delivery'){
  const g=validGestorStatus(raw.gestor_status,captured,now)?raw.gestor_status:null;
  if(g&&fresh(g.source_at,captured,now)){
   put('em_preparo',g.preparo,g.source_at);put('prontos',g.prontos,g.source_at);put('em_rota',g.rota,g.source_at);
  }
  const p=validProduction(raw.production_tv,captured,now)&&raw.production_tv.status==='OBSERVED_PARTIAL'?raw.production_tv:null;
  if(p&&fresh(p.source_at,captured,now)&&(!g||(p.source_at===g.source_at&&p.orders.length===g.preparo))){
   const units=new Map(stationIds.map(id=>[id,0]));for(const order of p.orders)for(const item of order.items)if(units.has(item.station))units.set(item.station,units.get(item.station)+item.quantity);
   for(const [id,value] of units)if(value>0)put('praca_'+id,value,p.source_at);
  }
 }else return null;
 if(!Object.keys(metrics).length)return null;
 return {schema:'tata.station.operational.v1',unit:'ITAIM',sector,sequence:captured,published_at:new Date(captured).toISOString(),metrics};
}
export function createStationRoute({readSnapshot,salaoV120,validGestorStatus,validProduction,clock=Date.now}){
 return async (req,env)=>{
  const u=new URL(req.url);if(u.pathname!==PATH)return null;
  if(req.method!=='GET')return out(405,{error:'METHOD'});
  if([...u.searchParams.keys()].length!==1||!u.searchParams.has('sector'))return out(400,{error:'SCOPE'});
  const sector=u.searchParams.get('sector');if(!scopes.includes(sector))return out(403,{error:'SCOPE'});
  if(req.headers.has('Cookie')||req.headers.has('Origin')||req.headers.has('Sec-Fetch-Site'))return out(403,{error:'SERVER_ONLY'});
  const a=env.STATION_SALAO_SHA256,b=env.STATION_DELIVERY_SHA256;
  if(!/^[a-f0-9]{64}$/.test(a??'')||!/^[a-f0-9]{64}$/.test(b??'')||a===b)return out(503,{error:'NOT_CONFIGURED'});
  const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/)?.[1];if(!token)return out(401,{error:'AUTH_REQUIRED'});
  const digest=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
  if(!same(digest,sector==='salao'?a:b))return out(403,{error:'SCOPE'});
  try{const raw=await readSnapshot(env);const frame=project(raw,sector,clock(),{salaoV120,validGestorStatus,validProduction});return frame?out(200,frame):out(503,{error:'SOURCE_UNAVAILABLE'})}catch{return out(503,{error:'SOURCE_UNAVAILABLE'})}
 };
}
