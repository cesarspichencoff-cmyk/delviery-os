import {agora as __agoraLeitura} from './relogio-leitura.js';
// Coordination of observations, not a physical production queue. Shared resources use the original Itaim rules.
import {foraDaCobrancaDeProducao} from './expedicao-observada-v124.js';
import {recursosPorTurno} from './fluxo-fisico-itaim.js';
const validStation=new Set(['combinados','duplas','enrolados','enrolados_quentes','cozinha_quentes','bar_bebidas','montagem_outros','sobremesa']);
const station=x=>x==='sushi_quentes'?'enrolados_quentes':validStation.has(x)?x:null;
const code=x=>typeof x==='string'&&/^[A-Za-z0-9.]{1,32}$/.test(x)?x.replaceAll('.',''):null;
const fresh=(x,n)=>Number.isFinite(x)&&x<=n&&n-x<=180000;
const terminal=(o,n)=>o?.gestor?.estado==='TERMINAL_RECORDED'&&['CONCLUDED','CANCELLED'].includes(o.gestor.evento)&&Number.isFinite(o.gestor.em)&&o.gestor.em<=n;
const q=x=>Number.isFinite(x)&&x>0;
const turn=n=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(n).map(x=>[x.type,x.value])),t=Number(p.hour)*60+Number(p.minute);return t>=660&&t<(['Sat','Sun'].includes(p.weekday)?990:900)?'almoco':t>=1080&&t<1380?'jantar':null};
export function coordenarObservacoes(d,s,now=__agoraLeitura()){
 const result={shared:[],verification:null,oldestTable:null,limits:{physical:false,deadline:false,release:false,capacity:false},mode:'OBSERVATION_ONLY'};
 const D=d?.status==='OBSERVED_PARTIAL'&&fresh(d.latest_observed_at,now)&&Array.isArray(d.orders)?d.orders:null,S=s?.status==='OBSERVED_SHADOW'&&fresh(s.observed_at,now)&&Array.isArray(s.mesas)&&Array.isArray(s.linhas)?s:null;
 const groups=new Map(),shared=new Map(),counts=new Map(),ids=new Set();let invalid=false;
 for(const o of D??[]){if(!o?.ref||ids.has(o.ref)||!Array.isArray(o.itens)){invalid=true;break}ids.add(o.ref);if(o.codigo_curto)counts.set(o.codigo_curto,(counts.get(o.codigo_curto)??0)+1)}
 if(invalid)return result;
 for(const o of D??[]){
  if(terminal(o,now)||foraDaCobrancaDeProducao(o,now))continue;
  const stations=new Set(o.itens.map(i=>station(i.praca_referencia)).filter(Boolean));
  const qualified=o.retido===false&&!!o.codigo_curto&&counts.get(o.codigo_curto)===1&&o.itens.length>0&&o.itens.every(i=>station(i.praca_referencia)&&q(i.quantidade)&&(code(i.codigo_arvore)||code(i.sku)));
  for(const i of o.itens){const p=station(i.praca_referencia);if(!p)continue;
   const z=shared.get(p)??{station:p,deliveryOrders:new Set(),deliveryUnits:0,salonTables:new Set(),salonUnits:0,deliveryLines:0,salonLines:0};shared.set(p,z);z.deliveryOrders.add(o.ref);z.deliveryLines++;if(q(i.quantidade))z.deliveryUnits+=i.quantidade;
   if(!qualified||stations.size<2)continue;
   const tree=code(i.codigo_arvore),k=p+'|'+(tree?'tree:'+tree:'native:'+code(i.sku)),g=groups.get(k)??{station:p,sku:tree??code(i.sku),product:i.produto??null,orders:new Map(),units:0};groups.set(k,g);g.units+=i.quantidade;g.orders.set(o.ref,{ref:o.ref,code:o.codigo_curto,otherStations:[...stations].filter(x=>x!==p)});
  }
 }
 const tableIds=new Set(S?.mesas.map(x=>x.mesa)??[]);if(S&&tableIds.size===S.mesas.length){
  for(const i of S.linhas){if(!tableIds.has(i.mesa)||!q(i.quantidade))continue;const p=i.praca==='Sushi Quentes · referência'?'enrolados_quentes':station(i.praca_referencia);if(!p)continue;const z=shared.get(p)??{station:p,deliveryOrders:new Set(),deliveryUnits:0,salonTables:new Set(),salonUnits:0,deliveryLines:0,salonLines:0};shared.set(p,z);z.salonTables.add(i.mesa);z.salonLines++;z.salonUnits+=i.quantidade}
  const candidates=S.mesas.filter(x=>Number.isFinite(x.abertura)&&x.abertura<=S.observed_at).map(x=>({mesa:x.mesa,abertura:x.abertura,oldestLaunch:S.linhas.filter(i=>i.mesa===x.mesa&&Number.isFinite(i.lancado)&&i.lancado>=x.abertura&&i.lancado<=S.observed_at).reduce((v,i)=>Math.min(v,i.lancado),Infinity)})).filter(x=>Number.isFinite(x.oldestLaunch)).sort((a,b)=>a.oldestLaunch-b.oldestLaunch||a.mesa-b.mesa);
  if(candidates.length)result.oldestTable={...candidates[0],minutesSinceLaunch:Math.floor((now-candidates[0].oldestLaunch)/60000),kind:'TEMPO_DESDE_LANCAMENTO_NAO_ESPERA',served:null};
 }
 const rule=recursosPorTurno(turn(now));if(rule&&D&&S){const common=new Set([rule.cozinha.id,rule.sushiQuentes.id]);result.shared=[...shared.values()].filter(x=>common.has(x.station)&&x.deliveryOrders.size&&x.salonTables.size).map(x=>({station:x.station,deliveryOrders:x.deliveryOrders.size,deliveryUnits:x.deliveryUnits,salonTables:x.salonTables.size,salonUnits:x.salonUnits,combinedTotal:null,pressure:null})).sort((a,b)=>b.deliveryOrders-a.deliveryOrders||b.salonTables-a.salonTables||a.station.localeCompare(b.station))}
 const candidates=[...groups.values()].filter(x=>x.orders.size>=2).sort((a,b)=>b.orders.size-a.orders.size||a.station.localeCompare(b.station)||a.sku.localeCompare(b.sku));
 if(candidates.length){const g=candidates[0];result.verification={station:g.station,sku:g.sku,product:g.product,orders:[...g.orders.values()],count:g.orders.size,units:g.units,releasePotential:null,kind:'CONFERENCIA_DE_DEPENDENCIA',actionAuthorized:false}}
 return result;
}
