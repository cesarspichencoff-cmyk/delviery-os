// Teste da revisão 07/12-o (acesso da equipe por setor, Q-039). Usa o cadastro REAL (cadastro-access-r101) sobre um D1 em
// memória que reproduz os gatilhos request_guard e request_review_guard do banco publicado (lidos de sqlite_master em 07/12).
// Depois roda mutantes da camada: cada um precisa reprovar a suíte (zero cegos).
// Uso: node acesso-setores-o.test.mjs <pasta-servidor>
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {pathToFileURL} from 'node:url';
const S=path.resolve(process.argv[2]??path.join(import.meta.dirname,'..','servidor'));
const {criarCadastro}=await import(pathToFileURL(path.join(S,'cadastro-access-r101.candidate.mjs')).href);
const ORIGEM='https://tata.test',CESAR='dono@exemplo.test',ATEND='atendimento@tatasushi.com.br';
const HTML='<nav><a href="#/copiloto?unidade=ITAIM&menu=agora">Agora</a><a href="#/copiloto?unidade=ITAIM&menu=operacao">Operação</a><a href="#/copiloto?unidade=ITAIM&menu=etiquetas">Etiquetas</a><a href="#/copiloto?unidade=ITAIM&menu=tvs">TVs</a><a href="#/copiloto?unidade=ITAIM&menu=gestao">Gestão</a></nav><div class="real-session"><a href="/demonstracao">Demonstração</a></div>';

function banco({falha=false}={}){
 const contas=[
  {username:'cesar',sector:'gerencia',kind:'individual',status:'active',email:CESAR,session_version:3},
  {username:'atendimento',sector:'delivery',kind:'sector_station',status:'active',email:ATEND,session_version:2},
  {username:'salao',sector:'salao',kind:'sector_station',status:'active',email:'salao@exemplo.test',session_version:1},
  {username:'delivery',sector:'delivery',kind:'sector_station',status:'active',email:'delivery@exemplo.test',session_version:1},
  {username:'binho',sector:'gerencia',kind:'individual',status:'active',email:'binho@exemplo.test',session_version:1},
  {username:'sushi',sector:'sushi',kind:'sector_station',status:'pending_activation',email:null,session_version:0},
  {username:'bar',sector:'bar',kind:'sector_station',status:'pending_activation',email:null,session_version:0},
  {username:'gerencia',sector:'gerencia',kind:'sector_station',status:'blocked',email:'coletiva@exemplo.test',session_version:1}];
 const pedidos=[],tent=new Map();
 const db={contas,pedidos,tent,prepare(sql){let a=[];const st={bind(...x){a=x;return st},async first(){if(falha)throw Error('D1');
  if(/FROM accounts WHERE email=\?/.test(sql)&&/session_version/.test(sql))return contas.find(c=>c.email===a[0])??null;
  if(/FROM requests WHERE email=\? AND status='pending'/.test(sql))return pedidos.find(r=>r.email===a[0]&&r.status==='pending')??null;
  if(/INSERT INTO firebase_attempts/.test(sql)){const h=tent.get(a[0])??0;if(h>=12)return null;tent.set(a[0],h+1);return {hits:h+1}}
  throw Error('consulta inesperada: '+sql)},
  async run(){if(falha)throw Error('D1');
   if(/INSERT INTO requests/.test(sql)){const [id,email,target]=a;
    if(target==='cesar'||!contas.some(c=>c.username===target&&c.status==='pending_activation'&&c.email===null)||contas.some(c=>c.email===email)||pedidos.some(r=>r.email===email&&r.status==='pending'))throw Error('request denied');
    pedidos.push({id,email,target,status:'pending'});return {meta:{changes:1}}}
   if(/UPDATE requests SET status/.test(sql)){const [st2,rev,id]=a;if(rev!==CESAR)throw Error('review denied');const r=pedidos.find(x=>x.id===id&&x.status==='pending');if(!r)return {meta:{changes:0}};r.status=st2;return {meta:{changes:1}}}
   throw Error('escrita inesperada: '+sql)},
  async all(){if(/FROM requests WHERE status='pending'/.test(sql))return {results:pedidos.filter(r=>r.status==='pending')};throw Error('lista inesperada')}};return st}};
 return db;
}

