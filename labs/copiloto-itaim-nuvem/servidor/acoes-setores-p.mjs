// Revisão 07/12-p — o aviso de sacolas pelas contas da equipe (César, 07/12: "cada setor executa as ações operacionais
// autorizadas sem depender da minha conta pessoal; mantenha a aprovação pela Gerência e as permissões individuais").
// Uma camada na frente da o, só para /api/actions/{capability,prepare,confirm,status}. Tudo o mais segue para a o.
//   · Quem a lista atual admite (César, Atendimento) segue para a o → n byte a byte: o canal do dono não muda.
//   · Conta ATIVA, aprovada pelo César em /usuarios, do perfil Delivery (estação do setor) ou da gerência individual (Binho,
//     Cinthia): o MESMO canal R84 (mesma rota appActionRoute, mesmo broker, mesma tabela, mesma ponte assinada do caixa, mesmo
//     núcleo da 5397 que revalida pedido, revisão, etapa e duplicidade), com um único tipo: AVISO (2 a 9 sacolas, frase de
//     confirmação com a contagem). PRONTO não: o Pronto é dado no Gestor e o gatilho só o registra; nada se duplica.
//   · Salão, Sushi, Bar, conta bloqueada, pendente ou sem sessão: segue para a o, que responde como hoje (401).
// Cada aviso guarda quem pediu (`por`: usuário da conta), só no registro da ação; o caixa recebe o mesmo de sempre.
// O status de uma ação só é visível a estas contas se a ação for um AVISO; PRONTO do dono responde UNKNOWN.
import {appActionRoute,createBroker} from './actions-app-r84.candidate.mjs';
const ROTAS=new Set(['/api/actions/capability','/api/actions/prepare','/api/actions/confirm','/api/actions/status']);
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export const TIPOS_EQUIPE=['AVISO'];

/** Perfil com direito ao aviso: o mesmo cálculo de perfil da o. */
export function perfilComAviso(conta){
 if(!conta||conta.status!=='active')return null;
 const perfil=conta.sector==='gerencia'?(conta.kind==='individual'?'gerencia':null):conta.sector;
 return perfil==='delivery'||perfil==='gerencia'?perfil:null;
}

/** Broker da equipe: o broker do canal, limitado a AVISO, com o autor gravado no registro. */
export function brokerEquipe(store,por,{clock}={}){
 const s={...store,prepare:r=>store.prepare({...r,por})};
 const b=createBroker({store:s,...(clock?{clock}:{})});
 const doTipo=async id=>(await store.get(id))?.type??null;
 return {
  async prepare(v){if(v?.type!=='AVISO')return {state:'INVALID'};return b.prepare(v)},
  async confirm(id,frase){if(await doTipo(id)!=='AVISO')return {state:'INVALID'};return b.confirm(id,frase)},
  async status(id){if(await doTipo(id)!=='AVISO')return {state:'UNKNOWN'};return b.status(id)},
 };
}

/**
 * deps: identidade(req,env) → identidade Firebase|null; admitido(id,env) → bool (lista atual); cadastro(id,env) →
 * {identity({strict})}; store(env) → store do canal R84; habilitado(env) → bool (APP_R84_ENABLE).
 */
export function acoesSetores(base,deps){
 const {identidade,admitido,cadastro,store,habilitado}=deps;
 return {async fetch(req,env,ctx){
  const p=new URL(req.url).pathname;
  if(!ROTAS.has(p))return base.fetch(req,env,ctx);
  let conta=null;
  try{
   const id=await identidade(req,env);
   if(!id||await admitido(id,env))return base.fetch(req,env,ctx);
   conta=(await cadastro(id,env).identity({strict:true}))?.account??null;
  }catch{return reply(503,{state:'UNAVAILABLE'})}
  if(!perfilComAviso(conta))return base.fetch(req,env,ctx);
  try{
   const on=await habilitado(env),st=store(env),broker=on?brokerEquipe(st,String(conta.username??'')):null;
   const r=await appActionRoute({authorize:async()=>true,broker,transportHealthy:async()=>on&&await st.healthy(Date.now())})(req,env);
   if(!r||p!=='/api/actions/capability'||r.status!==200)return r;
   const v=await r.json();return reply(200,{...v,types:TIPOS_EQUIPE});
  }catch{return reply(503,{state:'UNAVAILABLE'})}
 }};
}
