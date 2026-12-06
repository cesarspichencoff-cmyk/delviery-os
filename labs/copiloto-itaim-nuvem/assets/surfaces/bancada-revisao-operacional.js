import {agora as __agoraLeitura} from './relogio-leitura.js';
// Read-only Boqueta review. Never a physical queue or a receipt.
const labels={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem',sobremesa:'Sobremesa'};
const hex=(x,n)=>typeof x==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(x);
const age=(x,n,m)=>Number.isSafeInteger(x)&&x>0&&x<=n&&n-x<=m;
const allowed=new Set(['CROSSWALK','IDENTITY_OR_REVISION','CACHE_STALE','TIME_IDENTITY','PROVIDER_CHRONOLOGY','ORDER_EXCEPTION','LINE_COMPLETENESS','STATION_MAPPING','ORDER_NOTES_UNPROVEN','OPTIONS_OR_LINE_IDENTITY','LINE_IDENTITY','NOTES_DIVERGE','PROVIDER_READY_OR_TERMINAL','LIFECYCLE_UNPROVEN','CONTENT_MATCH_NOT_PHYSICAL','UNAVAILABLE']);
export function reviewBancada(v,now=__agoraLeitura()){
 const d=v?.delivery,empty={available:false,matched:[],review:[],excluded:null,observed:null,physicalAuthority:false};
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||d?.status!=='OBSERVED_PARTIAL'||!age(d.latest_observed_at,now,30000)||!Array.isArray(d.orders)||d.orders.length>250||!Array.isArray(v.order_context)||v.order_context.length>250)return empty;
 const counts=new Map(),refs=new Map(),contexts=new Map();
 for(const o of d.orders){if(!o||!hex(o.ref,24)||!hex(o.revisao,64)||refs.has(o.ref))return empty;refs.set(o.ref,o);counts.set(o.codigo_curto,(counts.get(o.codigo_curto)??0)+1)}
 for(const x of v.order_context){if(!x||!hex(x.ref,24)||!hex(x.revision,64)||contexts.has(x.ref)||x.action_authorized!==false||x.printed_sequence!==null||x.bancada_review!==undefined&&!allowed.has(x.bancada_review))return empty;const o=refs.get(x.ref);if(!o||o.revisao!==x.revision)return empty;contexts.set(x.ref,x)}
 const result={...empty,available:true,excluded:0,observed:d.orders.length};
 for(const o of d.orders){const x=contexts.get(o.ref),state=x?.bancada_review;
 if(o.gestor?.estado==='TERMINAL_RECORDED'||['READY_RECORDED','DEPARTURE_RECORDED'].includes(o.andamento?.state)||state==='PROVIDER_READY_OR_TERMINAL'){result.excluded++;continue}
 const code=typeof o.codigo_curto==='string'&&/^[0-9A-Za-z]{1,12}$/.test(o.codigo_curto)?o.codigo_curto:null,base={ref:o.ref,revision:o.revisao,code,physicalState:null};
 const parts=new Map();let unmapped=false;
 if(!Array.isArray(o.itens)||!o.itens.length||o.itens.length>200)unmapped=true;
 else for(const i of o.itens){const st=i?.praca_referencia,q=i?.quantidade;if(!Object.hasOwn(labels,st)||!Number.isFinite(q)||q<=0||q>100000){unmapped=true;continue}parts.set(st,(parts.get(st)??0)+q)}
 const row={...base,mappingComplete:!unmapped,parts:[...parts].map(([station,quantity])=>({station,label:labels[station],quantity})),notes:x?.notes??null,options:x?.options??null};
 if(code&&counts.get(code)===1&&o.retido===false&&x?.match==='correspondencia_comprovada'&&state==='CONTENT_MATCH_NOT_PHYSICAL'&&!unmapped)result.matched.push({...row,reason:'CONTENT_MATCH_NOT_PHYSICAL'});
 else result.review.push({...row,reason:!code||counts.get(code)!==1?'IDENTITY_OR_REVISION':o.retido!==false?'IDENTITY_OR_REVISION':unmapped?'STATION_MAPPING':state??'UNAVAILABLE'});
 }
 const sort=(a,b)=>(a.code??'').localeCompare(b.code??'')||a.ref.localeCompare(b.ref);result.matched.sort(sort);result.review.sort(sort);return result;
}
export function renderBancadaReview(host,v,now=__agoraLeitura()){
 const data=reviewBancada(v,now),el=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e};
 const opened=new Set([...host.querySelectorAll('details[data-review-group][open]')].map(x=>x.dataset.reviewGroup));host.replaceChildren(el('p','Consulta de apoio: nenhuma confirmação física é registrada nesta tela.'));
 if(!data.available){host.append(el('p','Sem leitura atual conciliada para a Boqueta. Isso não significa fila vazia.'));return}
 host.append(el('p',data.matched.length+' comandas com conteúdo conciliado · '+data.review.length+' para revisão · '+data.excluded+' com evento de pronto/saída/encerramento registrado. Amostra, não fila física.'));
 for(const [name,rows] of [['Conteúdo conciliado por praça',data.matched],['Comandas para revisão',data.review]]){const detail=el('details');detail.dataset.reviewGroup=name;detail.open=opened.has(name);detail.append(el('summary',name+' ('+rows.length+')'));for(const r of rows){const p=el('p'),a=el('a','Comanda '+(r.code??'sem código'));a.href='#/copiloto?unidade=ITAIM&menu=delivery&ref='+encodeURIComponent(r.ref);p.append(a,document.createTextNode(' · revisão '+r.revision.slice(0,8)+' · '+(r.parts.length?r.parts.map(p=>p.label+' '+p.quantity).join(' / ')+(r.mappingComplete?'':' · mapeamento parcial'):'praças não comprovadas')+' · '+(r.reason==='CONTENT_MATCH_NOT_PHYSICAL'?'conferir componentes e chegada física':'conferir no Gestor')));if(r.notes==='PRESENT_IN_GESTOR'||r.notes==='CHECK_IN_GESTOR'||r.options==='PRESENT_IN_GESTOR')p.append(document.createTextNode(' · conferir observações/opções no original'));detail.append(p)}host.append(detail)}
}