async function suite(modPath){
 const {acessoSetores,htmlDoPerfil}=await import(pathToFileURL(modPath).href+'?v='+Math.random());
 const falhas=[],ok=(c,n)=>{if(!c)falhas.push(n)};let total=0;const T=(c,n)=>{total++;ok(c,n)};
 const mk=(o={})=>{
  const db=banco(o),log={base:[],login:0,cand:[],hist:[]};
  const env={ACCESS_DB:db,ASSETS:{fetch:async r=>new URL(r.url).pathname==='/operacao-real.html'?new Response(HTML,{status:200}):new Response('x',{status:404})}};
  const base={fetch:async(req)=>{log.base.push(req.method+' '+new URL(req.url).pathname+(req.headers.get('X-Quem')?' RENOVADO':''));return new Response('n',{status:299})}};
  const quem={v:null};
  const camada=acessoSetores(base,{
   identidade:async r=>{const q=r.headers.get('X-Quem')||quem.v;return q?{email:q,subject:'s-'+q,exp:9e9}:null},
   renovar:async r=>{const q=r.headers.get('X-Renova');if(!q)return null;const h=new Headers(r.headers);h.set('X-Quem',q);return {state:'renewed',req:new Request(r.url,{method:r.method,headers:h}),cookies:['sessao=nova']}},
   admitido:async id=>{if(o.falha)throw Error('D1');return id?.email===CESAR||id?.email===ATEND},
   cadastro:(id,e)=>criarCadastro({db:e.ACCESS_DB,ctx:{access:{getIdentity:async()=>id}}}),
   login:async()=>{log.login++;return new Response('login',{status:298})},
   candidato:{fetch:async req=>{log.cand.push(new URL(req.url).pathname);return new Response('{}',{status:200})}},
   previsao:async req=>req.method==='GET'?new Response('{}',{status:200}):null,
   historicoRota:interno=>async(req,e,c)=>{const p=await interno.fetch(new Request(ORIGEM+'/api/actions/capability'),e,c);log.hist.push(new URL(req.url).pathname+':'+p.status);return new Response('{}',{status:p.status===200?200:401})},
   clock:()=>1_000_000_000});
  const ir=(p,{m='GET',corpo=null,h={}}={})=>camada.fetch(new Request(ORIGEM+p,{method:m,body:corpo,headers:{'CF-Connecting-IP':'10.0.0.1',...h}}),env,{});
  return {db,log,quem,ir};
 };
 const form=(o)=>({m:'POST',corpo:new URLSearchParams(o).toString(),h:{Origin:ORIGEM,'Content-Type':'application/x-www-form-urlencoded'}});
 // 1. César e Atendimento: a n, sem desvio, em todas as rotas de entrada.
 {const x=mk();for(const e of [CESAR,ATEND]){x.quem.v=e;for(const p of ['/','/operacao-real','/api/operacao-real','/historico','/api/acoes/hoje','/usuarios','/acesso']){const r=await x.ir(p);T(r.status===299,'lista atual vai para a n: '+e+' '+p)}}
  T(x.log.cand.length===0,'lista atual nunca usa o leitor da camada')}
 // 2. Anônimo: a n.
 {const x=mk();for(const p of ['/','/operacao-real','/api/operacao-real']){const r=await x.ir(p);T(r.status===299,'anônimo vai para a n '+p)}}
 // 3. Rotas fora da camada: a n, mesmo para conta ativa (canal de ações, TVs, Pronto, bancada, ingestão).
 {const x=mk();x.quem.v='binho@exemplo.test';for(const [m,p] of [['GET','/api/actions/capability'],['POST','/api/actions/confirm'],['GET','/api/gerencia/tvs'],['POST','/api/pronto'],['GET','/api/bancada/capacidade'],['POST','/api/reader-detail/ingest'],['GET','/tv'],['GET','/api/estacao-tata/operacional'],['GET','/demonstracao'],['GET','/api/me']]){const r=await x.ir(p,{m});T(r.status===299,'fora da camada vai para a n: '+p)}
  T(x.log.hist.length===0,'porta interna não usada fora da camada')}
 // 4. E-mail confirmado sem conta: só /acesso; pede um perfil; só o César aprova.
 {const x=mk();x.quem.v='nova@exemplo.test';
  let r=await x.ir('/');T(r.status===303&&r.headers.get('Location')==='/acesso','sem conta: / leva a /acesso');
  r=await x.ir('/acesso');const t=await r.text();T(r.status===200&&t.includes('Solicitar acesso')&&t.includes('value="sushi"'),'sem conta: página de pedido');
  for(const p of ['/operacao-real','/api/operacao-real','/historico','/api/acoes/hoje']){r=await x.ir(p);T(r.status===403,'sem conta não lê '+p)}
  r=await x.ir('/acesso',form({target:'sushi'}));T(r.status===303,'pedido de perfil registrado');T(x.db.pedidos.length===1&&x.db.pedidos[0].target==='sushi'&&x.db.pedidos[0].email==='nova@exemplo.test','pedido gravado com o e-mail confirmado');
  r=await x.ir('/acesso');T((await r.text()).includes('aguardando aprovação'),'pedido aguardando');
  r=await x.ir('/acesso',form({target:'bar'}));T(r.status===409,'segundo pedido pendente recusado');
  r=await x.ir('/usuarios');T(r.status===403,'sem conta não vê /usuarios');
  r=await x.ir('/usuarios/revisar',form({id:x.db.pedidos[0].id,decision:'approved'}));T(r.status===403&&x.db.pedidos[0].status==='pending','sem conta não aprova');
  T(x.log.base.length===0&&x.log.cand.length===0,'sem conta nunca chega à n nem à leitura')}
 // 5. Pedido de perfil já ocupado, de César ou com e-mail que já tem conta: recusado pelo banco.
 {const x=mk();x.quem.v='outra@exemplo.test';for(const t of ['salao','cesar','gerencia']){const r=await x.ir('/acesso',form({target:t}));T(r.status===409||r.status===400,'perfil indisponível recusado: '+t)}T(x.db.pedidos.length===0,'nenhum pedido indevido gravado')}
 // 6. Conta ativa de setor (Salão): leitura, menu do setor, sem gestão.
 {const x=mk();x.quem.v='salao@exemplo.test';
  let r=await x.ir('/');T(r.status===303&&r.headers.get('Location')==='/operacao-real#/copiloto?unidade=ITAIM&menu=agora','salão abre em Agora');
  r=await x.ir('/operacao-real');const t=await r.text();T(r.status===200&&!t.includes('menu=tvs')&&!t.includes('menu=gestao')&&!t.includes('/demonstracao')&&t.includes('menu=agora')&&t.includes('menu=etiquetas'),'salão: menu sem TVs, Gestão e Demonstração');
  T(r.headers.get('Content-Security-Policy')?.includes("script-src 'self'")&&r.headers.get('X-Frame-Options')==='DENY','operação real com os mesmos cabeçalhos da n');
  r=await x.ir('/api/operacao-real');T(r.status===200&&x.log.cand.includes('/api/operacao-real'),'salão lê a operação real');
  r=await x.ir('/api/previsao-diaria');T(r.status===200,'salão lê a previsão');
  for(const p of ['/historico','/api/historico/desempenho','/api/acoes/hoje']){r=await x.ir(p);T(r.status===403,'salão sem gestão: '+p)}
  r=await x.ir('/operacao-real',{m:'POST',h:{Origin:ORIGEM}});T(r.status===405,'sem escrita na operação real');
  r=await x.ir('/usuarios');T(r.status===403,'salão não vê /usuarios');
  r=await x.ir('/usuarios/revisar',form({id:'00000000-0000-4000-8000-000000000000',decision:'approved'}));T(r.status===403,'salão não aprova');
  r=await x.ir('/acesso');T(r.status===303,'conta ativa não pede outro perfil');
  T(x.log.base.length===0,'salão nunca passa pela n nas rotas da camada');T(x.log.hist.length===0,'salão nunca usa a porta interna')}
 // 7. Delivery: abre em Delivery; vê as ações do dia (sacolas confirmadas); sem histórico de gestão.
 {const x=mk();x.quem.v='delivery@exemplo.test';let r=await x.ir('/');T(r.headers.get('Location')?.endsWith('menu=delivery'),'delivery abre em Delivery');
  r=await x.ir('/api/acoes/hoje');T(r.status===200,'delivery vê ações do dia');r=await x.ir('/api/historico/desempenho');T(r.status===403,'delivery sem histórico');r=await x.ir('/historico');T(r.status===403,'delivery sem /historico')}
 // 8. Gerência individual (Binho): Gestão, sem poderes do dono.
 {const x=mk();x.quem.v='binho@exemplo.test';let r=await x.ir('/');T(r.headers.get('Location')?.endsWith('menu=gestao'),'binho abre em Gestão');
  r=await x.ir('/operacao-real');const t=await r.text();T(t.includes('menu=gestao')&&!t.includes('menu=tvs')&&!t.includes('/demonstracao'),'binho: Gestão sem TVs');
  r=await x.ir('/api/historico/desempenho');T(r.status===200&&x.log.hist.includes('/api/historico/desempenho:200'),'binho vê histórico pela porta interna');
  r=await x.ir('/historico');T(r.status===200&&x.log.cand.includes('/historico'),'binho vê /historico');
  r=await x.ir('/usuarios');T(r.status===403,'binho não vê /usuarios');r=await x.ir('/api/gerencia/tvs');T(r.status===299,'links das TVs ficam com a n (que recusa)')}
 // 9. Conta bloqueada (Gerência coletiva): bloqueio, nada de leitura.
 {const x=mk();x.quem.v='coletiva@exemplo.test';for(const p of ['/','/operacao-real','/api/operacao-real']){const r=await x.ir(p);T(r.status===403,'bloqueada: '+p)}T(x.log.cand.length===0&&x.log.base.length===0,'bloqueada não lê')}
 // 10. Login, cadastro e recuperação de outro e-mail: mesmas travas do portão; lista atual segue para a n.
 {const x=mk();let r=await x.ir('/cadastro',form({email:'nova@exemplo.test',password:'x'.repeat(12)}));T(r.status===298&&x.log.login===1,'cadastro de outro e-mail chega ao Firebase');
  r=await x.ir('/__login',form({email:CESAR,password:'x'}));T(r.status===299&&x.log.login===1,'César: a n, como antes');
  r=await x.ir('/__login',form({email:ATEND,password:'x'}));T(r.status===299,'Atendimento: a n, como antes');
  r=await x.ir('/__login',{m:'POST',corpo:'email=a%40b.test&password=x',h:{Origin:'https://outro.test','Content-Type':'application/x-www-form-urlencoded'}});T(r.status===403,'outra origem recusada');
  r=await x.ir('/__login',{m:'POST',corpo:'{"email":"a@b.test"}',h:{Origin:ORIGEM,'Content-Type':'application/json'}});T(r.status===403,'JSON recusado');
  r=await x.ir('/__login',{m:'POST',corpo:'email=a%40b.test&email=c%40d.test',h:{Origin:ORIGEM,'Content-Type':'application/x-www-form-urlencoded'}});T(r.status===400,'campo repetido recusado');
  r=await x.ir('/__login',form({email:'sem-arroba',password:'x'}));T(r.status===400,'e-mail inválido recusado');
  r=await x.ir('/__login',{m:'POST',corpo:'email=a%40b.test&p='+'x'.repeat(5000),h:{Origin:ORIGEM,'Content-Type':'application/x-www-form-urlencoded'}});T(r.status===400,'corpo grande recusado');
  r=await x.ir('/__login',{...form({email:'a@b.test',password:'x'}),h:{Origin:ORIGEM,'Content-Type':'application/x-www-form-urlencoded','CF-Connecting-IP':'<x>'}});T(r.status===503,'IP inválido recusado');
  T(x.log.login===1,'nada recusado chegou ao Firebase');
  let ult;for(let i=0;i<12;i++)ult=await x.ir('/recuperar-senha',form({email:'v'+i+'@exemplo.test'}));T(ult.status===429,'limite por IP (12 em 5 min, mesma tabela)')}
 // 11. Falha do banco: 503, nunca a n por engano, nunca leitura.
 {const x=mk({falha:true});x.quem.v='salao@exemplo.test';let r=await x.ir('/api/operacao-real');T(r.status===503&&x.log.cand.length===0&&x.log.base.length===0,'falha do banco fecha (API)');r=await x.ir('/');T(r.status===503,'falha do banco fecha (página)')}
 // 11b. Renovação: conta da equipe renovada é atendida com o pedido renovado e recebe os cookies novos; César renovado por
 //      esta via nunca é atendido pela camada: vai para a n com o pedido ORIGINAL (a n renova do jeito dela).
 {const x=mk();let r=await x.ir('/operacao-real',{h:{'X-Renova':'salao@exemplo.test'}});T(r.status===200&&r.headers.get('Set-Cookie')?.includes('sessao=nova'),'salão renovado: atendido e com cookie novo');
  r=await x.ir('/api/operacao-real',{h:{'X-Renova':'salao@exemplo.test'}});T(r.status===200&&r.headers.get('Set-Cookie')?.includes('sessao=nova'),'salão renovado: leitura com cookie novo');
  r=await x.ir('/operacao-real',{h:{'X-Renova':CESAR}});T(r.status===299&&!r.headers.get('Set-Cookie')&&x.log.base.at(-1)==='GET /operacao-real','César: n com o pedido original, sem cookie da camada');
  r=await x.ir('/operacao-real',{m:'POST',h:{'X-Renova':'salao@exemplo.test',Origin:ORIGEM}});T(r.status===299,'só GET renova (POST sem identidade vai para a n)')}
 // 12. htmlDoPerfil: só remove os três links.
 {const s=htmlDoPerfil(HTML,'salao'),g=htmlDoPerfil(HTML,'gerencia');T(s.length===HTML.length-'<a href="#/copiloto?unidade=ITAIM&menu=tvs">TVs</a><a href="#/copiloto?unidade=ITAIM&menu=gestao">Gestão</a><a href="/demonstracao">Demonstração</a>'.length,'salão: exatamente três links a menos');T(g.includes('menu=gestao')&&!g.includes('menu=tvs'),'gerência: só TVs e Demonstração saem')}
 return {total,falhas};
}

