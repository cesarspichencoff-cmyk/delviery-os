import {canonical,verifyDetail,readDetail} from './contrato-atendimento-0912-y.mjs'; // Q-046 (09/12-y): r77 + bloco opcional atendimento
// Revisão César 05/12: a validade de cada bloco é medida no instante da captura do leitor (+5 s), não no
// relógio de quem pergunta. Pacote com mais de 90 s volta ao relógio real e degrada como antes.
export const lensAt=(v,now)=>Number.isSafeInteger(v?.captured_at)&&v.captured_at<=now&&now-v.captured_at<=90000?Math.min(now,v.captured_at+5000):now;
const response=(s,v)=>Response.json(v,{status:s,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export const schemaDetail="CREATE TABLE IF NOT EXISTS reader_detail_latest (source TEXT PRIMARY KEY CHECK(source='itaim-reader-detail'), sequence INTEGER NOT NULL CHECK(sequence>0), body TEXT NOT NULL)";
export function detailReceiver({db,key,clock=()=>Date.now()}){
 return {async ingest(req){
  if(req.method!=='POST')return response(405,{error:'METHOD'});
  if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')??''))return response(415,{error:'CONTENT_TYPE'});
  try{const reader=req.body?.getReader();if(!reader)return response(400,{error:'BODY'});const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;
  for(;;){const z=await reader.read();if(z.done)break;size+=z.value.length;if(size>1024*1024){void reader.cancel();return response(413,{error:'SIZE'})}raw+=decoder.decode(z.value,{stream:true})}raw+=decoder.decode();
  let p;try{p=JSON.parse(raw)}catch{return response(400,{error:'JSON'})}
  if(!p||Object.keys(p).sort().join(',')!=='envelope,signature'||typeof p.signature!=='string'||!/^[a-f0-9]{128}$/.test(p.signature)||canonical(p)!==raw)return response(400,{error:'PACKET'});
  const e=p.envelope,sig=Uint8Array.from(p.signature.match(/../g),x=>parseInt(x,16));if(!await verifyDetail(e,sig,key,clock()))return response(403,{error:'INVALID_SIGNATURE_OR_CONTRACT'});
  const w=await db.prepare("INSERT INTO reader_detail_latest(source,sequence,body) VALUES(?,?,?) ON CONFLICT(source) DO UPDATE SET sequence=excluded.sequence,body=excluded.body WHERE excluded.sequence>reader_detail_latest.sequence").bind(e.source,e.sequence,canonical(e.observation)).run();
  return w.meta?.changes===1?response(200,{accepted:true,sequence:e.sequence}):response(409,{error:'REPLAY_OR_CONFLICT'});
  }catch{return response(503,{error:'UNAVAILABLE'})}
 },async read(owner){
  if(owner!==true)return response(403,{error:'FORBIDDEN'});
  try{const row=await db.prepare("SELECT sequence,body FROM reader_detail_latest WHERE source='itaim-reader-detail'").first();const v=row?JSON.parse(row.body):null,o=readDetail(v,lensAt(v,clock()));if(o&&row.sequence===o.captured_at)return response(200,o)}catch{}
  return response(503,{status:'UNKNOWN',unit:'ITAIM',salao:null,delivery:null});
 }};
}