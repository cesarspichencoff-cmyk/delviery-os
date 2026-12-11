// Revisão 08/12-w — gestão de usuários e acessos na TATÁ Central (missão de consolidação, César, 08/12/2026).
// Uma camada na frente da v. Três camadas, sem misturar:
//   1. VISIBILIDADE: o cartão no menu. Padrão = o do perfil principal (central-cartoes-v.mjs); o César pode mostrar ou
//      retirar módulo por pessoa (acesso_modulos, escrito só pelo gatilho do D1 a partir de um evento do César).
//   2. AUTORIZAÇÃO: o que a pessoa consegue abrir de fato. Nos módulos servidos por este Worker, a mesma lista de módulos
//      é imposta AQUI, no servidor, inclusive pelo endereço direto: rota recusada (403) e seções cortadas dos dados da
//      operação. Mostrar um cartão nunca amplia o que a camada de setores (o) já permite: a o continua decidindo depois.
//      Nos apps de login próprio (TATÁ OS, Academia, Reservas, Avaliações, Portal Líderes, TATÁ House), esconder o cartão
//      NÃO tira o acesso: a autorização é do próprio app, e a administração diz onde ela fica. O TATÁ Caixa continua só
//      no computador do caixa, com ou sem cartão.
//   3. PERMISSÕES INTERNAS: as de cada app. No Delivery OS, conta de equipe é leitura, sem autoridade operacional (o).
// Contas: criar, ativar, perfil principal, desativar, reativar e encerrar sessões são eventos do César
// (acesso_eventos), aplicados pelo gatilho na mesma transação. Desativar e encerrar sessões usam a revogação que a n e a o
// já respeitam (session_version + linhas de firebase_sessions). Dono, estações touch (códigos próprios), TVs (tokens
// próprios), aparelhos vinculados e motoboys (no caixa) não passam por aqui.
import {CARTOES,GRUPOS,PERFIS,MENU_DO_PERFIL,TATA_OS,ACADEMIA,RESERVAS,AVALIACOES,HOUSE,LOCAIS} from './central-cartoes-v.mjs';
import {CSP_CENTRAL,EQUIPE} from './central-v.mjs';
import {iconeTata} from './icones-tata.mjs';

export const EDITAVEIS=Object.freeze(['delivery-os','entregas','salao','previsoes','gestao','relatorios','tata-os','caixa','academia','reservas','avaliacoes','equipe']);
/** Só para gerência individual: dados de gestão e o aviso do caixa não vão para estação coletiva. */
export const SO_GERENCIA=Object.freeze(['gestao','relatorios','caixa']);
/** Módulos servidos pela página da operação (a mesma página hospeda as telas deles). */
export const OPERACAO=Object.freeze(['delivery-os','entregas','salao','previsoes','gestao','relatorios']);
/** Rotas da camada de setores (o) que dependem de módulo. Fora daqui, nada muda. */
export const ROTAS=Object.freeze(['/operacao-real','/operacao-real.html','/api/operacao-real','/api/previsao-diaria','/historico','/api/historico/desempenho','/api/acoes/hoje']);
// Dados da operação real: metadado (sempre), seções de módulo e o resto do Delivery OS. Chave nova e não classificada fica
// FORA para conta de equipe (só o dono a recebe) até alguém classificá-la aqui.
export const META=Object.freeze(['schema','unit','demonstracao','somente_leitura','operational_authority','coverage_complete','observed_at']);
export const SECAO=Object.freeze({dispatch_overview:'entregas',salao:'salao'});
export const DELIVERY=Object.freeze(['delivery_health','forecast','setorial','setorial_reference_at','operational_daily','channel_counts','gestor_daily','gestor_status','action_status','order_context','packaging_advice','box_references','revision_observations','commercial_consultation','motoboys_tv','production_tv','delivery','atendimento']); // atendimento (Q-046, 09/12-y): contagens e códigos iFood, sem dado pessoal

