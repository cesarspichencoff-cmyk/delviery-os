import {agora as __agoraLeitura} from './relogio-leitura.js';
import {validRevisionObservations} from './revision-observation-r4.js';
import {dailyOperationalView} from './relatorio-acumulado-r5.js';
import {deliveryHealth} from './saude-entrega-v124.js';
const fmt=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:3});
const clock=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(t);
const link=(menu,label)=>'<a href="#/copiloto?unidade=ITAIM&menu='+menu+'">'+label+'</a>';
export function consultationView(v,menu,now=__agoraLeitura()){
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!Number.isSafeInteger(v.observed_at)||v.observed_at>now||now-v.observed_at>46000)return null;
 const d=v.delivery,live=d?.status==='OBSERVED_PARTIAL'&&Number.isSafeInteger(d.latest_observed_at)&&d.latest_observed_at<=now&&now-d.latest_observed_at<=180000;
 if(live||!['agora','delivery','pracas','boqueta','composicao','sacolas','volumes','rua','atrasos'].includes(menu))return null;
 const a=v.revision_observations,revision=validRevisionObservations(a,v.observed_at,now,d),daily=dailyOperationalView(v,now).includes('class="real-card observed-report"'),h=deliveryHealth(v,now);
 if(!revision&&!daily&&!h.recent)return null;
 const x=v.operational_daily,latest=revision?Math.max(...a.rows.map(r=>r.emitted_at)):null,until=revision?Math.min(...a.rows.map(r=>r.reobserved_before+30000)):null;
 const actual='<p>Atualizado às '+clock(v.observed_at)+'. '+(h.recent?'':'')+'</p>';
 const re=revision?'<div data-consultation-revisions><p><strong>'+fmt(a.rows.length)+' pedidos consultados</strong> · atualização '+clock(latest)+'.</p>'+(menu==='delivery'?'':'<p>'+link('delivery','Consultar pedidos')+'</p>')+'</div>':'';
 const accumulated=daily?'<div data-consultation-daily><p>Hoje · atualizado '+clock(x.observed_at)+'.</p><div class="real-grid"><div><small>Pedidos registrados</small><strong>'+fmt(x.known_orders)+'</strong></div><div><small>Itens registrados</small><strong>'+fmt(x.known_units)+'</strong></div></div><p>'+link('relatorios','Consultar produtos e embalagens acumulados')+'</p></div>':'';
 const limits={agora:'Acompanhe a fila efetiva no Gestor; não há ação operacional liberada por esta consulta.',delivery:'Consulte a revisão disponível ou confira o pedido no Gestor.',pracas:'Distribuição atual por praça não comprovada; a consulta não atribui carga.',boqueta:'Conferência física e liberação de pedidos não comprovadas.',composicao:'Composição atual por pedido não comprovada.',sacolas:'Embalagens calculadas do dia não comprovam o uso físico de um pedido.',volumes:'Embalagens calculadas do dia não comprovam o uso físico de um pedido.',rua:'Expedição e posição do motoboy não comprovadas.',atrasos:'Sem evento atual suficiente para avaliar atraso individual.'};
 return {html:'<section class="real-card" data-consultation-summary><details id="consulta-detalhes"><summary>Leitura e acumulado</summary>'+actual+re+accumulated+'</details></section>',revisionUntil:until,dailyUntil:daily?x.observed_at+480000:null};
}
