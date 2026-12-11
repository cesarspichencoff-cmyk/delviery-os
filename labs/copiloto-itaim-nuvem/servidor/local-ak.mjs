// Revisão 09/12-ak — usuários do restaurante (César, 09/12/2026 ~23h40, no chat). Uma camada na frente da af/aj.
//   · Gestão (César, Cinthia, Binho) entra por e-mail, de qualquer lugar: NADA muda para ela.
//   · A conta Atendimento (e-mail) abre a porta do restaurante. Com o interruptor "exigir" LIGADO, ela sozinha não abre
//     módulo nenhum: cada pessoa entra com o usuário e a senha que o César cria, e só num aparelho vinculado ao restaurante.
//   · Interruptor DESLIGADO (padrão ao publicar): comportamento byte a byte igual ao de antes; dá para criar usuários,
//     vincular aparelhos e testar o login, que ainda não muda nada.
//   · Aparelho vinculado: o César gera um código de uso único (10 min) na administração; no aparelho do restaurante,
//     com o Atendimento entrado, alguém digita o código. O aparelho guarda só um cookie HttpOnly; o D1 guarda o hash.
//   · Senha: nunca em texto. HMAC-SHA256 com a chave do servidor (LOCAL_SENHA_PEPPER, segredo do Worker) e PBKDF2-SHA256
//     com sal, 20 000 voltas. A provisória é trocada no primeiro acesso. Limite de tentativas por aparelho e usuário.
//   · Módulos: os do perfil (Delivery, Salão, Sushi, Bar), com mostrar/retirar por pessoa; Gestão, Relatórios e Caixa
//     nunca (o D1 recusa). Nas rotas da operação o servidor corta os dados como faz para a conta de equipe (acessos-w).
//   · Só o César administra (/central/restaurante). Toda mudança grava um evento de auditoria que só acrescenta.
// TV, estações touch (códigos próprios), Caixa e a gestão por e-mail não passam por aqui.
import {EDITAVEIS,SO_GERENCIA,ROTAS,PERFIL_ROTULO,efetivos,rotaPermitida,cortarOperacao,htmlCentralW} from './acessos-w.mjs';
import {CSP_CENTRAL} from './central-v.mjs';
import {CARTOES} from './central-cartoes-v.mjs';

export const PERFIS_LOCAIS=Object.freeze(['delivery','salao','sushi','bar']);
export const MODULOS_LOCAIS=Object.freeze(EDITAVEIS.filter(m=>!SO_GERENCIA.includes(m)));
export const ITER=20000,SESSAO_S=12*3600,CODIGO_S=600,APARELHO_S=400*86400,JANELA_S=900,MAX_USUARIO=5,MAX_APARELHO=20,MAX_VINCULO=10;
const C_APARELHO='__Host-tata_aparelho',C_OPERADOR='__Host-tata_operador',C_FIREBASE=['__Host-tataos_firebase','__Host-tataos_refresh'];
const LIVRES=new Set(['/__login','/__logout','/cadastro','/confirmar','/recuperar-senha','/favicon.ico','/manifest.webmanifest','/robots.txt']);
const ESTATICO=/^\/(?!api\/)(?!.*\.\.)[A-Za-z0-9_./-]+\.(?:js|css|png|svg|ico|woff2?|webmanifest|json)$/;
const INICIO=new Set(['/','/index.html','/central','/central.html']);
const NOME=/^[a-z][a-z0-9-]{1,23}$/;
const MODULO_NOME=m=>CARTOES.find(c=>c[0]===m)?.[2]??m;
const ALFABETO='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// ───────────────────────── utilidades ─────────────────────────
const te=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',te.encode(s)));
const aleatorio=n=>{const b=new Uint8Array(n);crypto.getRandomValues(b);return b};
const igual=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const agoraS=()=>Math.floor(Date.now()/1000);
export function lerCookie(req,nome){for(const p of (req.headers.get('Cookie')??'').split(';')){const i=p.indexOf('=');if(i>0&&p.slice(0,i).trim()===nome)return p.slice(i+1).trim()}return null}
const cookie=(nome,valor,max)=>nome+'='+valor+'; Path=/; Max-Age='+max+'; HttpOnly; Secure; SameSite=Strict';
const valido=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const b64u=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

/** Hash da senha: PBKDF2-SHA256(HMAC-SHA256(pimenta, senha), sal, iter). Sem pimenta não há hash (falha fechada). */
export async function hashSenha(senha,salHex,iter,pimenta){
 if(typeof pimenta!=='string'||pimenta.length<32)throw Error('PIMENTA');
 const k=await crypto.subtle.importKey('raw',te.encode(pimenta),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const mac=await crypto.subtle.sign('HMAC',k,te.encode(senha));
 const base=await crypto.subtle.importKey('raw',mac,'PBKDF2',false,['deriveBits']);
 const sal=new Uint8Array(salHex.match(/../g).map(h=>parseInt(h,16)));
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:sal,iterations:iter},base,256));
}
export const senhaValida=s=>typeof s==='string'&&s.length>=6&&s.length<=64&&!/[\u0000-\u001f]/.test(s);

