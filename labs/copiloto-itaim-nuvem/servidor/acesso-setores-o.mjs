// Revisão 07/12-o — acesso da equipe por setor (Q-039, autorizada pelo César em 07/12/2026).
// Uma camada na frente da n. Quem já entrava (César e a conta Atendimento) segue para a n byte a byte, sem mudança.
// Para qualquer outro e-mail confirmado pelo Firebase:
//   · login, primeiro acesso, confirmação e recuperação deixam de ser recusados pela lista de dois e-mails. Valem as mesmas
//     travas do portão (mesma origem, formulário, limite por IP na mesma tabela, corpo ≤ 4 KB, sem campo repetido);
//   · sem conta ativa, a pessoa só vê /acesso, onde pede um perfil (Salão, Sushi, Bar, Delivery, Binho, Cinthia). Só o César
//     aprova, em /usuarios. Isso é garantido pelos gatilhos do D1 (request_guard, request_review_guard), não por esta camada;
//   · com conta ativa, a pessoa entra na operação real em leitura (`somente_leitura`, sem autoridade operacional), com o
//     menu do seu setor. Gerência individual (Binho, Cinthia) vê também a Gestão: histórico de desempenho e ações do dia.
// Nada aqui amplia a porta do dono: canal de ações (Pronto/aviso), links das TVs, aprovação de usuários, bancada, Pronto
// por voz e as rotas de ingestão continuam na n, e lá uma identidade fora da lista é anônima (401).
// A Estação TATÁ e as TVs não mudam: seguem com os próprios códigos, sem depender de conta pessoal.
const AUTH_POSTS=new Set(['/__login','/cadastro','/confirmar','/recuperar-senha']);
const ENTRADA=new Set(['/','/index.html','/acesso','/login','/cadastro','/confirmar','/recuperar-senha','/usuarios','/usuarios/revisar','/operacao-real','/operacao-real.html','/api/operacao-real','/api/previsao-diaria','/historico','/api/historico/desempenho','/api/acoes/hoje']);
const MENU={delivery:'delivery',salao:'agora',sushi:'agora',bar:'agora',gerencia:'gestao'};
const H={'Cache-Control':'private, no-store','Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const page=(status,body)=>new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TATÁ OS</title><style>body{font:16px system-ui;background:#0a0c0b;color:#f1ebdd;max-width:440px;margin:50px auto;padding:24px}a,small{color:#20f02a}</style><small>TATÁ OS · ITAIM</small><h2>'+body+'</h2><p><a href="/">Voltar ao acesso</a></p></html>',{status,headers:H});
const json=(status,x)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const HTML_REAL={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const emailValido=e=>typeof e==='string'&&e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');

/** Lê o formulário de uma CÓPIA do pedido (o original segue intacto). null = formulário inválido. */
async function lerFormulario(req){
 const reader=req.clone().body?.getReader();if(!reader)return null;let n=0,s='';const dec=new TextDecoder('utf8',{fatal:true});
 try{for(;;){const r=await reader.read();if(r.done)break;n+=r.value.length;if(n>4096){void reader.cancel();return null}s+=dec.decode(r.value,{stream:true})}s+=dec.decode()}catch{return null}
 const f=new URLSearchParams(s);if(new Set(f.keys()).size!==[...f.keys()].length)return null;return f;
}

/** Menu da operação real por perfil: o que não é do setor sai da navegação (a n já recusa no servidor). */
export function htmlDoPerfil(html,perfil){
 let h=html.replace(/<a href="\/demonstracao">Demonstração<\/a>/,'').replace(/<a href="#\/copiloto\?unidade=ITAIM&menu=tvs">TVs<\/a>/,'');
 if(perfil!=='gerencia')h=h.replace(/<a href="#\/copiloto\?unidade=ITAIM&menu=gestao">Gestão<\/a>/,'');
 return h;
}

/**
 * deps (injetáveis no teste): identidade(req,env) → {email,subject,...}|null; admitido(identidade,env) → bool (lista atual);
 * cadastro(identidade,env) → {identity(),route(req)}; login(req,env) → Response|null; candidato → {fetch} com authorize=true
 * (operação real/histórico); previsao(req,env) → Response|null; historicoRota(base) → (req,env,ctx)→Response|null.
 */
export function acessoSetores(base,deps){
 const {identidade,admitido,cadastro,login,candidato,previsao,historicoRota,renovar=null,clock=()=>Date.now()}=deps;
 async function portaoLogin(req,env){
  const u=new URL(req.url);
  if(req.headers.get('Origin')!==u.origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('Content-Type')??''))return page(403,'Acesso não permitido');
  const f=await lerFormulario(req);if(!f)return page(400,'Revise os dados');const e=f.get('email');
  if(!emailValido(e))return page(400,'Revise os dados');
  // E-mail da lista atual: a n faz tudo como antes (inclusive a própria contagem de tentativas).
  if(await admitido({email:e.trim().toLowerCase()},env))return null;
  const ip=req.headers.get('CF-Connecting-IP');if(!ip||ip.length>64||!/^[0-9a-fA-F:.]+$/.test(ip))return page(503,'Acesso temporariamente indisponível');
  const bucket=Math.floor(clock()/300000),key=await hash(ip+'|'+bucket);
  const hit=await env.ACCESS_DB.prepare("INSERT INTO firebase_attempts(bucket_key,bucket,hits) VALUES(?,?,1) ON CONFLICT(bucket_key) DO UPDATE SET hits=hits+1 WHERE hits<12 RETURNING hits").bind(key,bucket).first();
  if(!hit)return page(429,'Muitas tentativas. Aguarde alguns minutos.');
  return await login(req,env)??page(503,'Acesso temporariamente indisponível');
 }
 return {async fetch(req,env,ctx){
  const u=new URL(req.url),p=u.pathname;
  try{
   if(req.method==='POST'&&AUTH_POSTS.has(p)){const r=await portaoLogin(req,env);if(r)return r;return base.fetch(req,env,ctx)}
   if(!ENTRADA.has(p))return base.fetch(req,env,ctx);
   // Renovação da sessão da equipe (registro sessoes-equipe-o, que exclui o César). Sem renovação, segue o pedido original.
   let r2=req,cookies=[];
   if(renovar&&req.method==='GET'){const ren=await renovar(req,env);if(ren?.state==='renewed'&&ren.req&&Array.isArray(ren.cookies)){r2=ren.req;cookies=ren.cookies}}
   const id=await identidade(r2,env);
   if(!id||await admitido(id,env))return base.fetch(req,env,ctx);
   const resp=await atender(r2,env,ctx,id);
   if(!cookies.length)return resp;
   const hh=new Headers(resp.headers);for(const c of cookies)hh.append('Set-Cookie',c);return new Response(resp.body,{status:resp.status,statusText:resp.statusText,headers:hh});
  }catch{return p.startsWith('/api/')?json(503,{error:'ACCESS_CHECK_UNAVAILABLE'}):page(503,'Acesso temporariamente indisponível')}
 }};
 async function atender(req,env,ctx,id){
  const u=new URL(req.url),p=u.pathname;
  {
   // Daqui em diante: e-mail confirmado fora da lista atual.
   const cad=cadastro(id,env),a=await cad.identity({strict:true}),conta=a?.account??null;
   if(!conta||['/acesso','/login','/cadastro','/confirmar','/recuperar-senha','/usuarios','/usuarios/revisar'].includes(p)){const r=await cad.route(req);if(r)return r}
   if(!conta)return page(403,'Acesso pendente');
   const perfil=conta.sector==='gerencia'?(conta.kind==='individual'?'gerencia':null):conta.sector;
   if(!perfil||!MENU[perfil])return page(403,'Acesso bloqueado. Procure a gerência.');
   if(!['GET','HEAD'].includes(req.method))return json(405,{error:'METHOD'});
   if(p==='/'||p==='/index.html')return new Response(null,{status:303,headers:{Location:'/operacao-real#/copiloto?unidade=ITAIM&menu='+MENU[perfil],'Cache-Control':'private, no-store'}});
   if(p==='/operacao-real'||p==='/operacao-real.html'){
    const a2=await env.ASSETS.fetch(new Request(new URL('/operacao-real.html',u.origin)));if(a2.status!==200)return new Response(a2.body,{status:a2.status,headers:HTML_REAL});
    return new Response(htmlDoPerfil(await a2.text(),perfil),{status:200,headers:HTML_REAL});
   }
   if(p==='/api/operacao-real')return candidato.fetch(req,env,ctx);
   if(p==='/api/previsao-diaria')return await previsao(req,env)??json(404,{error:'NOT_FOUND'});
   const gerente=perfil==='gerencia';
   if(p==='/historico'){if(!gerente)return json(403,{error:'PERFIL'});return candidato.fetch(req,env,ctx)}
   if(p==='/api/historico/desempenho'||p==='/api/acoes/hoje'){
    if(!(gerente||(perfil==='delivery'&&p==='/api/acoes/hoje')))return json(403,{error:'PERFIL'});
    // A porta do m é satisfeita só aqui dentro, para este perfil; a porta real do dono (canal de ações) não é tocada.
    const interno={fetch:(r,e,c)=>new URL(r.url).pathname==='/api/actions/capability'?new Response(null,{status:200}):candidato.fetch(r,e,c)};
    return await historicoRota(interno)(req,env,ctx)??json(404,{error:'NOT_FOUND'});
   }
   return json(404,{error:'NOT_FOUND'});
  }
 }
}
