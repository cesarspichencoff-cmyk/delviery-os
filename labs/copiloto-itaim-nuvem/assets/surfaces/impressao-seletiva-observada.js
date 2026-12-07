import {agora as __agoraLeitura} from './relogio-leitura.js';
import {trimConsultation} from './commercial-consultation-contract.js';
import {confirmedSequence,orderIdentity} from './order-identity-r60.js';
import {bagReport} from './embalagens-r17.js';
import {RELATORIOS} from './impressao-itaim.js';
import {validProduction} from './production-tv-contract.js';
import {validMotoboys} from './motoboys-tv-contract.js';
import {referenceProductName} from './nomes-referencia-v73.js';
import {stationSummary} from './agora-praca-resumo.js';
// Área de impressões (missão final, César 06/12): só estas sete, nesta ordem. O plano completo continua calculado porque os
// sinais do turno e os cruzamentos de praças leem dele; a tela de impressão mostra só estas.
export const OPCOES_IMPRESSAO=[{id:'motoboy',titulo:'Atraso dos Motoboys'},{id:'so-quentes',titulo:'Quentes (Sozinhos)'},{id:'quentes-enrolados',titulo:'Quentes e enrolados (Sozinhos)'},{id:'so-combinados',titulo:'Combinados (Sozinhos)'},{id:'so-enrolados',titulo:'Enrolados (Sozinhos)'},{id:'item-unico',titulo:'Um item na comanda'},{id:'sacolas',titulo:'Duas sacolas (duas ou mais)'}];
const TITULO_OPCAO=new Map(OPCOES_IMPRESSAO.map(x=>[x.id,x.titulo]));
const labels={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha',bar_bebidas:'Bar',montagem_outros:'Montagem',unknown:'Praça a conferir'},qhot=new Set(['enrolados_quentes','cozinha_quentes']),safe=x=>String(x??'a conferir').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),clock=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(t);
const available=new Set(['motoboy','pracas','producao-so-combinados','producao-so-enrolados','so-combinados','so-enrolados']);
const EXTRA=new Set(['so-quentes','quentes-enrolados','todos-combinados','todos-enrolados','composicao-detalhada','outras-combinacoes']);
const TITLES={'todos-combinados':'Combinados · todos os itens observados em preparo','todos-enrolados':'Enrolados · todos os itens observados em preparo','composicao-detalhada':'Composição observada · em preparo','outras-combinacoes':'Outras combinações · recorte em preparo'};
const support=new Set(['bar_bebidas','montagem_outros']);
function extraReport(p,id){
 const rows=[],counts=new Map();for(const o of p.orders)counts.set(o.code,(counts.get(o.code)??0)+1);
 const allStation=id==='todos-combinados'||id==='todos-enrolados',target=id==='todos-combinados'?'combinados':'enrolados';
 let ambiguous=0,incomplete=0;
 const timing=o=>o.passed!==null?'Atraso registrado '+o.passed+' min':o.remaining!==null?'Vence em '+o.remaining+' min':'Prazo a conferir';
 for(const o of p.orders){
  if(counts.get(o.code)!==1){ambiguous++;continue}
  if(allStation){for(const i of o.items.filter(x=>x.station===target))rows.push({code:o.code,sequence:o.sequence,label:labels[target]+' · '+(referenceProductName(i.sku)??'Produto a conferir'),productKey:i.sku??null,quantity:i.quantity,detail:timing(o),note:i.note});continue}
  if(!o.items.length||o.items.some(i=>i.station==='unknown')){incomplete++;continue}
  const stations=[...new Set(o.items.filter(i=>!support.has(i.station)).map(i=>i.station))].sort();
  const hot=stations.some(k=>qhot.has(k)),onlyHot=stations.length>0&&stations.every(k=>qhot.has(k)),mixedHot=hot&&stations.includes('enrolados')&&stations.every(k=>qhot.has(k)||k==='enrolados'),singleC=stations.length===1&&stations[0]==='combinados',singleE=stations.length===1&&stations[0]==='enrolados';
  const take=id==='composicao-detalhada'||id==='so-quentes'&&onlyHot||id==='quentes-enrolados'&&mixedHot||id==='outras-combinacoes'&&!onlyHot&&!mixedHot&&!singleC&&!singleE;
  // Quentes (Sozinhos) e Quentes e enrolados (Sozinhos): a comanda inteira entra (composição exclusiva), item a item, para a
  // lista de produção ter nome e quantidade. Composição detalhada e outras combinações seguem uma linha por comanda.
  if(take&&(id==='so-quentes'||id==='quentes-enrolados')){for(const i of o.items.filter(x=>!support.has(x.station)))rows.push({code:o.code,sequence:o.sequence,label:labels[i.station]+' · '+(referenceProductName(i.sku)??'Produto a conferir'),productKey:i.sku??null,quantity:i.quantity,detail:timing(o),note:i.note});continue}
  if(take)rows.push({code:o.code,sequence:o.sequence,label:stations.map(k=>labels[k]).join(' + ')||'Só itens de apoio',quantity:null,detail:timing(o),note:o.items.some(i=>i.note)});
 }
 const notice=(allStation?'Itens da praça em pedidos observados em preparo, inclusive mistos.':'Combinação das praças identificadas nos itens observados em preparo; não inclui pedidos prontos. Bebidas e montagem são apoio.')+' Cobertura parcial; não é ordem de produção.'+(ambiguous?' '+ambiguous+' registro(s) com código ambíguo excluído(s).':'')+(incomplete?' '+incomplete+' pedido(s) com composição incompleta excluído(s).':'');
 return {rows,notice};
}

export function printPlan(v,now=__agoraLeitura()){
 const ok=v?.schema==='deliveryos-real-viewmodels@1'&&v.unit==='ITAIM'&&v.demonstracao===false&&v.somente_leitura===true&&v.operational_authority===false&&Number.isSafeInteger(v.observed_at)&&v.observed_at<=now&&now-v.observed_at<=46000;
 const p=ok&&validProduction(v.production_tv,v.observed_at,now)&&v.production_tv.status==='OBSERVED_PARTIAL'?v.production_tv:null,m=ok&&validMotoboys(v.motoboys_tv,v.observed_at,now)?v.motoboys_tv:null;
 const pairs=new Map(),pair=(c,s)=>{if(typeof c!=='string'||typeof s!=='string'||!/^\d{3}$/.test(s))return;const k=pairs.get(c);if(k===undefined)pairs.set(c,s);else if(k!==s)pairs.set(c,null)};
 if(p){for(const o of p.orders)pair(o.code,o.sequence);for(const s of p.slots??[])if(!s.absent)pair(s.code,s.sequence)}
 if(ok&&v.delivery?.status==='OBSERVED_PARTIAL'&&Array.isArray(v.delivery.orders))for(const o of v.delivery.orders){if(o.retido!==false)continue;const s=confirmedSequence(v,o,now);if(s)pair(o.codigo_curto,s)}
 const fill=y=>y.sequence||!y.code||!pairs.get(y.code)?y:{...y,sequence:pairs.get(y.code)};
 const result=[...RELATORIOS,{id:'item-unico',titulo:'Um item na comanda',padrao:false}].map(x=>{let rows=null,at=null,notice='Fonte completa ainda não homologada para este relatório.';
 if(x.id==='motoboy'&&m){at=m.source_at;rows=[...m.rows].sort((a,b)=>(b.ha_min??-1)-(a.ha_min??-1)||a.codigo.localeCompare(b.codigo)).map(y=>({code:y.codigo,sequence:null,label:y.etapa,quantity:null,detail:(y.ha_min===null?'Espera a conferir':y.ha_min+' min de espera')+(y.entrega_ate?' · entrega até '+y.entrega_ate:''),note:false}));const alerts=m.signals.filter(y=>y.etapa==='em preparo'&&y.passou_min!==null&&y.passou_min>=10).sort((a,b)=>b.passou_min-a.passou_min);rows.push(...alerts.map(y=>({code:y.codigo,sequence:null,label:'Atraso de preparo registrado',quantity:null,detail:y.passou_min+' min',note:false})));notice='Chegadas observadas e alertas de atraso disponíveis (10 min ou mais); não cobre todos os atrasados. Sem nomes de clientes ou motoboys.'}
 else if(p&&available.has(x.id)&&x.id!=='motoboy'){at=p.source_at;const all=x.id==='pracas',target=/combinados$/.test(x.id)?'combinados':'enrolados';rows=[];for(const order of p.orders){const stations=new Set(order.items.filter(i=>!['bar_bebidas','montagem_outros'].includes(i.station)).map(i=>i.station));if(!all&&(stations.size!==1||!stations.has(target)))continue;for(const i of order.items){if(all||i.station===target)rows.push({code:order.code,sequence:order.sequence,label:labels[i.station]+' · '+(referenceProductName(i.sku)??'Produto a conferir'),productKey:i.sku??null,quantity:i.quantity,detail:order.passed===null?(order.remaining===null?'Prazo a conferir':'Vence em '+order.remaining+' min'):'Atraso '+order.passed+' min',note:i.note})}}notice=all?'Itens observados na fonte de produção; não confirma execução física.':'Somente comandas observadas com itens de produção exclusivos desta praça. Apoios não entram; praça desconhecida exclui a comanda.'}
 if(ok&&x.id==='item-unico'){
 const q=trimConsultation(v.commercial_consultation,v.revision_observations,v.observed_at,now,v.delivery);
 if(q){const matches=q.rows.filter(r=>r.retido===false&&r.provider?.match==='correspondencia_comprovada'&&['PLACED','CONFIRMED','GOING_TO_ORIGIN','ARRIVED_AT_ORIGIN','READY_TO_PICKUP'].includes(r.provider.event)&&r.items.length===1&&r.items[0].quantidade===1);
 rows=matches.map(r=>({code:r.codigo_curto,sequence:confirmedSequence(v,r,now),label:referenceProductName(r.items[0].sku)??('SKU '+(r.items[0].sku??'a conferir')),quantity:1,detail:'Uma unidade na revisão da comanda',note:false}));at=v.observed_at;notice='Comandas ativas com revisão reconfirmada; inclui bebidas e itens de apoio.'}}
 if(ok&&x.id==='sacolas'){const bag=bagReport(v,now);if(bag){({rows,at,notice}=bag)}}
 if(p&&EXTRA.has(x.id)){at=p.source_at;({rows,notice}=extraReport(p,x.id))}
 return {...x,titulo:TITULO_OPCAO.get(x.id)??TITLES[x.id]??x.titulo,available:rows!==null,rows:rows&&rows.map(fill),at,notice};});return result;
}
export function printPreview(v,selected,bobina='80',now=__agoraLeitura()){const plan=printPlan(v,now),ids=new Set(selected),chosen=plan.filter(x=>ids.has(x.id));if(!chosen.length||chosen.length!==ids.size||chosen.some(x=>!x.available))return null;return '<div class="bilhete-termico" data-bobina="'+(bobina==='58'?'58':'80')+'"><h3>TATÁ · ITAIM</h3><p>Consulta parcial · confira na comanda física</p>'+chosen.map(x=>'<section class="bilhete__secao" data-relatorio="'+safe(x.id)+'"><h4>'+safe(x.titulo)+'</h4><p class="bilhete__legenda">Fonte '+clock(x.at)+' · '+safe(x.notice)+'</p>'+totaisPorProduto(x.rows)+(x.rows.length?'<ol class="bilhete__lista">'+x.rows.map(y=>'<li class="bilhete__linha"><span class="bilhete__id">'+safe(orderIdentity({sequence:y.sequence,ifood:y.code}))+'</span><span class="bilhete__valor">'+safe(y.quantity===null?y.label:y.quantity+' × '+y.label)+'</span><span class="bilhete__nota">'+safe(y.detail)+(y.note?' · Conferir observação na comanda':'')+'</span></li>').join('')+'</ol>':'<p>Nenhum registro nesta amostra parcial.</p>')+'</section>').join('')+'</div>'}

/** Total por produto quando a mesma peça aparece em mais de uma comanda (só linhas com quantidade conhecida). */
export function totaisPorProduto(rows){const g=new Map();for(const y of rows??[]){if(!Number.isFinite(y.quantity)||!('productKey' in y))continue;const k=y.label;const t=g.get(k)??{label:k,units:0,orders:new Set()};t.units+=y.quantity;t.orders.add(y.code);g.set(k,t)}const xs=[...g.values()].filter(t=>t.orders.size>1);if(!xs.length)return '';return '<p class="bilhete__legenda"><b>Total por produto</b></p><ul class="bilhete__totais">'+xs.sort((a,b)=>b.units-a.units||a.label.localeCompare(b.label,'pt-BR')).map(t=>'<li><b>'+safe(t.units)+' ×</b> '+safe(t.label)+' <small>('+safe(t.orders.size)+' comandas)</small></li>').join('')+'</ul>'}
/** Impressão rápida de uma bolinha da Agora: exatamente o resumo da praça que a tela mostra (stationSummary), em bilhete. */
export function bilheteDaPraca(v,area,bobina='80',now=__agoraLeitura()){const m=stationSummary(v,area,now);if(!m)return null;const prazo=o=>o.passed!==null?(o.passed===0?'prazo agora':o.passed+' min de atraso'):o.remaining!==null?(o.remaining===0?'prazo agora':'prazo em '+o.remaining+' min'):'prazo a conferir';
 return '<div class="bilhete-termico" data-bobina="'+(bobina==='58'?'58':'80')+'"><h3>TATÁ · ITAIM</h3><section class="bilhete__secao" data-relatorio="praca-'+safe(area)+'"><h4>'+safe(m.label)+' · produzir agora</h4><p class="bilhete__legenda">Leitura '+clock(m.sourceAt)+' · '+safe(m.total)+(m.total===1?' item':' itens')+' em '+safe(m.orderCount)+(m.orderCount===1?' comanda':' comandas')+' · cobertura parcial, confira a comanda física</p>'+
 (m.products.length?m.products.map(p=>'<p class="bilhete__produto"><b>'+safe(p.units)+' × '+safe(p.name)+'</b></p><ol class="bilhete__lista">'+p.orders.map(o=>'<li class="bilhete__linha"><span class="bilhete__id">'+safe(orderIdentity({sequence:o.sequence,ifood:o.code}))+'</span><span class="bilhete__valor">'+safe(o.units)+' un.</span><span class="bilhete__nota">'+safe(prazo(o))+(o.note?' · conferir observação':'')+'</span></li>').join('')+'</ol>').join(''):'<p>Nenhum item desta praça na leitura atual.</p>')+'</section></div>'}
