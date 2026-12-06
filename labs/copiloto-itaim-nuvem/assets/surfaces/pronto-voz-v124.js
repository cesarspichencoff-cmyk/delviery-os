import {agora as __agoraLeitura} from './relogio-leitura.js';
// Dedicated explicit action mode, separate from ordinary search. Number only, or "pronto" + number.
const words={zero:'0',um:'1',uma:'1',dois:'2',duas:'2',tres:'3',quatro:'4',cinco:'5',seis:'6',meia:'6',sete:'7',oito:'8',nove:'9'};
export function parseReadyVoice(text,confidence){
 if(!Number.isFinite(confidence)||confidence<.90||typeof text!=='string'||text.length>100)return null;
 const s=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[.!?]$/,'').replace(/^(?:dar pronto|pronto)\s+/,'');
 if(/^\d{3,12}$/.test(s))return s;
 const parts=s.split(/\s+/);if(parts.length<3||parts.length>12||parts.some(x=>!Object.hasOwn(words,x)&&!/^\d$/.test(x)))return null;
 return parts.map(x=>words[x]??x).join('');
}
export function readyCommandFor(v,code,now=__agoraLeitura()){
 if(!/^\d{3,12}$/.test(code??'')||v?.demonstracao!==false||v.unit!=='ITAIM'||v.delivery?.status!=='OBSERVED_PARTIAL'||!Number.isFinite(v.delivery.latest_observed_at)||v.delivery.latest_observed_at>now||now-v.delivery.latest_observed_at>30000||!Array.isArray(v.delivery.orders))return null;
 const rows=v.delivery.orders.filter(o=>o.codigo_curto===code);if(rows.length!==1)return null;
 const o=rows[0];if(o.retido!==false||o.gestor?.estado==='TERMINAL_RECORDED'||o.andamento?.state==='READY_RECORDED'||o.andamento?.state==='DEPARTURE_RECORDED'||!(/^[a-f0-9]{24}$/.test(o.ref??''))||!(/^[a-f0-9]{64}$/.test(o.revisao??'')))return null;
 return {code,ref:o.ref,revision:o.revisao};
}
export const readyMessage=(r)=>({BLOCKED:'Pronto automático ainda não autorizado nesta instalação.',INVALID:'Comando inválido.',IDENTITY_AMBIGUOUS:'Pedido não identificado de forma única.',SOURCE_UNAVAILABLE:'Fonte atual indisponível.',REVISION_OR_ELIGIBILITY_BLOCKED:'Pedido alterado ou não elegível.',ALREADY_READY:'O iFood já registra pronto.',NOT_APPLICABLE:'Pronto não se aplica ao estado atual.',ACCEPTED:'Pedido de pronto aceito pelo iFood. Aguardando confirmação.',CONFIRMED:'Pronto confirmado pelo evento do iFood.',REJECTED:'O iFood recusou a ação.',UNCERTAIN:'Retorno incerto. Não repetir; conferir no Gestor.'})[r?.state]??'Estado desconhecido. Confira no Gestor.';
