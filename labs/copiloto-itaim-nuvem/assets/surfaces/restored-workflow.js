import {agora as __agoraLeitura} from './relogio-leitura.js';
import {orderIdentity} from './order-identity-r60.js';
import {termometroQuentes} from './termometro-quentes-r11.js';
import {kitchenSalonView} from './kitchen-salon-reference-r59.js';
import {prioridadePorEsperaView} from './prioridade-claude-r39.js';
import {confirmedCommercialStation,menuComponent} from './tata-cadastro-28nov.js';
import {trimConsultation} from './commercial-consultation-contract.js';
import {validMotoboys} from './motoboys-tv-contract.js';
import {esc} from '../components/ui.js';
import {productionVM,validProduction} from './production-tv-contract.js';
import {referenceProductName} from './nomes-referencia-v73.js';
import {filaDeProducao,ordemDePreparo,prazoDoPedido} from './fila-producao-itaim.js';
import {trabalhoDasPracas,sequenciaTeknisa} from './turno-itaim.js';
import {telaCozinhaTV} from './cozinha-tv-v112.js';
const stations={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem'};
const link=(menu,extra={})=>'#/copiloto?'+new URLSearchParams({unidade:'ITAIM',menu,...extra});
export function nativeProduction(v,now=__agoraLeitura()){
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!Number.isSafeInteger(v.observed_at)||v.observed_at>now||now-v.observed_at>46000||!validProduction(v.production_tv,v.observed_at,now))return null;
 const o=productionVM(v.production_tv,v.observed_at,now,referenceProductName);if(!o)return null;
 const grupos=o.previa_por_praca.grupos.map(g=>({...g,rotulo:stations[g.praca]??g.praca,ambiente:g.praca==='cozinha_quentes'?'cozinha':['combinados','duplas','enrolados','enrolados_quentes'].includes(g.praca)?'sushi':'outros'}));
 return {...o,lido_em:o.gravado_em,previa_por_praca:{...o.previa_por_praca,grupos},medicao_itaim:{atrasos:o.pedidos.filter(p=>p.preparo.passou_min!==null).map(p=>({chave_gestor:p.chave_gestor,minutos:p.preparo.passou_min}))}};
}
const resolve=(o,key)=>o.pedidos.find(p=>p.chave_gestor===key);
const blocked=v=>'<p role="status">'+(v?.production_tv?.reason==='CONFERENCE_INACTIVE'?'Conferência indisponível.':'Leitura de produção ainda indisponível.')+' Confira as comandas no Gestor. <a href="'+link('pracas')+'">Consultar praças</a>.</p>';
const heading='<p class="real-notice">Pedidos em preparo · confira a comanda.</p>';
function productGroups(o,g){
 const work=trabalhoDasPracas(o,[g],resolve),rec=[['Atrasados',work?.atrasados],['Vencem em 15 min',work?.vencendo]];
 return rec.map(([title,r])=>r?.produtos.length?'<h3>'+title+'</h3>'+r.produtos.map(p=>'<details id="preparo-'+esc(encodeURIComponent(g.praca+'|'+title+'|'+p.id))+'"><summary><b>'+esc(p.unidades)+' × '+esc(p.nome)+'</b> · '+esc(p.comandas.length)+(p.comandas.length===1?' pedido':' pedidos')+'</summary><ul>'+p.comandas.map(c=>'<li>Teknisa '+esc(sequenciaTeknisa(c.pedido)??'a conferir')+' · iFood #'+esc(c.pedido.codigo)+' · '+esc(c.unidades)+' un. · '+esc(prazoDoPedido(c.pedido))+(c.linhas.some(i=>i.conferir_observacao)?' · Conferir observação':'')+'</li>').join('')+'</ul></details>').join(''):'').join('');
}
export function restoredPreparo(v,area=null,now=__agoraLeitura()){
 const o=nativeProduction(v,now),top='<section class="real-card" data-preparo><h2>Preparo</h2><nav class="work-links"><a href="'+link('preparo')+'">Todas as praças</a><a href="'+link('preparo',{area:'cozinha_quentes'})+'">Cozinha</a><a href="'+link('boqueta')+'">Boqueta</a><a href="'+link('pracas')+'">Consulta de praças</a></nav>';
 if(!o)return top+blocked(v)+'</section>';
 const grupos=area?o.previa_por_praca.grupos.filter(g=>g.praca===area):o.previa_por_praca.grupos,pendentes=o.previa_por_praca.pendentes;
 const queue=filaDeProducao(o,resolve,area?grupos:null);
 return top+heading+(pendentes.length?'<p role="status"><b>'+esc(pendentes.length)+' linhas sem praça definida.</b> Conferir no caixa.</p>':'')+grupos.map(g=>'<section class="work-station"><h3><a href="'+link('preparo',{area:g.praca})+'">'+esc(g.rotulo)+'</a></h3>'+prioridadePorEsperaView(v,g.praca,now)+productGroups(o,g)+'<details id="preparo-todos-'+esc(g.praca)+'"><summary>Todos os itens desta praça</summary><ul>'+g.itens.slice().sort((a,b)=>ordemDePreparo(resolve(o,a.chave_gestor),resolve(o,b.chave_gestor))).map(i=>{const p=resolve(o,i.chave_gestor);return '<li>'+esc(i.quantidade)+' × '+esc(i.produto)+' · '+esc(orderIdentity({sequence:sequenciaTeknisa(p),ifood:p.codigo}))+' · '+esc(prazoDoPedido(p))+(i.conferir_observacao?' · Conferir observação':'')+'</li>'}).join('')+'</ul></details></section>').join('')+(queue?.conteudo?'<details id="preparo-comandas"><summary>Fila por comanda · formato original</summary>'+queue.conteudo+'</details>':'<p>Sem itens disponíveis.</p>')+'</section>';
}
export function restoredKitchen(v,modo,now=__agoraLeitura()){
 const o=nativeProduction(v,now);return '<section data-restored-production="'+(o?'observed':'blocked')+'"><nav class="work-links"><a href="'+link('preparo',{area:'cozinha_quentes'})+'">Preparo da Cozinha</a><a href="'+link('agora')+'">Agora</a></nav>'+(o?heading+telaCozinhaTV(o,resolve,{observed:true,modo:modo==='fila'?'fila':'tv',agora:now,termometro:termometroQuentes(v?.salao,o,now),salonKitchen:kitchenSalonView(v?.salao,modo,now)}):'<section class="real-card"><h2>Cozinha</h2><h3>Pratos da cozinha</h3>'+blocked(v)+kitchenSalonView(v?.salao,modo,now)+termometroQuentes(v?.salao,null,now)+'</section>')+'</section>';
}
export function restoredRoad(view){
 const states={preparando_saida:'Preparando saída',em_rota:'Em rota',retornando:'Retornando',sem_atualizacao:'Sem atualização'};
 const ready=Array.isArray(view?.trips);
 const status=ready?(view.trips.length?'Acompanhe a saída e as entregas confirmadas.':'Nenhuma viagem ativa no Itaim agora.'):'A leitura do console está indisponível neste momento.';
 const trips=ready&&view.trips.length?'<ul aria-label="Viagens ativas">'+view.trips.map(t=>'<li><strong>'+esc(t.rider)+'</strong> · '+esc(states[t.state]||'Sem atualização')+'<p>'+esc(t.delivered)+' de '+esc(t.stops)+' entregas confirmadas</p></li>').join('')+'</ul>':'';
 return '<section class="real-card" data-restored-entregas><small>ENTREGAS · ITAIM</small><h2>Entregas em rota</h2><p role="status">'+status+'</p>'+trips+'<div class="work-links"><a href="'+link('rua')+'">Expedição · pedidos do iFood</a><a href="'+link('motoboys')+'">Motoboys na loja</a></div></section>';
}
export function organismCommercial(v,now=__agoraLeitura()){
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!Number.isSafeInteger(v.observed_at)||v.observed_at>now||now-v.observed_at>46000)return null;
 const q=trimConsultation(v.commercial_consultation,v.revision_observations,v.observed_at,now,v.delivery);if(!q)return null;
 const store=q.rows.filter(r=>!r.retido&&r.provider&&['PLACED','CONFIRMED','GOING_TO_ORIGIN','ARRIVED_AT_ORIGIN','READY_TO_PICKUP'].includes(r.provider.event)),groups=new Map();
 for(const r of store)for(const i of r.items){if(menuComponent(i.codigo_arvore??i.sku))continue;const key=confirmedCommercialStation(i.codigo_arvore??null,i.sku??null)??i.praca_referencia;if(!stations[key])continue;const g=groups.get(key)??{station:key,knownUnits:0,rows:[]};if(Number.isFinite(i.quantidade))g.knownUnits+=i.quantidade;const old=g.rows.find(x=>x.ref===r.ref);if(!old)g.rows.push({ref:r.ref,unknownQty:i.quantidade===null?1:0});else if(i.quantidade===null)old.unknownQty++;groups.set(key,g)}
 return {unique:store.length,groups:[...groups.values()],basis:'COMMERCIAL_RECONFIRMED',waiting:validMotoboys(v.motoboys_tv,v.observed_at,now)?v.motoboys_tv.rows.length:null};
}
