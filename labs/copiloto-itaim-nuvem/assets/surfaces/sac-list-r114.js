import {agora as __agoraLeitura} from './relogio-leitura.js';
import {orderIdentity,confirmedSequence,customerUnavailable} from './order-identity-r60.js';
// SAC R11.5: leitura e conciliação local, sem autoridade de ação.
const labels={restricao:'Restrição alimentar',endereco:'Endereço',falta:'Falta de item',qualidade:'Reclamação do que chegou',alteracao:'Pedido de alteração',tempo:'Pergunta sobre o tempo',outro:'Mensagem do cliente'};
const stations={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',sushi_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem/outros'};
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const fresh=(x,now,age)=>Number.isFinite(x)&&x<=now&&now-x<=age;
const safeInt=x=>Number.isSafeInteger(x)&&x>=0;
// 07/12: pedido vinculado pelo id do Gestor (SAC da loja). Contexto do próprio Gestor; não é a conciliação da nuvem.
const gestorEstados={PLACED:'Recebido',CONFIRMED:'Confirmado',GOING_TO_ORIGIN:'Entregador a caminho da loja',ARRIVED_AT_ORIGIN:'Entregador na loja',READY_TO_PICKUP:'Pronto',COLLECTED:'Coletado',DISPATCHED:'Saiu para entrega',ARRIVED_AT_DESTINATION:'Entregador no destino',CONCLUDED:'Concluído',CANCELLED:'Cancelado'};
const gestorHoras=[['confirmado','confirmado'],['pronto','pronto'],['entregador_na_loja','entregador na loja'],['saiu','saiu'],['concluido','concluído'],['cancelado','cancelado']];
function gestorPedido(p,lido){
 const g=p.vinculo==='gestor'&&p.codigo&&!p.antiga?p.pedido_gestor:null;if(!g||typeof g!=='object'||typeof g.horarios!=='object'||!g.horarios)return null;
 const ok=t=>Number.isSafeInteger(t)&&t>0&&t<=lido+60000,h=gestorHoras.filter(([k])=>ok(g.horarios[k])).map(([k,n])=>[n,g.horarios[k]]);
 return {estado:Object.hasOwn(gestorEstados,g.ultimo_evento)?gestorEstados[g.ultimo_evento]:null,horas:h,previsao:Number.isSafeInteger(g.entrega_prevista)&&g.entrega_prevista>0?g.entrega_prevista:null,itens:safeInt(g.itens)?g.itens:null,fim:g.ultimo_evento==='CONCLUDED'||g.ultimo_evento==='CANCELLED'};
}
const horaSP=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(t);
function gestorTexto(g){return 'No Gestor: '+(g.estado??'situação a conferir')+g.horas.map(([n,t])=>' · '+n+' '+horaSP(t)).join('')+(!g.fim&&g.previsao?' · previsão '+horaSP(g.previsao):'')+(g.itens!==null?' · '+g.itens+(g.itens===1?' item':' itens'):'')+'. Pedido identificado pelo id do Gestor.'}
function reconcile(p,v,now){
 const no={linked:false,ref:null,stations:[],unknownStations:false};
 if(p.antiga||p.vinculo!=='unico'||!hex(p.chave_gestor,64)||!hex(p.revisao_gestor,16)||!hex(p.ref,24)||!hex(p.revisao,64))return no;
 const d=v?.delivery;
 if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!fresh(v.observed_at,now,180000)||d?.status!=='OBSERVED_PARTIAL'||!fresh(d.latest_observed_at,now,180000)||!Array.isArray(d.orders)||d.orders.length>5000)return no;
 const refs=d.orders.filter(o=>o?.ref===p.ref);
 const codes=d.orders.filter(o=>o?.codigo_curto===p.codigo);
 if(refs.length!==1||codes.length!==1||refs[0]!==codes[0])return no;
 const o=refs[0];
 if(o.revisao!==p.revisao||!fresh(o.observado_em,now,180000)||o.retido!==false||o.gestor?.estado==='TERMINAL_RECORDED'||!Array.isArray(o.itens))return no;
 const names=new Set();let unknown=false;
 for(const i of o.itens){if(i&&Object.hasOwn(stations,i.praca_referencia))names.add(stations[i.praca_referencia]);else unknown=true}
 return {linked:true,ref:o.ref,sequence:confirmedSequence(v,o,now),stations:[...names].sort(),unknownStations:unknown||!o.itens.length};
}
export function sacListModel(x,now=__agoraLeitura(),v=null){
 const no=state=>({state,rows:[],counts:null});
 if(x?.schema!=='deliveryos-sac-chat@1'||x.unit_id!=='ITAIM')return no('unavailable');
 if(x.estado_leitura==='indisponivel')return no(x.motivo==='loja_nao_comprovada'?'unverified':'unavailable');
 if(x.cobertura!=='previa'||x.nivel!=='lista'||!['ok','parcial'].includes(x.estado_leitura)||!Array.isArray(x.previas)||x.previas.length>500)return no('unavailable');
 if(!Number.isFinite(now)||!fresh(x.lido_em,now,120000))return no('stale');
 const prov=x.proveniencia;
 // Earlier candidate could derive provenance from matching short code. Do not use it.
 if(x.versao!=='sac-authority-r1'||prov?.unit_id!=='ITAIM'||prov.verificada_servidor!==true||prov.vinculo!=='chave+revisao')return no('unverified');
 const seen=new Set(),rows=[];
 for(const p of x.previas){
  if(!p||typeof p.codigo!=='string'||!(p.codigo===''||/^\d{4}$/.test(p.codigo))||(p.codigo&&seen.has(p.codigo))||p.trecho!==''||typeof p.antiga!=='boolean'||!safeInt(p.nao_lidas)||!['loja','cliente','ifood','desconhecido'].includes(p.autor))return no('invalid');
  if(p.codigo)seen.add(p.codigo);const state=p.nao_lidas>0?'nao_lida':p.autor==='cliente'?'aguardando_resposta':p.autor==='loja'?'respondida':'recebida';if(p.estado!==state)return no('invalid');
  const waiting=state==='nao_lida'||state==='aguardando_resposta',min=waiting&&!p.antiga&&Number.isFinite(p.ultima_em)&&p.ultima_em<=x.lido_em&&x.lido_em-p.ultima_em<86400000?Math.floor((now-p.ultima_em)/60000):null;
  rows.push({code:p.codigo,state,waiting,old:p.antiga,min,unread:p.nao_lidas,subject:p.autor==='cliente'&&Object.hasOwn(labels,p.assunto?.id)?labels[p.assunto.id]:null,gestor:gestorPedido(p,x.lido_em),...reconcile(p,v,now)});
 }
 const counts={total:rows.length,nao_lida:rows.filter(p=>p.state==='nao_lida').length,aguardando_resposta:rows.filter(p=>p.state==='aguardando_resposta').length,respondida:rows.filter(p=>p.state==='respondida').length,recebida:rows.filter(p=>p.state==='recebida').length};
 if(Object.entries(counts).some(([k,v])=>x.contagens?.[k]!==v))return no('invalid');
 const msgs=rows.reduce((s,p)=>s+p.unread,0);if(!safeInt(msgs))return no('invalid');
 const partial=x.integral!==true||x.estado_leitura!=='ok'||!safeInt(x.nao_lidas_lista)||x.nao_lidas_lista!==msgs;
 return {state:partial?'partial':'current',rows:rows.sort((a,b)=>Number(b.waiting)-Number(a.waiting)||Number(b.old)-Number(a.old)||(b.min??-1)-(a.min??-1)||a.code.localeCompare(b.code)),counts,at:x.lido_em};
}
export function sacListView(x,now=__agoraLeitura(),v=null){
 const m=sacListModel(x,now,v),states={unavailable:'Chat sem leitura agora. Não significa ausência de mensagens.',stale:'Última leitura do chat desatualizada. Confira no Gestor.',unverified:'Identidade da loja não comprovada. Confira o chat no Gestor.',invalid:'Leitura do chat a conferir.'};
 if(!m.counts)return '<p class="sac-sem-contagem" data-sem-contagem><strong>Aguardando resposta: —</strong> <span>'+e(states[m.state])+'</span></p>';
 const c=m.counts,partial=m.state==='partial',p=partial?'Pelo menos ':'',stateText={nao_lida:'Não lida',aguardando_resposta:'Lida · última mensagem do cliente',respondida:'Última mensagem da loja',recebida:'Autor a conferir'};
 const unread=c.nao_lida+(c.nao_lida===1?' conversa não lida':' conversas não lidas');
 const pending=c.aguardando_resposta+(c.aguardando_resposta===1?' conversa lida aguardando resposta':' conversas lidas aguardando resposta');
 return '<section class="sac-resumo-local"><h3>Conversas do Gestor</h3><p><strong>'+p+unread+' · '+(partial?'pelo menos ':'')+pending+'</strong></p><p class="sac-limite">Contagem de conversas na lista, não de mensagens ou do histórico completo.'+(partial?' Lista incompleta.':'')+'</p>'+(m.rows.length?'<ul class="sac-conversas">'+m.rows.map(r=>'<li><strong>'+e(r.code?orderIdentity({sequence:r.sequence,ifood:r.code}):'Pedido não identificado')+'</strong><small>'+e(customerUnavailable())+'</small><span>'+e(stateText[r.state])+(r.unread?' · '+r.unread+(r.unread===1?' mensagem não lida':' mensagens não lidas'):'')+(r.subject?' · '+e(r.subject):'')+(r.waiting?(r.old?' · outro dia':r.min!==null?' · '+r.min+' min desde a última mensagem':''):'')+'</span><small>'+(r.linked?'<a data-sac-linked href="#/copiloto?unidade=ITAIM&menu=delivery&ref='+e(encodeURIComponent(r.ref))+'">Consultar pedido conciliado</a>':r.gestor?'<span data-sac-gestor>'+e(gestorTexto(r.gestor))+'</span>':r.code?'Pedido sem vínculo confirmado.':'Conversa sem pedido identificado no Gestor.')+'</small>'+(r.linked?'<small>'+(r.stations.length?'Praças do pedido: '+e(r.stations.join(' · '))+'. ':'')+(r.unknownStations?'Há itens sem praça confirmada. ':'')+'Contexto, não identificação do item reclamado. Confirme no SAC.</small>':'')+'</li>').join('')+'</ul>':partial?'<p>Sem conversas disponíveis.</p>':'<p>Nenhuma conversa nesta lista.</p>')+'</section>';
}
