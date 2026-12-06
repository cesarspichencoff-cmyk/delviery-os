import {agora as __agoraLeitura} from './relogio-leitura.js';
// Observed evidence after an orientation. No claim of causality or physical completion.
export function evidenceChange(before,after,now=__agoraLeitura()){
 const ok=v=>v?.schema==='deliveryos-real-viewmodels@1'&&v.unit==='ITAIM'&&v.demonstracao===false&&v.operational_authority===false&&Number.isFinite(v.observed_at);
 if(!ok(before)||!ok(after)||after.observed_at<=before.observed_at||after.observed_at>now||now-after.observed_at>180000||after.observed_at-before.observed_at>180000)return null;
 const a=before.delivery,b=after.delivery;
 if(a?.status!=='OBSERVED_PARTIAL'||b?.status!=='OBSERVED_PARTIAL'||!Array.isArray(a.orders)||!Array.isArray(b.orders))return null;
 const prev=new Map(a.orders.map(o=>[o.ref,o])),next=new Map(b.orders.map(o=>[o.ref,o]));if(prev.size!==a.orders.length||next.size!==b.orders.length)return null;
 let cleared=0,mapping=0,missing=0,revisions=0;
 for(const [ref,x]of prev){const y=next.get(ref);if(!y){missing++;continue}if(x.revisao===y.revisao||!Number.isFinite(x.observado_em)||!Number.isFinite(y.observado_em)||y.observado_em<=x.observado_em)continue;revisions++;
 if(x.retido===true&&y.retido===false)cleared++;
 // Count only exact line shape (same code and quantity at every position).
 const old=x.itens,newItems=y.itens;if(Array.isArray(old)&&Array.isArray(newItems)&&old.length===newItems.length&&old.every((i,k)=>i.sku&&i.sku===newItems[k].sku&&i.quantidade!==null&&i.quantidade===newItems[k].quantidade))for(let k=0;k<old.length;k++)if(!old[k].praca_referencia&&newItems[k].praca_referencia)mapping++;
 }
 return {from:before.observed_at,to:after.observed_at,revisions,cleared,mapping,missing,causalEffect:null,physicalCompletion:null};
}
