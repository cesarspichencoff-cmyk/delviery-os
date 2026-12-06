import {agora as __agoraLeitura} from './relogio-leitura.js';
import {orderIdentityFor} from './order-identity-r60.js';
// Foco: one actionable observation, never physical authority. Separate channels.
import {expedicaoObservada,foraDaCobrancaDeProducao} from './expedicao-observada-v124.js';
import {salaoSourceMessage} from './saude-salao-v124.js';
import {conferirPrazos} from './prazos-v124.js';
import {coordenarObservacoes} from './coordenacao-turno-v124.js';
import {deliveryHealth} from './saude-entrega-v124.js';
const labels={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',sushi_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem/outros'};
const fresh=(t,now)=>Number.isFinite(t)&&t<=now&&now-t<=180000;
const orderLabel=x=>x.codigo_curto??'sem código externo';
export function focoReal(v,now=__agoraLeitura()){
 const valid=v?.schema==='deliveryos-real-viewmodels@1'&&v.unit==='ITAIM'&&v.demonstracao===false&&v.operational_authority===false&&v.somente_leitura===true&&fresh(v.observed_at,now);
 const d=valid&&v.delivery?.status==='OBSERVED_PARTIAL'&&fresh(v.delivery.latest_observed_at,now)&&Array.isArray(v.delivery.orders)?v.delivery:null;
 const s=valid&&v.salao?.status==='OBSERVED_SHADOW'&&fresh(v.salao.observed_at,now)&&Array.isArray(v.salao.mesas)?v.salao:null;
 const health=deliveryHealth(valid?v:null,now);
 const unknown=[],groups=new Map(),unmapped=[],held=[],ambiguous=[],byCode=new Map();let multi=0,terminalRecorded=0;
 if(!d&&!health.recent)unknown.push('Delivery sem observação recente e progresso do leitor não confirmado');
 if(!s)unknown.push(salaoSourceMessage(valid?v.salao?.reason:null));
 if(d)for(const o of d.orders){
  if(!o||!Array.isArray(o.itens)||!o.ref)continue;
  const terminal=o.gestor?.estado==='TERMINAL_RECORDED'&&['CONCLUDED','CANCELLED'].includes(o.gestor.evento)&&Number.isFinite(o.gestor.em)&&o.gestor.em<=now;
  if(o.codigo_curto){const a=byCode.get(o.codigo_curto)??[];a.push({terminal});byCode.set(o.codigo_curto,a)}
  if(terminal){terminalRecorded++;continue}
  if(o.retido===true)held.push(o);
  if(foraDaCobrancaDeProducao(o,now))continue;
  const stations=new Set();let missing=0;
  for(const i of o.itens){const p=i.praca_referencia;if(!p||!Object.hasOwn(labels,p)){missing++;continue}
   stations.add(p);if(!groups.has(p))groups.set(p,{id:p,name:labels[p],orders:new Set(),lines:0});
   const g=groups.get(p);g.orders.add(o.ref);g.lines++;
  }
  if(missing)unmapped.push({ref:o.ref,code:orderLabel(o),lines:missing});
  if(stations.size>1)multi++;
 }
 for(const [code,rows] of byCode)if(rows.length>1&&rows.some(x=>!x.terminal))ambiguous.push({code,count:rows.length});
 const stations=[...groups.values()].map(g=>({...g,orders:g.orders.size})).sort((a,b)=>b.orders-a.orders||b.lines-a.lines||a.id.localeCompare(b.id));
 const gaps={deliveryHealth:health,terminalRecorded:d?terminalRecorded:null,unmappedOrders:d?unmapped.length:null,unmappedLines:d?unmapped.reduce((a,b)=>a+b.lines,0):null,heldOrders:d?held.length:null,duplicateCodes:d?ambiguous.length:null,multiStationOrders:d?multi:null,stations,unknown,conflicts:s?s.conflicts??null:null,pendingStability:s?s.pending??null:null};
 const coordination=coordenarObservacoes(d,s,now),prazo=conferirPrazos(d,now),expedicao=expedicaoObservada(d,now);
 const recommendation=(id,title,why,check,route,owner,priority)=>({id,title,why,check,route,owner,priority,nature:'ORIENTACAO_DE_CONFERENCIA',authorizesAction:false});
 // 27/11 (César): a tela principal responde o que está acontecendo, o que merece atenção e qual ação tomar. O foco é
 // OPERACIONAL primeiro — prazo atingido, comanda retida, parte que falta na boqueta, salão; qualidade de dado (praça sem
 // mapa, código repetido, fonte que falta) vai para o diagnóstico e só vira foco quando não há nada operacional.
 let focus;
 if(!d&&!s&&!health.recent)focus=recommendation('sources','Confirme a atualização das fontes','Nenhuma leitura recente confirmada. Isso não significa operação vazia.','Verificar se os leitores estão atualizando.','fontes','Gerência','atenção');
 else if(prazo){focus=recommendation('deadline','Conferir prazo · '+orderIdentityFor(v,prazo,now),prazo.count+(prazo.count===1?' comanda está':' comandas estão')+' com o prazo do iFood atingido e sem pronto registrado.','Verificar o estado no Gestor e na boqueta antes de cobrar a produção. A leitura não comprova atraso físico.','delivery','Caixa','atenção');focus.ref=prazo.ref;}
 else if(held.length)focus=recommendation('held',held.length===1?'Conferir pedido':'Conferir pedidos',held.length===1?'1 comanda ficou retida e pode não ter chegado às praças.':held.length+' comandas ficaram retidas e podem não ter chegado às praças.','Conferir a comanda na Teknisa e no Gestor antes de cobrar a produção; a retenção não prova atraso.','delivery','Caixa','atenção');
 else if(coordination.verification) {const c=coordination.verification;focus=recommendation('dependency','Conferir '+(c.product??'SKU '+c.sku)+' na praça '+(labels[c.station]??c.station),c.count+' comandas que dependem de outras praças têm esse produto.','Confirmar na boqueta se essa parte já chegou. A leitura não prova que ela seja a última parte ou que esteja atrasada.','pracas','Boqueta','consulta');focus.area=c.station;}
 else if(s&&((s.conflicts??0)>0||(s.pending??0)>0))focus=recommendation('salao','Conferir leitura do Salão','Há conflitos ou registros aguardando estabilidade.','Conferir mesas e comandas observadas sem presumir ocupação ou serviço.','salao','Maître','atenção');
 else if(unmapped.length)focus=recommendation('mapping','Produtos sem setor',gaps.unmappedLines+' linhas em '+unmapped.length+' comandas não têm praça comprovada.','Validar código de árvore e decisão da revisão antes de rotear.','delivery','Gerência','atenção');
 else if(ambiguous.length)focus=recommendation('identity','Conferir códigos que se repetem',ambiguous.length+(ambiguous.length===1?' código externo aparece':' códigos externos aparecem')+' em mais de um registro observado.','Comparar revisão e identidade antes de qualquer decisão.','delivery','Caixa','atenção');
 else if(unknown.length)focus=recommendation('sources','Dados indisponíveis','Confira no Gestor ou aguarde a atualização.','Ver conexões.','fontes','Gerência','atenção');
 else if(!d&&health.recent)focus=recommendation('idle','Acompanhar atualização do Delivery','O leitor apresenta progresso recente, mas não há comanda recente nesta amostra.','Aguardar novas observações; não interpretar a ausência como fila vazia.','delivery','Caixa','consulta');
 else focus=recommendation('verify','Acompanhar comandas com mais de uma praça',multi+' comandas abertas têm itens de mais de uma praça.','Conferir andamento físico na boqueta; não é uma fila comprovada de pedidos em preparo.','pracas','Boqueta','consulta');
 // Diagnóstico (27/11): o que é qualidade da leitura — fica fora da tela principal, numa gaveta própria.
 const diagnostico=[];
 if(d&&ambiguous.length&&focus.id!=='identity')diagnostico.push({id:'identity',texto:ambiguous.length+(ambiguous.length===1?' código externo repetido':' códigos externos repetidos'),route:'delivery',filter:'identity'});
 if(d&&unmapped.length&&focus.id!=='mapping')diagnostico.push({id:'mapping',texto:gaps.unmappedLines+(gaps.unmappedLines===1?' linha sem praça comprovada':' linhas sem praça comprovada'),route:'delivery',filter:'mapping'});
 if(d&&held.length&&focus.id!=='held')diagnostico.push({id:'held',texto:held.length+(held.length===1?' comanda retida pelo leitor':' comandas retidas pelo leitor'),route:'delivery',filter:'held'});
 for(const u of unknown)if(focus.id!=='sources')diagnostico.push({id:'sources',texto:u,route:'fontes'});
 gaps.openOrders=d?d.orders.filter(o=>o&&o.ref&&!(o.gestor?.estado==='TERMINAL_RECORDED'&&['CONCLUDED','CANCELLED'].includes(o.gestor.evento))).length:null;
 return {focus,gaps,diagnostico,coordination,expedicao,salaoObserved:!!s,deliveryObserved:!!d,ambiguous,unmapped,held:held.map(o=>({ref:o.ref,code:orderLabel(o)})),physicalPriority:null,riskOfDelay:null,capacity:null,releasePotential:null};
}
