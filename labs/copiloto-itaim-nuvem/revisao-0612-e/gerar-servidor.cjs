// Revisão 06/12-e, servidor: deriva os dois arquivos novos dos publicados, por âncora exata. Nunca edita os originais.
//   worker-session-r101-vigente.mjs = worker-session-r101-lente.mjs com:
//     · a lista do delivery pela regra de vigência (deliveryVigente) em vez de deliveryObserved no relógio real;
//     · depois de cada ingestão aceita (200), a lista válida do pacote guardada em reader_delivery_vigente.
//   worker-revisao-0612-e.mjs = worker-revisao-cesar-0512.mjs importando a sessão nova.
// Uso: node gerar-servidor.cjs <pasta-com-os-modulos>   (pasta do lab ou servidor/ do repositório)
'use strict';
const fs=require('fs'),path=require('path');
const dir=process.argv[2];if(!dir)throw Error('uso: node gerar-servidor.cjs <pasta>');
const ler=f=>fs.readFileSync(path.join(dir,f),'utf8');
function trocar(s,a,b,nome){const n=s.split(a).length-1;if(n!==1)throw Error(nome+': âncora '+n+'x: '+a.slice(0,80));return s.replace(a,()=>b)}
let s=ler('worker-session-r101-lente.mjs');
s=trocar(s,"import {detailReceiver} from './receiver-lente-20261205.mjs';","import {detailReceiver} from './receiver-lente-20261205.mjs';\nimport {deliveryVigente,guardarUltimaLista,lerUltimaLista} from './delivery-vigente-20261206.mjs';",'import');
s=trocar(s,"const v=r.status===200?await r.json():null;","const v=r.status===200?await r.json():null,ultima=v?await lerUltimaLista(env.ACCESS_DB):null;",'leitura');
s=trocar(s,"delivery:deliveryObserved(v)","delivery:deliveryVigente(v,ultima,Date.now())",'delivery');
s=trocar(s,"return detailReceiver({db:env.ACCESS_DB,key}).ingest(req)","const copia=req.clone(),res=await detailReceiver({db:env.ACCESS_DB,key}).ingest(req);if(res.status===200)await guardarUltimaLista(env.ACCESS_DB,copia);return res",'ingestão');
let w=ler('worker-revisao-cesar-0512.mjs');
w=trocar(w,"import app from './worker-session-r101-lente.mjs';","import app from './worker-session-r101-vigente.mjs';",'worker');
fs.writeFileSync(path.join(dir,'worker-session-r101-vigente.mjs'),s);fs.writeFileSync(path.join(dir,'worker-revisao-0612-e.mjs'),w);
console.log(JSON.stringify({ok:true,gerados:['worker-session-r101-vigente.mjs','worker-revisao-0612-e.mjs']}));
