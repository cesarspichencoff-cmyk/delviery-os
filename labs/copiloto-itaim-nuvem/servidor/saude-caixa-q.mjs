// Revisão 07/12-q — saúde do caixa na Gerência (César, 07/12: "Na Gerência do próprio aplicativo, disponibilize
// discretamente o estado de saúde dos componentes"). Uma camada na frente da p, só para duas rotas; o resto segue para a p.
//   · POST /api/caixa-saude/ingest: o supervisor do caixa manda, a cada passada (5 min), um retrato assinado com a MESMA
//     chave Ed25519 da ponte (READER_BRIDGE_PUBLIC_KEY). Nenhum segredo, binding ou chave nova. Envelope fechado e pequeno,
//     emitido há no máximo 2 min, sequência estritamente crescente (sem replay). Guarda só o último, numa linha do D1.
//   · GET /api/gerencia/saude-caixa: só a gerência (o dono pela porta do canal de ações, como as TVs; Binho e Cinthia pela
//     conta individual ATIVA). Devolve o último retrato e a idade. Sem notícia do caixa há mais de 15 min = perda prolongada
//     de comunicação, decidida AQUI (o caixa não consegue dizer que perdeu a comunicação).
import {canonical} from './transporte-dois-leitores-v1.mjs';
export const SEM_NOTICIA_MS=15*60_000;
export const CATEGORIAS=['leitor','comunicacao','automacoes','motoboys','recuperacao'];
const json=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const chaves=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===[...k].sort().join('|');
const n=x=>Number.isSafeInteger(x)&&x>=0;
const txt=(x,max=160)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\u0000-\u001f<>]/.test(x);
const hora=x=>x===null||(typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(x));
const ID=/^[a-z0-9_]{2,32}$/;

/** Retrato que o supervisor manda: componentes (ok/fora) e problemas que pesam na operação. Nada de pedido, cliente ou segredo. */
export function retratoValido(s){
 if(!chaves(s,['em','componentes','problemas','instalacoes']))return false;
 if(!hora(s.em)||s.em===null)return false;
 const c=s.componentes;if(!c||typeof c!=='object'||Array.isArray(c))return false;
 const ids=Object.keys(c);if(ids.length<1||ids.length>12)return false;
 for(const id of ids){const x=c[id];if(!ID.test(id)||!chaves(x,['nome','ok','desde'])||!txt(x.nome,60)||typeof x.ok!=='boolean'||!hora(x.desde))return false}
 if(!Array.isArray(s.problemas)||s.problemas.length>12)return false;
 for(const p of s.problemas)if(!chaves(p,['categoria','problema','desde','impacto','tentativa','situacao'])||!CATEGORIAS.includes(p.categoria)||!txt(p.problema)||!hora(p.desde)||p.desde===null||!txt(p.impacto,200)||!txt(p.tentativa,200)||!txt(p.situacao,200))return false;
 const i=s.instalacoes;if(!chaves(i,['gatilho','salao'])||!(i.gatilho===null||txt(i.gatilho,40))||!(i.salao===null||txt(i.salao,40)))return false;
 return true;
}
export function envelopeValido(e,agora){
 return chaves(e,['schema','source','unit','issued_at','sequence','saude'])&&e.schema==='deliveryos-itaim-caixa-saude@1'&&e.source==='itaim-caixa-supervisor'&&e.unit==='ITAIM'&&n(e.issued_at)&&n(e.sequence)&&e.sequence>0&&e.issued_at<=agora+5000&&agora-e.issued_at<=120000&&retratoValido(e.saude);
}

