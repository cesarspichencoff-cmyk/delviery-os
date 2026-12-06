import {agora as __agoraLeitura} from './relogio-leitura.js';
import {friendlyName,confirmedCommercialStation,menuComponent} from './tata-cadastro-28nov.js';
// The original commercial items only. No physical stage, no duplicate order count.
const labels={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',sushi_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem/outros',nao_mapeada:'Praça não mapeada'};
const terminal=(o,now)=>o?.gestor?.estado==='TERMINAL_RECORDED'&&['CONCLUDED','CANCELLED'].includes(o.gestor.evento)&&Number.isFinite(o.gestor.em)&&o.gestor.em<=now;
const sku=x=>typeof x==='string'&&/^[A-Za-z0-9.]{1,32}$/.test(x)?x:null;
export function agruparPracas(d,now=__agoraLeitura()){
 if(d?.status!=='OBSERVED_PARTIAL'||!Number.isFinite(d.latest_observed_at)||d.latest_observed_at>now||now-d.latest_observed_at>180000||!Array.isArray(d.orders))return null;
 const gs=new Map(),refs=new Set();
 for(const o of d.orders){if(typeof o?.ref!=='string'||refs.has(o.ref)||!Array.isArray(o.itens))return null;refs.add(o.ref);if(terminal(o,now))continue;
 for(const [ix,i]of o.itens.entries()){
 if(menuComponent(i.codigo_arvore??i.sku))continue;const station=confirmedCommercialStation(i.codigo_arvore??null,i.sku??null)??i.praca_referencia;const key=station&&Object.hasOwn(labels,station)?station:'nao_mapeada',g=gs.get(key)??{id:key,label:labels[key],orders:new Set(),lines:0,knownUnits:0,unknownQuantities:0,products:new Map()};gs.set(key,g);
 // Use code/tree identity, not names. Unknown SKU remains a separate row.
 const tree=sku(i.codigo_arvore),native=sku(i.sku),productKey=tree?'tree:'+tree:native?'native:'+native:'unknown:'+o.ref+':'+ix;
 const p=g.products.get(productKey)??{key:productKey,code:tree??native,name:friendlyName(i.codigo_arvore??null,i.sku??null)??(typeof i.produto==='string'&&!/^[0-9A-Za-z.]{8,40}$/.test(i.produto)?i.produto:'Produto a conferir'),orders:new Map(),knownUnits:0,unknownQuantities:0,lines:0};g.products.set(productKey,p);
 const q=Number.isFinite(i.quantidade)&&i.quantidade>0?i.quantidade:null;g.lines++;p.lines++;g.orders.add(o.ref);if(q===null){g.unknownQuantities++;p.unknownQuantities++}else{g.knownUnits+=q;p.knownUnits+=q}
 const r=p.orders.get(o.ref)??{ref:o.ref,code:o.codigo_curto??null,revision:o.revisao,units:0,unknownQuantities:0,lines:0};p.orders.set(o.ref,r);r.lines++;if(q===null)r.unknownQuantities++;else r.units+=q;
 }}
 return [...gs.values()].map(g=>({...g,orders:g.orders.size,products:[...g.products.values()].map(p=>({...p,orders:[...p.orders.values()]})).sort((a,b)=>b.knownUnits-a.knownUnits||a.name.localeCompare(b.name,'pt-BR'))})).sort((a,b)=>b.orders-a.orders||a.label.localeCompare(b.label,'pt-BR'));
}
