import {agora as __agoraLeitura} from './relogio-leitura.js';
import {exactSku,renderCommercialGrouped} from './refino-20261201/consolidacao-visoes.js';
import {orderIdentityFor,customerUnavailable} from './order-identity-r60.js';
import {reviewRule} from './embalagens-r17.js';
import {friendlyName,confirmedCommercialStation,menuComponent} from './tata-cadastro-28nov.js';
import {trimConsultation,terminalEvents} from './commercial-consultation-contract.js';
import {referenceProductName} from './nomes-referencia-v73.js';
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clock=t=>Number.isSafeInteger(t)?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(t):'—';
const labels={PLACED:'Pedido registrado',CONFIRMED:'Aceite registrado',READY_TO_PICKUP:'Pronto registrado',GOING_TO_ORIGIN:'Entregador a caminho',ARRIVED_AT_ORIGIN:'Entregador na loja',DISPATCHED:'Saída registrada',COLLECTED:'Coleta registrada',ARRIVED_AT_DESTINATION:'Entregador no destino',DELIVERED:'Entrega registrada',CONCLUDED:'Concluído',CANCELLED:'Cancelado'};
const areas={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',sushi_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem/outros'};
const name=i=>friendlyName(i.codigo_arvore??null,i.sku??null)??referenceProductName(i.codigo_arvore)??'Produto a conferir';
const stationKey=i=>confirmedCommercialStation(i.codigo_arvore??null,i.sku??null)??i.praca_referencia;
const station=i=>areas[stationKey(i)]??'Praça a conferir';
const route=(menu,ref)=>'#/copiloto?unidade=ITAIM&menu='+menu+(ref?'&ref='+ref:'');
const id=(v,r,now)=>esc(orderIdentityFor(v,r,now));
const ev=r=>r.provider?labels[r.provider.event]??'Status indisponível':'Status a conferir';
const stillAtStore=r=>r.provider&&['PLACED','CONFIRMED','GOING_TO_ORIGIN','ARRIVED_AT_ORIGIN','READY_TO_PICKUP'].includes(r.provider.event);
const checkPreparation=r=>stillAtStore(r)&&r.provider.event!=='READY_TO_PICKUP'&&r.provider.timing?.ready==null;
const rowItem=i=>'<li>'+esc(i.quantidade)+' × '+esc(name(i))+' · '+esc(menuComponent(i.codigo_arvore??i.sku)?'Curso / repetição':station(i))+'</li>';
function rules(r){const p=r.packaging,a=r.academia,x=reviewRule(r),label=x.group==='RULE_CONFLICT'?'Confira a embalagem.':x.group==='MULTIPLE_RULE'?(x.count!==null?'Referência: '+x.count:'Mínimo de '+x.minimum)+' sacolas · '+(x.reason??'conferir montagem'):x.group==='ONE_BAG_RULE'?'Sugestão: 1 sacola.':x.group==='MEASURE_EXTERNAL_BAGS'?'Confira a separação e as sacolas.':'Confira a embalagem.';return '<p data-bag-rule="'+esc(x.group)+'"><strong>'+esc(label)+'</strong></p>'+(a?'<p>Academia: '+(a.exact!==null?'referência de '+esc(a.exact):'mínimo de '+esc(a.minimum))+' sacola(s).</p>':'')+(p?'<p>Regra anterior: '+(p.review==='ONE_BAG_RULE'?'1 sacola'+(p.size?' '+esc(p.size):''):'separação interna')+'.</p>':'')+'<small>Confira na montagem.</small>'}
function timing(r,now){const t=r.provider?.timing;if(!t)return '<p>Prazo indisponível.</p>';return '<p>Prazo registrado '+clock(t.deadline)+(t.ready!==null?' · pronto registrado '+clock(t.ready):checkPreparation(r)&&t.deadline<=now?' · prazo atingido; conferir no Gestor':'')+'. </p>'}
export function commercialConsultationView(v,menu,{now=__agoraLeitura(),query='',ref=null,area=null,filter=null}={}){
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!Number.isSafeInteger(v.observed_at)||v.observed_at>now||now-v.observed_at>46000||!['agora','delivery','pracas','boqueta','composicao','sacolas','volumes','rua','atrasos'].includes(menu))return null;
 const d=v.delivery;if(d?.status==='OBSERVED_PARTIAL'&&Number.isSafeInteger(d.latest_observed_at)&&d.latest_observed_at<=now&&now-d.latest_observed_at<=180000)return null;
 const q=trimConsultation(v.commercial_consultation,v.revision_observations,v.observed_at,now,d);if(!q)return null;
 const proof=new Map(v.revision_observations.rows.map(x=>[x.ref,x])),rows=q.rows,live=rows.filter(x=>x.provider&&!terminalEvents.has(x.provider.event)),closed=rows.filter(x=>x.provider&&terminalEvents.has(x.provider.event)),unknown=rows.filter(x=>!x.provider),prep=live.filter(checkPreparation),store=live.filter(stillAtStore);
 const term=query.trim().toLocaleLowerCase('pt-BR'),matches=r=>(!ref||r.ref===ref)&&(!term||r.codigo_curto?.toLowerCase()===term||r.items.some(i=>[i.sku,i.codigo_arvore,name(i)].some(x=>typeof x==='string'&&x.toLocaleLowerCase('pt-BR').includes(term))));
 const card=(r,showRules=false,showTiming=false)=>'<article class="real-card" data-commercial-row data-provider-event="'+esc(r.provider?.event??'UNKNOWN')+'"><details id="commercial-order-'+esc(r.ref)+'"'+((term||ref||menu!=='delivery')?' open':'')+'><summary><b>'+id(v,r,now)+'</b> · '+esc(ev(r))+' · '+esc(r.items.length)+' itens'+(r.retido?' · Retida':'')+'</summary><p>'+esc(customerUnavailable())+'</p><p><strong>'+esc(ev(r))+'</strong>'+(r.provider?' · '+clock(r.provider.event_at):'')+'</p><small>'+ (r.retido?'Conferir retenção':'Pedido consultado às '+clock(proof.get(r.ref).reobserved_before))+'</small><ul>'+r.items.map(rowItem).join('')+'</ul>'+(showRules?rules(r):'')+(showTiming?timing(r,now):'')+'</details></article>';
 const list=(a,rulesFlag=false,timingFlag=false)=>a.length?a.map(r=>card(r,rulesFlag,timingFlag)).join(''):'<p>Nenhum registro encontrado.</p>';
 const fold=(id,title,a)=>a.length?'<details id="'+id+'"><summary>'+title+' ('+a.length+')</summary>'+list(a)+'</details>':'';
 const description='<p>'+live.length+' não encerrados · '+closed.length+' encerrados · '+unknown.length+' a conferir <small>(leitura parcial)</small></p>';
 let body='';
 if(menu==='agora'){const groups=new Map();for(const r of live)groups.set(r.provider.event,(groups.get(r.provider.event)??0)+1);body='<ul>'+[...groups].map(([e,n])=>'<li>'+esc(labels[e])+': '+n+'</li>').join('')+'</ul><p><a href="'+route('delivery')+'">Conferir comandas e produtos</a> · <a href="'+route('pracas')+'">Conferir praças</a></p>'}
 if(menu==='delivery'){const selected=rows.filter(matches).filter(r=>filter==='held'?r.retido:filter==='mapping'?r.items.some(i=>!stationKey(i)&&!menuComponent(i.codigo_arvore??i.sku)):filter==='cancelados'?r.provider?.event==='CANCELLED':filter==='identity'?false:true);body=''+(term||ref||filter?(filter==='identity'?'<p>Confira o código no Gestor.</p>':list(selected,true,true)):'<h3>Pedidos em aberto</h3>'+list(live,true,true)+fold('commercial-closed','Encerrados e cancelados',closed)+fold('commercial-unknown','Status a conferir',unknown))}
 if(menu==='pracas'){const groups=new Map();for(const r of prep)for(const i of r.items){if(menuComponent(i.codigo_arvore??i.sku))continue;const k=stationKey(i)??'unknown';if(area&&k!==area)continue;const a=groups.get(k)??[];a.push({r,i});groups.set(k,a)}body='<p>Itens para conferência por praça.</p>'+([...groups].map(([k,a])=>'<section class="real-card"><h3>'+esc(areas[k]??(k==='unknown'?'Praça não confirmada':k))+'</h3>'+renderCommercialGrouped(a.map(({r,i})=>({population:'commercial',station:k,sku:exactSku(i.codigo_arvore??null,i.sku??null),name:name(i),qty:i.quantidade,ref:r.ref,label:orderIdentityFor(v,r,now),event:ev(r)})))+'</section>').join('')||'<p>Sem itens disponíveis.</p>')}
 if(menu==='boqueta')body='<p>Confira os pedidos na bancada.</p>'+list(store.filter(r=>!ref||r.ref===ref),true,true);
 if(menu==='composicao')body='<p>Itens por pedido.</p>'+list(store.filter(r=>!ref||r.ref===ref));
 if(menu==='sacolas'||menu==='volumes')body='<p>Confira as sacolas na montagem.</p>'+list(store.filter(r=>!ref||r.ref===ref),true);
 if(menu==='rua')body='<p>Status no iFood.</p>'+list(live.filter(r=>!ref||r.ref===ref));
 if(menu==='atrasos')body='<p>Prazos do iFood.</p>'+list(live.filter(r=>!ref||r.ref===ref),false,true);
 return '<section class="real-card" data-commercial-consultation><h2>Pedidos</h2>'+description+body+'</section>';
}
