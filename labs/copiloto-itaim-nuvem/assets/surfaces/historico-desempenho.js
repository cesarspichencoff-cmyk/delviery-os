// Histórico de desempenho do Itaim (07/12, missão final, continuação). Funções puras, usadas pela nuvem (que grava um
// resumo por dia e turno) e pela tela (que lê a referência). Regras:
//  · a única medida que existe é o TEMPO DA COMANDA: do início ao pronto registrados pelo provedor (prazo.inicio →
//    prazo.ready). Nunca é tempo de preparo de um produto;
//  · "praça" = comandas em que todos os itens (fora bebida/sobremesa/montagem) são de uma praça só;
//  · "produto" = comandas de UM item com quantidade 1: é referência INDIRETA do produto (tempo da comanda dele), e a
//    tela diz isso. Produto só se compara com ele mesmo; praça só com ela mesma;
//  · separado por turno (almoço × jantar) e canal. Esta fonte só mede o Delivery iFood (canal 'delivery_ifood'); salão
//    e outros canais não têm início/pronto aqui e não entram;
//  · referência histórica só com amostra suficiente: ao menos MIN_AMOSTRAS comandas em MIN_DIAS dias diferentes. Sem
//    isso, nada (a tela usa o próprio turno de hoje e diz que o histórico ainda está se formando).
// A referência cresce sozinha: cada dia novo entra na mediana e nas faixas (p25–p75) dos últimos DIAS_JANELA dias.
export const PRACAS_H=['combinados','duplas','enrolados','enrolados_quentes','cozinha_quentes'];
const APOIO=new Set(['bar_bebidas','montagem_outros','sobremesa']);
export const CANAL='delivery_ifood',DIAS_JANELA=28,MIN_AMOSTRAS=6,MIN_DIAS=2,MAX_POR_CHAVE=400;
const diaSP=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
export const diaDe=t=>diaSP.format(t);
const dec=ms=>Math.round(ms/6000)/10; // minutos com uma casa
/** Amostras medidas do dia de `now` (SP), por turno: {dia, turnos:{ALMOCO:{comanda:[min],praca:{id:[min]},produto:{sku:[min]}}, ...}} */
export function amostrasDoDia(v,now){
 const d=v?.delivery;if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||d?.status!=='OBSERVED_PARTIAL'||!Array.isArray(d.orders))return null;
 const dia=diaDe(now),turnos={};
 for(const o of d.orders){
  const p=o?.prazo;if(!['ALMOCO','JANTAR'].includes(o?.turno)||o.retido===true||o.gestor?.evento==='CANCELLED'||p?.kind!=='PROVIDER_RECORDED_TIMING')continue;
  if(!Number.isSafeInteger(p.inicio)||!Number.isSafeInteger(p.ready)||p.ready<p.inicio||p.ready>now||p.ready-p.inicio>3*3600_000||diaDe(p.ready)!==dia)continue;
  const itens=(o.itens??[]).filter(i=>!APOIO.has(i?.praca_referencia));
  if(!itens.length||itens.some(i=>!PRACAS_H.includes(i.praca_referencia)||!Number.isFinite(i.quantidade)))continue;
  const t=turnos[o.turno]??={comanda:[],praca:{},produto:{}},m=dec(p.ready-p.inicio);
  if(t.comanda.length<MAX_POR_CHAVE)t.comanda.push(m);
  const pr=new Set(itens.map(i=>i.praca_referencia));
  if(pr.size===1){const id=[...pr][0];const a=t.praca[id]??=[];if(a.length<MAX_POR_CHAVE)a.push(m)}
  if(itens.length===1&&itens[0].quantidade===1&&/^[A-Za-z0-9.]{1,32}$/.test(String(itens[0].sku??''))){const a=t.produto[String(itens[0].sku)]??=[];if(a.length<MAX_POR_CHAVE)a.push(m)}
 }
 return {dia,canal:CANAL,turnos};
}
const quantil=(s,q)=>{if(!s.length)return null;const i=(s.length-1)*q,lo=Math.floor(i),hi=Math.ceil(i);return Math.round((s[lo]+(s[hi]-s[lo])*(i-lo))*10)/10};
function resumo(porDia){const dias=porDia.filter(x=>Array.isArray(x)&&x.length);const xs=dias.flat().filter(Number.isFinite).sort((a,b)=>a-b);
 if(xs.length<MIN_AMOSTRAS||dias.length<MIN_DIAS)return null;return {mediana:quantil(xs,.5),p25:quantil(xs,.25),p75:quantil(xs,.75),n:xs.length,dias:dias.length}}
/** Referência de um turno a partir das linhas gravadas ({dia, body:{turnos}}), excluindo `hoje`. */
export function referencias(linhas,turno,hoje){
 const corpo=(Array.isArray(linhas)?linhas:[]).filter(l=>l&&l.dia!==hoje&&l.body?.turnos?.[turno]).map(l=>l.body.turnos[turno]);
 if(!corpo.length)return {turno,canal:CANAL,dias:0,comanda:null,praca:{},produto:{}};
 const chaves=k=>[...new Set(corpo.flatMap(c=>Object.keys(c[k]??{})))];
 const praca={},produto={};
 for(const id of chaves('praca')){const r=resumo(corpo.map(c=>c.praca?.[id]));if(r)praca[id]=r}
 for(const sku of chaves('produto')){const r=resumo(corpo.map(c=>c.produto?.[sku]));if(r)produto[sku]={...r,indireta:true}}
 return {turno,canal:CANAL,dias:corpo.length,comanda:resumo(corpo.map(c=>c.comanda)),praca,produto};
}
