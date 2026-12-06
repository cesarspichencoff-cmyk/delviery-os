// Isolated signed bridge candidate. No access credentials or production key material.
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]&&typeof v[k]==='object'&&!Array.isArray(v[k])?JSON.parse(canonical(v[k])):v[k]])));
export const bytes=v=>new TextEncoder().encode(canonical(v));
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function signedBridgeRoute({broker,store,publicKey,clock=Date.now}){
 return async(req)=>{
  if(new URL(req.url).pathname!=='/api/actions/bridge')return null;
  if(req.method!=='POST')return reply(405,{state:'METHOD'});
  if(!publicKey||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return reply(403,{state:'AUTH_REQUIRED'});
  let packet;try{const raw=await req.text();if(raw.length>2048)return reply(413,{state:'SIZE'});packet=JSON.parse(raw)}catch{return reply(400,{state:'INVALID'})}
  if(!exact(packet,'envelope,signature')||!/^[a-f0-9]{128}$/.test(packet.signature??''))return reply(400,{state:'INVALID'});
  const e=packet.envelope,now=clock();
  if(!exact(e,'body,issued,kind,nonce,schema,unit')||e.schema!=='deliveryos-action-bridge@1'||e.unit!=='ITAIM'||!Number.isSafeInteger(e.issued)||Math.abs(e.issued-now)>15000||!/^[a-f0-9]{32}$/.test(e.nonce??'')||!['POLL','PREPARED','PREPARE_FAILED','RESULT'].includes(e.kind))return reply(400,{state:'INVALID'});
  let verified=false;try{verified=await crypto.subtle.verify('Ed25519',publicKey,Uint8Array.from(packet.signature.match(/../g),x=>parseInt(x,16)),bytes(e))}catch{}
  if(!verified)return reply(401,{state:'AUTH_REQUIRED'});
  if(!await store.acceptNonce(e.nonce,e.issued,now))return reply(409,{state:'REPLAY'});
  if(e.kind==='POLL'){
   if(!exact(e.body,''))return reply(400,{state:'INVALID'});
   await store.heartbeat(now);const r=await store.next();
   if(!r||r.expires<=now)return reply(200,{state:'IDLE',nonce:e.nonce});
   if(r.state==='PREPARING')return reply(200,{state:'PREPARE',nonce:e.nonce,id:r.id,code:r.code,type:r.type,n:r.n,expires:r.expires});
   const c=await broker.claim(r.id);return reply(200,c?{state:'EXECUTE',nonce:e.nonce,claim:c}:{state:'IDLE',nonce:e.nonce});
  }
  if(e.kind==='PREPARED'&&exact(e.body,'id,proof'))return reply(200,{state:(await broker.prepared(e.body.id,e.body.proof)).state,nonce:e.nonce});
  if(e.kind==='PREPARE_FAILED'&&exact(e.body,'id'))return reply(200,{state:(await broker.preparationFailed(e.body.id)).state,nonce:e.nonce});
  if(e.kind==='RESULT'&&exact(e.body,'id,result'))return reply(200,{state:(await broker.finish(e.body.id,e.body.result)).state,nonce:e.nonce});
  return reply(400,{state:'INVALID'});
 };
}