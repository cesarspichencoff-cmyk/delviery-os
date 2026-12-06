// Ponte do leitor do Itaim, 06/12 (contrato v2): a lista do delivery passa a valer também pela última RELEITURA
// PROVADA, não só pela última MUDANÇA de pedido. Par da revisão 06/12-h do Worker (d7559efb), que já aceita isso.
//
// Causa provada no caixa: `deliveryModel` (consolidado-leitores-independent-hours-r6) fazia
// `latest = max(observado_em)` e marcava a lista HISTORICAL_PARTIAL depois de 180 s sem nenhum pedido mudar. O pacote
// detalhado então saía sem lista, embora o leitor relesse o checkpoint a cada ciclo. O contrato assinado (cópia local de
// contrato-detalhado-embalagens-r2) também cortava; a v2 do contrato aceita a releitura provada pela delivery_health.
//
// Correção, só leitura:
//   - `confirmacaoDeLeitura(saude)` = instante da última releitura PROVADA, ou null: HEALTHY + recent_progress, e a MAIS
//     ANTIGA entre `last_success_s` e `checkpoint_s` (a mesma conta do contrato v2).
//   - `deliveryModel(..., confirmedAt)`: a lista fica OBSERVED_PARTIAL se a última mudança tem <= 180 s OU a releitura
//     provada tem <= 150 s na captura (folga para o recebimento na nuvem, que exige <= 180 s no relógio dela), no mesmo
//     dia. `latest_observed_at` CONTINUA sendo a última mudança; lista vazia continua sem lista.
//   - Sem confirmação, o comportamento é idêntico ao da r6.
// Instalação: arquivos r7/r77c novos ao lado; a ponte troca UMA linha (r77b → r77c); a cópia local do contrato vira a v2
// (byte a byte a do repositório), com backup. --desfazer volta a linha e o contrato v1.
// Uso: node instalar-releitura-r7.cjs <pasta-lab> <contrato-v2.mjs> [--ensaio|--preparar|--instalar|--desfazer]
'use strict';
const fs=require('fs'),path=require('path'),{createHash}=require('crypto');
const [dir,v2arq,modo='--ensaio']=process.argv.slice(2);if(!dir||!v2arq||!['--ensaio','--preparar','--instalar','--desfazer'].includes(modo))throw Error('uso: <pasta-lab> <contrato-v2.mjs> [--ensaio|--preparar|--instalar|--desfazer]');
const P=n=>path.join(dir,n),ler=n=>fs.readFileSync(P(n),'utf8'),h=s=>createHash('sha256').update(s).digest('hex');
const ORIG={r6:'consolidado-leitores-independent-hours-r6.candidate.mjs',r77b:'capture-gestor-integrado-r77b.lab.mjs',ponte:'bridge-consolidado-window-v124.mjs'};
const NOVO={r7:'consolidado-leitores-releitura-r7.candidate.mjs',r77c:'capture-gestor-integrado-r77c.lab.mjs',conf:'confirmacao-leitura-r7.mjs'};
const CONTRATO='contrato-detalhado-embalagens-r2.candidate.mjs',C_V1='e0de4c4753a672395aeac6a70919eb750f668d8e27cce629333cdb0456881de7',C_BK=CONTRATO+'.v1-antes-releitura';
const V2=fs.readFileSync(v2arq,'utf8');if(!V2.includes('const releituraProvada='))throw Error('contrato informado não é o v2');
const LINHA_ANT="'capture-gestor-integrado-r77b.lab.mjs'",LINHA_NOVA="'capture-gestor-integrado-r77c.lab.mjs'";
const troca=(s,a,b,nome)=>{const n=s.split(a).length-1;if(n!==1)throw Error('âncora '+nome+': '+n+' ocorrências');return s.replace(a,()=>b)};
const atomico=(n,s)=>{const t=P(n)+'.'+process.pid+'.tmp';fs.writeFileSync(t,s,{flag:'wx'});fs.renameSync(t,P(n))};