/** [nome, como a autorização funciona, o que vale dentro do app, onde administrar (url|null)] — o que a página mostra. */
export const CAMADAS=Object.freeze({
 'delivery-os':['Delivery OS','Imposto aqui: sem ele, a página e os dados da operação são recusados, salvo as seções de Salão ou Entregas que a pessoa tiver.','Leitura, sem autoridade operacional: Pronto, avisos, TVs e ingestão seguem só do dono.',null],
 'entregas':['Entregas','Imposto aqui: sem ele, as viagens saem dos dados que a pessoa recebe. O console do caixa tem login próprio: o cartão não dá acesso a ele.','No caixa, o console com o código de cada perfil (despacho, viagens, mapa e GPS); em outro aparelho, o resumo da nuvem.',null],
 'salao':['Salão','Imposto aqui: sem ele, a leitura do Salão sai dos dados que a pessoa recebe.','Leitura de mesas, comandas e equipe; nada é lançado.',null],
 'previsoes':['Previsões','Imposto aqui: sem ele, a previsão diária é recusada.','Previsão do dia por canal e produto; nunca por hora.',null],
 'gestao':['Gestão','Imposto aqui. Só para gerência individual: desempenho e ações do dia.','Leitura; nenhuma ação é executada daqui.',null],
 'relatorios':['Relatórios','Imposto aqui. Só para gerência individual: histórico por período.','Leitura do histórico.',null],
 'caixa':['TATÁ Caixa','Exclusivo do computador do caixa: nada abre pela internet, com ou sem o cartão. Só para gerência individual.','No próprio caixa.',null],
 'tata-os':['TATÁ OS','Administrado no TATÁ OS: esconder o cartão não tira o acesso. Os papéis (Admin, RT, Operador) vivem no banco do TATÁ OS, e não há tela de usuários publicada.','Papéis do TATÁ OS.',null],
 'academia':['TATÁ Academia','Administrado na Academia (apelido + PIN): esconder o cartão não tira o acesso.','Painel da gerência da Academia.',ACADEMIA+'gerencia.html'],
 'reservas':['Reservas','Administrado no Get In (login próprio): esconder o cartão não tira o acesso.','As do Get In.',RESERVAS],
 'avaliacoes':['TATÁ Avaliação','A página é pública; a área /admin é liberada pelo Cloudflare Access (Zero Trust › Access › Applications).','As da área /admin.',AVALIACOES+'admin/'],
 'equipe':['Hoje na casa','Imposto aqui: sem ele, o cardápio do dia e os avisos da gerência não saem para a pessoa. O TATÁ House continua com o PIN por função dele.','Leitura do cardápio do TATÁ House e dos avisos; nada é escrito no House.',null]
});
const TIPO={'delivery-os':'aqui','entregas':'aqui','salao':'aqui','previsoes':'aqui','gestao':'aqui','relatorios':'aqui','caixa':'local','tata-os':'origem','academia':'origem','reservas':'origem','avaliacoes':'origem','equipe':'origem'};
export const PERFIL_ROTULO=Object.freeze({gerencia:'Gerência individual',delivery:'Estação Delivery',salao:'Estação Salão',sushi:'Estação Sushi',bar:'Estação Bar'});
const PERFIL_CONTA={gerencia:['gerencia','individual'],delivery:['delivery','sector_station'],salao:['salao','sector_station'],sushi:['sushi','sector_station'],bar:['bar','sector_station']};

/** Perfil principal de uma conta do cadastro (a mesma regra da o e da v). null = sem perfil de equipe. */
export function perfilDaConta(c){const p=c?.sector==='gerencia'?(c.kind==='individual'?'gerencia':null):c?.sector;return EQUIPE.includes(p)?p:null}
/** Módulos padrão do perfil: os cartões que o perfil já via na v. */
export function padrao(perfil){return PERFIS.includes(perfil)?new Set(CARTOES.filter(c=>c[5].includes(perfil)).map(c=>c[0])):new Set()}
/** Módulos efetivos: padrão do perfil + o que o César mostrou − o que retirou. Dono: tudo, sem exceção. */
export function efetivos(perfil,linhas=[]){
 const s=padrao(perfil);if(perfil==='dono'||!PERFIS.includes(perfil))return s;
 for(const l of linhas??[]){
  if(!EDITAVEIS.includes(l?.modulo))continue;
  if(l.estado==='retirar')s.delete(l.modulo);
  else if(l.estado==='mostrar'&&(perfil==='gerencia'||!SO_GERENCIA.includes(l.modulo)))s.add(l.modulo);
 }
 return s;
}
/** A rota pode ser aberta por esta pessoa? null = rota fora da gestão de módulos. */
export function rotaPermitida(p,perfil,mods){
 switch(p){
  case '/operacao-real':case '/operacao-real.html':case '/api/operacao-real':return OPERACAO.some(m=>mods.has(m));
  case '/api/previsao-diaria':return mods.has('previsoes');
  case '/historico':return mods.has('relatorios');
  case '/api/historico/desempenho':return mods.has('gestao')||mods.has('relatorios');
  case '/api/acoes/hoje':return mods.has('gestao')||(perfil==='delivery'&&mods.has('delivery-os'));
  default:return null;
 }
}
/** Corta os dados da operação real para os módulos da pessoa (lista branca: o que não está classificado fica fora). */
export function cortarOperacao(j,mods){
 const out={};
 for(const k of Object.keys(j)){
  if(META.includes(k))out[k]=j[k];
  else if(Object.hasOwn(SECAO,k)){if(mods.has(SECAO[k]))out[k]=j[k]}
  else if(DELIVERY.includes(k)&&mods.has('delivery-os'))out[k]=j[k];
 }
 return out;
}

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const op=menu=>'/operacao-real#/copiloto?unidade=ITAIM&menu='+menu;
// Q-045 (09/12): o console de Entregas (127.0.0.1:5195, só no caixa) abre como origem própria: aba nova, sem Referer.
const externo=u=>u.startsWith('https://')||LOCAIS.includes(u);
const ancora=(url,conteudo,cls)=>'<a class="'+cls+'" href="'+esc(url)+'"'+(externo(url)?' target="_blank" rel="noopener noreferrer"':'')+'>'+conteudo+'</a>';
const NO_CAIXA='<small class="central-app__nota">No caixa<span class="vh">: Abre só no computador do caixa e pede o código do seu perfil.</span></small>';

