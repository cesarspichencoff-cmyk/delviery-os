import {agora as __agoraLeitura} from './relogio-leitura.js';
import {validProduction} from './production-tv-contract.js';
import {validGestorStatus} from './gestor-status-native.contract.js';
import {referenceProductName} from './nomes-referencia-v73.js';
import {esc} from '../components/ui.js';
export const stations={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha'};
const urgency=p=>p.passed!==null?0:p.remaining!==null?1:2;
const compare=(a,b)=>urgency(a)-urgency(b)||(urgency(a)===0?b.passed-a.passed:urgency(a)===1?a.remaining-b.remaining:0)||(a.sequence??'9999').localeCompare(b.sequence??'9999')||a.key.localeCompare(b.key);
export function stationSummary(v,area,now=__agoraLeitura()){
 if(!Object.hasOwn(stations,area)||v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!Number.isSafeInteger(v.observed_at)||v.observed_at>now||now-v.observed_at>46000)return null;
 const p=v.production_tv,g=validGestorStatus(v.gestor_status,v.observed_at,now)?v.gestor_status:null;
 if(!validProduction(p,v.observed_at,now)||p.status!=='OBSERVED_PARTIAL'||g&&(p.source_at!==g.source_at||p.orders.length!==g.preparo))return null;
 const groups=new Map(),orders=new Set();let total=0,unknownProducts=0;
 for(const o of p.orders){for(const [ix,i] of o.items.entries()){if(i.station!==area)continue;const k=i.sku!==null?'sku:'+i.sku:'unknown:'+o.key+':'+ix;const name=referenceProductName(i.sku)??(i.sku?'SKU '+i.sku+' · conferir nome':'Produto a conferir');if(i.sku===null)unknownProducts++;const x=groups.get(k)??{key:k,name,units:0,orders:new Map()};const row=x.orders.get(o.key)??{key:o.key,sequence:o.sequence,code:o.code,passed:o.passed,remaining:o.remaining,units:0,note:false};row.units+=i.quantity;row.note||=i.note;x.orders.set(o.key,row);x.units+=i.quantity;groups.set(k,x);orders.add(o.key);total+=i.quantity}}
 const products=[...groups.values()].map(p=>({...p,orders:[...p.orders.values()].sort(compare)})).sort((a,b)=>compare(a.orders[0],b.orders[0])||b.units-a.units||a.name.localeCompare(b.name,'pt-BR'));
 return {area,label:stations[area],sourceAt:p.source_at,total,orderCount:orders.size,unknownProducts,products,coverage:'OBSERVED_PARTIAL'};
}
const plural=(n,s,p)=>n+' '+(n===1?s:p);
const time=p=>p.passed!==null?(p.passed===0?'Prazo agora':p.passed+' min de atraso'):p.remaining!==null?(p.remaining===0?'Prazo agora':'Prazo em '+p.remaining+' min'):'Prazo indisponível';
export function stationSummaryView(v,area,now=__agoraLeitura()){
 const m=stationSummary(v,area,now),label=stations[area]??'Praça',top='<section class="real-card agora-praca" data-agora-praca><p class="agora-praca-back"><a href="#/copiloto?unidade=ITAIM&amp;menu=agora">‹ Agora</a></p><h2>'+esc(label)+'</h2>';
 if(!m)return top+'<p role="status">Resumo de preparo indisponível nesta leitura. Confira no Gestor.</p></section>';
 return top+'<div class="agora-praca-total"><strong>'+esc(plural(m.total,'item','itens'))+'</strong><span>'+esc(plural(m.orderCount,'comanda','comandas'))+' em preparo</span></div><small>Leitura às '+esc(new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(m.sourceAt))+' · pedidos observados</small>'+(m.products.length?m.products.map(p=>'<article class="agora-praca-produto" data-product><h3><span>'+esc(p.units)+' ×</span> '+esc(p.name)+'</h3><ul>'+p.orders.map(o=>'<li><span class="agora-praca-id"><b>'+esc(o.sequence?'Comanda '+o.sequence:'iFood '+o.code)+'</b>'+(o.sequence?'<small>iFood '+esc(o.code)+'</small>':'<small>Comanda a conferir</small>')+'</span><span class="agora-praca-qtd">'+esc(o.units)+' un.</span><span class="agora-praca-prazo" data-late="'+(o.passed!==null&&o.passed>0?'yes':'no')+'">'+esc(time(o))+'</span>'+(o.note?'<small class="agora-praca-note">Conferir observação na comanda</small>':'')+'</li>').join('')+'</ul></article>').join(''):'<p>Nenhum item nesta praça na leitura atual.</p>')+'<small>Cobertura parcial. Atraso do pedido, não do produto. Confira a produção física.</small></section>';
}