import {agora as __agoraLeitura} from './relogio-leitura.js';
import {validConsultation} from './commercial-consultation-contract.js';
// Identity display only. Never infer a Teknisa sequence or a customer from an iFood display code.
const valid=(s,re)=>typeof s==='string'&&re.test(s)?s:null;
export function orderIdentity({sequence=null,nativeSuffix=null,ifood=null,ifoodOnly=false}={}){
 const seq=valid(sequence,/^\d{3}$/),suffix=valid(nativeSuffix,/^\d{3}$/),code=valid(ifood,/^[A-Za-z0-9]{1,12}$/);
 return (ifoodOnly?'':'Comanda '+(seq??'—')+' · ')+'iFood '+(code??'—');
}
export function customerUnavailable(){return 'Cliente: consultar no Gestor';}

 // Display-only exact native reference + revision; same suffix extraction as the original Copiloto.
 // No short-code crosswalk, no change in action authority or printed_sequence contract.
const commercialCache=new WeakMap();
function commercialSequence(v,row,now){
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!Number.isSafeInteger(v.observed_at)||v.observed_at>now||now-v.observed_at>46000||!row||!valid(row.ref,/^[a-f0-9]{24}$/)||row.retido===true)return null;
 const q=v.commercial_consultation,proof=v.revision_observations;if(!Array.isArray(q?.rows)||!Array.isArray(proof?.rows))return null;
 const code=row.codigo_curto??row.code,m=q.rows.filter(x=>x.ref===row.ref);if(m.length!==1)return null;const x=m[0],r=row.revision??row.revisao;if(!valid(x.sequence,/^\d{3}$/)||x.codigo_curto!==code||x.retido!==false||r!=null&&r!==x.revision)return null;
 const context=Array.isArray(v.order_context)?v.order_context.filter(y=>y.ref===x.ref&&y.revision===x.revision&&y.native_suffix!=null):[];if(context.some(y=>y.native_suffix!==x.sequence))return null;
 let cache=commercialCache.get(v);if(!cache||cache.q!==q||cache.proof!==proof||cache.now!==now){cache={q,proof,now,ok:validConsultation(q,proof,v.observed_at,now,v.delivery)};commercialCache.set(v,cache)}return cache.ok?x.sequence:null;
}
export function confirmedSequence(v,row,now=__agoraLeitura()){const independent=commercialSequence(v,row,now);if(independent!==null)return independent;return contextSequence(v,row,now,'correspondencia_comprovada')}
// Q-049 (César, 09/12): identidade da comanda comprovada, complementos não lidos pela Teknisa. Mostra a sequência SÓ na
// identidade exibida, sempre com o aviso separado; nunca em impressão, embalagem, SAC ou ação (que usam confirmedSequence).
export function sequenceComplementsUnchecked(v,row,now=__agoraLeitura()){return confirmedSequence(v,row,now)===null?contextSequence(v,row,now,'complemento_nao_lido_pela_teknisa'):null}
function contextSequence(v,row,now,classe){

 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!Number.isSafeInteger(v.observed_at)||v.observed_at>now||now-v.observed_at>46000||v.delivery?.status!=='OBSERVED_PARTIAL'||!Number.isSafeInteger(v.delivery.latest_observed_at)||v.delivery.latest_observed_at>now||now-v.delivery.latest_observed_at>180000||!Array.isArray(v.delivery.orders)||!Array.isArray(v.order_context)||v.delivery.orders.length>250||v.order_context.length>250||!row||!valid(row.ref,/^[a-f0-9]{24}$/))return null;
 const code=valid(row.codigo_curto??row.code,/^[A-Za-z0-9]{1,12}$/);if(!code)return null;
 const native=v.delivery.orders.filter(x=>x.ref===row.ref);if(native.length!==1||v.delivery.orders.filter(x=>x.codigo_curto===code).length!==1)return null;
 const o=native[0],revision=row.revision??row.revisao??o.revisao;if(o.codigo_curto!==code||!valid(revision,/^[a-f0-9]{64}$/)||o.revisao!==revision||o.retido!==false||row.retido===true||!Number.isSafeInteger(o.observado_em)||o.observado_em>now)return null;
 const matches=v.order_context.filter(x=>x.ref===row.ref);if(matches.length!==1)return null;const c=matches[0];if(c.revision!==revision||c.match!==classe||c.action_authorized!==false||!valid(c.native_suffix,/^\d{3}$/)||v.order_context.filter(x=>x.native_suffix===c.native_suffix).length!==1)return null;return c.native_suffix;
}
export function orderIdentityFor(v,row,now=__agoraLeitura()){const ifood=row?.codigo_curto??row?.code,s=confirmedSequence(v,row,now);if(s!==null)return orderIdentity({sequence:s,ifood});
 const p=sequenceComplementsUnchecked(v,row,now);return p!==null?orderIdentity({sequence:p,ifood})+' · '+COMPLEMENTOS_NAO_CONFERIDOS:orderIdentity({sequence:null,ifood});}
export const COMPLEMENTOS_NAO_CONFERIDOS='complementos não conferidos';
