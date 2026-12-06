import {agora as __agoraLeitura} from './relogio-leitura.js';
// An iFood-recorded deadline is not a physical-stage measurement or an active order guarantee.
const good=(x,n)=>Number.isSafeInteger(x)&&x>0&&x<=n;
export function prazoVisivel(o,now=__agoraLeitura()){
 const p=o?.prazo;if(!p||p.kind!=='PROVIDER_RECORDED_TIMING'||p.physical!==null||!good(p.inicio,now)||!good(p.latest,now)||!Number.isSafeInteger(p.deadline)||p.deadline-p.inicio<60000||p.deadline-p.inicio>14400000||o.gestor?.evento==='CANCELLED')return null;
 if(p.ready!==null){if(!good(p.ready,now)||p.ready<p.inicio)return null;return {deadline:p.deadline,ready:p.ready,classification:p.ready<=p.deadline?'READY_WITHIN_RECORDED':'READY_AFTER_RECORDED',deltaMs:p.ready-p.deadline,attention:false,physical:null}}
 const terminal=o.gestor?.estado==='TERMINAL_RECORDED'||['CANCELLED','CONCLUDED','DISPATCHED','COLLECTED','ARRIVED_AT_DESTINATION','DELIVERED','READY_TO_PICKUP'].includes(p.claim);
 const cache=p.cache_preparation,cacheFresh=cache?.basis==='CACHE_ONLY'&&good(cache.cache_written_at,now)&&now-cache.cache_written_at<=90000&&good(cache.confirmed_at,now)&&now-cache.confirmed_at<=7200000&&now-p.inicio<=7200000;
 const recentEvent=['CONFIRMED','PREPARATION_STARTED'].includes(p.claim)&&now-p.latest<=180000;
 const attention=!terminal&&o.retido===false&&(recentEvent||cacheFresh)&&p.deadline<=now;
 return {deadline:p.deadline,ready:null,classification:'NO_READY_OBSERVED',deltaMs:null,attention,evidence:recentEvent?'RECENT_PROVIDER_EVENT':cacheFresh?'RECENT_CACHE_ONLY':null,physical:null};
}
export function conferirPrazos(d,now=__agoraLeitura()){
 if(d?.status!=='OBSERVED_PARTIAL'||!good(d.latest_observed_at,now)||now-d.latest_observed_at>180000||!Array.isArray(d.orders))return null;
 const ids=new Set(),codes=new Map();for(const o of d.orders){if(!o.ref||ids.has(o.ref))return null;ids.add(o.ref);if(o.codigo_curto)codes.set(o.codigo_curto,(codes.get(o.codigo_curto)??0)+1)}
 const rows=d.orders.map(o=>({o,p:prazoVisivel(o,now)})).filter(x=>x.p?.attention&&x.o.codigo_curto&&codes.get(x.o.codigo_curto)===1).sort((a,b)=>a.p.deadline-b.p.deadline||a.o.ref.localeCompare(b.o.ref));
 return rows.length?{ref:rows[0].o.ref,code:rows[0].o.codigo_curto,deadline:rows[0].p.deadline,evidence:rows[0].p.evidence,count:rows.length,physical:null}:null;
}
