import {agora as __agoraLeitura} from './relogio-leitura.js';
// Shared wire and browser validation. A reference is not readiness, a bag, or an instruction to print.
const rules=Object.freeze({'9.15.00.060.00':{box:'750',temperature:'frio'},'9.65.00.010.00':{box:'1500',temperature:'quente'}});
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const fresh=(x,now)=>Number.isSafeInteger(x)&&x>0&&x<=now&&now-x<=180000;
const fields='action_authorized bag_count box box_count_reference classification_block_retained code kit_count physical_count print_authorized ref revision schema source temperature unit'.split(' ').sort().join('|');
export function validBoxReferences(a,d,now,advice=[]){
 if(!Array.isArray(a)||a.length>250||d?.status!=='OBSERVED_PARTIAL'||!fresh(d.latest_observed_at,now)||!Array.isArray(d.orders)||d.orders.length>250)return false;
 if(d.orders.some(o=>!o||typeof o!=='object'||!hex(o.ref,24))||Array.isArray(advice)&&advice.some(x=>!x||typeof x!=='object'))return false;const rows=new Map(d.orders.map(o=>[o.ref,o])),seen=new Set(),advised=new Set((Array.isArray(advice)?advice:[]).map(x=>x.ref));if(rows.size!==d.orders.length)return false;
 for(const x of a){
  if(!x||Object.keys(x).sort().join('|')!==fields||!Object.hasOwn(rules,x.code)||!hex(x.ref,24)||!hex(x.revision,64)||seen.has(x.ref)||advised.has(x.ref))return false;
  const o=rows.get(x.ref),r=rules[x.code];
  if(x.schema!=='deliveryos-box-reference-review@1'||x.unit!=='ITAIM'||x.source!=='HUMAN_CONFIRMED_CODE_20261126'||x.box!==r.box||x.temperature!==r.temperature||x.box_count_reference!==1||x.classification_block_retained!==true||x.kit_count!==null||x.bag_count!==null||x.physical_count!==null||x.action_authorized!==false||x.print_authorized!==false)return false;
  if(!o||o.revisao!==x.revision||!fresh(o.observado_em,now)||![true,false].includes(o.retido)||o.gestor?.estado==='TERMINAL_RECORDED'||['READY_RECORDED','DEPARTURE_RECORDED','READY_HISTORY_ONLY'].includes(o.andamento?.state)||o.embalagem!=null||!Array.isArray(o.itens)||o.itens.length!==1)return false;
  const i=o.itens[0];if(typeof i?.codigo_arvore!=='string'||i.codigo_arvore.replaceAll('.','')!==x.code.replaceAll('.','')||i.quantidade!==1)return false;seen.add(x.ref);
 }return true;
}
export function boxReferencesByRevision(v,now=__agoraLeitura()){
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!fresh(v.observed_at,now)||!validBoxReferences(v.box_references,v.delivery,now,v.packaging_advice))return new Map();
 return new Map(v.box_references.map(x=>[x.ref+'|'+x.revision,x]));
}
export function boxReferenceText(x){if(!x)return '';return '<p data-box-reference><strong>Caixa '+x.box+' · referência confirmada</strong> ('+(x.temperature==='frio'?'fria':'quente')+'). Classificação da produção ainda pendente. Kits e sacolas a conferir; sem liberação de preparo ou impressão.</p>'}
export function boxReferenceView(v,now=__agoraLeitura()){
 const a=boxReferencesByRevision(v,now);if(!a.size)return '';return '<section class="real-card" data-box-references><h2>Caixas de referência · conferir</h2><p>Sugestão de embalagem.</p>'+v.delivery.orders.map(o=>{const x=a.get(o.ref+'|'+o.revisao);return x?'<article><a href="#/copiloto?unidade=ITAIM&menu=delivery&ref='+x.ref+'">Consultar comanda</a>'+boxReferenceText(x)+'</article>':''}).join('')+'</section>';
}