const CONF=`// 06/12: instante da última releitura PROVADA pela saúde do leitor nativo (só leitura). null = sem prova.
// Usa a mais antiga entre o último sucesso e o checkpoint, para nunca declarar a lista mais fresca do que as duas.
export function confirmacaoDeLeitura(s){
 const ok=x=>Number.isSafeInteger(x)&&x>=0&&x<=180;
 if(s?.verdict!=='HEALTHY'||s.recent_progress!==true||!Number.isSafeInteger(s.checked_at)||!ok(s.last_success_s)||!ok(s.checkpoint_s))return null;
 return s.checked_at-1000*Math.max(s.last_success_s,s.checkpoint_s);
}
`;
function gerar(){
 const r6=ler(ORIG.r6),r77b=ler(ORIG.r77b),nl=r6.includes('\r\n')?'\r\n':'\n';
 let r7=troca(r6,'academia=new Map(),invalidClass=null){','academia=new Map(),invalidClass=null,confirmedAt=null){','assinatura');
 r7=troca(r7," const fresh=latest!==null&&now-latest<=180000&&day===fmt.format(now);"+nl+" return {status:fresh?'OBSERVED_PARTIAL':'HISTORICAL_PARTIAL',day,latest_observed_at:latest,",
  " // 06/12 (contrato v2): também vale a releitura PROVADA pela saúde do leitor, <= 150 s na captura e no mesmo dia."+nl+" // latest_observed_at continua sendo a última MUDANÇA."+nl+" const reread=Number.isSafeInteger(confirmedAt)&&confirmedAt<=now&&now-confirmedAt<=150000&&fmt.format(confirmedAt)===day;"+nl+" const fresh=latest!==null&&(now-latest<=180000||reread)&&day===fmt.format(now);"+nl+" return {status:fresh?'OBSERVED_PARTIAL':'HISTORICAL_PARTIAL',day,latest_observed_at:latest,",'frescor');
 r7=troca(r7,'export function capture(now=Date.now(),{includeHistory=true}={}){','export function capture(now=Date.now(),{includeHistory=true,confirmedAt=null}={}){','capture');
 r7=troca(r7,'progress,academy,checkpointRead.invalidClass),h=includeHistory','progress,academy,checkpointRead.invalidClass,confirmedAt),h=includeHistory','repasse');
 let c=troca(r77b,"import {salaoModel} from './consolidado-leitores-independent-hours-r6.candidate.mjs';","import {salaoModel} from './"+NOVO.r7+"';\nimport {confirmacaoDeLeitura} from './"+NOVO.conf+"';",'import salaoModel');
 c=troca(c,"import {capture} from './consolidado-leitores-independent-hours-r6.candidate.mjs';","import {capture} from './"+NOVO.r7+"';",'import capture');
 c=troca(c,'local=capture(now,{includeHistory:false})','local=capture(now,{includeHistory:false,confirmedAt:confirmacaoDeLeitura(health)})','chamada');
 return {[NOVO.r7]:r7,[NOVO.r77c]:c,[NOVO.conf]:CONF};
}
const ponte=ler(ORIG.ponte),estado=ponte.includes(LINHA_NOVA)?'INSTALADO':ponte.includes(LINHA_ANT)?'ORIGINAL':'DESCONHECIDO';
const hc=h(ler(CONTRATO)),contrato=hc===C_V1?'V1':hc===h(V2)?'V2':'DESCONHECIDO';
const rel={modo,estado_antes:estado,contrato_antes:contrato,originais:Object.fromEntries(Object.values(ORIG).map(n=>[n,h(ler(n))]))};
if(modo==='--desfazer'){
 if(estado==='INSTALADO'){fs.copyFileSync(P(ORIG.ponte),P(ORIG.ponte+'.antes-desfazer-r7'));atomico(ORIG.ponte,troca(ponte,LINHA_NOVA,LINHA_ANT,'ponte'))}
 if(contrato==='V2'){if(h(ler(C_BK))!==C_V1)throw Error('backup do contrato v1 ausente ou diferente');atomico(CONTRATO,ler(C_BK))}
 rel.contrato_depois=h(ler(CONTRATO))===C_V1?'V1':'DESCONHECIDO';
 rel.estado_depois=ler(ORIG.ponte).includes(LINHA_ANT)?'ORIGINAL':'DESCONHECIDO';console.log(JSON.stringify(rel,null,1));return;
}
if(estado==='DESCONHECIDO'||contrato==='DESCONHECIDO')throw Error('ponte ou contrato em estado desconhecido: nada feito');
const g=gerar();rel.novos=Object.fromEntries(Object.entries(g).map(([n,s])=>[n,h(s)]));
if(modo==='--ensaio'){rel.ponte_troca=estado==='ORIGINAL'?'r77b → r77c (1 linha)':'já instalada';console.log(JSON.stringify(rel,null,1));return}
for(const [n,s] of Object.entries(g)){if(fs.existsSync(P(n))&&h(ler(n))===h(s))continue;atomico(n,s)}
for(const [n,s] of Object.entries(g))if(h(ler(n))!==h(s))throw Error('gravado difere: '+n);
if(modo==='--instalar'){const bk=P('backup-releitura-r7-20261206');fs.mkdirSync(bk,{recursive:true});for(const n of [...Object.values(ORIG),CONTRATO])if(!fs.existsSync(path.join(bk,n)))fs.copyFileSync(P(n),path.join(bk,n));
 if(contrato==='V1'){fs.copyFileSync(P(CONTRATO),P(C_BK));if(h(ler(C_BK))!==C_V1)throw Error('backup do contrato difere');atomico(CONTRATO,V2)}
 if(h(ler(CONTRATO))!==h(V2))throw Error('contrato v2 não gravado');
 if(estado==='ORIGINAL')atomico(ORIG.ponte,troca(ponte,LINHA_ANT,LINHA_NOVA,'ponte'))}
rel.contrato_depois=h(ler(CONTRATO))===C_V1?'V1':h(ler(CONTRATO))===h(V2)?'V2':'DESCONHECIDO';
rel.estado_depois=ler(ORIG.ponte).includes(LINHA_NOVA)?'INSTALADO':ler(ORIG.ponte).includes(LINHA_ANT)?'ORIGINAL':'DESCONHECIDO';rel.ponte_depois=h(ler(ORIG.ponte));console.log(JSON.stringify(rel,null,1));
