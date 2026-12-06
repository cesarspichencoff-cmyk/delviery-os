import {agora as __agoraLeitura} from './relogio-leitura.js';
// Assisted readiness, no provider write. Existing signed view model only.
import {parseReadyVoice} from './pronto-voz-v124.js';
import {prepareSpeech} from './busca-real-v124.js';
const digits=x=>typeof x==='string'&&/^\d{3,12}$/.test(x),hex=(x,n)=>typeof x==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(x),age=(t,n,max)=>Number.isSafeInteger(t)&&t>0&&t<=n&&n-t<=max;
export function assistedQuery(raw){const m=/^(?:dar pronto|pronto)\s+(\d{3,12})$/i.exec(String(raw??'').trim());return m?m[1]:null}
export function assistedSpeech(raw,confidence){if(typeof raw==='string'&&/^(?:dar pronto|pronto)\s+/i.test(raw.trim())){const c=parseReadyVoice(raw,confidence);return c?{kind:'query',query:'pronto '+c}:{kind:'hold',reason:'Número não reconhecido com segurança. Use o teclado.'}}return prepareSpeech(raw,confidence)}
const result=(state,code,ref=null,at=null)=>({state,code,ref,at,actionAuthorized:false});
export function assistedReady(v,code,now=__agoraLeitura()){
 if(!digits(code))return result('INVALID',null);
 const d=v?.delivery;if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||d?.status!=='OBSERVED_PARTIAL'||!age(d.latest_observed_at,now,30000)||!Array.isArray(d.orders))return result('UNAVAILABLE',code);
 const rows=d.orders.filter(o=>o.codigo_curto===code);if(rows.length!==1)return result(rows.length?'AMBIGUOUS':'NOT_OBSERVED',code);
 const o=rows[0],ctx=Array.isArray(v.order_context)?v.order_context.filter(x=>x.ref===o.ref&&x.revision===o.revisao):[];
 if(!hex(o.ref,24)||!hex(o.revisao,64)||o.retido!==false||ctx.length!==1||ctx[0].match!=='correspondencia_comprovada'||ctx[0].action_authorized!==false)return result('REVIEW',code);
 const e=o.gestor,p=o.andamento;
 if(e?.estado==='TERMINAL_RECORDED'&&e.classe==='correspondencia_comprovada'&&age(e.em,now,86400000)&&['CANCELLED','CONCLUDED'].includes(e.evento))return result(e.evento==='CANCELLED'?'CANCELLED':'CLOSED',code,o.ref,e.em);
 if(p?.basis==='PROVIDER_EVENT_EXACT_REVISION'&&p.match==='correspondencia_comprovada'&&p.physical===null&&age(p.ready_at,now,86400000)&&age(p.last_at,now,86400000)&&p.last_at>=p.ready_at){
  if(p.state==='READY_RECORDED'&&p.last_at===p.ready_at)return result('READY_OBSERVED',code,o.ref,p.ready_at);
  if(p.state==='DEPARTURE_RECORDED')return result('DEPARTURE_OBSERVED',code,o.ref,p.last_at);
  if(p.state==='READY_HISTORY_ONLY')return result('READY_HISTORY_ONLY',code,o.ref,p.ready_at);
 }
 return result('CHECK_IN_GESTOR',code,o.ref);
}
export function assistedMessage(r){return ({INVALID:'Informe o número completo do pedido.',UNAVAILABLE:'Leitura recente indisponível. Consulte o Gestor.',AMBIGUOUS:'Código repetido. Não agir por este resultado.',NOT_OBSERVED:'Pedido não encontrado nesta amostra. Consulte o Gestor.',REVIEW:'Correspondência ou revisão não comprovada. Confira no Gestor.',CANCELLED:'Cancelamento registrado no iFood.',CLOSED:'Encerramento registrado no iFood.',READY_OBSERVED:'Evento de pronto registrado no iFood. Confira o estado atual no Gestor.',DEPARTURE_OBSERVED:'Evento posterior de saída registrado no iFood.',READY_HISTORY_ONLY:'Pronto anterior registrado; andamento atual a conferir.',CHECK_IN_GESTOR:'Pedido conciliado. Confira itens, observações e recebimento físico; se estiver pronto, marque no Gestor. A próxima leitura poderá mostrar o evento.'})[r.state]??'Consulte o Gestor.'}
