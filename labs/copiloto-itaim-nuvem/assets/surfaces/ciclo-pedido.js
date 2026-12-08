// Ciclo de vida do pedido para os avisos da Tatá (08/12, missão final do Assistente). Funções puras + memória do dia.
// Problema medido: a Tatá às vezes continuava avisando preparo de pedido já pronto. Os avisos vinham da lista de preparo
// do Gestor (TV de produção) e da TV de motoboys, que podem chegar atrasadas em relação ao Pronto; o estado do pedido no
// iFood (prazo.claim / prazo.ready / evento terminal), que já vem na mesma leitura, não era consultado.
// Regra (César, 08/12):
//   preparo → pode avisar produção · pronto → some todo aviso de preparo · cancelado → some tudo
//   despachado → nunca mais aviso de preparo nem de expedição · concluído → encerra todos os avisos do pedido.
// O estágio de um pedido só AVANÇA no dia (memória neste aparelho): leitura antiga não ressuscita aviso removido.
// Código curto do iFood pode se repetir no dia: preparo que COMEÇOU depois do fim registrado é outro pedido.
export const ESTAGIO=Object.freeze({preparo:1,pronto:2,despachado:3,concluido:4,cancelado:4});
const NOVO_PEDIDO_MS=2*60_000;
const DIA=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(t);
const ts=x=>Number.isSafeInteger(x)&&x>0?x:null;
const COD=x=>typeof x==='string'&&/^[0-9A-Za-z]{1,12}$/.test(x);

/** Evidências desta leitura, por código: o estágio mais avançado que a fonte afirma, com a hora do fato. */
export function evidencias(v){
 const out=new Map(),pos=(code,estagio,em,fonte,inicio=null)=>{if(!COD(code))return;const a=out.get(code);
  if(!a||ESTAGIO[estagio]>ESTAGIO[a.estagio]||ESTAGIO[estagio]===ESTAGIO[a.estagio]&&(em??0)>(a.em??0))out.set(code,{estagio,em,fonte,inicio:inicio??a?.inicio??null})};
 const d=v?.delivery;
 if(Array.isArray(d?.orders))for(const o of d.orders){const c=o?.codigo_curto,p=o?.prazo??null,g=o?.gestor??null,obs=ts(o?.observado_em),ini=ts(p?.inicio);
  if(g?.evento==='CANCELLED')pos(c,'cancelado',ts(g.em)??obs,'gestor',ini);
  else if(g?.evento==='CONCLUDED'||p?.claim==='CONCLUDED')pos(c,'concluido',ts(g?.em)??ts(p?.latest)??obs,g?.evento?'gestor':'ifood',ini);
  else if(p?.claim==='DISPATCHED'||p?.claim==='ARRIVED_AT_DESTINATION')pos(c,'despachado',ts(p.latest)??obs,'ifood',ini);
  else if(p?.claim==='READY_TO_PICKUP'||ts(p?.ready))pos(c,'pronto',ts(p?.ready)??ts(p?.latest)??obs,'ifood',ini)}
 const m=v?.motoboys_tv,at=ts(m?.source_at);
 if(at){for(const s of Array.isArray(m.signals)?m.signals:[])if(s?.etapa==='pronto')pos(s.codigo,'pronto',Number.isSafeInteger(s.pronto_ha_min)?at-s.pronto_ha_min*60_000:at,'gestor');
  for(const r of Array.isArray(m.rows)?m.rows:[])if(r?.etapa==='pronto · entregador na loja')pos(r.codigo,'pronto',at,'gestor')}
 return out;
}
/** Início observado de um pedido que a lista de preparo do Gestor ainda mostra. */
export const inicioPreparo=(o,sourceAt)=>Number.isSafeInteger(o?.minutes)&&ts(sourceAt)?sourceAt-o.minutes*60_000:null;
/** O pedido de preparo com este início é o mesmo que a memória encerrou? (código curto repetido = outro pedido) */
const mesmoPedido=(reg,inicio)=>!reg||inicio===null||reg.em===null||inicio<=reg.em+NOVO_PEDIDO_MS;

