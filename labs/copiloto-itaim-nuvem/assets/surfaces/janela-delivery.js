import {agora as __agoraLeitura} from './relogio-leitura.js';
import {deliveryHealth} from './saude-entrega-v124.js';
// 09/12-ae (César: "Aplique os horários operacionais também à Kai e ao Delivery OS, diferenciando pausa programada, falha de
// leitura e ausência real de pedidos"). Uma regra só, usada pela tela do Delivery e pela Kai.
//
// Janelas: as que a ponte do caixa já aplica, e que a tela do Delivery já usava (collectionWindow): 11h00–15h00 de segunda
// a sexta, 11h00–16h30 no sábado e no domingo, e 18h00–23h20 todo dia. Provadas nos diários health-r90 de 05 a 09/12: fora
// delas a ponte manda só o Salão (SALON_ONLY), sem erro. A ponte e o leitor não foram alterados.
//
// Estados (nenhum inventa pedido nem ausência de pedido):
//   PAUSA_PROGRAMADA  fora da janela: a ponte não lê o Delivery por desenho. Não é falha e não diz se há pedidos.
//   RETOMANDO         janela aberta há menos de 10 min e ainda sem leitura: a primeira leitura demora alguns minutos.
//   COM_PEDIDOS       lista do Gestor lida há até 3 min, com pedidos.
//   SEM_PEDIDOS       lista do Gestor lida há até 3 min, vazia: ausência real de pedidos naquele momento.
//   LEITOR_EM_DIA     sem lista recente, mas a saúde assinada do leitor prova leitura recente: nenhum pedido mudou. Não dá
//                     para afirmar que não há pedidos.
//   FALHA_DE_LEITURA  janela aberta, sem lista recente e sem prova de leitura: falha, a conferir no Gestor.
export const JANELAS=Object.freeze({semana:Object.freeze([[660,900],[1080,1400]]),fimDeSemana:Object.freeze([[660,990],[1080,1400]])});
export const CARENCIA_MIN=10;
export const LISTA_MS=180_000;
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+'h'+String(m%60).padStart(2,'0');
const hora=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(t);
export function relogioSP(now){
 const a=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now),get=t=>a.find(x=>x.type===t)?.value;
 return {m:Number(get('hour'))*60+Number(get('minute')),fimDeSemana:['Sat','Sun'].includes(get('weekday'))};
}
/** {aberta, abriu (minuto da abertura da janela atual) | null, fecha | null, proxima (minuto da próxima abertura), amanha}. */
export function janelaDelivery(now=__agoraLeitura()){
 const {m,fimDeSemana}=relogioSP(now),js=fimDeSemana?JANELAS.fimDeSemana:JANELAS.semana;
 const atual=js.find(([a,b])=>m>=a&&m<b);
 if(atual)return {aberta:true,abriu:atual[0],fecha:atual[1],proxima:null,amanha:false};
 const prox=js.find(([a])=>a>m);
 return {aberta:false,abriu:null,fecha:null,proxima:prox?prox[0]:660,amanha:!prox};
}
const listaFresca=(d,now)=>d?.status==='OBSERVED_PARTIAL'&&Number.isFinite(d.latest_observed_at)&&d.latest_observed_at<=now&&now-d.latest_observed_at<=LISTA_MS&&Array.isArray(d.orders);
/** {estado, titulo, texto, desde (ms | null)}. v = leitura da operação (viewmodel). */
export function estadoDelivery(v,now=__agoraLeitura()){
 const j=janelaDelivery(now);
 if(!j.aberta){
  const volta=(j.amanha?'amanhã às ':'às ')+hm(j.proxima),entre=j.proxima===1080&&!j.amanha;
  return {estado:'PAUSA_PROGRAMADA',titulo:'Delivery em pausa programada',desde:null,
   texto:'Pausa programada da leitura do Delivery'+(entre?' entre o almoço e o jantar':' fora do expediente')+'; volta '+volta+'. Não é falha e não diz se há pedidos: confira no Gestor.'};
 }
 const d=v?.delivery;
 if(listaFresca(d,now)){
  const n=d.orders.length;
  return n?{estado:'COM_PEDIDOS',titulo:'Delivery em leitura',desde:null,texto:'Leitura do Delivery em dia: '+n+(n===1?' pedido':' pedidos')+' no Gestor.'}
   :{estado:'SEM_PEDIDOS',titulo:'Nenhum pedido no Delivery',desde:null,texto:'Leitura do Delivery em dia: nenhum pedido no Gestor agora.'};
 }
 const h=deliveryHealth(v,now);
 if(h.recent)return {estado:'LEITOR_EM_DIA',titulo:'Leitor do Delivery em dia',desde:null,texto:'Leitor do Delivery saudável, mas nenhum pedido mudou nos últimos 3 min e a lista ainda não chegou. Ela volta com o próximo pedido.'};
 const {m}=relogioSP(now);
 if(m-j.abriu<CARENCIA_MIN)return {estado:'RETOMANDO',titulo:'Delivery retomando',desde:null,texto:'A leitura do Delivery reabriu às '+hm(j.abriu)+' e a primeira leitura ainda não chegou; leva alguns minutos.'};
 const ult=[d?.latest_observed_at,h.checked_at].filter(t=>Number.isFinite(t)&&t<=now).sort((a,b)=>b-a)[0]??null;
 const hoje=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(t);
 const desde=ult!==null&&hoje(ult)===hoje(now)?Math.max(ult,now-(m-j.abriu)*60_000):null;
 return {estado:'FALHA_DE_LEITURA',titulo:'Sem leitura do Delivery',desde,texto:'Sem leitura do Delivery no expediente'+(desde?' desde as '+hora(desde):'')+'. Não é pausa programada: confira os pedidos no Gestor.'};
}
