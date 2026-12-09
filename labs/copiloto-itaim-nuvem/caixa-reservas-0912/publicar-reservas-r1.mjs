// Publicador das reservas do Get In (09/12-ab). Roda NO CAIXA, ao lado do publicador da previsão (forecast-app-publisher-r85.mjs),
// com o mesmo assinante e a mesma chave DPAPI da ponte; nada de chave em texto, nada impresso.
// Lê SÓ o agregado diário que o caixa já arquiva (TATA-ITAIM-SALAO-ANALISE\reservas-agregadas, schema tata-itaim-reservas-v106):
// contagens por turno, confirmadas e não confirmadas, hora da coleta e hash do relatório. Nunca lê o detail-latest do Get In
// (que tem nomes). Para hoje e amanhã (SP), escolhe a coleta mais recente e envia se ainda não foi aceita.
// Uso: node publicar-reservas-r1.mjs [--validar]   (--validar: só monta e confere, não envia)
// Estado em reservas-publisher-r1-status.json; aceites em reservas-publisher-r1-ack.json (dia → coleta aceita).
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {pathToFileURL} from 'node:url';
const ROOT='C:/Users/Tata/TATA-ITAIM-SALAO-ANALISE',ARQ=path.join(ROOT,'reservas-agregadas'),base='https://tata-delivery-os.tata-selecao.workers.dev';
const signer='file:///C:/Users/Tata/DeliveryOS-V124-Integracao-Lab/assinante-dois-leitores-v1.mjs',keyFile='C:/Users/Tata/DeliveryOS-V124-Integracao-Lab/itaim-reader-bridge-key.dpapi';
const ACK=path.join(ROOT,'reservas-publisher-r1-ack.json'),STATUS=path.join(ROOT,'reservas-publisher-r1-status.json'),VALIDAR=process.argv.includes('--validar');
export const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const dateSP=n=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(n);
const nextDay=d=>new Date(Date.parse(d+'T12:00:00Z')+86400000).toISOString().slice(0,10);
const K=['reservas','pessoas','reservas_confirmadas','pessoas_confirmadas','reservas_pendentes','pessoas_pendentes'];
const pega=b=>Object.fromEntries(K.map(k=>[k,b?.[k]]));
/** Do arquivo v106 ao contrato tata.reservas.dia.v1: só as contagens, por nome de campo; nada mais atravessa. */
export function doArquivo(o){
 if(o?.schema!=='tata-itaim-reservas-v106'||o.unidade!=='ITAIM'||typeof o.dia!=='string')return null;
 const captured=Date.parse(o.coleta_utc);if(!Number.isSafeInteger(captured))return null;
 return {schema:'tata.reservas.dia.v1',unit:'ITAIM',day:o.dia,captured,scope:'VISIBLE_RESERVATIONS_NOT_ATTENDANCE',authority:false,
  source_sha256:String(o.fonte_sha256?.relatorio??''),duplicidades:o.alertas_duplicidade,total:pega(o.total),
  turnos:{almoco:pega(o.turnos?.almoco),jantar:pega(o.turnos?.jantar),outros:pega(o.turnos?.outros)}};
}
export function escolher(dir,now){
 const dias=[dateSP(now),nextDay(dateSP(now))],melhor={};
 for(const n of fs.readdirSync(dir).filter(n=>/^\d{4}-\d\d-\d\d-.+\.json$/.test(n)&&dias.includes(n.slice(0,10)))){
  let v=null;try{v=doArquivo(JSON.parse(fs.readFileSync(path.join(dir,n),'utf8')))}catch{}
  if(v&&dias.includes(v.day)&&v.captured<=now&&(!melhor[v.day]||v.captured>melhor[v.day].captured))melhor[v.day]=v}
 return dias.map(d=>melhor[d]).filter(Boolean);
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const r={at:new Date().toISOString(),modo:VALIDAR?'VALIDAR':'PUBLICAR',dias:[],providerActions:0};
 try{
  let ack={};try{ack=JSON.parse(fs.readFileSync(ACK,'utf8'))}catch{}
  const lista=escolher(ARQ,Date.now());if(!lista.length)r.estado='SEM_AGREGADO_PARA_HOJE_OU_AMANHA';
  for(const v of lista){const d={day:v.day,captured:new Date(v.captured).toISOString(),reservas:v.total.reservas,pessoas:v.total.pessoas};r.dias.push(d);
   if(VALIDAR){d.estado='MONTADO';continue}
   if(ack[v.day]===v.captured){d.estado='JA_ACEITO';continue}
   const {loadKey}=await import(signer),k=loadKey(keyFile),e={schema:'tata.reservas.signed.v1',issued:Date.now(),reservas:v};
   const corpo=canonical({envelope:e,signature:crypto.sign(null,Buffer.from(canonical(e)),k).toString('hex')});
   const q=await fetch(base+'/api/previsao-diaria/ingest',{method:'POST',headers:{'Content-Type':'application/json'},body:corpo,redirect:'error',signal:AbortSignal.timeout(15000)});
   const z=await q.json().catch(()=>null);
   if(!q.ok||z?.accepted!==true||z.day!==v.day||z.captured!==v.captured){d.estado='RECUSADO_'+q.status+(z?.error?'_'+String(z.error).slice(0,40):'');continue}
   ack[v.day]=v.captured;const tmp=ACK+'.tmp';fs.writeFileSync(tmp,JSON.stringify(ack));fs.renameSync(tmp,ACK);d.estado='ACEITO'}
  r.estado??=r.dias.every(d=>['ACEITO','JA_ACEITO','MONTADO'].includes(d.estado))?'OK':'PARCIAL';
 }catch(e){r.estado='ERRO';r.erro=String(e?.message??e).slice(0,150)}
 finally{fs.writeFileSync(STATUS,JSON.stringify(r,null,2));console.log(JSON.stringify(r));process.exitCode=r.estado==='OK'||r.estado==='SEM_AGREGADO_PARA_HOJE_OU_AMANHA'?0:1}
}
