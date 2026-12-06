import {agora as __agoraLeitura} from './relogio-leitura.js';
import {confirmedCommercialStation,menuComponent} from './tata-cadastro-28nov.js';
// Composition of exact-revision commercial lines, not components, physical work or bag counts.
const labels={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem/outros',sobremesa:'Sobremesa'};
const order=Object.keys(labels);
const terminal=o=>o?.gestor?.estado==='TERMINAL_RECORDED'&&['CONCLUDED','CANCELLED'].includes(o.gestor.evento);
const validRef=x=>typeof x==='string'&&/^[a-f0-9]{24}$/.test(x);
export function composicaoObservada(d,now=__agoraLeitura()){
 if(d?.status!=='OBSERVED_PARTIAL'||!Number.isFinite(d.latest_observed_at)||d.latest_observed_at>now||now-d.latest_observed_at>180000||!Array.isArray(d.orders)||d.orders.length>250)return null;
 const ids=new Set(),codes=new Map(),groups=new Map(),unknown=[],closed=[];
 for(const o of d.orders){if(!validRef(o?.ref)||ids.has(o.ref)||!Array.isArray(o.itens)||!(/^[a-f0-9]{64}$/.test(o.revisao??'')))return null;ids.add(o.ref);if(o.codigo_curto)codes.set(o.codigo_curto,(codes.get(o.codigo_curto)??0)+1)}
 for(const o of d.orders){const ref={ref:o.ref,code:o.codigo_curto??null,revision:o.revisao};
 if(terminal(o)){closed.push(ref);continue}
 const station=i=>confirmedCommercialStation(i.codigo_arvore??null,i.sku??null)??i.praca_referencia,commercial=o.itens.filter(i=>!menuComponent(i.codigo_arvore??i.sku)),stations=[...new Set(commercial.map(station))];const reason=o.retido!==false?'REVISION_HELD_OR_UNKNOWN':!o.codigo_curto||codes.get(o.codigo_curto)!==1?'IDENTITY_TO_CHECK':!commercial.length||commercial.some(i=>!Object.hasOwn(labels,station(i))||!Number.isFinite(i.quantidade)||i.quantidade<=0)?'INCOMPLETE_CLASSIFICATION':null;
 if(reason){unknown.push({...ref,reason});continue}
 stations.sort((a,b)=>order.indexOf(a)-order.indexOf(b));const k=stations.join('+'),g=groups.get(k)??{key:k,stations,label:stations.map(x=>labels[x]).join(' + '),orders:[]};g.orders.push(ref);groups.set(k,g);
 }
 return {groups:[...groups.values()].sort((a,b)=>b.orders.length-a.orders.length||a.label.localeCompare(b.label,'pt-BR')),unknown,terminalCount:closed.length,retained:d.orders.length,coverage:false,bagCount:null,physicalQueue:null};
}
