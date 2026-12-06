// Integração da revisão 06/12-e: receptor publicado (receiver-lente) + guardar/ler + deliveryVigente, sobre SQLite
// real (node:sqlite, mesmo SQL do D1) e assinatura Ed25519 real (chave gerada aqui, nunca a da ponte).
// Pacotes: o real das 21h06 (antes) e o mesmo pacote 60 s depois com a lista cortada como o caixa corta (derivado do
// real, saúde com o último lote medido pela sonda). Fora do Git.
// node qa/vigente-integracao.mjs <pasta-servidor-completa> <pasta-com-antes-1.json-e-unknown-1.json>
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import {DatabaseSync} from 'node:sqlite';
const dir=path.resolve(process.argv[2]),reais=path.resolve(process.argv[3]);
const imp=f=>import(pathToFileURL(path.join(dir,f)).href);
const {detailReceiver,schemaDetail}=await imp('receiver-lente-20261205.mjs');
const {canonical,bytes}=await imp('contrato-gestor-dispatch-overview-r77.candidate.mjs');
const {deliveryVigente,guardarUltimaLista,lerUltimaLista,schemaVigente}=await imp('delivery-vigente-20261206.mjs');
const {deliveryObserved}=await imp('adaptadores-salao-atores-r9.mjs');
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};

// D1 sobre SQLite: só o que o receptor e a vigência usam.
function d1(sqlite){return {prepare(sql){const st=sqlite.prepare(sql);let a=[];const api={bind:(...x)=>{a=x;return api},
 run:async()=>{const r=st.run(...a);return {meta:{changes:Number(r.changes)}}},first:async()=>st.get(...a)??null};return api}}}
const sqlite=new DatabaseSync(':memory:');sqlite.exec(schemaDetail);sqlite.exec(schemaVigente);const db=d1(sqlite);
const {publicKey,privateKey}=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
const antes=JSON.parse(fs.readFileSync(path.join(reais,'antes-1.json'),'utf8')),corte=JSON.parse(fs.readFileSync(path.join(reais,'unknown-1.json'),'utf8'));
async function pacote(obs,emitido){const e={issued_at:emitido,observation:obs,schema:'deliveryos-signed-detail@1',sequence:obs.captured_at,source:'itaim-reader-detail'};
 const sig=new Uint8Array(await crypto.subtle.sign('Ed25519',privateKey,bytes(e)));return canonical({envelope:e,signature:Buffer.from(sig).toString('hex')})}
const pedido=raw=>new Request('https://tata/api/reader-detail/ingest',{method:'POST',headers:{'Content-Type':'application/json'},body:raw});
// Mesma fiação do worker gerado: guarda só depois de 200 e devolve a resposta original.
async function ingerir(raw,agora){const req=pedido(raw),copia=req.clone(),res=await detailReceiver({db,key:publicKey,clock:()=>agora}).ingest(req);if(res.status===200)await guardarUltimaLista(db,copia);return res}
async function api(agora){const r=await detailReceiver({db,key:publicKey,clock:()=>agora}).read(true);const v=r.status===200?await r.json():null,ultima=v?await lerUltimaLista(db):null;
 return {v,antes:v?deliveryObserved(v,agora):null,depois:deliveryVigente(v,ultima,agora)}}

const c0=antes.captured_at,c1=corte.captured_at;
let r=await ingerir(await pacote(antes,c0+1000),c0+1500);t('pacote real assinado aceito (200)',r.status===200);
t('lista guardada com a captura dele',sqlite.prepare('SELECT sequence,captured_at FROM reader_delivery_vigente').get()?.captured_at===c0);
{const x=await api(c0+3000);t('leitura logo depois: lista própria, sem marca de carregada',x.depois.status==='OBSERVED_PARTIAL'&&!x.depois.vigencia_servidor&&x.depois.orders.length===antes.delivery.orders.length);}
r=await ingerir(await pacote(corte,c1+1000),c1+1500);t('pacote cortado pelo caixa aceito (200)',r.status===200);
t('pacote cortado não sobrescreve a lista guardada',sqlite.prepare('SELECT captured_at FROM reader_delivery_vigente').get()?.captured_at===c0);
t('detalhe guardado é o cortado (sequência nova)',sqlite.prepare('SELECT sequence FROM reader_detail_latest').get()?.sequence===c1);
{const x=await api(c1+3000);
 t('reproduz: o Worker publicado devolveria UNKNOWN aqui',x.antes?.status==='UNKNOWN');
 t('corrige: a API devolve a lista anterior, '+(x.depois.orders?.length??0)+' pedidos',x.depois.status==='OBSERVED_PARTIAL'&&x.depois.orders.length===antes.delivery.orders.length);
 t('marcada como carregada, com a hora das 21h06',x.depois.vigencia_servidor?.carregada===true&&x.depois.vigencia_servidor.lista_capturada_em===c0);
 t('nenhum pedido rejuvenescido',x.depois.latest_observed_at===antes.delivery.latest_observed_at&&x.depois.orders.every((o,i)=>o.observado_em===antes.delivery.orders[i].observado_em));}
r=await ingerir(await pacote(antes,c0+1000),c1+1500);t('replay do pacote antigo recusado e lista guardada intacta',r.status!==200&&sqlite.prepare('SELECT captured_at FROM reader_delivery_vigente').get()?.captured_at===c0);
{const x=await api(c0+16*60000);t('16 min depois a leitura inteira cai (pacote velho): nada carregado',x.v===null&&x.depois.status==='UNKNOWN');}
// Sem a tabela nova (rollback do banco ou migração não aplicada): ingestão segue 200 e a API cai como antes.
sqlite.exec('DROP TABLE reader_delivery_vigente');
{const c2=c1+20000,o=JSON.parse(JSON.stringify(corte).replace(/("[A-Za-z_]*(?:_at|_em)":)(\d{13})/g,(m,k,n)=>k+(Number(n)+20000)));
 r=await ingerir(await pacote(o,c2+1000),c2+1500);t('sem a tabela: ingestão continua 200 (recebeu '+r.status+')',r.status===200);
 const x=await api(c2+3000);t('sem a tabela: API cai para UNKNOWN como antes, sem erro',x.depois.status==='UNKNOWN');}
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
