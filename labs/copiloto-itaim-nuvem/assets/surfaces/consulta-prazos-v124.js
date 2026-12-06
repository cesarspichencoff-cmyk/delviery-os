import {agora as __agoraLeitura} from './relogio-leitura.js';
// Provider deadline consultation, not a measured physical production queue.
import {prazoVisivel} from './prazos-v124.js';
import {foraDaCobrancaDeProducao} from './expedicao-observada-v124.js';
const valid=(x,n)=>Number.isSafeInteger(x)&&x>0&&x<=n;
export function consultaPrazos(d,n=__agoraLeitura()){
 if(d?.status!=='OBSERVED_PARTIAL'||!valid(d.latest_observed_at,n)||n-d.latest_observed_at>180000||!Array.isArray(d.orders)||d.orders.length>250)return null;
 const codes=new Map(),refs=new Set(),groups={VENCIDO:[],PROXIMO:[],FUTURO:[],PRONTO_DEPOIS:[],PRONTO_DENTRO:[],ENCERRADO:[],A_CONFERIR:[]};
 for(const o of d.orders){if(typeof o?.ref!=='string'||refs.has(o.ref)||!Array.isArray(o.itens))return null;refs.add(o.ref);if(o.codigo_curto)codes.set(o.codigo_curto,(codes.get(o.codigo_curto)??0)+1)}
 for(const o of d.orders){const p=prazoVisivel(o,n),safe=o.retido===false&&o.codigo_curto&&codes.get(o.codigo_curto)===1,closed=o.gestor?.estado==='TERMINAL_RECORDED';
 const confirmed=p?.ready!==null&&p?.ready!==undefined;
 let group='A_CONFERIR';
 if(!safe)group='A_CONFERIR';
 else if(o.gestor?.evento==='CANCELLED')group='ENCERRADO';
 else if(confirmed)group=p.deltaMs>0?'PRONTO_DEPOIS':'PRONTO_DENTRO';
 else if(closed||foraDaCobrancaDeProducao(o,n))group='ENCERRADO';
 else if(p&&p.evidence&&p.attention)group='VENCIDO';
 else if(p&&p.evidence&&p.deadline>n&&['CONFIRMED','PREPARATION_STARTED','ASSIGN_DRIVER'].includes(o.prazo?.claim))group=p.deadline-n<=300000?'PROXIMO':'FUTURO';
 const stations=[...new Set(o.itens.map(i=>i.praca_referencia).filter(Boolean))];
 groups[group].push({ref:o.ref,code:o.codigo_curto,deadline:p?.deadline??null,ready:p?.ready??null,evidence:p?.evidence??null,stations,unmapped:o.itens.some(i=>!i.praca_referencia)});
 }
 for(const rows of Object.values(groups))rows.sort((a,b)=>(a.deadline??Infinity)-(b.deadline??Infinity)||a.ref.localeCompare(b.ref));
 const byStation=new Map();for(const o of groups.VENCIDO)for(const k of o.stations)byStation.set(k,(byStation.get(k)??0)+1);
 return {groups,byStation:[...byStation].map(([station,count])=>({station,count})).sort((a,b)=>b.count-a.count||a.station.localeCompare(b.station)),retained:d.orders.length,coverage:false,physicalAttribution:null};
}
