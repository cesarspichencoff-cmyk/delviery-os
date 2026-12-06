import {agora as __agoraLeitura} from './relogio-leitura.js';
// Report on the exact observation only. Separate populations and unknown from zero.
import {consultaPrazos} from './consulta-prazos-v124.js';
import {composicaoObservada} from './composicao-observada-v124.js';
import {expedicaoObservada} from './expedicao-observada-v124.js';
const fresh=(t,n)=>Number.isSafeInteger(t)&&t>0&&t<=n&&n-t<=180000;
export function relatorioObservado(v,n=__agoraLeitura()){
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!fresh(v.observed_at,n))return null;
 const d=v.delivery,s=v.salao,p=consultaPrazos(d,n),c=composicaoObservada(d,n),e=expedicaoObservada(d,n);
 let delivery=null,salon=null;
 if(p&&c&&e&&p.retained===c.retained&&c.retained===e.retained){delivery={observedAt:d.latest_observed_at,retained:p.retained,terminal:c.terminalCount,compositionKnown:c.groups.reduce((v,g)=>v+g.orders.length,0),compositionUnknown:c.unknown.length,deadlineDue:p.groups.VENCIDO.length,deadlineNext:p.groups.PROXIMO.length,readyAfter:p.groups.PRONTO_DEPOIS.length,readyWithin:p.groups.PRONTO_DENTRO.length,readyLastEvent:e.groups.READY_RECORDED.length}}
 if(s?.status==='OBSERVED_SHADOW'&&fresh(s.observed_at,n)&&Array.isArray(s.mesas)&&Array.isArray(s.linhas)&&new Set(s.mesas.map(m=>m.mesa)).size===s.mesas.length){const ids=new Set(s.mesas.map(m=>m.mesa));if(s.linhas.every(i=>ids.has(i.mesa)&&Number.isFinite(i.quantidade)&&i.quantidade>0))salon={observedAt:s.observed_at,tables:s.mesas.length,people:s.mesas.every(m=>Number.isSafeInteger(m.pessoas)&&m.pessoas>=0)?s.mesas.reduce((a,m)=>a+m.pessoas,0):null,units:s.linhas.reduce((a,i)=>a+i.quantidade,0),pending:s.pending??null,conflicts:s.conflicts??null}}
 if(!delivery&&!salon)return null;
 return {observedAt:v.observed_at,delivery,salon,coverage:false,dailyTotal:null,combinedTotal:null,physical:null,official:false};
}