/** Formulário: mesma origem, urlencoded, ≤ 4 KB, sem campo repetido. null = inválido. */
async function lerFormulario(req){
 const u=new URL(req.url);
 if(req.headers.get('Origin')!==u.origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('Content-Type')??''))return null;
 const reader=req.body?.getReader();if(!reader)return null;let n=0,s='';const dec=new TextDecoder('utf-8',{fatal:true});
 try{for(;;){const r=await reader.read();if(r.done)break;n+=r.value.length;if(n>4096){void reader.cancel();return null}s+=dec.decode(r.value,{stream:true})}s+=dec.decode()}catch{return null}
 const f=new URLSearchParams(s);if(new Set(f.keys()).size!==[...f.keys()].length)return null;return f;
}

// ───────────────────────── respostas ─────────────────────────
const CSP="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const H={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':CSP};
const ESTILO='body{font:17px/1.5 "Noto Sans",system-ui,-apple-system,sans-serif;background:#0a0c0b;color:#f1ebdd;max-width:760px;margin:0 auto;padding:20px}a{color:#20f02a}h1{font-size:24px}h2{font-size:18px;margin-top:26px}small,.mudo{color:#b8b2a4}section,article{border:1px solid #3c423c;border-radius:10px;padding:14px;margin:12px 0}input,select,button{font:inherit;padding:12px;border-radius:8px;border:1px solid #4a524a;background:#151816;color:#f1ebdd;margin:4px 4px 4px 0;min-height:48px}button{background:#20f02a;color:#0a0c0b;border:0;font-weight:600}button.fraco{background:#20261f;color:#f1ebdd;border:1px solid #4a524a}.erro{border-color:#d9734a;background:#2a1712}.ok{border-color:#20f02a}.codigo{font:600 34px ui-monospace,monospace;letter-spacing:4px}label{display:block;margin-top:8px}label input{display:block;width:100%;box-sizing:border-box;margin-top:4px}form.linha{display:inline}';
export const pagina=(status,titulo,corpo,extra={})=>new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TATÁ · '+esc(titulo)+'</title><link rel="icon" href="/icons/app-192.png"><style>'+ESTILO+'</style><small>TATÁ · ITAIM</small><h1>'+esc(titulo)+'</h1>'+corpo+'</html>',{status,headers:{...H,...extra}});
const ir=(l,cookies=[])=>{const h=new Headers({Location:l,'Cache-Control':'private, no-store'});for(const c of cookies)h.append('Set-Cookie',c);return new Response(null,{status:303,headers:h})};
const json=(status,x)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const indisponivel=()=>pagina(503,'Indisponível agora','<p>Tente de novo em instantes.</p><p><a href="/">Voltar</a></p>');
function comCookies(r,cookies){if(!cookies?.length)return r;const h=new Headers(r.headers);for(const c of cookies)h.append('Set-Cookie',c);return new Response(r.body,{status:r.status,statusText:r.statusText,headers:h})}

// ───────────────────────── D1 ─────────────────────────
async function exigir(db){const r=await db.prepare("SELECT valor FROM local_config WHERE chave='exigir'").first();if(!r)throw Error('CONFIG');return r.valor===1}
async function aparelhoDe(req,db){
 const v=lerCookie(req,C_APARELHO);if(!valido(v))return null;
 const id=await sha('aparelho:'+v);
 return await db.prepare("SELECT id,nome FROM local_aparelhos WHERE id=? AND status='ativo'").bind(id).first();
}
/** Operador válido neste aparelho: sessão viva, usuário ativo na mesma versão, aparelho ativo. */
async function operadorDe(req,db,ap){
 const v=lerCookie(req,C_OPERADOR);if(!valido(v)||!ap)return null;
 const s=await db.prepare("SELECT s.username,u.perfil,u.provisoria FROM local_sessoes s JOIN local_usuarios u ON u.username=s.username AND u.status='ativo' AND u.versao=s.versao WHERE s.sessao=? AND s.aparelho=? AND s.expira_em>?").bind(await sha('operador:'+v),ap.id,agoraS()).first();
 if(!s)return null;
 const linhas=(await db.prepare('SELECT modulo,estado FROM local_modulos WHERE username=?').bind(s.username).all()).results??[];
 return {username:s.username,perfil:s.perfil,provisoria:s.provisoria===1,mods:efetivos(s.perfil,linhas)};
}
async function contar(db,chave,max){
 const j=Math.floor(agoraS()/JANELA_S),r=await db.prepare('SELECT janela,n FROM local_tentativas WHERE chave=?').bind(chave).first();
 return !(r&&r.janela===j&&r.n>=max);
}
async function falhou(db,chave){
 const j=Math.floor(agoraS()/JANELA_S);
 await db.prepare('INSERT INTO local_tentativas(chave,janela,n) VALUES(?,?,1) ON CONFLICT(chave) DO UPDATE SET n=CASE WHEN janela=excluded.janela THEN min(n+1,100000) ELSE 1 END,janela=excluded.janela').bind(chave,j).run();
}
const evento=(db,ator,acao,alvo,detalhe)=>db.prepare('INSERT INTO local_eventos(ator,acao,alvo,detalhe,em) VALUES(?,?,?,?,?)').bind(ator,acao,alvo??null,detalhe??null,agoraS());
async function novaSessao(db,u,ap,acao){
 const v=b64u(aleatorio(32));
 await db.batch([evento(db,'local:'+u.username,acao,u.username,ap.nome),
  db.prepare('INSERT INTO local_sessoes(sessao,username,aparelho,versao,expira_em,criado_em) VALUES(?,?,?,?,?,?)').bind(await sha('operador:'+v),u.username,ap.id,u.versao,agoraS()+SESSAO_S,agoraS())]);
 return cookie(C_OPERADOR,v,SESSAO_S);
}

