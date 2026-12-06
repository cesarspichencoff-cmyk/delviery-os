// Revisão 06/12-f, servidor: deriva dois arquivos dos publicados na e, por âncora exata. Nunca edita os originais.
//   worker-session-r101-cadeia.mjs = worker-session-r101-vigente.mjs com:
//     · a lista do delivery pela cadeia de releitura (vigenteComCadeia); os 15 min da e viram contingência;
//     · `order_context` e `packaging_advice` da MESMA leitura da lista quando ela é carregada;
//     · depois de cada ingestão aceita (200), o estado da cadeia avança (registrarCadeia).
//   worker-revisao-0612-f.mjs = entrada ÚNICA: rota da Estação Tatá R6 (inalterada, byte a byte) na frente da sessão
//     nova, com a reconexão da e. Uma linhagem só: a R6 deixa de ter entrada própria sobre a d.
// Uso: node gerar-servidor.cjs <pasta-com-os-modulos>   (pasta do lab ou servidor/ do repositório)
'use strict';
const fs=require('fs'),path=require('path');
const dir=process.argv[2];if(!dir)throw Error('uso: node gerar-servidor.cjs <pasta>');
const ler=f=>fs.readFileSync(path.join(dir,f),'utf8');
function trocar(s,a,b,nome){const n=s.split(a).length-1;if(n!==1)throw Error(nome+': âncora '+n+'x: '+a.slice(0,80));return s.replace(a,()=>b)}
let s=ler('worker-session-r101-vigente.mjs');
s=trocar(s,"import {deliveryVigente,guardarUltimaLista,lerUltimaLista} from './delivery-vigente-20261206.mjs';","import {registrarCadeia,lerCadeia,vigenteComCadeia} from './delivery-cadeia-20261206.mjs';",'import');
s=trocar(s,"const v=r.status===200?await r.json():null,ultima=v?await lerUltimaLista(env.ACCESS_DB):null;","const v=r.status===200?await r.json():null,vc=vigenteComCadeia(v,v?await lerCadeia(env.ACCESS_DB):null,Date.now());",'leitura');
s=trocar(s,"order_context:v?.order_context??null,packaging_advice:v?.packaging_advice??null","order_context:vc.blocos?vc.blocos.order_context:(v?.order_context??null),packaging_advice:vc.blocos?vc.blocos.packaging_advice:(v?.packaging_advice??null)",'blocos');
s=trocar(s,"delivery:deliveryVigente(v,ultima,Date.now())","delivery:vc.delivery",'delivery');
s=trocar(s,"if(res.status===200)await guardarUltimaLista(env.ACCESS_DB,copia);","if(res.status===200)await registrarCadeia(env.ACCESS_DB,copia);",'ingestão');
const w=`// Entrada única da linhagem tata-delivery-os (revisão 06/12-f): Estação Tatá R6 + revisão e + cadeia de releitura.
import app from './worker-session-r101-cadeia.mjs';
import {retryNavigation} from './agora-reconexao-r2-20261205.mjs';
import {detailReceiver} from './receiver-lente-20261205.mjs';
import {salaoV120} from './adaptadores-salao-atores-r9.mjs';
import {validGestorStatus} from './gestor-status-native.contract.mjs';
import {validProduction} from './production-tv-contract-r74.candidate.mjs';
import {createStationRoute} from './station-operational-r6-20261205.mjs';
const station=createStationRoute({salaoV120,validGestorStatus,validProduction,readSnapshot:async env=>{const r=await detailReceiver({db:env.ACCESS_DB}).read(true);return r.status===200?await r.json():null;}});
export default {async fetch(request,env,ctx){const s=await station(request,env);if(s)return s;return retryNavigation(request,await app.fetch(request,env,ctx));}};
`;
fs.writeFileSync(path.join(dir,'worker-session-r101-cadeia.mjs'),s);fs.writeFileSync(path.join(dir,'worker-revisao-0612-f.mjs'),w);
console.log(JSON.stringify({ok:true,gerados:['worker-session-r101-cadeia.mjs','worker-revisao-0612-f.mjs']}));