/** Cartões que a pessoa vê, na ordem fixa do catálogo. Usuários e acessos aponta para a administração nova (só o dono). */
export function cartoesW(perfil,mods){
 if(!PERFIS.includes(perfil))return [];
 const adm=u=>u==='/usuarios'?'/central/usuarios':u;
 return CARTOES.filter(c=>mods.has(c[0])).map(([id,grupo,titulo,texto,destino,,subs,ext])=>({id,grupo,titulo,texto,
  destino:id==='delivery-os'?op(MENU_DO_PERFIL[perfil]):destino&&adm(destino),
  subs:subs.filter(s=>!s[2]||s[2].includes(perfil)).map(([r,u])=>[r,adm(u)]),externo:ext}));
}
// 09/12-af (missão Central, direção "Recepção" escolhida no Figma): três territórios, não uma grade de cartões iguais.
//   Aplicativos: discos grandes para toque (lançador), com o estado vivo do app quando a leitura permite.
//   Hoje na casa: cardápio do dia, avisos e escalas, preenchidos pela leitura própria (/api/central/casa).
//   Gestão e inteligência: linhas com ícone, título e uma frase; a frase viva entra pela mesma leitura.
// Cada item continua com data-cartao (a estação touch e a Kai usam isso) e com o mesmo destino e a mesma regra de abertura.
export const ICONE_DO_CARTAO=Object.freeze({'delivery-os':'delivery',entregas:'entregas',salao:'salao','tata-os':'tata-os',caixa:'caixa',academia:'academia',equipe:'cardapio',gestao:'gestao',previsoes:'previsoes',relatorios:'relatorios',reservas:'reservas',avaliacoes:'avaliacao',selecao:'selecao',avisos:'avisos',usuarios:'usuarios',estacoes:'estacoes'});
const ic=(id,t)=>iconeTata(ICONE_DO_CARTAO[id]??'seta',{tamanho:t});
const marca=c=>c.externo?'<span class="central-externo" title="Abre no sistema de origem, com o seu próprio acesso.">'+iconeTata('externo',{tamanho:14})+'<span class="vh">Abre no sistema de origem, com o seu próprio acesso.</span></span>':'';
const avisoCaixa=c=>LOCAIS.includes(c.destino)?NO_CAIXA:'';
const subsHTML=c=>c.subs.length?'<span class="central-cartao__subs">'+c.subs.map(([r,u])=>ancora(u,esc(r),'central-sub')).join('')+'</span>':'';
function app(c){
 const corpo='<span class="central-app__disco">'+ic(c.id,30)+'</span><span class="central-app__nome">'+esc(c.titulo)+marca(c)+'</span>'+avisoCaixa(c)+'<span class="central-app__estado" data-estado-app="'+c.id+'"></span><span class="vh">'+esc(c.texto)+'</span>';
 if(!c.destino)return '<div class="central-app central-app--local" data-cartao="'+c.id+'" title="'+esc(c.texto)+'">'+corpo+'<small class="central-app__nota">Só no caixa</small></div>';
 return ancora(c.destino,corpo,'central-app" data-cartao="'+c.id);
}
function linha(c){
 const corpo='<span class="central-linha__ic">'+ic(c.id,22)+'</span><span class="central-linha__t"><b>'+esc(c.titulo)+marca(c)+'</b><small data-vivo="'+c.id+'">'+esc(c.texto)+'</small></span>'+iconeTata('seta',{tamanho:18,classe:'central-linha__seta'});
 return '<div class="central-linha-item" data-item="'+c.id+'">'+ancora(c.destino,corpo,'central-linha" data-cartao="'+c.id)+subsHTML(c)+'</div>';
}
function casa(c){
 const cel=(id,icone,titulo,ancoraUrl)=>'<a class="central-cel" href="'+esc(ancoraUrl)+'" data-casa="'+id+'"><span class="central-cel__ic">'+iconeTata(icone,{tamanho:22})+'</span><span class="central-cel__t"><b>'+titulo+'</b><span class="central-cel__valor" data-casa-valor="'+id+'">Lendo…</span><small data-casa-fonte="'+id+'"></small></span></a>';
 return '<div class="central-casa" data-cartao="'+c.id+'">'+cel('cardapio','cardapio','Refeitório',c.destino+'#cardapio')+cel('avisos','avisos','Avisos',c.destino+'#avisos')+cel('escalas','escalas','Equipe de hoje',c.destino+'#escalas')+'</div>'+subsHTML(c);
}
const FORMA={operacao:x=>'<nav class="central-apps" aria-label="Aplicativos">'+x.map(app).join('')+'</nav>'+(x.some(c=>c.subs.length)?'<p class="central-atalhos">'+x.filter(c=>c.subs.length).map(c=>'<span data-atalhos="'+c.id+'"><b>'+esc(c.titulo)+'</b>'+subsHTML(c)+'</span>').join('')+'</p>':''),
 casa:x=>x.map(casa).join(''),gestao:x=>'<div class="central-lista">'+x.map(linha).join('')+'</div>'};