// ───────────────────────── telas do restaurante ─────────────────────────
const ERRO_LOCAL={aparelho:'Este aparelho não está vinculado ao restaurante. Peça ao César um código de vínculo.',login:'Usuário ou senha não conferem.',limite:'Muitas tentativas. Espere 15 minutos.',senha:'A senha nova precisa ter de 6 a 64 caracteres e ser igual nas duas vezes.',mesma:'A senha nova não pode ser igual à provisória.',codigo:'Código inválido, vencido ou já usado.',formulario:'Formulário inválido. Abra a página de novo.',chave:'Login local indisponível agora (configuração do servidor).'};
const aviso=e=>e?'<section class="erro" role="alert">'+esc(ERRO_LOCAL[e]??ERRO_LOCAL.formulario)+'</section>':'';
function telaEntrar(ap,ligado,erro){
 if(!ap)return pagina(403,'Aparelho do restaurante',aviso(erro)+'<section><p>'+esc(ERRO_LOCAL.aparelho)+'</p><form method="post" action="/local/vincular"><label>Código de vínculo<input name="codigo" required maxlength="12" autocapitalize="characters" autocomplete="off" spellcheck="false"></label><button>Vincular este aparelho</button></form></section>');
 return pagina(erro?401:200,'Quem está usando?',aviso(erro)+(ligado?'':'<section class="mudo">Teste: o interruptor está desligado, então entrar ainda não muda nada no sistema.</section>')+'<section><form method="post" action="/local/entrar"><label>Usuário<input name="usuario" required maxlength="24" autocapitalize="none" autocomplete="username" autocorrect="off" spellcheck="false"></label><label>Senha<input name="senha" type="password" required maxlength="64" autocomplete="current-password"></label><button>Entrar</button></form><p class="mudo">Aparelho: '+esc(ap.nome)+'</p></section>');
}
const telaTrocar=(op,erro)=>pagina(erro?400:200,'Escolha a sua senha',aviso(erro)+'<section><p>Olá, '+esc(op.username)+'. '+(op.provisoria?'Esta é a sua senha provisória: troque agora por uma só sua.':'Troque a sua senha.')+'</p><form method="post" action="/local/trocar"><label>Senha atual<input name="atual" type="password" required maxlength="64" autocomplete="current-password"></label><label>Senha nova<input name="nova" type="password" required minlength="6" maxlength="64" autocomplete="new-password"></label><label>Repita a senha nova<input name="nova2" type="password" required minlength="6" maxlength="64" autocomplete="new-password"></label><button>Salvar</button></form></section>');

