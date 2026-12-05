// Revisão César 05/12 (c): estabilidade da leitura + faixa "O que merece atenção" + assistente + sequência na impressão.
// Aplica sobre o rascunho revisao-turno-0512-b (que já trouxe garçom no salão, item único e painéis de referência).
// Cada troca exige a âncora exata uma única vez; se faltar, para sem escrever nada.
'use strict';
const fs=require('fs'),path=require('path');
const dir=process.argv[2];if(!dir)throw Error('uso: node aplicar.cjs <pasta-assets>');
const files=new Map();const get=f=>{if(!files.has(f))files.set(f,fs.readFileSync(path.join(dir,f),'utf8'));return files.get(f)};
function swap(f,a,b,count=1){const s=get(f);const n=s.split(a).length-1;if(n!==count)throw Error(f+': âncora encontrada '+n+'x (esperado '+count+'): '+a.slice(0,90));files.set(f,s.split(a).join(b))}
const main='operacao-real.js';

// 1. Lente de leitura: toda a tela é avaliada no instante em que o leitor capturou o pacote (máx. +5 s),
//    não no relógio do celular. Os prazos de validade (30 s, 90 s, 180 s) passam a medir a fonte, não o atraso da rede.
swap(main,'function render(){\n',`const LENS_MARGIN_MS=5000,HOLD_MS=10*60_000,STALE_LABEL_MS=75_000,PRINT_AGE_MS=46000;
let readFailingSince=null;
function lensNow(real){const v=data;if(!v||!Number.isSafeInteger(v.observed_at)||v.observed_at>real+10_000)return null;return Math.min(real,v.observed_at+LENS_MARGIN_MS)}
function holdOrDrop(){const real=Date.now();if(readFailingSince===null)readFailingSince=real;
 if(!data||!Number.isSafeInteger(data.observed_at)||real-data.observed_at>HOLD_MS||queueCalendar.format(data.observed_at)!==queueCalendar.format(real)){data=null;return false}return true}
let lensBusy=false;
function render(){
 if(lensBusy)return renderLens0();
 const realNow=Date.now,real=realNow(),lens=lensNow(real);
 lensBusy=true;if(lens!==null)Date.now=()=>lens;
 try{renderLens0()}finally{Date.now=realNow;lensBusy=false}
 const v=data,age=v&&Number.isSafeInteger(v.observed_at)?real-v.observed_at:null;
 const stale=!sessionUnavailable&&!exiting&&age!==null&&(age>STALE_LABEL_MS||readFailingSince!==null);
 document.body.dataset.leitura=stale?'anterior':v?'atual':'sem';
 if(stale)$('real-status').textContent='Última leitura às '+clockS(v.observed_at)+' · reconectando ao leitor';
 else if(!v&&readFailingSince!==null&&!sessionUnavailable)$('real-status').textContent='Leitor sem resposta desde '+clockS(readFailingSince)+'.';
 clearTimeout(staleTimer);if(v&&!stale&&age!==null)staleTimer=setTimeout(render,Math.max(1000,STALE_LABEL_MS-age+500));
 else if(v&&stale)staleTimer=setTimeout(render,15000);
 try{assistant.update(v,lens??real,!stale)}catch{}
}
let staleTimer=null;
const clockS=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(t);
function renderLens0(){
`);
// 2. Falha passageira não apaga a tela: segura a última leitura (até 10 min, mesmo dia), com o horário à vista.
swap(main,'}else{data=null;recentReadFailures++;','}else{holdOrDrop();recentReadFailures++;');
swap(main,"catch{data=null;historicalReference=null;recentReadFailures++;$('real-status').textContent='Conexão interrompida. Tentando reconectar.';}",
 "catch{holdOrDrop();historicalReference=null;recentReadFailures++;$('real-status').textContent='Conexão interrompida. Tentando reconectar.';}");
swap(main,"recentReadFailures=0;change=evidenceChange(data,v);","recentReadFailures=0;readFailingSince=null;change=evidenceChange(data,v);");
swap(main,'const REFRESH_MS=23000,MAX_LOCAL_AGE_MS=46000;','const REFRESH_MS=23000,MAX_LOCAL_AGE_MS=10*60_000;');
// Impressão continua exigindo leitura recente de verdade (46 s desde o último sucesso).
swap(main,"createSelectivePrint({read:()=>data&&performance.now()-received<=MAX_LOCAL_AGE_MS?data:null","createSelectivePrint({read:()=>data&&performance.now()-received<=PRINT_AGE_MS?data:null");
swap(main,"if(data&&performance.now()-received<=MAX_LOCAL_AGE_MS&&relatorioObservado(data))window.print()","if(data&&performance.now()-received<=PRINT_AGE_MS&&relatorioObservado(data))window.print()");
// A revisão reobservada não se autodestrói mais 30 s depois: redesenha com a lente.
swap(main,"revisionExpiry=setTimeout(()=>content.querySelector('[data-revision-observations]')?.remove(),Math.max(0,until-Date.now()+1))","revisionExpiry=setTimeout(render,Math.max(1000,until-Date.now()+1))");
// Sessão encerrada ou expirada limpa também o assistente.
swap(main,"selectivePrint.invalidate();sessionUnavailable=true;clearOverview();","selectivePrint.invalidate();sessionUnavailable=true;readFailingSince=null;assistant.clear();clearOverview();");

// 3. Assistente do turno (mascote) e faixa de atenção.
swap(main,"import {attentionStrip} from './surfaces/turno-alertas.js';","import {attentionStrip} from './surfaces/turno-alertas.js';\nimport {createAssistant} from './surfaces/assistente-turno.js';\nconst assistant=createAssistant();");
// Na tela Agora a faixa fica logo abaixo do mapa principal (antes estava acima, junto do resumo do dia).
swap(main,'const parts=map+noCurrentData(v)+lastGoodR88.view(v);','const parts=map+attentionStrip(v)+noCurrentData(v)+lastGoodR88.view(v);');
swap(main,'updateAgora(content,overviewToday(v)+attentionStrip(v)+parts)','updateAgora(content,overviewToday(v)+parts)');
swap(main,'updateAgora(content,overviewToday(v)+attentionStrip(v)+h)','updateAgora(content,overviewToday(v)+h.replace(\'<details id="agora-prioridade"\',attentionStrip(v)+\'<details id="agora-prioridade"\'))');

for(const [f,s] of files)fs.writeFileSync(path.join(dir,f),s);
console.log(JSON.stringify({ok:true,changed:[...files.keys()]}));
