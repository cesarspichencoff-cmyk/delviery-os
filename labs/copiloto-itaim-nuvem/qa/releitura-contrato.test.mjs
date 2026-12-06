// Contrato v2 (06/12): a lista do delivery vale pela última RELEITURA PROVADA, não só pela última MUDANÇA.
// Receptor publicado (receiver-lente) + cadeia, sobre SQLite real (node:sqlite, mesmo SQL do D1) e Ed25519 real (chave
// gerada aqui, nunca a da ponte). Pacote DERIVADO DO REAL (a lista das 21h06, fora do Git), "envelhecido": todos os
// carimbos andam +X, menos a última mudança (latest_observed_at e observado_em de cada pedido), que fica onde estava.
// node qa/releitura-contrato.test.mjs <servidor-v2> <pasta-com-antes-1.json> [servidor-v1-para-reproduzir]
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import {DatabaseSync} from 'node:sqlite';
const [dirArg,reaisArg,antigoArg]=process.argv.slice(2);const dir=path.resolve(dirArg),reais=path.resolve(reaisArg);
const imp=(d,f)=>import(pathToFileURL(path.join(d,f)).href);
const LIMITE=180_000; // literal: o teste não herda o limite do módulo
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const {publicKey,privateKey}=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
const antes=JSON.parse(fs.readFileSync(path.join(reais,'antes-1.json'),'utf8'));
const desloca=(x,ms)=>Array.isArray(x)?x.map(y=>desloca(y,ms)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,Number.isSafeInteger(v)&&v>1e12?v+ms:desloca(v,ms)])):x;
/** Tudo anda +ms; a última mudança fica parada. Saúde opcionalmente trocada (campos), ou removida (null). */
// No pacote real, emitted_at das provas de revisão e da consulta comercial = observado_em do pedido (mesma mudança;
// conferido valor a valor: 49+49 linhas, nenhum outro campo). Ficam parados junto.
function envelhecer(ms,saude){const o=desloca(antes,ms),d=o.delivery;d.latest_observed_at-=ms;for(const x of d.orders)x.observado_em-=ms;
 for(const r of [...(o.revision_observations?.rows??[]),...(o.commercial_consultation?.rows??[])])r.emitted_at-=ms;
 if(saude===null)delete o.delivery_health;else if(saude)o.delivery_health={...o.delivery_health,...saude};return o}
const c0=antes.captured_at,mudanca=antes.delivery.latest_observed_at,N0=antes.delivery.orders.length,OC=antes.order_context.length,PA=antes.packaging_advice.length;
function d1(s){return {prepare(sql){const st=s.prepare(sql);let a=[];const api={bind:(...x)=>{a=x;return api},run:async()=>{const r=st.run(...a);return {meta:{changes:Number(r.changes)}}},first:async()=>st.get(...a)??null};return api}}}
async function montar(d){
 const {detailReceiver,schemaDetail}=await imp(d,'receiver-lente-20261205.mjs'),{canonical,bytes}=await imp(d,'contrato-gestor-dispatch-overview-r77.candidate.mjs');
 const {registrarCadeia,lerCadeia,vigenteComCadeia,schemaCadeia}=await imp(d,'delivery-cadeia-20261206.mjs');
 const banco=()=>{const s=new DatabaseSync(':memory:');s.exec(schemaDetail);s.exec(schemaCadeia);return d1(s)};
 const pacote=async o=>{const e={issued_at:o.captured_at+1000,observation:o,schema:'deliveryos-signed-detail@1',sequence:o.captured_at,source:'itaim-reader-detail'};
  const sig=new Uint8Array(await crypto.subtle.sign('Ed25519',privateKey,bytes(e)));return canonical({envelope:e,signature:Buffer.from(sig).toString('hex')})};
 // Mesma fiação do Worker: registra a cadeia só depois de 200.
 const ingerir=async(db,o,agora)=>{const req=new Request('https://tata/api/reader-detail/ingest',{method:'POST',headers:{'Content-Type':'application/json'},body:await pacote(o)}),copia=req.clone();
  const r=await detailReceiver({db,key:publicKey,clock:()=>agora}).ingest(req);return {status:r.status,est:r.status===200?await registrarCadeia(db,copia):null}};
 const api=async(db,agora)=>{const r=await detailReceiver({db,key:publicKey,clock:()=>agora}).read(true);const v=r.status===200?await r.json():null;return vigenteComCadeia(v,v?await lerCadeia(db):null,agora)};
 return {banco,ingerir,api};
}
const X=200_000; // a última mudança fica 104 s + 200 s = 304 s para trás; a releitura provada, ~57 s.
// 0. Reprodução no contrato publicado (v1): a lista real, sem nenhuma mudança há 304 s, com a saúde HEALTHY, é recusada.
if(antigoArg){const v1=await montar(path.resolve(antigoArg)),db=v1.banco(),o=envelhecer(X);
 const r=await v1.ingerir(db,o,o.captured_at+1500);t('REPRODUZ: contrato v1 recusa a lista provada só porque nenhum pedido mudou em 180 s ('+r.status+')',r.status!==200);}
