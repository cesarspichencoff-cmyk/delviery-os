import {agora as __agoraLeitura} from './relogio-leitura.js';
// Freshness of source progress is independent of freshness of an order snapshot.
export function deliveryHealth(v,now=__agoraLeitura()){
 const h=v?.delivery_health,elapsed=Number.isFinite(h?.checked_at)&&h.checked_at<=now?Math.ceil((now-h.checked_at)/1000):Infinity;
 const verdict=h&&['HEALTHY','DEGRADED','STALLED','DOWN','FATAL','UNKNOWN'].includes(h.verdict)&&elapsed<=180?h.verdict:'UNKNOWN';
 const recent=verdict==='HEALTHY'&&h.recent_progress===true&&[h.heartbeat_s,h.last_success_s,h.checkpoint_s].every(x=>Number.isSafeInteger(x)&&x>=0)&&h.heartbeat_s+elapsed<=30&&h.last_success_s+elapsed<=180&&h.checkpoint_s+elapsed<=180;
 return {verdict,recent,checked_at:verdict==='UNKNOWN'?null:h.checked_at,last_success_s:recent?h.last_success_s+elapsed:null};
}
