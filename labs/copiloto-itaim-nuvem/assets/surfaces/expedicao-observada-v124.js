import {agora as __agoraLeitura} from './relogio-leitura.js';
// Expedição: provider event claims, not physical custody or live carrier location.
const good=(t,n)=>Number.isSafeInteger(t)&&t>0&&t<=n;
export function andamentoObservado(o,now=__agoraLeitura()){
 const x=o?.andamento;
 if(o?.gestor?.estado==='TERMINAL_RECORDED'||!x||x.basis!=='PROVIDER_EVENT_EXACT_REVISION'||x.physical!==null||!['READY_RECORDED','DEPARTURE_RECORDED','READY_HISTORY_ONLY'].includes(x.state)||!good(x.ready_at,now)||!good(x.last_at,now)||x.last_at<x.ready_at||x.state==='READY_RECORDED'&&x.ready_at!==x.last_at)return null;
 return {...x,recentEvent:now-x.last_at<=180000,physical:null};
}
// Only strict complete commercial match changes the production verification candidate.
// A ready record with a later unclassified event must not suppress a check.
export function foraDaCobrancaDeProducao(o,now=__agoraLeitura()){
 const a=andamentoObservado(o,now);return o?.retido===false&&a?.match==='correspondencia_comprovada'&&['READY_RECORDED','DEPARTURE_RECORDED'].includes(a.state);
}
export function expedicaoObservada(d,now=__agoraLeitura()){
 if(d?.status!=='OBSERVED_PARTIAL'||!good(d.latest_observed_at,now)||now-d.latest_observed_at>180000||!Array.isArray(d.orders)||d.orders.length>250)return null;
 const ids=new Set(),codes=new Map(),groups={READY_RECORDED:[],DEPARTURE_RECORDED:[],READY_HISTORY_ONLY:[],UNKNOWN:[]};let closed=0;
 for(const o of d.orders){if(typeof o?.ref!=='string'||ids.has(o.ref))return null;ids.add(o.ref);if(o.codigo_curto)codes.set(o.codigo_curto,(codes.get(o.codigo_curto)??0)+1)}
 for(const o of d.orders){if(o.gestor?.estado==='TERMINAL_RECORDED'){closed++;continue}const a=andamentoObservado(o,now),k=o.retido===false&&o.codigo_curto&&codes.get(o.codigo_curto)===1&&a?a.state:'UNKNOWN';groups[k].push({ref:o.ref,code:o.codigo_curto,revision:o.revisao,event:k==='UNKNOWN'?null:a});}
 for(const rows of Object.values(groups))rows.sort((a,b)=>(a.event?.ready_at??Infinity)-(b.event?.ready_at??Infinity)||a.ref.localeCompare(b.ref));
 return {groups,closed,retained:d.orders.length,coverage:false,physicalQueue:null,gps:null,actionAuthorized:false};
}
