import {verifyEnvelope,observationForRead,canonical} from './transporte-dois-leitores-v1.mjs';
const response=(status,payload)=>Response.json(payload,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const schema="CREATE TABLE IF NOT EXISTS reader_bridge_latest (source TEXT PRIMARY KEY CHECK(source='itaim-reader-bridge'), sequence INTEGER NOT NULL CHECK(sequence>0), observed_at INTEGER NOT NULL, body TEXT NOT NULL)";
export {schema};
export function createReceiver({db,key,clock=()=>Date.now()}){
 async function ingest(req){
  if(req.method!=='POST')return response(405,{error:'METHOD'});
  if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')??''))return response(415,{error:'CONTENT_TYPE'});
  try{
   const reader=req.body?.getReader();if(!reader)return response(400,{error:'BODY'});
   const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,raw='';for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>8192){void reader.cancel();return response(413,{error:'SIZE'})}raw+=decoder.decode(r.value,{stream:true})}raw+=decoder.decode();
   const packet=JSON.parse(raw);if(!packet||Object.keys(packet).sort().join(',')!=='envelope,signature'||typeof packet.signature!=='string'||!/^[a-f0-9]{128}$/.test(packet.signature))return response(400,{error:'PACKET'});
   // Reject ambiguous encodings including duplicate JSON keys.
   if(raw!==canonical(packet))return response(400,{error:'CANONICAL'});
   const e=packet.envelope,sig=Uint8Array.from(packet.signature.match(/../g),v=>parseInt(v,16)),now=clock();
   if(!await verifyEnvelope(e,sig,key,now))return response(403,{error:'INVALID_SIGNATURE_OR_CONTRACT'});
   const result=await db.prepare("INSERT INTO reader_bridge_latest(source,sequence,observed_at,body) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET sequence=excluded.sequence,observed_at=excluded.observed_at,body=excluded.body WHERE excluded.sequence>reader_bridge_latest.sequence AND excluded.observed_at>reader_bridge_latest.observed_at").bind(e.source,e.sequence,e.observation.observed_at,canonical(e.observation)).run();
   if(result.meta?.changes!==1)return response(409,{error:'REPLAY_OR_CONFLICT'});
   return response(200,{accepted:true,sequence:e.sequence});
  }catch{return response(503,{error:'UNAVAILABLE'})}
 }
 // Must be called only behind server-side owner authorization; never public.
 async function readAuthorized(owner){
  if(owner!==true)return response(403,{error:'FORBIDDEN'});
  try{const row=await db.prepare("SELECT body FROM reader_bridge_latest WHERE source='itaim-reader-bridge'").first(),o=row?JSON.parse(row.body):null;
   const view=observationForRead(o,clock());if(!view)return response(503,{status:'UNKNOWN',unit:'ITAIM',salao:null,delivery:null,combined_total:null});
   return response(200,view);
  }catch{return response(503,{status:'UNKNOWN',unit:'ITAIM',salao:null,delivery:null,combined_total:null})}
 }
 return {ingest,readAuthorized};
}
