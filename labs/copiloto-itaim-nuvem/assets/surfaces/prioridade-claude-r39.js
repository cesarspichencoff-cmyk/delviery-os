import {agora as __agoraLeitura} from './relogio-leitura.js';
import {orderIdentity} from './order-identity-r60.js';
import {prioridadeMotoboy} from './refino-20261201/prioridade-motoboy.js';
// Adapter for the original Claude decision engine. Native source is partial, never physical evidence.
import {partesDaPraca} from './decisoes-itaim.js';
import {prazoDoPedido} from './fila-producao-itaim.js';
import {esc} from '../components/ui.js';
import {referenceProductName} from './nomes-referencia-v73.js';
export function prioridadeObservada(o,praca){
 if(o?.disponivel!==true||o.leitura_velha!==false||o.conferencia_ativa!==true||!o.previa_por_praca||!Array.isArray(o.pedidos))return null;
 const lookup=new Map(),ambiguous=new Set();for(const p of o.pedidos){if(lookup.has(p.chave_gestor))ambiguous.add(p.chave_gestor);lookup.set(p.chave_gestor,p)}
 const resolve=(_,k)=>ambiguous.has(k)?null:lookup.get(k);
 const [first]=partesDaPraca(o,praca,resolve);if(!first)return null;
 const {p,itens}=first;const seq=p.teknisa?.sequencia,code=p.codigo;
 if(!/^\d{4}$/.test(code)||!/^\d{3}$/.test(seq??'')||o.pedidos.filter(q=>q.codigo===code||q.teknisa?.sequencia===seq).length!==1)return {state:'IDENTITY_REVIEW'};
 if(p.preparo?.passou_min==null&&p.preparo?.faltam_min==null)return {state:'DEADLINE_REVIEW'};
 const rows=itens.map(i=>({name:referenceProductName(i.codigo_produto),quantity:i.quantidade}));if(rows.some(x=>!x.name))return {state:'ITEM_REVIEW'};
 return {state:'OBSERVED_PRIORITY',sequence:seq,code,deadline:prazoDoPedido(p),courier:p.entregador?.situacao==='na loja',items:rows,notesKnown:false,batchAuthorized:false,physicalAuthority:false};
}
export function prioridadeView(o,praca){
 const a=prioridadeObservada(o,praca);if(!a)return '';if(a.state!=='OBSERVED_PRIORITY')return '<aside class="real-notice" data-prioridade-claude="review">Conferir a primeira comanda: '+esc({IDENTITY_REVIEW:'identidade a confirmar.',DEADLINE_REVIEW:'prazo a confirmar.',ITEM_REVIEW:'produto a confirmar.'}[a.state])+'</aside>';
 return '<aside class="real-notice" data-prioridade-claude="observed"><b>Conferir primeiro</b> · Teknisa '+esc(a.sequence)+' / iFood #'+esc(a.code)+' · '+esc(a.deadline)+(a.courier?' · entregador na loja':'')+'<ul>'+a.items.map(i=>'<li>'+esc(i.quantity)+' × '+esc(i.name)+'</li>').join('')+'</ul><small>Confira a comanda e as observações antes de preparar. Leitura parcial, sem confirmação da boqueta.</small></aside>';
}

export function prioridadePorEsperaView(v,praca,now=__agoraLeitura()){const a=prioridadeMotoboy(v,praca,now),p=a.priority;if(!p)return '<aside class="real-notice" data-prioridade-motoboy="unavailable"><b>Prioridade · motoboy na loja</b><p>'+esc(a.state==='WAIT_UNKNOWN'?'Tempo de espera não confirmado':a.state==='NO_MATCH'?'Nenhum motoboy confirmado nesta fila':'Sem leitura conjunta confirmada')+'</p></aside>';return '<aside class="real-notice" data-prioridade-motoboy="observed"><b>Conferir primeiro · maior espera registrada</b> · '+esc(orderIdentity({sequence:p.sequence,ifood:p.code}))+' · '+esc(p.wait)+' min na loja'+(a.unknownWait?' · há espera não informada':'')+'<ul>'+p.items.map(i=>'<li>'+esc(i.qty)+' × '+esc(i.name)+'</li>').join('')+'</ul><small>Confira as observações na comanda.</small></aside>'}
