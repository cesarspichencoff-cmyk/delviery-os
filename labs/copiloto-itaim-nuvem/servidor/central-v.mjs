// Revisão 08/12-v — TATÁ Central como menu principal depois do login (missão de consolidação do ecossistema, César, 08/12).
// Uma camada na frente da u. Não cria login, conta, sessão, cookie, segredo, tabela, binding nem rota de dados.
//   · GET/HEAD /central: com sessão (a MESMA da operação), a Central com os cartões do perfil, cortados aqui; sem sessão,
//     303 para / (o login de sempre, na u).
//   · GET/HEAD / e /index.html: a u responde como sempre; quando ela manda quem já entrou para a operação (303 para
//     /operacao-real…), o destino passa a ser /central?inicio=1, com os mesmos cabeçalhos (inclusive a renovação da
//     sessão). O aparelho em modo estação touch segue da Central direto para a estação dele (só no navegador).
//   · GET/HEAD de arquivo .js/.css: a u responde como sempre. Só quando ela RECUSA (401) e quem pede tem conta de equipe
//     ATIVA (a mesma regra da camada de setores da o), o arquivo sai dos assets. Achado de 08/12: a base só entrega
//     arquivo a César e Atendimento, então a página da operação (o, Q-039) e a da Central chegariam sem estilo nem código
//     para uma conta de equipe. Só código e estilo do site: nenhum .html, nenhuma rota /api, nenhum dado, nada do robô.
//   · Todo o resto: a u, byte a byte. A operação, as TVs, a Estação TATÁ, a ingestão e os endereços antigos não mudam.
// Falha ao decidir o perfil: /central responde 503 e / segue para a u — o login e a operação não dependem da Central.
import {htmlCentral,PERFIS} from './central-cartoes-v.mjs';
export const CSP_CENTRAL="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const HTML={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':CSP_CENTRAL};
const indisponivel=()=>new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TATÁ Central</title><style>body{font:16px system-ui;background:#0a0c0b;color:#f1ebdd;max-width:440px;margin:50px auto;padding:24px}a{color:#20f02a}</style><h2>Central indisponível agora</h2><p>Os aplicativos seguem funcionando.</p><p><a href="/operacao-real">Abrir a operação</a></p></html>',{status:503,headers:{...HTML,'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
const ir=l=>new Response(null,{status:303,headers:{Location:l,'Cache-Control':'private, no-store'}});
export const EQUIPE=Object.freeze(['gerencia','delivery','salao','sushi','bar']);
export const ARQUIVO=/^\/(?!api\/|robo\/|robo-pronto-tela\.js$)(?!.*\.\.)[A-Za-z0-9_./-]+\.(?:js|css)$/;
const TIPO={js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8'};

/** deps: perfil(req,env,ctx) → um de PERFIS | null (sem sessão); lança se não conseguir decidir.
 *  equipe(req,env,ctx) → um de EQUIPE | null: só conta de equipe ativa (para os arquivos .js/.css que a u recusou). */
export function centralTata(base,{perfil,equipe=null}){
 return {async fetch(req,env,ctx){
  const u=new URL(req.url),p=u.pathname,leitura=req.method==='GET'||req.method==='HEAD';
  if(leitura&&(p==='/central'||p==='/central.html')){
   let pf;try{pf=await perfil(req,env,ctx)}catch{return indisponivel()}
   if(pf===null)return ir('/');
   // A conta Atendimento só tem a tela própria (a / dela, que a u responde com 200): a Central não a substitui.
   if(pf==='atendimento')return ir('/');
   if(!PERFIS.includes(pf))return indisponivel();
   try{
    const a=await env.ASSETS.fetch(new Request(new URL('/central.html',u.origin)));
    if(a.status!==200)return indisponivel();
    const html=htmlCentral(await a.text(),pf);
    return new Response(req.method==='HEAD'?null:html,{status:200,headers:HTML});
   }catch{return indisponivel()}
  }
  if(leitura&&equipe&&ARQUIVO.test(p)){
   const r=await base.fetch(req,env,ctx);
   if(r.status!==401)return r;
   let pf=null;try{pf=await equipe(req,env,ctx)}catch{pf=null}
   if(!EQUIPE.includes(pf))return r;
   const a=await env.ASSETS.fetch(new Request(new URL(p,u.origin),{method:'GET'}));
   if(a.status!==200){await a.body?.cancel();return r}
   await r.body?.cancel();if(req.method==='HEAD')await a.body?.cancel();
   return new Response(req.method==='HEAD'?null:a.body,{status:200,headers:{'Content-Type':TIPO[p.slice(p.lastIndexOf('.')+1)],'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
  }
  if(leitura&&(p==='/'||p==='/index.html')){
   // A u decide quem já entrou (e renova a sessão da equipe, com os cookies dela). Só o DESTINO do 303 para a operação
   // muda; qualquer outra resposta (login, acesso pendente, demonstração, erro) sai como veio.
   const r=await base.fetch(req,env,ctx);
   if(r.status!==303||!/^\/operacao-real(?:[#?]|$)/.test(r.headers.get('Location')??''))return r;
   const h=new Headers(r.headers);h.set('Location','/central?inicio=1');h.set('Cache-Control','private, no-store');
   return new Response(null,{status:303,headers:h});
  }
  return base.fetch(req,env,ctx);
 }};
}

// Sessão da equipe fora da lista de admitidos: undefined = não é equipe (segue); null = equipe sem perfil; senão o perfil.
async function contaEquipe(req,env,{equipe,admitido,conta}){
 const idEquipe=await equipe(req,env);
 if(!idEquipe||await admitido(idEquipe,env))return undefined;
 const c=await conta(idEquipe,env);
 if(!c||c.status!=='active')return null;
 const p=c.sector==='gerencia'?(c.kind==='individual'?'gerencia':null):c.sector;
 return EQUIPE.includes(p)?p:null;
}
/** Só a conta de equipe ativa (a regra da camada de setores da o); qualquer outra coisa → null. */
export async function perfilEquipe(req,env,deps){return (await contaEquipe(req,env,deps))??null}
/** Perfil de quem pede, pelas MESMAS peças que já decidem o acesso (deps injetadas pela entrada da v):
 *  equipe → conta ativa do setor; senão a porta do dono; senão outro admitido (Atendimento); senão null. */
export async function perfilDaSessao(req,env,ctx,deps){
 const {dono,admitido,idDono}=deps,e=await contaEquipe(req,env,deps);
 if(e!==undefined)return e;
 if(await dono(req,env,ctx))return 'dono';
 const id=await idDono(req,env);
 if(id&&await admitido(id,env))return 'atendimento';
 return null;
}