const MOD=path.join(S,'acesso-setores-o.mjs'),src=fs.readFileSync(MOD,'utf8');
const r=await suite(MOD);
if(r.falhas.length){console.error('REPROVADO '+r.falhas.length+'/'+r.total+': '+r.falhas.join(' | '));process.exit(1)}
const MUT=[
 ['lista atual também lida pela camada','if(!id||await admitido(id,env))return base.fetch(req,env,ctx);','if(!id)return base.fetch(req,env,ctx);'],
 ['sem conta pula o cadastro',"if(!conta||['/acesso'","if(['/acesso'"],
 ['/historico para qualquer setor',"if(!gerente)return json(403,{error:'PERFIL'});return candidato.fetch","return candidato.fetch"],
 ['histórico para qualquer setor',"if(!(gerente||(perfil==='delivery'&&p==='/api/acoes/hoje')))return json(403,{error:'PERFIL'});",''],
 ['menu de TVs mantido',".replace(/<a href=\"#\\/copiloto\\?unidade=ITAIM&menu=tvs\">TVs<\\/a>/,'')",''],
 ['Gestão para setor',"if(perfil!=='gerencia')h=h.replace(",'if(false)h=h.replace('],
 ['sem limite por IP',"if(!hit)return page(429,","if(false)return page(429,"],
 ['outra origem aceita',"req.headers.get('Origin')!==u.origin||!/","!/"],
 ['escrita aceita',"if(!['GET','HEAD'].includes(req.method))return json(405,{error:'METHOD'});",''],
 ['falha vira passagem','}catch{return p.startsWith','}catch{return base.fetch(req,env,ctx);return p.startsWith'],
 ['cookie renovado perdido',"if(!cookies.length)return resp;","return resp;"],
 ['lista atual recebe o pedido renovado','if(!id||await admitido(id,env))return base.fetch(req,env,ctx);\n   const resp','if(!id||await admitido(id,env))return base.fetch(r2,env,ctx);\n   const resp'],
 ['renova também POST',"if(renovar&&req.method==='GET')","if(renovar)"],
 ['lista atual no login não vai para a n',"if(await admitido({email:e.trim().toLowerCase()},env))return null;",''],
];
let cegos=0;const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mut-o-'));
for(const [nome,de,para] of MUT){if(src.split(de).length!==2){console.error('âncora do mutante ausente ou repetida: '+nome);process.exit(2)}
 const f=path.join(dir,'m'+MUT.findIndex(m=>m[0]===nome)+'.mjs');fs.writeFileSync(f,src.replace(de,para));const x=await suite(f);if(!x.falhas.length){cegos++;console.error('MUTANTE CEGO: '+nome)}}