const v2=await montar(dir);
// 1. Controle: a lista real como chegou (mudança há 104 s) continua aceita.
{const db=v2.banco();const r=await v2.ingerir(db,antes,c0+1500);t('controle: lista real aceita como antes',r.status===200&&r.est==='LISTA')}
// 2. A correção: sem mudança há 304 s, releitura provada → aceita, carregada, os dois tempos separados.
{const db=v2.banco(),o=envelhecer(X),agora=o.captured_at+1500,r=await v2.ingerir(db,o,agora);
 t('lista sem mudança há '+Math.round((agora-mudanca)/1000)+' s e releitura provada: aceita e vira LISTA',r.status===200&&r.est==='LISTA');
 const x=await v2.api(db,o.captured_at+3000),d=x.delivery;
 t('API: a lista volta inteira ('+(d?.orders?.length??0)+'/'+N0+')',d?.status==='OBSERVED_PARTIAL'&&d.orders.length===N0);
 t('API: última mudança continua a real (latest_observed_at)',d?.latest_observed_at===mudanca);
 t('API: releitura confirmada separada e mais nova que a mudança',d?.vigencia_servidor?.reobservado_ate>mudanca&&o.captured_at-d.vigencia_servidor.reobservado_ate<=LIMITE);
 t('API: nunca autoriza ação',d?.vigencia_servidor?.autoriza_acao===false);
 t('API: comandas e sacolas da mesma leitura ('+x.blocos?.order_context?.length+'/'+OC+', '+x.blocos?.packaging_advice?.length+'/'+PA+')',x.blocos?.order_context?.length===OC&&x.blocos?.packaging_advice?.length===PA);}
// 3. Sem prova, não há lista.
const recusa=async(nome,o,agora=o.captured_at+1500)=>{const db=v2.banco(),r=await v2.ingerir(db,o,agora);t(nome+' ('+r.status+')',r.status!==200)};
await recusa('sem delivery_health: recusada',envelhecer(X,null));
await recusa('saúde DEGRADED: recusada',envelhecer(X,{verdict:'DEGRADED',recent_progress:false}));
await recusa('HEALTHY sem progresso recente (heartbeat 60 s): recusada',envelhecer(X,{heartbeat_s:60,recent_progress:false}));
// Borda de 1 ms no relógio do servidor (recebido 1 s depois da captura, junto da emissão).
const CAP=envelhecer(X).captured_at;
{const db=v2.banco(),o=envelhecer(X,{last_success_s:179,checkpoint_s:2,checked_at:CAP}),r=await v2.ingerir(db,o,CAP+1000);t('releitura provada há exatamente 180 s no servidor: aceita ('+r.status+')',r.status===200&&r.est==='LISTA')}
await recusa('releitura provada há 180 s + 1 ms: recusada',envelhecer(X,{last_success_s:179,checkpoint_s:2,checked_at:CAP-1}),CAP+1000);
// Conservador: vale o MAIS ANTIGO entre último sucesso e checkpoint.
await recusa('checkpoint velho com sucesso recente: recusada (vale o mais antigo)',envelhecer(X,{last_success_s:2,checkpoint_s:180,checked_at:CAP}),CAP+1000);
// Lista vazia continua inválida, mesmo provada.
// Lista vazia montada para passar em tudo o mais (latest 0 = máximo de nenhum pedido; sem blocos que citem pedidos):
// só a guarda de lista não vazia a recusa.
{const o=envelhecer(X);o.delivery.orders=[];o.delivery.retained=0;o.delivery.lines=0;o.delivery.latest_observed_at=0;
 for(const k of ['order_context','packaging_advice','revision_observations','commercial_consultation'])delete o[k];await recusa('lista vazia continua inválida mesmo com releitura provada',o)}
// Virada do dia: a releitura de ontem não segura a lista de hoje.
// Virada do dia, na camada do contrato que traz a regra: os blocos de TV/produção/gestor dependem da hora do dia e não
// sobrevivem a um deslocamento até a meia-noite, então aqui vai só o núcleo do pacote real (salão, delivery, saúde),
// levado a 00h00m40 de 07/12 (dias em texto inclusive). Última mudança 06/12 23h55, releitura provada 06/12 23h59m50.
{const {validateDetail}=await imp(dir,'contrato-detalhado-embalagens-r2.candidate.mjs');
 const nucleo=Object.fromEntries(['schema','unit','captured_at','mode','coverage_complete','operational_authority','combined_total','salao','delivery','delivery_health'].map(k=>[k,antes[k]]));
 const meiaNoite=Date.UTC(2026,11,7,3,0,0),F=x=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(x),dAnt=F(c0),dNovo=F(meiaNoite);
 const troca=x=>Array.isArray(x)?x.map(troca):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,troca(v)])):x===dAnt?dNovo:x;
 const ctrl=troca(desloca(nucleo,meiaNoite+40_000-c0));t('controle da virada: núcleo levado à meia-noite, com mudança recente, é válido',validateDetail(ctrl,ctrl.captured_at+1500)===true);
 const o=structuredClone(ctrl),d=o.delivery,volta=meiaNoite-300_000-d.latest_observed_at;d.latest_observed_at+=volta;for(const x of d.orders)x.observado_em+=volta;
 o.delivery_health={...o.delivery_health,checked_at:o.captured_at,last_success_s:50,checkpoint_s:2};
 t('releitura de ontem não segura lista de hoje',validateDetail(o,o.captured_at+1500)===false);}
// Ingestão atrasada: o relógio do servidor, não o do pacote, decide (releitura provada há >180 s no recebimento).
{const o=envelhecer(X);await recusa('pacote provado chega 130 s depois: releitura já passou de 180 s no servidor',o,o.captured_at+130_000)}
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