export function localAK(base,deps){
 const {perfilDaSessao,renovar=null,dono,idDono}=deps;

 async function quem(req,env,ctx){
  let r2=req,cookies=[];
  if(renovar&&req.method==='GET'){const ren=await renovar(req,env);if(ren?.state==='renewed'&&ren.req&&Array.isArray(ren.cookies)){r2=ren.req;cookies=ren.cookies}}
  return {pf:await perfilDaSessao(r2,env,ctx),req:r2,cookies};
 }

 // /local/* — telas do restaurante. Exigem a conta Atendimento entrada (a porta do restaurante).
 async function local(req,env,ctx,p){
  const db=env.ACCESS_DB;let q;
  try{q=await quem(req,env,ctx)}catch{return indisponivel()}
  if(q.pf!=='atendimento')return comCookies(pagina(403,'Só no restaurante','<p>Entre primeiro com a conta do atendimento do restaurante.</p><p><a href="/">Entrar</a></p>'),q.cookies);
  const resp=async fn=>{try{return comCookies(await fn(),q.cookies)}catch{return indisponivel()}};
  return resp(async()=>{
   const ap=await aparelhoDe(req,db),ligado=await exigir(db),e=new URL(req.url).searchParams.get('erro');
   if(p==='/local/entrar'&&req.method==='GET')return telaEntrar(ap,ligado,ERRO_LOCAL[e]?e:null);
   if(p==='/local/vincular'&&req.method==='POST'){
    const f=await lerFormulario(req);if(!f)return telaEntrar(ap,ligado,'formulario');
    const ip=await sha('ip:'+(req.headers.get('CF-Connecting-IP')??'?'));
    if(!await contar(db,'vinc:'+ip,MAX_VINCULO))return telaEntrar(null,ligado,'limite');
    const codigo=(f.get('codigo')??'').trim().toUpperCase().replace(/[\s-]/g,'');
    const c=/^[A-Z2-9]{10}$/.test(codigo)?await db.prepare('SELECT hash,nome FROM local_codigos WHERE hash=? AND usado=0 AND expira_em>?').bind(await sha('codigo:'+codigo),agoraS()).first():null;
    if(!c){await falhou(db,'vinc:'+ip);return telaEntrar(null,ligado,'codigo')}
    const v=b64u(aleatorio(32)),id=await sha('aparelho:'+v);
    await db.batch([evento(db,'local:aparelho',"vincular",id,c.nome),db.prepare('UPDATE local_codigos SET usado=1 WHERE hash=?').bind(c.hash),
     db.prepare("INSERT INTO local_aparelhos(id,nome,status,criado_em) VALUES(?,?,'ativo',?)").bind(id,c.nome,agoraS())]);
    return ir('/local/entrar',[cookie(C_APARELHO,v,APARELHO_S)]);
   }
   if(p==='/local/entrar'&&req.method==='POST'){
    const f=await lerFormulario(req);if(!f)return telaEntrar(ap,ligado,'formulario');
    if(!ap)return telaEntrar(null,ligado,'aparelho');
    if(!env.LOCAL_SENHA_PEPPER)return telaEntrar(ap,ligado,'chave');
    const usuario=(f.get('usuario')??'').trim().toLowerCase(),senha=f.get('senha')??'',ku='login:'+ap.id+':'+usuario,ka='login:'+ap.id;
    if(!await contar(db,ku,MAX_USUARIO)||!await contar(db,ka,MAX_APARELHO))return telaEntrar(ap,ligado,'limite');
    const u=NOME.test(usuario)&&senhaValida(senha)?await db.prepare("SELECT username,senha_hash,senha_sal,senha_iter,versao FROM local_usuarios WHERE username=? AND status='ativo'").bind(usuario).first():null;
    const h=u?await hashSenha(senha,u.senha_sal,u.senha_iter,env.LOCAL_SENHA_PEPPER):await hashSenha(senha||'-','00000000000000000000000000000000',ITER,env.LOCAL_SENHA_PEPPER);
    if(!u||!igual(h,u.senha_hash)){await falhou(db,ku);await falhou(db,ka);return telaEntrar(ap,ligado,'login')}
    return ir('/central',[await novaSessao(db,u,ap,'entrar')]);
   }
   if(p==='/local/trocar'){
    const op=await operadorDe(req,db,ap);if(!op)return ir('/local/entrar');
    if(req.method==='GET')return telaTrocar(op,ERRO_LOCAL[e]?e:null);
    if(req.method!=='POST')return pagina(405,'Método inválido','');
    const f=await lerFormulario(req);if(!f)return telaTrocar(op,'formulario');
    if(!env.LOCAL_SENHA_PEPPER)return telaTrocar(op,'chave');
    const ku='login:'+ap.id+':'+op.username;if(!await contar(db,ku,MAX_USUARIO))return telaTrocar(op,'limite');
    const u=await db.prepare("SELECT username,senha_hash,senha_sal,senha_iter,versao,provisoria FROM local_usuarios WHERE username=? AND status='ativo'").bind(op.username).first();
    const atual=f.get('atual')??'',nova=f.get('nova')??'',nova2=f.get('nova2')??'';
    if(!u||!senhaValida(atual)||!igual(await hashSenha(atual,u.senha_sal,u.senha_iter,env.LOCAL_SENHA_PEPPER),u.senha_hash)){await falhou(db,ku);return telaTrocar(op,'login')}
    if(!senhaValida(nova)||nova!==nova2)return telaTrocar(op,'senha');
    if(nova===atual)return telaTrocar(op,'mesma');
    const sal=hex(aleatorio(16)),hn=await hashSenha(nova,sal,ITER,env.LOCAL_SENHA_PEPPER);
    await db.batch([evento(db,'local:'+u.username,'trocar',u.username,null),
     db.prepare('UPDATE local_usuarios SET senha_hash=?,senha_sal=?,senha_iter=?,provisoria=0,versao=versao+1 WHERE username=?').bind(hn,sal,ITER,u.username)]);
    return ir('/central',[await novaSessao(db,{username:u.username,versao:u.versao+1},ap,'trocar')]);
   }
   if(p==='/local/sair'&&req.method==='POST'){
    const f=await lerFormulario(req);if(!f)return ir('/local/entrar');
    const v=lerCookie(req,C_OPERADOR);
    if(valido(v)){const s=await sha('operador:'+v),r=await db.prepare('SELECT username FROM local_sessoes WHERE sessao=?').bind(s).first();
     if(r)await db.batch([evento(db,'local:'+r.username,'sair',r.username,null),db.prepare('DELETE FROM local_sessoes WHERE sessao=?').bind(s)])}
    return ir('/local/entrar',[cookie(C_OPERADOR,'',0)]);
   }
   return pagina(404,'Não encontrado','<p><a href="/local/entrar">Voltar</a></p>');
  });
 }

 // Central do operador: os cartões do perfil dele, com quem está usando e o botão de sair.
 async function centralOperador(req,env,op){
  const u=new URL(req.url),a=await env.ASSETS.fetch(new Request(new URL('/central.html',u.origin)));
  if(a.status!==200)return indisponivel();
  let html=htmlCentralW(await a.text(),op.perfil,op.mods);
  const barra='<div class="local-operador" style="display:flex;gap:12px;align-items:center;justify-content:flex-end;padding:8px 16px;font:15px system-ui">'+esc(op.username)+' · '+esc(PERFIL_ROTULO[op.perfil]??op.perfil)+'<form method="post" action="/local/sair" style="display:inline"><input type="hidden" name="x" value="1"><button style="min-height:44px;padding:8px 16px">Sair</button></form></div>';
  const m=html.match(/<body[^>]*>/);html=m?html.replace(m[0],()=>m[0]+barra):barra+html;
  return new Response(req.method==='HEAD'?null:html,{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':CSP_CENTRAL}});
 }

 async function rotaOperador(req,r2,env,ctx,p,op){
  if(!rotaPermitida(p,op.perfil,op.mods)){
   if(p.startsWith('/api/'))return json(403,{error:'MODULO'});
   return pagina(403,'Módulo não liberado','<p>Este módulo não está liberado para '+esc(op.username)+'. Quem libera é o César.</p><p><a href="/central">Voltar</a></p>');
  }
  const r=await base.fetch(r2,env,ctx);
  if(p!=='/api/operacao-real'||r.status!==200||req.method!=='GET')return r;
  if(!/^application\/json(?:;|$)/i.test(r.headers.get('Content-Type')??'')){await r.body?.cancel();return json(503,{error:'ACCESS_CHECK_UNAVAILABLE'})}
  let j;try{j=JSON.parse(await r.text())}catch{return json(503,{error:'ACCESS_CHECK_UNAVAILABLE'})}
  if(!j||typeof j!=='object'||Array.isArray(j))return json(503,{error:'ACCESS_CHECK_UNAVAILABLE'});
  const h=new Headers(r.headers);for(const k of ['Content-Length','ETag','Last-Modified'])h.delete(k);h.set('Cache-Control','private, no-store');
  return new Response(JSON.stringify(cortarOperacao(j,op.mods)),{status:200,headers:h});
 }

 return {async fetch(req,env,ctx){
  const u=new URL(req.url),p=u.pathname;
  if(p==='/central/restaurante')return admin(req,env,ctx);
  if(p.startsWith('/local/'))return local(req,env,ctx,p);
  if(p==='/central/usuarios'&&req.method==='GET'){
   // Atalho na administração por e-mail para a dos usuários do restaurante (só muda a página de 200 do dono).
   const r=await base.fetch(req,env,ctx);
   if(r.status!==200||!/^text\/html/.test(r.headers.get('Content-Type')??''))return r;
   const t=await r.text(),i=t.indexOf('</h1>');
   return new Response(i<0?t:t.slice(0,i+5)+'<p><a href="/central/restaurante">Usuários do restaurante (usuário e senha, só em aparelho vinculado) →</a></p>'+t.slice(i+5),{status:200,headers:(h=>{h.delete('Content-Length');h.delete('ETag');return h})(new Headers(r.headers))});
  }
  if(!C_FIREBASE.some(n=>lerCookie(req,n)))return base.fetch(req,env,ctx);
  let ligado;try{ligado=await exigir(env.ACCESS_DB)}catch{ligado=null}
  if(ligado===false)return base.fetch(req,env,ctx);
  // Ligado (ou sem leitura do interruptor): decide pela pessoa. Gestão, equipe e anônimo seguem como antes.
  let q;try{q=await quem(req,env,ctx)}catch{return indisponivel()}
  if(q.pf!=='atendimento')return comCookies(await base.fetch(q.req,env,ctx),q.cookies);
  if(ligado===null)return comCookies(indisponivel(),q.cookies); // falha fechada só para o Atendimento
  try{
   const db=env.ACCESS_DB,ap=await aparelhoDe(req,db),op=await operadorDe(req,db,ap);
   if(!op||op.provisoria){
    if(LIVRES.has(p)||ESTATICO.test(p))return comCookies(await base.fetch(q.req,env,ctx),q.cookies);
    if(p.startsWith('/api/'))return comCookies(json(401,{error:'OPERADOR_LOCAL'}),q.cookies);
    return comCookies(ir(op?'/local/trocar':'/local/entrar'),q.cookies);
   }
   if(INICIO.has(p)&&(req.method==='GET'||req.method==='HEAD'))return comCookies(await centralOperador(req,env,op),q.cookies);
   if(ROTAS.includes(p))return comCookies(await rotaOperador(req,q.req,env,ctx,p,op),q.cookies);
   return comCookies(await base.fetch(q.req,env,ctx),q.cookies);
  }catch{return comCookies(p.startsWith('/api/')?json(503,{error:'ACCESS_CHECK_UNAVAILABLE'}):indisponivel(),q.cookies)}
 }};

 // ───────────────────────── administração (só o César) ─────────────────────────
 async function admin(req,env,ctx){
  let ok;try{ok=await dono(req,env,ctx)}catch{return indisponivel()}
  if(!ok)return req.method==='GET'||req.method==='HEAD'?ir('/central'):pagina(403,'Acesso restrito','<p>Só o César administra o restaurante.</p>');
  if(req.method==='POST')return mudar(req,env);
  if(req.method!=='GET'&&req.method!=='HEAD')return pagina(405,'Método inválido','');
  try{return await painel(env,new URL(req.url),null)}catch{return indisponivel()}
 }
 async function mudar(req,env){
  const f=await lerFormulario(req);if(!f)return ir('/central/restaurante?erro=formulario#aviso');
  let ator;try{ator=(await idDono(req,env))?.email}catch{ator=null}
  if(!ator)return indisponivel();
  const db=env.ACCESS_DB,acao=f.get('acao')??'',alvo=(f.get('alvo')??'').trim().toLowerCase();
  const volta=x=>ir('/central/restaurante?'+x+(x.startsWith('erro=')?'#aviso':alvo&&NOME.test(alvo)?'#u-'+alvo:''));
  try{
   if(acao==='ligar'||acao==='desligar'){await db.batch([evento(db,ator,acao,null,null),db.prepare("UPDATE local_config SET valor=? WHERE chave='exigir'").bind(acao==='ligar'?1:0)]);return volta('ok='+acao)}
   if(acao==='codigo'){
    const nome=(f.get('nome')??'').trim().replace(/\s+/g,' ');if(!nome||nome.length>40)return volta('erro=nome');
    const b=aleatorio(10),codigo=Array.from(b,x=>ALFABETO[x%32]).join('');
    await db.batch([evento(db,ator,'codigo',null,nome),db.prepare('INSERT INTO local_codigos(hash,nome,expira_em,usado) VALUES(?,?,?,0)').bind(await sha('codigo:'+codigo),nome,agoraS()+CODIGO_S)]);
    return await painel(env,new URL(req.url),{codigo,nome});
   }
   if(acao==='revogar'){const id=f.get('aparelho')??'';if(!/^[0-9a-f]{64}$/.test(id))return volta('erro=campos');
    await db.batch([evento(db,ator,'revogar',id,null),db.prepare("UPDATE local_aparelhos SET status='revogado' WHERE id=?").bind(id),db.prepare('DELETE FROM local_sessoes WHERE aparelho=?').bind(id)]);return volta('ok=revogar')}
   if(!NOME.test(alvo))return volta('erro=nome');
   if(acao==='criar'||acao==='senha'){
    if(!env.LOCAL_SENHA_PEPPER)return volta('erro=chave');
    const senha=f.get('senha')??'';if(!senhaValida(senha))return volta('erro=senha');
    const sal=hex(aleatorio(16)),h=await hashSenha(senha,sal,ITER,env.LOCAL_SENHA_PEPPER);
    if(acao==='criar'){const perfil=f.get('perfil')??'';if(!PERFIS_LOCAIS.includes(perfil))return volta('erro=perfil');
     if(await db.prepare('SELECT 1 AS x FROM local_usuarios WHERE username=?').bind(alvo).first())return volta('erro=existe');
     await db.batch([evento(db,ator,'criar',alvo,perfil),db.prepare("INSERT INTO local_usuarios(username,perfil,status,senha_hash,senha_sal,senha_iter,provisoria,versao,criado_em) VALUES(?,?,'ativo',?,?,?,1,1,?)").bind(alvo,perfil,h,sal,ITER,agoraS())]);}
    else await db.batch([evento(db,ator,'senha',alvo,null),db.prepare('UPDATE local_usuarios SET senha_hash=?,senha_sal=?,senha_iter=?,provisoria=1,versao=versao+1 WHERE username=?').bind(h,sal,ITER,alvo)]);
    return volta('ok='+acao);
   }
   if(acao==='desativar'||acao==='reativar'||acao==='encerrar'){
    const set=acao==='desativar'?"status='bloqueado',":acao==='reativar'?"status='ativo',":'';
    await db.batch([evento(db,ator,acao,alvo,null),db.prepare('UPDATE local_usuarios SET '+set+'versao=versao+1 WHERE username=?').bind(alvo),db.prepare('DELETE FROM local_sessoes WHERE username=?').bind(alvo)]);
    return volta('ok='+acao);
   }
   if(acao==='mostrar'||acao==='retirar'){const m=f.get('modulo')??'';if(!MODULOS_LOCAIS.includes(m))return volta('erro=modulo');
    await db.batch([evento(db,ator,acao,alvo,m),db.prepare('INSERT INTO local_modulos(username,modulo,estado) VALUES(?,?,?) ON CONFLICT(username,modulo) DO UPDATE SET estado=excluded.estado').bind(alvo,m,acao)]);return volta('ok='+acao)}
   if(acao==='padrao'){await db.batch([evento(db,ator,'padrao',alvo,null),db.prepare('DELETE FROM local_modulos WHERE username=?').bind(alvo)]);return volta('ok=padrao')}
   return volta('erro=campos');
  }catch(e){const m=String(e?.message??e);return volta('erro='+(/\bator\b/.test(m)?'ator':/\bevento\b|\bcampos\b/.test(m)?'campos':'falha'))}
 }
 async function painel(env,u,novoCodigo){
  const db=env.ACCESS_DB,agora=agoraS();
  const [cfg,us,ms,aps,cods,ss,evs]=await db.batch([
   db.prepare("SELECT valor FROM local_config WHERE chave='exigir'"),
   db.prepare('SELECT username,perfil,status,provisoria FROM local_usuarios ORDER BY username'),
   db.prepare('SELECT username,modulo,estado FROM local_modulos'),
   db.prepare('SELECT id,nome,status,criado_em FROM local_aparelhos ORDER BY criado_em DESC'),
   db.prepare('SELECT nome,expira_em FROM local_codigos WHERE usado=0 AND expira_em>? ORDER BY expira_em').bind(agora),
   db.prepare('SELECT username,count(*) AS n FROM local_sessoes WHERE expira_em>? GROUP BY username').bind(agora),
   db.prepare('SELECT ator,acao,alvo,detalhe,em FROM local_eventos ORDER BY id DESC LIMIT 60')]);
  const ligado=cfg.results?.[0]?.valor===1,U=us.results??[],M=ms.results??[],A=aps.results??[],S=new Map((ss.results??[]).map(r=>[r.username,r.n]));
  const ERRO={formulario:'Formulário inválido. Abra a página de novo.',nome:'Nome inválido (2 a 24 letras minúsculas, números ou hífen, começando por letra).',senha:'Senha provisória de 6 a 64 caracteres.',perfil:'Perfil inválido.',existe:'Já existe um usuário com esse nome.',modulo:'Módulo inválido para usuário do restaurante.',campos:'Pedido recusado.',ator:'Só o César pode mudar isto.',chave:'Falta a chave de senhas do servidor: nada foi criado.',falha:'Não deu certo agora. Tente de novo.'};
  const ok=u.searchParams.get('ok'),erro=u.searchParams.get('erro');
  const av=novoCodigo?'<section id="aviso" class="ok" role="status"><p>Código para vincular <strong>'+esc(novoCodigo.nome)+'</strong> (vale 10 minutos, uma vez):</p><p class="codigo">'+esc(novoCodigo.codigo.slice(0,5)+' '+novoCodigo.codigo.slice(5))+'</p><p class="mudo">No aparelho do restaurante, com o Atendimento entrado, abra <strong>/local/entrar</strong> e digite o código. Ele não aparece de novo.</p></section>'
   :erro?'<section id="aviso" class="erro" role="alert">'+esc(ERRO[erro]??ERRO.campos)+'</section>':ok?'<section id="aviso" class="ok" role="status">Feito.</section>':'';
  const f=(campos,rotulo,extra='',cls='')=>'<form class="linha" method="post" action="/central/restaurante">'+Object.entries(campos).map(([k,v])=>'<input type="hidden" name="'+esc(k)+'" value="'+esc(v)+'">').join('')+extra+'<button'+(cls?' class="'+cls+'"':'')+'>'+esc(rotulo)+'</button></form>';
  const chave=env.LOCAL_SENHA_PEPPER?'':'<section class="erro">Falta a chave de senhas do servidor: criar e entrar ficam recusados.</section>';
  const inter='<section><h2>Interruptor</h2><p><strong>'+(ligado?'LIGADO':'DESLIGADO')+'</strong>: '+(ligado?'a conta do atendimento só abre módulos com usuário e senha, em aparelho vinculado.':'tudo funciona como antes. Ligue só depois de vincular os aparelhos e criar os usuários.')+'</p>'+f({acao:ligado?'desligar':'ligar'},ligado?'Desligar':'Ligar',' ',ligado?'fraco':'')+'</section>';
  const opPerfil=Object.fromEntries(PERFIS_LOCAIS.map(p=>[p,PERFIL_ROTULO[p]??p]));
  const criar='<section><h2>Criar usuário do restaurante</h2><p class="mudo">A pessoa entra com este usuário e a senha provisória, e troca a senha no primeiro acesso. Só funciona em aparelho vinculado.</p><form method="post" action="/central/restaurante"><input type="hidden" name="acao" value="criar"><input name="alvo" required pattern="[A-Za-z][A-Za-z0-9\\-]{1,23}" maxlength="24" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="usuário (ex.: joao)" aria-label="Usuário"><select name="perfil" aria-label="Perfil">'+Object.entries(opPerfil).map(([k,v])=>'<option value="'+k+'">'+esc(v)+'</option>').join('')+'</select><input name="senha" type="password" required minlength="6" maxlength="64" autocomplete="new-password" placeholder="senha provisória" aria-label="Senha provisória"><button>Criar</button></form></section>';
  const usuarios='<section><h2>Usuários do restaurante</h2>'+(U.length?U.map(x=>{
   const mods=efetivos(x.perfil,M.filter(m=>m.username===x.username));
   const lista=MODULOS_LOCAIS.map(m=>mods.has(m)?f({acao:'retirar',alvo:x.username,modulo:m},'✓ '+MODULO_NOME(m),'','fraco'):f({acao:'mostrar',alvo:x.username,modulo:m},'+ '+MODULO_NOME(m),'','fraco')).join(' ');
   return '<article id="u-'+esc(x.username)+'"><h3>'+esc(x.username)+'</h3><p>'+esc(x.status==='ativo'?'Ativo':'Desativado')+' · '+esc(opPerfil[x.perfil])+(x.provisoria?' · senha provisória':'')+' · '+(S.get(x.username)??0)+' sessão(ões)</p><p class="mudo">Módulos (toque para mostrar/retirar):</p><p>'+lista+' '+f({acao:'padrao',alvo:x.username},'Voltar ao padrão do perfil','','fraco')+'</p><p>'
    +f({acao:'senha',alvo:x.username},'Nova senha provisória','<input name="senha" type="password" required minlength="6" maxlength="64" autocomplete="new-password" placeholder="nova provisória" aria-label="Nova senha provisória">')+' '
    +(x.status==='ativo'?f({acao:'encerrar',alvo:x.username},'Encerrar sessões','','fraco')+' '+f({acao:'desativar',alvo:x.username},'Desativar','','fraco'):f({acao:'reativar',alvo:x.username},'Reativar'))+'</p></article>';
  }).join(''):'<p class="mudo">Nenhum ainda.</p>')+'</section>';
  const aparelhos='<section><h2>Aparelhos do restaurante</h2>'+(A.length?A.map(a=>'<article><strong>'+esc(a.nome)+'</strong> · '+esc(a.status==='ativo'?'vinculado':'revogado')+' · '+esc(new Date(a.criado_em*1000).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}))+(a.status==='ativo'?' '+f({acao:'revogar',aparelho:a.id},'Revogar','','fraco'):'')+'</article>').join(''):'<p class="mudo">Nenhum vinculado.</p>')
   +((cods.results??[]).length?'<p class="mudo">Códigos ainda válidos: '+(cods.results??[]).map(c=>esc(c.nome)).join(', ')+'.</p>':'')
   +'<form method="post" action="/central/restaurante"><input type="hidden" name="acao" value="codigo"><input name="nome" required maxlength="40" placeholder="nome do aparelho (ex.: touch delivery)" aria-label="Nome do aparelho"><button>Gerar código de vínculo</button></form></section>';
  const ROT={ligar:'ligou o interruptor',desligar:'desligou o interruptor',criar:'criou',senha:'deu nova senha provisória a',desativar:'desativou',reativar:'reativou',encerrar:'encerrou as sessões de',mostrar:'mostrou',retirar:'retirou',padrao:'voltou ao padrão',codigo:'gerou código para',revogar:'revogou aparelho',vincular:'vinculou aparelho',entrar:'entrou',trocar:'trocou a senha',sair:'saiu'};
  const hist='<section><h2>Histórico</h2>'+((evs.results??[]).map(e=>'<div><small>'+esc(new Date(e.em*1000).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))+'</small> '+esc(e.ator.startsWith('local:')?e.ator.slice(6):'César')+' '+esc(ROT[e.acao]??e.acao)+' '+esc(e.acao==='revogar'||e.acao==='vincular'?(e.detalhe??''):(e.alvo??e.detalhe??''))+(e.acao==='mostrar'||e.acao==='retirar'?' ('+esc(MODULO_NOME(e.detalhe))+')':'')+'</div>').join('')||'<p class="mudo">Vazio.</p>')+'</section>';
  return pagina(200,'Restaurante: usuários e aparelhos',av+chave+'<p><a href="/central/usuarios">Usuários por e-mail (gestão)</a> · <a href="/central">Central</a></p>'+inter+criar+usuarios+aparelhos+hist);
 }
}