/** Memória do dia, neste aparelho: o estágio de cada pedido só avança. */
export function criarMemoriaCiclo({store=globalThis.localStorage,chave='tata-ciclo-pedidos-v1'}={}){
 let s=null;
 const carregar=now=>{if(s?.dia===DIA(now))return s;try{const x=JSON.parse(store?.getItem(chave)??'null');if(x?.dia===DIA(now)&&x.pedidos&&typeof x.pedidos==='object')return s=x}catch{}return s={dia:DIA(now),pedidos:{}}};
 const gravar=()=>{try{store?.setItem(chave,JSON.stringify(s))}catch{}};
 return {
  /** Junta as evidências desta leitura e devolve o estágio vigente de cada pedido conhecido hoje. */
  observar(v,now){const st=carregar(now);let mudou=false;
   const p=v?.production_tv,pAt=ts(p?.source_at);
   // preparo começado DEPOIS do fim registrado = outro pedido com o mesmo código: a memória volta a preparo
   for(const o of Array.isArray(p?.orders)?p.orders:[]){const reg=st.pedidos[o?.code],ini=inicioPreparo(o,pAt);if(reg&&!mesmoPedido(reg,ini)){st.pedidos[o.code]={estagio:'preparo',em:ini,fonte:'gestor'};mudou=true}}
   for(const [c,e] of evidencias(v)){const reg=st.pedidos[c];if(!reg||ESTAGIO[e.estagio]>ESTAGIO[reg.estagio]||reg.estagio==='preparo'){if(!reg||reg.estagio!==e.estagio||reg.em!==e.em){st.pedidos[c]={estagio:e.estagio,em:e.em,fonte:e.fonte};mudou=true}}}
   const ks=Object.keys(st.pedidos);if(ks.length>600){for(const k of ks.sort((a,b)=>(st.pedidos[a].em??0)-(st.pedidos[b].em??0)).slice(0,ks.length-600))delete st.pedidos[k];mudou=true}
   if(mudou)gravar();
   return new Map(Object.entries(st.pedidos))},
  limpar(){s=null;try{store?.removeItem(chave)}catch{}}
 };
}
/** Estágio vigente para um código, considerando que o mesmo código pode ser outro pedido mais novo. */
export function estagioDe(estados,code,inicio=null){const r=estados?.get?.(code);if(!r)return null;return mesmoPedido(r,inicio)?r.estagio:null}

/**
 * Leitura sem o que já passou de fase, para os motores dos avisos e do Foco (modeloExpedicao, turnoSignals,
 * inteligenciaMedias continuam iguais e passam a ver o mesmo pedido no mesmo estágio). Não muda a leitura da tela.
 * Mantém os contratos: vaga de pedido removido fica "ausente" e a contagem de espera é recalculada.
 */
export function limparLeitura(v,estados){
 if(!v||!estados?.size)return v;
 const passou=(code,ate,inicio=null)=>{const e=estagioDe(estados,code,inicio);return e!==null&&ESTAGIO[e]>=ESTAGIO[ate]};
 let out=v;const p=v.production_tv;
 if(p&&Array.isArray(p.orders)&&Array.isArray(p.slots)){const fora=new Set(p.orders.filter(o=>passou(o.code,'pronto',inicioPreparo(o,p.source_at))).map(o=>o.key));
  if(fora.size){const orders=p.orders.filter(o=>!fora.has(o.key)),slots=p.slots.map(s=>fora.has(s.key)?{...s,absent:true}:s),dentro=new Set(slots.map(s=>s.key));
   out={...out,production_tv:{...p,orders,slots,waiting:orders.filter(o=>!dentro.has(o.key)).length}}}}
 const m=v.motoboys_tv;
 if(m&&Array.isArray(m.rows)&&Array.isArray(m.signals)){
  const tira=(codigo,etapa)=>etapa==='em preparo'?passou(codigo,'pronto'):passou(codigo,'despachado');
  const rows=m.rows.filter(r=>!tira(r.codigo,r.etapa==='em preparo'?'em preparo':'pronto')),signals=m.signals.filter(s=>!tira(s.codigo,s.etapa));
  if(rows.length!==m.rows.length||signals.length!==m.signals.length)out={...out,motoboys_tv:{...m,rows,signals}}}
 return out;
}
/** Fase do aviso: o que o encerra. Preparo some no pronto; expedição some no despacho; tudo some no fim/cancelamento. */
export const FASE_DO_AVISO=Object.freeze({esperando:'preparo',preparo:'preparo','risco-atraso':'preparo','so-quentes':'preparo',entregar:'expedicao',pronto:'expedicao','conferir-saida':'expedicao',sacolas:'expedicao'});
export function avisoEncerrado(kind,code,estados){if(!code)return false;const e=estagioDe(estados,code);if(e===null)return false;
 const f=FASE_DO_AVISO[kind];return ESTAGIO[e]>=ESTAGIO[f==='preparo'?'pronto':f==='expedicao'?'despachado':'concluido']}