// Equivalentes declarados: a mesma trava existe numa segunda camada real (cadastro-access-r101 só devolve conta ativa e
// recusa gerência que não seja individual; o D1 tem a mesma regra em CHECK). Precisam PASSAR — se reprovarem, a segunda
// camada sumiu e a da o passou a ser a única.
const EQUIV=[
 ['sem conta (2ª trava)',"if(!conta)return page(403,'Acesso pendente');",''],
 ['gerência coletiva (2ª trava)',"conta.kind==='individual'?'gerencia':null","'gerencia'"],
];
for(const [nome,de,para] of EQUIV){if(src.split(de).length!==2){console.error('âncora do equivalente ausente: '+nome);process.exit(2)}const f=path.join(dir,'e'+EQUIV.findIndex(m=>m[0]===nome)+'.mjs');fs.writeFileSync(f,src.replace(de,para));const x=await suite(f);if(x.falhas.length){console.error('EQUIVALENTE DEIXOU DE SER: '+nome+' — '+x.falhas[0]);process.exit(1)}}
fs.rmSync(dir,{recursive:true,force:true});
if(cegos){console.error('REPROVADO: '+cegos+' mutante(s) cego(s)');process.exit(1)}
console.log('APROVADO '+r.total+'/'+r.total+' · mutantes '+MUT.length+'/'+MUT.length+' vermelhos · '+EQUIV.length+' equivalentes declarados (2ª trava real)');