/** A Central da pessoa: territórios pelos módulos efetivos e a lista deles no body, para a Kai cortar igual. */
export function htmlCentralW(modelo,perfil,mods){
 if(!PERFIS.includes(perfil))throw new Error('PERFIL');
 if(modelo.split('<!--CARTOES-->').length!==2||modelo.split('data-perfil=""').length!==2)throw new Error('MODELO');
 const cs=cartoesW(perfil,mods),lista=[...mods].filter(m=>CARTOES.some(c=>c[0]===m)).sort().join(' ');
 const grupos=GRUPOS.map(([g,nome])=>{const x=cs.filter(c=>c.grupo===g);return x.length?'<section class="central-grupo central-grupo--'+g+'" data-grupo="'+g+'"><h2>'+nome+'</h2>'+FORMA[g](x)+'</section>':''}).join('');
 return modelo.replace('data-perfil=""',()=>'data-perfil="'+perfil+'" data-modulos="'+lista+'"').replace('<!--CARTOES-->',()=>'<div class="central-territorios">'+grupos+'</div>');
}

// ───────────────────────── respostas ─────────────────────────
const HTML={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':CSP_CENTRAL};
const CSP_ADMIN="default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const HTML_ADMIN={...HTML,'Content-Security-Policy':CSP_ADMIN};
const ESTILO='body{font:15px system-ui;background:#0a0c0b;color:#f1ebdd;max-width:980px;margin:0 auto;padding:20px}a{color:#20f02a}h1{font-size:24px}h2{font-size:18px;margin-top:28px}h3{margin:0 0 4px}small,.mudo{color:#b8b2a4}section,article{border:1px solid #3c423c;border-radius:10px;padding:14px;margin:12px 0}table{width:100%;border-collapse:collapse;font-size:14px}td,th{border-top:1px solid #2c312c;padding:6px;text-align:left;vertical-align:top}button,select,input{font:inherit;padding:8px 10px;margin:4px 4px 4px 0;min-height:40px;background:#161a16;color:#f1ebdd;border:1px solid #596159;border-radius:8px}button{cursor:pointer}form{display:inline}.ok{border-color:#20f02a}.erro{border-color:#ff5a4f}.estado{font-weight:600}.camadas li{margin:4px 0}';
const pagina=(status,titulo,corpo)=>new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TATÁ Central · '+esc(titulo)+'</title><style>'+ESTILO+'</style><small>TATÁ Central · ITAIM</small><h1>'+esc(titulo)+'</h1>'+corpo+'</html>',{status,headers:HTML_ADMIN});
const json=(status,x)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const ir=l=>new Response(null,{status:303,headers:{Location:l,'Cache-Control':'private, no-store'}});
const indisponivel=()=>pagina(503,'Indisponível agora','<p>Os aplicativos seguem funcionando.</p><p><a href="/">Voltar</a></p>');
function recusa(p,status){
 if(p.startsWith('/api/'))return json(status,{error:status===403?'MODULO':'ACCESS_CHECK_UNAVAILABLE'});
 return status===403?pagina(403,'Módulo não liberado','<p>Este módulo não está liberado para a sua conta. Quem libera é o César, em Usuários e acessos.</p><p><a href="/central">Voltar à Central</a></p>'):pagina(503,'Acesso temporariamente indisponível','<p><a href="/central">Voltar à Central</a></p>');
}
function comCookies(r,cookies){if(!cookies.length)return r;const h=new Headers(r.headers);for(const c of cookies)h.append('Set-Cookie',c);return new Response(r.body,{status:r.status,statusText:r.statusText,headers:h})}

async function lerFormulario(req){
 const u=new URL(req.url);
 if(req.headers.get('Origin')!==u.origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('Content-Type')??''))return null;
 const reader=req.body?.getReader();if(!reader)return null;let n=0,s='';const dec=new TextDecoder('utf-8',{fatal:true});
 try{for(;;){const r=await reader.read();if(r.done)break;n+=r.value.length;if(n>4096){void reader.cancel();return null}s+=dec.decode(r.value,{stream:true})}s+=dec.decode()}catch{return null}
 const f=new URLSearchParams(s);if(new Set(f.keys()).size!==[...f.keys()].length)return null;return f;
}
const ACOES=new Set(['criar','ativar','perfil','desativar','reativar','revogar','mostrar','retirar','padrao']);
const ERRO={ator:'Só o César pode mudar acessos.',dono:'A conta do dono não é editada aqui.',nome:'Nome inválido ou já existente (use de 2 a 24 letras minúsculas, números ou hífen, começando por letra).',alvo:'Conta não encontrada.',perfil:'Perfil inválido para esta conta.',campos:'Pedido inválido.',email:'E-mail inválido ou já usado por outra conta.',atendimento:'A conta Atendimento só pode ser desativada, reativada ou ter as sessões encerradas.',ativar:'Só uma vaga pendente sem e-mail pode ser ativada assim.',desativar:'A conta já está desativada.',reativar:'Esta conta não pode ser reativada.',revogar:'Só conta ativa tem sessão para encerrar.',vaga:'Esse nome já é uma vaga pendente, sem e-mail. Para dar acesso, não crie de novo: use “Ativar com este e-mail” no cartão dela.',modulo:'Módulo inválido.',gestao:'Gestão, Relatórios e o aviso do Caixa são só para gerência individual.',pedido:'Pedido já revisado ou inexistente.',formulario:'Formulário inválido. Abra a página de novo e tente outra vez.'};
const codigoErro=e=>{const m=String(e?.message??e??'');for(const k of Object.keys(ERRO))if(new RegExp('\\b'+k+'\\b').test(m))return k;return 'campos'};

