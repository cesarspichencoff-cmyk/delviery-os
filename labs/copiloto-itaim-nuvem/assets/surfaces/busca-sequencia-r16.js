import {agora as __agoraLeitura} from './relogio-leitura.js';
import {customerUnavailable} from './order-identity-r60.js';
import {nativeProduction} from './restored-workflow.js';
import {referenceProductName} from './nomes-referencia-v73.js';
import {esc} from '../components/ui.js';
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase(),labels={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem',unknown:'Praça a conferir'};
export function sequenceQuery(raw){
 const q=normalize(raw);let m=/^t(\d{3})i(\d{4})$/.exec(q)||/^(\d{3})\s+(\d{4})$/.exec(q)||/^(?:teknisa|sequencia|comanda)\s+(\d{3})\s+ifood\s+(\d{4})$/.exec(q);
 if(m)return {kind:'pair',sequence:m[1],code:m[2]};
 m=/^t?(\d{3})$/.exec(q)||/^(?:teknisa|sequencia|comanda)\s+(\d{3})$/.exec(q);
 if(m)return {kind:'sequence',sequence:m[1]};
 if(/^(?:teknisa|sequencia|comanda)\b/.test(q)||/^t\d+(?:i.*)?$/.test(q))return {kind:'invalid'};
 return null;
}
export function sequenceResult(v,q,now=__agoraLeitura()){
 if(!q||q.kind==='invalid')return {state:'INVALID'};
 if(!nativeProduction(v,now))return {state:'UNAVAILABLE'};
 const p=v.production_tv,matching=p.orders.filter(o=>o.sequence===q.sequence),slots=p.slots.filter(o=>o.sequence===q.sequence&&o.absent);
 if(matching.length>1||slots.length)return {state:'AMBIGUOUS'};
 if(!matching.length)return {state:'NOT_OBSERVED'};
 const o=matching[0];
 if(p.orders.filter(x=>x.code===o.code).length>1||p.slots.some(x=>x.absent&&x.code===o.code))return {state:'AMBIGUOUS'};
 if(q.kind==='pair'&&q.code!==o.code)return {state:'PAIR_MISMATCH'};
 return {state:'OBSERVED',sourceAt:p.source_at,sequence:o.sequence,code:o.code,items:o.items.map(i=>({name:referenceProductName(i.sku)??(i.sku?'Produto '+i.sku:'Produto a conferir'),quantity:i.quantity,station:labels[i.station],note:i.note})),passed:o.passed,remaining:o.remaining};
}
export function sequenceView(v,q,now=__agoraLeitura()){
 const r=sequenceResult(v,q,now),msg={INVALID:'Informe três dígitos para a sequência e, se desejar, quatro para o iFood. Ex.: T007I0123.',UNAVAILABLE:'Fonte de produção indisponível ou vencida. A sequência não pode ser consultada.',AMBIGUOUS:'Identificação ambígua nesta leitura. Confira diretamente na comanda.',NOT_OBSERVED:'Sequência não observada na amostra em preparo. Não significa que o pedido não exista.',PAIR_MISMATCH:'O par informado não corresponde ao registro observado. Nenhuma comanda foi selecionada.'};
 if(r.state!=='OBSERVED')return '<section class="real-card" data-sequence-result="'+r.state+'"><h2>Comanda</h2><p>'+esc(msg[r.state])+'</p></section>';
 const clock=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(r.sourceAt);
 return '<section class="real-card" data-sequence-result="OBSERVED"> <h2>Comanda '+esc(r.sequence)+' · iFood '+esc(r.code)+'</h2><p>'+esc(customerUnavailable())+'</p><p>Atualizado às '+esc(clock)+'</p><p>'+esc(r.passed!==null?'Atraso registrado: '+r.passed+' min':r.remaining!==null?'Prazo registrado: '+r.remaining+' min restantes':'Prazo a conferir')+'</p>'+(r.items.length?'<ul>'+r.items.map(i=>'<li><strong>'+esc(i.quantity)+' × '+esc(i.name)+'</strong> · '+esc(i.station)+(i.note?' · Conferir observação na comanda':'')+'</li>').join('')+'</ul>':'<p>Itens não disponíveis neste registro.</p>')+'<p>Confira a comanda.</p></section>';
}
