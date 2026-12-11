import {agora as __agoraLeitura} from './relogio-leitura.js';
import {printPlan} from './impressao-seletiva-observada.js';
import {orderIdentity,orderIdentityFor} from './order-identity-r60.js';
import {composicaoObservada} from './composicao-observada-v124.js';
import {foraDaCobrancaDeProducao} from './expedicao-observada-v124.js';
import {referenceProductName} from './nomes-referencia-v73.js';
import {esc} from '../components/ui.js';
const e=esc,labels={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha',sobremesa:'Sobremesa'},support=new Set(['bar_bebidas','montagem_outros']),link=r=>'#/copiloto?unidade=ITAIM&amp;menu=delivery&amp;ref='+encodeURIComponent(r);
export function crossingModelR93(v,now=__agoraLeitura()){
 const plan=printPlan(v,now),report=plan.find(x=>x.id==='composicao-detalhada'),groups=new Map();
 const add=(label,row)=>{const g=groups.get(label)??{label,rows:[]};g.rows.push(row);groups.set(label,g)};
 if(report?.available){
  for(const row of report.rows){const o=v.production_tv.orders.filter(x=>x.code===row.code&&x.sequence===row.sequence);if(o.length!==1)continue;
   add(row.label,{label:orderIdentity({sequence:row.sequence,ifood:row.code}),detail:row.detail,products:o[0].items.map(i=>i.quantity+' × '+(referenceProductName(i.sku)??'Produto a conferir')),note:row.note});
  }
  return {mode:'PRODUCTION',groups:[...groups.values()],notice:report.notice};
 }
 const d=v?.delivery,good=v?.schema==='deliveryos-real-viewmodels@1'&&v.unit==='ITAIM'&&v.demonstracao===false&&v.somente_leitura===true&&v.operational_authority===false&&Number.isSafeInteger(v.observed_at)&&v.observed_at<=now&&now-v.observed_at<=46000;
 const m=good?composicaoObservada(d,now):null;if(!m)return {mode:'UNKNOWN',groups:[],notice:'Sem leitura atual de produção ou dos itens. Não significa ausência de pedidos.'};
 const by=new Map(d.orders.map(o=>[o.ref,o]));
 for(const g of m.groups){const stations=g.stations.filter(s=>!support.has(s)).sort();const label=stations.map(s=>labels[s]??s).join(' + ')||'Só itens de apoio';for(const r of g.orders){const o=by.get(r.ref);if(!o||foraDaCobrancaDeProducao(o,now))continue;add(label,{label:orderIdentityFor(v,o,now),ref:r.ref,detail:'Estado de preparo não confirmado',products:[]})}}
 return {mode:'COMMERCIAL',groups:[...groups.values()],notice:'Itens comerciais observados, sem encerramento ou pronto conciliado. Não comprova pedidos ativos em preparo. '+m.unknown.length+' registros com composição ou identidade a conferir.'};
}
export function crossingsR93(v,now=__agoraLeitura()){
 const m=crossingModelR93(v,now);
 return '<section class="real-card"><h2>Pedidos que passam por mais de uma praça</h2><p>'+e(m.mode==='PRODUCTION'?'Pedidos em preparo agora':m.mode==='COMMERCIAL'?'Composição comercial · conferir no Gestor':'Leitura indisponível')+'</p>'+m.groups.sort((a,b)=>b.rows.length-a.rows.length||a.label.localeCompare(b.label,'pt-BR')).map((g,i)=>'<details id="cross-r93-'+e(encodeURIComponent(g.label))+'"><summary><strong>'+e(g.label)+'</strong> · '+g.rows.length+(g.rows.length===1?' pedido':' pedidos')+'</summary>'+g.rows.map(r=>'<article><p><strong>'+(r.ref?'<a href="'+link(r.ref)+'">'+e(r.label)+'</a>':e(r.label))+'</strong> · '+e(r.detail)+'</p>'+(r.products.length?'<p>'+r.products.map(e).join(' · ')+'</p>':'')+(r.note?'<small>Conferir observação na comanda.</small>':'')+'</article>').join('')+'</details>').join('')+(m.mode!=='UNKNOWN'&&!m.groups.length?'<p>Nenhum registro classificável nesta amostra parcial.</p>':'')+'<small>'+e(m.notice)+'</small><p><a href="#/copiloto?unidade=ITAIM&amp;menu=imprimir&amp;consulta=composicao-detalhada">Consultar na impressão</a></p></section>';
}
