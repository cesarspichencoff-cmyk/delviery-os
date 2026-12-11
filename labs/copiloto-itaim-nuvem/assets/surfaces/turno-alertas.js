import {agora as __agoraLeitura} from './relogio-leitura.js';
// Mini copiloto do turno: bolinhas lado a lado, na ordem do fluxo físico do pedido.
// Só sinais observados nesta leitura; ausência de fonte aparece como "—", nunca como zero.
import {printPlan} from './impressao-seletiva-observada.js';
import {validMotoboys} from './motoboys-tv-contract.js';
import {esc} from '../components/ui.js';
const ident=(seq,code)=>(seq?'Comanda '+seq+' · ':'')+'iFood '+code;
export function turnoSignals(v,now=__agoraLeitura()){
 const fresh=v?.unit==='ITAIM'&&Number.isSafeInteger(v.observed_at)&&v.observed_at<=now&&now-v.observed_at<=46000;
 if(!fresh)return null;
 const plan=printPlan(v,now),report=id=>plan.find(r=>r.id===id);
 const m=validMotoboys(v.motoboys_tv,v.observed_at,now)?v.motoboys_tv:null;
 const seqOf=new Map();for(const r of plan)for(const y of r.rows??[])if(y.sequence&&y.code)seqOf.set(y.code,y.sequence);
 const porComanda=new Set(['so-quentes','quentes-enrolados']);
 const rows=id=>{const r=report(id);if(r?.available&&porComanda.has(id)){const g=new Map();for(const y of r.rows){const x=g.get(y.code)??{key:id+':'+y.code,code:y.code,id:ident(y.sequence??seqOf.get(y.code),y.code),itens:[],prazo:y.detail};x.itens.push((y.quantity?y.quantity+' × ':'')+y.label);g.set(y.code,x)}return [...g.values()].map(x=>({key:x.key,code:x.code,id:x.id,detail:x.itens.join(', ')+(x.prazo?' · '+x.prazo:'')}))}return r?.available?r.rows.map(y=>({key:id+':'+y.code+':'+y.label,code:y.code,id:ident(y.sequence??seqOf.get(y.code),y.code),detail:(y.quantity?y.quantity+' × ':'')+y.label+(y.detail?' · '+y.detail:'')})):null};
 const sig=f=>m?m.signals.filter(f).map(s=>({key:'sig:'+s.codigo+':'+s.etapa,code:s.codigo,id:ident(seqOf.get(s.codigo),s.codigo),minutes:s.etapa==='pronto'?s.pronto_ha_min:Math.max(s.minutos??0,s.passou_min??0),detail:s.etapa==='pronto'?'pronto há '+s.pronto_ha_min+' min, sem sair':(s.minutos!==null?s.minutos+' min em preparo':'em preparo')+(s.passou_min?' · passou '+s.passou_min+' min do prazo':'')})).sort((a,b)=>b.minutes-a.minutes):null;
 const waiting=m?m.rows.filter(r=>r.etapa==='em preparo'&&r.nome).map(r=>({key:'espera:'+r.codigo,code:r.codigo,id:ident(seqOf.get(r.codigo),r.codigo),minutes:r.ha_min??0,detail:r.nome+' na loja'+(r.ha_min!==null?' há '+r.ha_min+' min':'')+' · pedido ainda em preparo'+(r.entrega_ate?' · entrega até '+r.entrega_ate:'')})).sort((a,b)=>b.minutes-a.minutes):null;
 const bags=report('sacolas');
 const a=v.atendimento,pending=Number.isSafeInteger(a?.aguardando)&&a.aguardando>=0&&Number.isSafeInteger(a.lido_em)&&a.lido_em<=now&&now-a.lido_em<=90000?a.aguardando:null;
 return [
  {id:'preparo-longo',label:'Preparo longo',hint:'35 min ou mais em preparo, ou 10 min além do prazo',list:sig(s=>s.etapa==='em preparo')},
  {id:'so-quentes',label:'Só quentes',hint:'pedido em preparo só com Sushi Quentes e Cozinha',list:rows('so-quentes')},
  {id:'quentes-enrolados',label:'Quentes + enrolados',hint:'em preparo com quentes e enrolados',list:rows('quentes-enrolados')},
  {id:'item-unico',label:'Item único',hint:'comanda ativa com uma unidade de um só produto',list:rows('item-unico')},
  {id:'pronto-parado',label:'Pronto parado',hint:'pronto há 10 min ou mais sem sair',list:sig(s=>s.etapa==='pronto')},
  {id:'sacolas',label:'Duas ou mais sacolas',hint:'pela regra de montagem; confira na bancada',list:bags?.available?bags.rows.filter(r=>r.multiple===true).map(r=>({key:'sacola:'+r.code,code:r.code,id:ident(r.sequence,r.code),detail:r.label})):null},
  {id:'motoboy-esperando',label:'Motoboy esperando',hint:'entregador na loja e o pedido dele ainda em preparo',list:waiting},
  {id:'mensagens',label:'Mensagens sem resposta',hint:'',count:pending,list:null,local:true}
 ];
}
export function attentionStrip(v,now=__agoraLeitura()){
 const s=turnoSignals(v,now);
 if(!s)return '<section class="real-card turno-alertas" data-turno-sinais><h2>Sinais do turno</h2><p>Sem leitura atual do Itaim.</p></section>';
 const bubble=(x,i)=>{const n=x.local?x.count:x.list?.length;const body=x.local?(n===null?'<p>Sem leitura recente do chat agora; isso não significa que não haja mensagem. Confira no Gestor.</p>':'')+'<a href="#/copiloto?unidade=ITAIM&amp;menu=atendimento">Abrir atendimento</a>':x.list===null?'<p>Fonte deste sinal sem leitura agora.</p>':x.list.length?'<ul>'+x.list.slice(0,30).map(y=>'<li><b>'+esc(y.id)+'</b> · '+esc(y.detail)+'</li>').join('')+'</ul>'+(x.list.length>30?'<p>Mais '+(x.list.length-30)+' no relatório de impressão.</p>':''):'<p>Nenhum agora.</p>';
  // Toque fluido (11/12): a bolinha só abre/fecha; o detalhe fica num painel EMBAIXO da fileira (mostrado pelo CSS
  // com :has), então nenhuma bolinha muda de lugar. name= deixa uma aberta por vez.
  return {bolinha:'<details class="turno-sinal" name="turno-sinal" id="turno-sinal-'+esc(x.id)+'" data-sinal="'+esc(x.id)+'"'+(n?' data-ativo':'')+'><summary><b>'+esc(n??'—')+'</b><span>'+esc(x.label)+'</span></summary></details>',
   corpo:'<div class="turno-sinal__corpo" data-de="'+esc(x.id)+'"><h3>'+esc(x.label)+'</h3>'+(x.hint?'<small>'+esc(x.hint)+'</small>':'')+body+'</div>'}};
 const b=s.map(bubble);
 return '<section class="real-card turno-alertas" data-turno-sinais><h2>Sinais do turno</h2><div class="turno-sinais">'+b.map(x=>x.bolinha).join('')+'</div><div class="turno-sinais__detalhe">'+b.map(x=>x.corpo).join('')+'</div><small>Toque numa bolinha para ver os pedidos. Ordem do fluxo: preparo → montagem → saída.</small></section>';
}