/** Armazenamento no D1: uma linha por unidade, só o último retrato. */
export function lojaD1(db){
 let pronto=null;const tabela=()=>pronto??=db.prepare('CREATE TABLE IF NOT EXISTS caixa_saude_q(unit TEXT PRIMARY KEY,sequence INTEGER NOT NULL,envelope TEXT NOT NULL,received_at INTEGER NOT NULL)').run();
 return {
  async ultimo(unit){await tabela();return await db.prepare('SELECT sequence,envelope,received_at FROM caixa_saude_q WHERE unit=?').bind(unit).first()??null},
  async gravar(unit,seq,envelope,agora){await tabela();const r=await db.prepare('INSERT INTO caixa_saude_q(unit,sequence,envelope,received_at) VALUES(?,?,?,?) ON CONFLICT(unit) DO UPDATE SET sequence=excluded.sequence,envelope=excluded.envelope,received_at=excluded.received_at WHERE excluded.sequence>caixa_saude_q.sequence').bind(unit,seq,envelope,agora).run();return (r?.meta?.changes??0)===1},
 };
}

/**
 * deps: chave(env) → CryptoKey Ed25519 | null; loja(env) → {ultimo, gravar}; dono(req,env,ctx) → bool (porta do canal de
 * ações da o); gerenteIndividual(req,env) → bool (conta individual de gerência ATIVA); relogio() → ms.
 */
export function saudeCaixa(base,deps){
 const {chave,loja,dono,gerenteIndividual,relogio=()=>Date.now()}=deps;
 return {async fetch(req,env,ctx){
  const u=new URL(req.url),p=u.pathname;
  if(p==='/api/caixa-saude/ingest'){
   if(req.method!=='POST')return json(405,{error:'METHOD'});
   let k;try{k=await chave(env)}catch{k=null}if(!k)return json(503,{error:'NOT_CONFIGURED'});
   let pacote;try{const raw=await req.text();if(raw.length>8192)return json(413,{error:'SIZE'});pacote=JSON.parse(raw)}catch{return json(400,{error:'INVALID'})}
   if(!chaves(pacote,['envelope','signature'])||typeof pacote.signature!=='string'||!/^[a-f0-9]{128}$/.test(pacote.signature))return json(400,{error:'INVALID'});
   const e=pacote.envelope,agora=relogio();if(!envelopeValido(e,agora))return json(400,{error:'INVALID'});
   let ok=false;try{ok=await crypto.subtle.verify('Ed25519',k,Uint8Array.from(pacote.signature.match(/../g),x=>parseInt(x,16)),new TextEncoder().encode(canonical(e)))}catch{}
   if(!ok)return json(403,{error:'SIGNATURE'});
   try{const gravou=await loja(env).gravar(e.unit,e.sequence,JSON.stringify(e),agora);return gravou?json(200,{state:'ACCEPTED'}):json(409,{state:'REPLAY'})}catch{return json(503,{error:'UNAVAILABLE'})}
  }
  if(p==='/api/gerencia/saude-caixa'){
   if(req.method!=='GET')return json(405,{error:'METHOD'});
   const site=req.headers.get('Sec-Fetch-Site');if(site==='cross-site'||site==='same-site')return json(403,{error:'ORIGIN'});
   if(u.search)return json(400,{error:'SEM_PARAMETROS'});
   let pode=false;try{pode=await dono(req,env,ctx)||await gerenteIndividual(req,env)}catch{return json(503,{error:'UNAVAILABLE'})}
   if(!pode)return json(401,{error:'AUTH_REQUIRED'});
   let linha;try{linha=await loja(env).ultimo('ITAIM')}catch{return json(503,{error:'UNAVAILABLE'})}
   const agora=relogio();
   if(!linha)return json(200,{estado:'SEM_NOTICIA',recebido_em:null,idade_s:null,saude:null});
   const e=JSON.parse(linha.envelope),idade=agora-linha.received_at;
   return json(200,{estado:idade>SEM_NOTICIA_MS?'SEM_NOTICIA':'EM_DIA',recebido_em:new Date(linha.received_at).toISOString(),idade_s:Math.round(idade/1000),saude:e.saude});
  }
  return base.fetch(req,env,ctx);
 }};
}
