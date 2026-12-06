import {agora as __agoraLeitura} from './relogio-leitura.js';
import {confirmedSequence} from './order-identity-r60.js';
import {trimConsultation} from './commercial-consultation-contract.js';
import {regraDeVolumes} from './volumes-academia-v124.js';
const store=new Set(['PLACED','CONFIRMED','GOING_TO_ORIGIN','ARRIVED_AT_ORIGIN','READY_TO_PICKUP']);
export function reviewRule(r){
 const rule=regraDeVolumes({retido:r.retido,embalagem:r.packaging,academia:r.academia});
 return rule;
}
export function bagReport(v,now=__agoraLeitura()){
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!Number.isSafeInteger(v.observed_at)||v.observed_at>now||now-v.observed_at>46000)return null;
 const q=trimConsultation(v.commercial_consultation,v.revision_observations,v.observed_at,now,v.delivery);if(!q)return null;
 const codes=new Map();for(const r of q.rows)if(r.codigo_curto)codes.set(r.codigo_curto,(codes.get(r.codigo_curto)??0)+1);
 const rows=[];let verified=0,excluded=0,conflicts=0,unknown=0;
 for(const r of q.rows){
 if(!r.codigo_curto||codes.get(r.codigo_curto)!==1||r.retido!==false||!r.provider||!store.has(r.provider.event)||r.provider.match!=='correspondencia_comprovada'){excluded++;continue}
 if(!r.academia){unknown++;continue}
 const rule=reviewRule(r);verified++;
 if(rule.group==='RULE_CONFLICT'){conflicts++;rows.push({code:r.codigo_curto,sequence:confirmedSequence(v,r,now),label:'Regras divergentes · conferir',quantity:null,detail:'Não há quantidade autorizada.',note:false});continue}
 if(rule.group==='MULTIPLE_RULE'){rows.push({multiple:true,code:r.codigo_curto,sequence:confirmedSequence(v,r,now),label:rule.count!==null?rule.count+' sacolas de referência':'Mínimo de '+rule.minimum+' sacolas de referência',quantity:null,detail:rule.reason??'Conferir montagem',note:false});continue}
 if(rule.group==='MEASURE_EXTERNAL_BAGS'){rows.push({code:r.codigo_curto,sequence:confirmedSequence(v,r,now),label:'Separação interna · conferir sacolas externas',quantity:null,detail:'Quente/frio não determina outra sacola.',note:false});continue}
 if(rule.group==='UNKNOWN'){unknown++;rows.push({code:r.codigo_curto,sequence:confirmedSequence(v,r,now),label:'Regra inconclusiva · conferir',quantity:null,detail:'Quantidade física desconhecida.',note:false})}
 }
 if(!verified)return null;
 return {rows,at:Math.min(...v.revision_observations.rows.map(x=>x.reobserved_before)),notice:'Regras documentais da Academia por revisão reconfirmada. '+verified+' pedido(s) com regra disponível; '+excluded+' excluído(s) por identidade, retenção ou estado; '+unknown+' sem regra conclusiva; '+conflicts+' divergência(s). Cobertura parcial. Não comprova número físico de sacolas, kits ou fechamento.'};
}