/**
 * deps: renovar(req,env) → {state,req,cookies}|null (a renovação da sessão da equipe, a mesma da o);
 *       equipe(req,env) → identidade|null (sessão da equipe); admitido(id,env) → bool (lista atual: César e Atendimento);
 *       conta(id,env) → conta ativa do cadastro|null; dono(req,env,ctx) → bool (porta do dono); idDono(req,env) → identidade
 *       do dono|null; agora() → ms.
 */
export function acessosW(base,deps){
 const {renovar=null,equipe,admitido,conta,dono,idDono,agora=()=>Date.now()}=deps;
 const linhas=async(env,username)=>(await env.ACCESS_DB.prepare('SELECT modulo,estado FROM acesso_modulos WHERE username=?').bind(username).all()).results??[];

 async function pessoa(req,env,ctx){
  const id=await equipe(req,env);
  if(id&&!await admitido(id,env)){const c=await conta(id,env);const pf=perfilDaConta(c);return pf?{perfil:pf,username:c.username}:{perfil:null}}
  if(await dono(req,env,ctx))return {perfil:'dono',username:'cesar'};
  return {perfil:null};
 }

 async function central(req,env,ctx){
  let ps,mods;
  try{ps=await pessoa(req,env,ctx);if(!ps.perfil)return base.fetch(req,env,ctx);mods=ps.perfil==='dono'?padrao('dono'):efetivos(ps.perfil,await linhas(env,ps.username))}catch{return indisponivel()}
  try{
   const u=new URL(req.url),a=await env.ASSETS.fetch(new Request(new URL('/central.html',u.origin)));
   if(a.status!==200)return indisponivel();
   const html=htmlCentralW(await a.text(),ps.perfil,mods);
   return new Response(req.method==='HEAD'?null:html,{status:200,headers:HTML});
  }catch{return indisponivel()}
 }

 async function rota(req,env,ctx,p){
  let r2=req,cookies=[];
  try{
   if(renovar&&req.method==='GET'){const ren=await renovar(req,env);if(ren?.state==='renewed'&&ren.req&&Array.isArray(ren.cookies)){r2=ren.req;cookies=ren.cookies}}
   const id=await equipe(r2,env);
   // Sem sessão de equipe (dono, Atendimento, anônimo) ou lista atual: exatamente como antes, com o pedido original.
   if(!id||await admitido(id,env))return base.fetch(req,env,ctx);
   const c=await conta(id,env),perfil=perfilDaConta(c);
   if(!perfil)return base.fetch(req,env,ctx); // pendente ou bloqueada: a o responde (acesso pendente/bloqueado)
   const mods=efetivos(perfil,await linhas(env,c.username));
   if(!rotaPermitida(p,perfil,mods))return comCookies(recusa(p,403),cookies);
   const r=await base.fetch(r2,env,ctx);
   if(p!=='/api/operacao-real'||r.status!==200||req.method!=='GET')return comCookies(r,cookies);
   if(!/^application\/json(?:;|$)/i.test(r.headers.get('Content-Type')??'')){await r.body?.cancel();return comCookies(recusa(p,503),cookies)}
   let j;try{j=JSON.parse(await r.text())}catch{return comCookies(recusa(p,503),cookies)}
   if(!j||typeof j!=='object'||Array.isArray(j))return comCookies(recusa(p,503),cookies);
   const h=new Headers(r.headers);for(const k of ['Content-Length','ETag','Last-Modified'])h.delete(k);h.set('Cache-Control','private, no-store');
   return comCookies(new Response(JSON.stringify(cortarOperacao(j,mods)),{status:200,headers:h}),cookies);
  }catch{return comCookies(recusa(p,503),cookies)}
 }

 async function admin(req,env,ctx){
  let ok;try{ok=await dono(req,env,ctx)}catch{return indisponivel()}
  if(!ok)return req.method==='GET'||req.method==='HEAD'?ir('/central'):pagina(403,'Acesso restrito','<p>Só o César administra usuários e acessos.</p>');
  if(req.method==='POST')return mudar(req,env);
  if(req.method!=='GET'&&req.method!=='HEAD')return pagina(405,'Método inválido','');
  try{const r=await painel(env,new URL(req.url));return req.method==='HEAD'?new Response(null,{status:r.status,headers:r.headers}):r}catch{return indisponivel()}
 }

 async function mudar(req,env){
  const f=await lerFormulario(req);if(!f)return ir('/central/usuarios?erro=formulario#aviso');
  let ator;try{ator=(await idDono(req,env))?.email}catch{ator=null}
  if(!ator)return indisponivel();
  const acao=f.get('acao')??'',alvo=(f.get('alvo')??'').trim().toLowerCase(),volta=x=>ir('/central/usuarios?'+x+(x.startsWith('erro=')?'#aviso':alvo?'#c-'+encodeURIComponent(alvo):''));
  const db=env.ACCESS_DB;
  try{
   if(acao==='aprovar'||acao==='recusar'){
    const id=f.get('id')??'';if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return volta('erro=campos');
    const r=await db.prepare("UPDATE requests SET status=?,reviewer=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(acao==='aprovar'?'approved':'rejected',ator,id).run();
    return volta(r.meta?.changes===1?'ok='+acao:'erro=pedido');
   }
   if(!ACOES.has(acao))return volta('erro=campos');
   const pc=PERFIL_CONTA[f.get('perfil')??'']??null,email=f.has('email')?(f.get('email')??'').trim().toLowerCase():null,modulo=f.get('modulo')||null;
   await db.prepare('INSERT INTO acesso_eventos(ator,alvo,acao,setor,tipo,email,modulo) VALUES(?,?,?,?,?,?,?)').bind(ator,alvo,acao,pc?.[0]??null,pc?.[1]??null,['criar','ativar'].includes(acao)?email:null,['mostrar','retirar','padrao'].includes(acao)?modulo:null).run();
   return volta('ok='+acao);
  }catch(e){let k=codigoErro(e);if(k==='nome'&&acao==='criar'){try{if(await db.prepare("SELECT 1 AS x FROM accounts WHERE username=? AND status='pending_activation' AND email IS NULL").bind(alvo).first())return ir('/central/usuarios?erro=vaga&conta='+encodeURIComponent(alvo)+'#aviso')}catch{}}return volta('erro='+k)}
 }

 async function painel(env,u){
  const db=env.ACCESS_DB,agoraS=Math.floor(agora()/1000);
  const [contas,mods,pedidos,eventos,auditoria,sessoes]=await db.batch([
   db.prepare("SELECT username,sector,kind,status,email FROM accounts ORDER BY CASE username WHEN 'cesar' THEN 0 WHEN 'atendimento' THEN 2 ELSE 1 END,username"),
   db.prepare('SELECT username,modulo,estado FROM acesso_modulos'),
   db.prepare("SELECT id,email,target,created_at FROM requests WHERE status='pending' ORDER BY created_at,id LIMIT 100"),
   db.prepare('SELECT id,ator,alvo,acao,setor,tipo,email,modulo,em FROM acesso_eventos ORDER BY id DESC LIMIT 80'),
   db.prepare('SELECT id,event,actor,target,at FROM audit ORDER BY id DESC LIMIT 40'),
   db.prepare('SELECT email,count(*) AS n FROM firebase_sessions WHERE expires_at>? GROUP BY email').bind(agoraS)
  ]);
  const C=contas.results??[],M=mods.results??[],P=pedidos.results??[],sess=new Map((sessoes.results??[]).map(r=>[r.email,r.n]));
  const emailDono=C.find(c=>c.username==='cesar')?.email??null;
  const ok=u.searchParams.get('ok'),erro=u.searchParams.get('erro');
  const contaVaga=erro==='vaga'?C.find(c=>c.username===u.searchParams.get('conta')&&c.status==='pending_activation'&&!c.email)?.username??null:null;
  const aviso=erro?'<section id="aviso" class="erro" role="alert">'+esc(ERRO[erro]??ERRO.campos)+(contaVaga?' <a href="#c-'+esc(contaVaga)+'">Ir para o cartão de '+esc(contaVaga)+'</a>':'')+'</section>':ok?'<section class="ok" role="status">Feito. A mudança já vale no próximo pedido da pessoa'+(['perfil','desativar','revogar'].includes(ok)?'; as sessões dela foram encerradas':'')+'.</section>':'';
  const form=(campos,rotulo,extra='')=>'<form method="post" action="/central/usuarios">'+Object.entries(campos).map(([k,v])=>'<input type="hidden" name="'+esc(k)+'" value="'+esc(v)+'">').join('')+extra+'<button>'+esc(rotulo)+'</button></form>';
  const opcoesPerfil=sel=>Object.entries(PERFIL_ROTULO).map(([k,v])=>'<option value="'+k+'"'+(k===sel?' selected':'')+'>'+esc(v)+'</option>').join('');
  const camadas='<section><h2>Como funciona</h2><ul class="camadas"><li><strong>Menu</strong>: o cartão aparece ou não na Central. O padrão vem do perfil principal; aqui você mostra ou retira por pessoa.</li><li><strong>Acesso</strong>: o que a pessoa abre de fato. Nos módulos do Delivery OS (Operação, Entregas, Salão, Previsões, Gestão, Relatórios) a lista é imposta no servidor, inclusive pelo endereço direto. Nos apps de login próprio, esconder o cartão <strong>não</strong> tira o acesso: a administração fica no próprio app (indicada em cada linha).</li><li><strong>Dentro do app</strong>: as permissões de cada app. No Delivery OS, conta de equipe só lê.</li></ul><p class="mudo">Estações touch (código próprio), TVs, aparelhos vinculados e motoboys não usam estas contas e não mudam. O TATÁ Caixa continua só no computador do caixa.</p></section>';
  const pend=P.length?'<section><h2>Pedidos de acesso</h2>'+P.map(r=>'<article><strong>'+esc(r.email)+'</strong> pediu <strong>'+esc(r.target)+'</strong> <small>'+esc(r.created_at)+'</small><br>'+form({acao:'aprovar',id:r.id},'Aprovar')+form({acao:'recusar',id:r.id},'Recusar')+'</article>').join('')+'</section>':'';
  const criar='<section><h2>Criar usuário</h2><p class="mudo">Ao criar, a conta já fica aprovada: a pessoa entra com o login de sempre usando este e-mail (o Firebase confirma o e-mail). Nenhuma senha passa por aqui.</p><form method="post" action="/central/usuarios"><input type="hidden" name="acao" value="criar"><input name="alvo" required pattern="[A-Za-z][A-Za-z0-9\\-]{1,23}" maxlength="24" autocapitalize="none" autocomplete="off" autocorrect="off" spellcheck="false" title="2 a 24 letras sem acento, números ou hífen, começando por letra" placeholder="nome curto (ex.: salao2)" aria-label="Nome curto"><select name="perfil" aria-label="Perfil principal">'+opcoesPerfil('salao')+'</select><input name="email" type="email" required maxlength="254" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="e-mail da pessoa" aria-label="E-mail"><button>Criar e aprovar</button></form></section>';
  const contaHTML=c=>{
   const id='c-'+esc(c.username),n=sess.get(c.email)??0;
   const estado={active:'Ativa',pending_activation:'Pendente',blocked:'Desativada'}[c.status]??c.status;
   const cab='<h3>'+esc(c.username)+'</h3><p><span class="estado">'+esc(estado)+'</span> · '+esc(c.username==='cesar'?'Dono':c.username==='atendimento'?'Atendimento (tela própria)':PERFIL_ROTULO[perfilDaConta(c)]??(c.sector+' · '+c.kind))+' · '+(c.email?esc(c.email):'<span class="mudo">sem e-mail: vaga que a pessoa pede em /acesso</span>')+(c.status==='active'?' · '+n+(n===1?' sessão ativa':' sessões ativas'):'')+'</p>';
   if(c.username==='cesar')return '<article id="'+id+'">'+cab+'<p class="mudo">Dono: vê e administra tudo. Não é editado aqui, para ninguém se trancar para fora.</p></article>';
   const conta=[];
   if(c.status==='active')conta.push(form({acao:'revogar',alvo:c.username},'Encerrar sessões'));
   if(c.status!=='blocked')conta.push(form({acao:'desativar',alvo:c.username},'Desativar'));
   else if(c.sector!=='gerencia'||c.kind==='individual')conta.push(form({acao:'reativar',alvo:c.username},'Reativar'));
   if(c.username==='atendimento')return '<article id="'+id+'">'+cab+'<p class="mudo">Só a tela de comanda ↔ código iFood; fora da Central.</p>'+conta.join('')+'</article>';
   const pf=perfilDaConta(c);
   if(c.status==='pending_activation'&&!c.email)conta.push('<form method="post" action="/central/usuarios"><input type="hidden" name="acao" value="ativar"><input type="hidden" name="alvo" value="'+esc(c.username)+'"><input name="email" type="email" required maxlength="254" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="e-mail da pessoa" aria-label="E-mail para ativar"><button>Ativar com este e-mail</button></form>');
   if(c.status!=='blocked')conta.push('<form method="post" action="/central/usuarios"><input type="hidden" name="acao" value="perfil"><input type="hidden" name="alvo" value="'+esc(c.username)+'"><select name="perfil" aria-label="Perfil principal">'+opcoesPerfil(pf)+'</select><button>Mudar perfil principal</button></form>');
   const minhas=M.filter(m=>m.username===c.username),pad=padrao(pf),ef=efetivos(pf,minhas);
   const linhasMod=EDITAVEIS.map(m=>{
    const [nome,autorizacao,interno,adminUrl]=CAMADAS[m],tem=ef.has(m),mudado=minhas.find(x=>x.modulo===m),bloq=SO_GERENCIA.includes(m)&&pf!=='gerencia';
    const menu=bloq?'<span class="mudo">indisponível para este perfil</span>':tem?(mudado?'Sim (dado por você)':'Sim (padrão)'):(mudado?'Não (retirado por você)':'Não');
    const acesso=TIPO[m]==='aqui'?(tem&&!bloq?'Liberado':'Recusado')+'. '+autorizacao:autorizacao+(adminUrl?' <a href="'+esc(adminUrl)+'" target="_blank" rel="noopener noreferrer">Administrar</a>':'');
    const botao=bloq?'':tem?form({acao:'retirar',alvo:c.username,modulo:m},'Retirar'):form({acao:'mostrar',alvo:c.username,modulo:m},'Mostrar');
    return '<tr><th scope="row">'+esc(nome)+'</th><td>'+menu+'</td><td>'+acesso+'</td><td>'+esc(interno)+'</td><td>'+botao+(mudado?form({acao:'padrao',alvo:c.username,modulo:m},'Padrão'):'')+'</td></tr>';
   }).join('');
   const difere=minhas.length?form({acao:'padrao',alvo:c.username},'Voltar tudo ao padrão do perfil'):'';
   return '<article id="'+id+'">'+cab+conta.join('')+(pf?'<table><thead><tr><th>Módulo</th><th>No menu</th><th>Acesso</th><th>Dentro do app</th><th></th></tr></thead><tbody>'+linhasMod+'</tbody></table>'+difere+'<p class="mudo">Padrão do perfil: '+esc([...pad].filter(x=>EDITAVEIS.includes(x)).map(x=>CAMADAS[x][0]).join(', ')||'nenhum')+'.</p>':'')+'</article>';
  };
  const quem=a=>a&&a===emailDono?'César':esc(a);
  const ROT={criar:'criou',ativar:'ativou',perfil:'mudou o perfil de',desativar:'desativou',reativar:'reativou',revogar:'encerrou as sessões de',mostrar:'mostrou',retirar:'retirou',padrao:'voltou ao padrão',requested:'pediu',approved:'aprovou',rejected:'recusou',activated:'ativou'};
  const hist=[...(eventos.results??[]).map(e=>({em:e.em,txt:quem(e.ator)+' '+(ROT[e.acao]??esc(e.acao))+' '+(e.modulo?esc(CAMADAS[e.modulo]?.[0]??e.modulo)+' para ':'')+'<strong>'+esc(e.alvo)+'</strong>'+(e.setor?' → '+esc(PERFIL_ROTULO[perfilDaConta({sector:e.setor,kind:e.tipo})]??e.setor):'')+(e.email?' ('+esc(e.email)+')':'')})),
   ...(auditoria.results??[]).map(a=>({em:a.at,txt:quem(a.actor)+' '+(ROT[a.event]??esc(a.event))+' a vaga <strong>'+esc(a.target)+'</strong>'}))].sort((a,b)=>String(b.em).localeCompare(String(a.em))).slice(0,100);
  const historico='<section><h2>Histórico das mudanças de acesso</h2><p class="mudo">Só acrescenta: nenhuma linha é alterada ou apagada.</p>'+(hist.length?'<table><tbody>'+hist.map(h=>'<tr><td><small>'+esc(h.em)+' UTC</small></td><td>'+h.txt+'</td></tr>').join('')+'</tbody></table>':'<p>Nenhuma mudança registrada.</p>')+'</section>';
  return pagina(200,'Usuários e acessos','<p><a href="/central">← Central</a></p>'+aviso+camadas+pend+criar+'<h2>Contas</h2>'+C.map(contaHTML).join('')+historico);
 }

 /** 09/12-af: quem é a pessoa e quais módulos valem para ela (a MESMA regra da Central), para as rotas novas da Central. */
 async function quem(req,env,ctx){const ps=await pessoa(req,env,ctx);if(!ps.perfil)return null;return {...ps,mods:ps.perfil==='dono'?padrao('dono'):efetivos(ps.perfil,await linhas(env,ps.username))}}
 return {quem,async fetch(req,env,ctx){
  const p=new URL(req.url).pathname,leitura=req.method==='GET'||req.method==='HEAD';
  // 11/12: a tela antiga de pedidos (/usuarios) abre a nova, que já aprova e recusa pedidos. O envio antigo (/usuarios/revisar) segue igual.
  if(leitura&&p==='/usuarios')return new Response(null,{status:302,headers:{Location:'/central/usuarios','Cache-Control':'no-store'}});
  if(p==='/central/usuarios')return admin(req,env,ctx);
  if(leitura&&(p==='/central'||p==='/central.html'))return central(req,env,ctx);
  if(ROTAS.includes(p))return rota(req,env,ctx,p);
  return base.fetch(req,env,ctx);
 }};
}
