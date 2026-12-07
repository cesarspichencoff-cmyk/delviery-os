// Teste da revisão 07/12-p (aviso de sacolas pelas contas da equipe). Rota appActionRoute e broker REAIS do canal R84,
// armazenamento em memória com a regra do D1 (uma ação ativa por vez), caixa simulado no lugar da ponte assinada, e o
// adaptador REAL da tela (acoes-r84-navegador.js + acoes-itaim.js) falando com a camada de ponta a ponta.
// Depois, mutantes da camada e da tela: cada um precisa reprovar a suíte (zero cegos).
// Uso: node acoes-setores-p.test.mjs [pasta-servidor] [pasta-assets]
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {pathToFileURL} from 'node:url';
const raiz=path.join(import.meta.dirname,'..');
const S=path.resolve(process.argv[2]??path.join(raiz,'servidor')),ATV=path.resolve(process.argv[3]??path.join(raiz,'assets'));
const ORIGEM='https://tata.test';
const CONTAS={
 'dono@exemplo.test':{admitido:true,conta:{username:'cesar',sector:'gerencia',kind:'individual',status:'active'}},
 'delivery@exemplo.test':{conta:{username:'delivery',sector:'delivery',kind:'sector_station',status:'active'}},
 'binho@exemplo.test':{conta:{username:'binho',sector:'gerencia',kind:'individual',status:'active'}},
 'salao@exemplo.test':{conta:{username:'salao',sector:'salao',kind:'sector_station',status:'active'}},
 'sushi@exemplo.test':{conta:{username:'sushi',sector:'sushi',kind:'sector_station',status:'active'}},
 'coletiva@exemplo.test':{conta:{username:'gerencia',sector:'gerencia',kind:'sector_station',status:'active'}},
 'bloqueado@exemplo.test':{conta:{username:'delivery2',sector:'delivery',kind:'sector_station',status:'blocked'}},
 'pendente@exemplo.test':{conta:null},
};
function memoria(){
 const m=new Map(),ativo=r=>['PREPARING','PREPARED','AUTHORIZED','CLAIMED'].includes(r.state)||r.state==='FINAL'&&r.result==='UNCERTAIN';
 return {m,saudavel:true,falha:false,
  async get(id){if(this.falha)throw Error('D1');return m.has(id)?structuredClone(m.get(id)):null},
  async healthy(){return this.saudavel},
  async prepare(r){const p=m.get(r.id);if(p)return p.code===r.code&&p.type===r.type&&p.n===r.n?p:{state:'INVALID'};
   for(const x of m.values())if(['PREPARING','PREPARED','AUTHORIZED'].includes(x.state)&&x.expires<=r.created)x.state='EXPIRED';
   if([...m.values()].some(ativo))return {state:'BUSY_OR_STORE_UNAVAILABLE'};m.set(r.id,structuredClone(r));return r},
  async transition(id,from,f,now,allowExpired=false){const p=m.get(id);if(!p||p.state!==from||(!allowExpired&&p.expires<=now))return {state:'BLOCKED'};const z=f(structuredClone(p));m.set(id,z);return z}};
}
const copiaAssets=dir=>{const t=fs.mkdtempSync(path.join(os.tmpdir(),'p-assets-'));fs.cpSync(dir,path.join(t,'assets'),{recursive:true});fs.writeFileSync(path.join(t,'assets','package.json'),'{"type":"module"}');return path.join(t,'assets')};

async function suite(modCamada,dirAssets){
 const {acoesSetores,perfilComAviso}=await import(pathToFileURL(modCamada).href+'?v='+Math.random());
 const {createBroker}=await import(pathToFileURL(path.join(path.dirname(modCamada),'actions-app-r84.candidate.mjs')).href);
 const {criarAdaptadorR84,CONFIG_AVISO_R84}=await import(pathToFileURL(path.join(dirAssets,'acoes-r84-navegador.js')).href+'?v='+Math.random());
 const {novoLivro,darVisto,conferirVolumes,enviarAvisos}=await import(pathToFileURL(path.join(dirAssets,'surfaces','acoes-itaim.js')).href+'?v='+Math.random());
 let total=0;const falhas=[],T=(c,n)=>{total++;if(!c)falhas.push(n)};
 const mk=({habilitado=true,idFalha=false}={})=>{
  const store=memoria(),base={chamadas:0,async fetch(){this.chamadas++;return new Response('BASE',{status:299})}};
  const camada=acoesSetores(base,{
   identidade:async req=>{if(idFalha)throw Error('fb');const e=req.headers.get('X-Teste-Email');return e?{email:e,subject:'s-'+e,exp:9e9}:null},
   admitido:async id=>!!CONTAS[id.email]?.admitido,
   cadastro:id=>({identity:async()=>({account:CONTAS[id.email]?.conta??null})}),
   store:()=>store,habilitado:async()=>habilitado});
  const chamar=(rota,{email,metodo,corpo,headers={}}={})=>camada.fetch(new Request(ORIGEM+'/api/actions/'+rota,{method:metodo??(corpo===undefined?'GET':'POST'),
   headers:{...(email?{'X-Teste-Email':email}:{}),...(corpo!==undefined?{'Content-Type':'application/json',Origin:ORIGEM}:{}),...headers},body:corpo===undefined?undefined:typeof corpo==='string'?corpo:JSON.stringify(corpo)}),{},{});
  return {store,base,camada,chamar};
 };
 const corpo=async r=>{try{return await r.json()}catch{return null}};
 const id=k=>String(k).repeat(32).slice(0,32);
 // 1. Quem não é da equipe com aviso segue para a o (base), sem resposta da camada.
 {const c=mk();
  for(const [nome,email,rota] of [['sem sessão',null,'capability'],['César (lista atual)','dono@exemplo.test','capability'],['Salão ativo','salao@exemplo.test','capability'],
   ['Sushi ativo','sushi@exemplo.test','prepare'],['gerência coletiva','coletiva@exemplo.test','capability'],['Delivery bloqueado','bloqueado@exemplo.test','capability'],['pendente','pendente@exemplo.test','capability']]){
   const r=await c.chamar(rota,{email,...(rota==='prepare'?{corpo:{id:id(1),code:'1234',type:'AVISO',n:3}}:{})});T(r.status===299,'base: '+nome)}
  const r=await c.chamar('bridge',{email:'delivery@exemplo.test',corpo:{}});T(r.status===299,'bridge do caixa nunca passa pela camada');
  const r2=await c.camada.fetch(new Request(ORIGEM+'/operacao-real',{headers:{'X-Teste-Email':'delivery@exemplo.test'}}),{},{});T(r2.status===299,'outras rotas seguem para a o');
  T(c.store.m.size===0,'nada gravado por quem segue para a o');}
 // 2. Capacidade da equipe.
 {const c=mk();
  for(const email of ['delivery@exemplo.test','binho@exemplo.test']){const r=await c.chamar('capability',{email}),b=await corpo(r);
   T(r.status===200&&b.enabled===true&&b.unit==='ITAIM'&&JSON.stringify(b.types)==='["AVISO"]','capacidade com só AVISO: '+email)}
  T(c.base.chamadas===0,'equipe não cai na o');
  const r3=await mk({habilitado:false}).chamar('capability',{email:'delivery@exemplo.test'}),b3=await corpo(r3);T(r3.status===200&&b3.enabled===false,'canal desligado: enabled false');
  const c4=mk();c4.store.saudavel=false;const b4=await corpo(await c4.chamar('capability',{email:'delivery@exemplo.test'}));T(b4.enabled===false,'caixa sem batimento: enabled false');
  T((await c.chamar('capability',{email:'delivery@exemplo.test',headers:{'Sec-Fetch-Site':'cross-site'}})).status===403,'outro site: 403');
  T((await c.chamar('capability',{email:'delivery@exemplo.test',metodo:'POST'})).status===405,'capacidade por POST: 405');
  T(perfilComAviso({sector:'delivery',kind:'sector_station',status:'active'})==='delivery'&&perfilComAviso({sector:'gerencia',kind:'individual',status:'active'})==='gerencia'&&
   perfilComAviso({sector:'gerencia',kind:'sector_station',status:'active'})===null&&perfilComAviso({sector:'bar',kind:'sector_station',status:'active'})===null&&perfilComAviso({sector:'delivery',kind:'sector_station',status:'blocked'})===null,'perfil com aviso: só Delivery e gerência individual ativos');}
 // 3. Escrita: só AVISO, travas do canal, autor gravado.
 {const c=mk(),E='delivery@exemplo.test';
  const p1=await corpo(await c.chamar('prepare',{email:E,corpo:{id:id(1),code:'1234',type:'PRONTO',n:null}}));T(p1?.state==='INVALID'&&c.store.m.size===0,'PRONTO pela equipe: INVALID, nada gravado');
  const sem=await c.camada.fetch(new Request(ORIGEM+'/api/actions/prepare',{method:'POST',headers:{'X-Teste-Email':E,'Content-Type':'application/json'},body:JSON.stringify({id:id(2),code:'1234',type:'AVISO',n:3})}),{},{});
  T(sem.status===403&&c.store.m.size===0,'POST sem Origin: 403');
  T((await c.chamar('prepare',{email:E,corpo:'{"id":1}',headers:{'Content-Type':'text/plain'}})).status===415,'tipo de conteúdo errado: 415');
  T((await c.chamar('prepare',{email:E,corpo:'x'.repeat(1100)})).status===413,'corpo grande: 413');
  const p2=await corpo(await c.chamar('prepare',{email:E,corpo:{id:id(3),code:'1234',type:'AVISO',n:3}}));
  T(p2?.state==='PREPARING'&&c.store.m.get(id(3))?.por==='delivery','AVISO 3 preparado, com o autor (delivery)');
  const p3=await corpo(await c.chamar('prepare',{email:E,corpo:{id:id(4),code:'1234',type:'AVISO',n:1}}));T(p3?.state==='INVALID','AVISO de 1 sacola: INVALID');
  // caixa prova o pedido
  const br=createBroker({store:c.store});await br.prepared(id(3),{identity:'a'.repeat(64),revision:'b'.repeat(64),sourceAt:Date.now()-1000});
  const s=await corpo(await c.chamar('status',{email:E,corpo:{id:id(3)}}));T(s?.state==='PREPARED'&&s.confirmation==='MONTAGEM_3_SACOLAS_CONFIRMADA','status: preparado com a frase da contagem');
  const ce=await corpo(await c.chamar('confirm',{email:E,corpo:{id:id(3),confirmation:'MONTAGEM_2_SACOLAS_CONFIRMADA'}}));T(ce?.state==='INVALID','frase de outra contagem: INVALID');
  const cf=await corpo(await c.chamar('confirm',{email:E,corpo:{id:id(3),confirmation:'MONTAGEM_3_SACOLAS_CONFIRMADA'}}));T(cf?.state==='AUTHORIZED','frase certa: autorizado ao caixa');
  const claim=await br.claim(id(3));T(claim&&claim.type==='AVISO'&&claim.n===3&&!('por' in claim),'o caixa recebe o mesmo de sempre (sem o autor)');
  // ação do dono (PRONTO) não é visível nem confirmável pela equipe
  c.store.m.set(id(5),{id:id(5),code:'4321',type:'PRONTO',n:null,state:'PREPARED',expires:Date.now()+40000,unit:'ITAIM'});
  const so=await corpo(await c.chamar('status',{email:'binho@exemplo.test',corpo:{id:id(5)}}));T(so?.state==='UNKNOWN','status do PRONTO do dono: UNKNOWN');
  const co=await corpo(await c.chamar('confirm',{email:'binho@exemplo.test',corpo:{id:id(5),confirmation:'PEDIDO_INTEGRALMENTE_CONFERIDO'}}));T(co?.state==='INVALID'&&c.store.m.get(id(5)).state==='PREPARED','confirmar o PRONTO do dono: INVALID, intacto');
  const desl=await mk({habilitado:false}).chamar('prepare',{email:E,corpo:{id:id(6),code:'1234',type:'AVISO',n:3}});T(desl.status===503,'canal desligado: 503 na escrita');
  T((await mk({idFalha:true}).chamar('capability',{email:E})).status===503,'identidade indisponível: 503 (nunca base aberta)');
  const cs=mk();cs.store.falha=true;cs.store.m.set(id(7),{id:id(7),type:'AVISO'});T((await cs.chamar('status',{email:E,corpo:{id:id(7)}})).status===503,'armazenamento indisponível: 503');}
 // 4. De ponta a ponta: a tela REAL da equipe → camada → canal → caixa simulado.
 {const c=mk(),E='delivery@exemplo.test',br=createBroker({store:c.store}),fila=[];
  const volta=async()=>{for(const r of c.store.m.values()){if(r.state==='PREPARING')await br.prepared(r.id,{identity:'a'.repeat(64),revision:'b'.repeat(64),sourceAt:Date.now()-1000});
   else if(r.state==='AUTHORIZED'){const k=await br.claim(r.id);fila.push(k);await br.finish(r.id,'SENT')}}};
  const request=async(url,o)=>{const r=await c.camada.fetch(new Request(ORIGEM+url,{method:o.method,headers:{...o.headers,'X-Teste-Email':E,...(o.method==='POST'?{Origin:ORIGEM}:{})},body:o.body}),{},{});return r};
  let i=0;const ad=criarAdaptadorR84({request,esperar:volta,aleatorio:()=>(++i).toString(16).padStart(32,'0')});
  await ad.atualizarCapacidade();const k=ad.capacidade();
  T(k.autorizado===true&&Object.keys(k.acoes).length===0&&k.pronto_no_gestor===true,'tela da equipe: canal autorizado, sem Pronto');
  const chave='c'.repeat(64),leitura={disponivel:true,leitura_velha:false,pedidos:[{chave_gestor:chave,codigo:'4321',etapa:'em preparo',modalidade:'entrega iFood',revisao_gestor:'d'.repeat(64),ativo:true,teknisa:{sequencia:'123'}}]};
  const pedidoAtual=(o,x)=>(o.pedidos??[]).find(p=>p.chave_gestor===x&&p.ativo)??null,livro=novoLivro();
  const v=await darVisto(livro,leitura,chave,{pedidoAtual,adaptador:ad});
  T(v.estado==='bloqueado'&&/Pronto é dado no Gestor/.test(v.motivo)&&/Gestor/.test(v.assistido)&&c.store.m.size===0,'visto Pronto na conta da equipe: bloqueado, manda ao Gestor, nada no canal');
  {const x=await ad.enviar({codigo:'4321'});T(x.status===422&&/Gestor/.test(x.motivo??'')&&c.store.m.size===0,'enviar PRONTO direto pelo adaptador: recusado na tela, sem ir ao canal')}
  conferirVolumes(livro,leitura,chave,4,{pedidoAtual});const e=await enviarAvisos(livro,chave,{adaptador:ad,config:CONFIG_AVISO_R84});
  T(e.estado==='enviado'&&fila.length===1&&fila[0].type==='AVISO'&&fila[0].n===4&&fila[0].code==='4321','conferi 4 sacolas na conta Delivery: aviso de 4 enviado pelo caixa');
  const ad2=criarAdaptadorR84({request:async()=>({ok:true,status:200,json:async()=>({enabled:true,unit:'ITAIM',types:['PRONTO','AVISO']})})});await ad2.atualizarCapacidade();
  T(Object.keys(ad2.capacidade().acoes).length===2&&!ad2.capacidade().pronto_no_gestor,'conta do dono (PRONTO e AVISO): como antes');}
 return {total,falhas};
}

const tentar=async(...a)=>{try{return await suite(...a)}catch(e){return {total:0,falhas:['exceção: '+e.message]}}};
const base=await suite(path.join(S,'acoes-setores-p.mjs'),copiaAssets(ATV));
if(base.falhas.length){console.log(JSON.stringify(base.falhas));console.log((base.total-base.falhas.length)+'/'+base.total);process.exit(1)}
// Mutantes: cada troca precisa existir exatamente uma vez e reprovar a suíte.
const MUT_CAMADA=[
 ["return perfil==='delivery'||perfil==='gerencia'?perfil:null;","return perfil;"],
 ["conta.kind==='individual'?'gerencia':null","'gerencia'"],
 ["if(!conta||conta.status!=='active')return null;","if(!conta)return null;"],
 ["async prepare(v){if(v?.type!=='AVISO')return {state:'INVALID'};return b.prepare(v)}","async prepare(v){return b.prepare(v)}"],
 ["async confirm(id,frase){if(await doTipo(id)!=='AVISO')return {state:'INVALID'};","async confirm(id,frase){"],
 ["async status(id){if(await doTipo(id)!=='AVISO')return {state:'UNKNOWN'};","async status(id){"],
 ["return reply(200,{...v,types:TIPOS_EQUIPE});","return reply(200,v);"],
 ["if(!id||await admitido(id,env))return base.fetch(req,env,ctx);","if(!id)return base.fetch(req,env,ctx);"],
 ["const s={...store,prepare:r=>store.prepare({...r,por})};","const s=store;"],
 ["}catch{return reply(503,{state:'UNAVAILABLE'})}\n  if(!perfilComAviso","}catch{return base.fetch(req,env,ctx)}\n  if(!perfilComAviso"],
 ["if(!ROTAS.has(p))return base.fetch(req,env,ctx);","if(!ROTAS.has(p)&&p!=='/api/actions/bridge')return base.fetch(req,env,ctx);"],
];
const MUT_TELA=[
 ['acoes-r84-navegador.js','const pronto = !Array.isArray(v.types) || v.types.includes("PRONTO");','const pronto = true;'],
 ['acoes-r84-navegador.js','if (cap.pronto_no_gestor) return { status: 422, motivo: "nesta conta o Pronto é dado no Gestor" };',''],
 ['surfaces/acoes-itaim.js','motivo: capacidade.pronto_no_gestor ? "Nesta conta o canal envia só o aviso de sacolas: o Pronto é dado no Gestor."','motivo: false ? ""'],
];
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'p-mut-'));fs.copyFileSync(path.join(S,'actions-app-r84.candidate.mjs'),path.join(tmp,'actions-app-r84.candidate.mjs'));
const fonte=fs.readFileSync(path.join(S,'acoes-setores-p.mjs'),'utf8');let cegos=[],n=0;
for(const [de,para] of MUT_CAMADA){const k=fonte.split(de).length-1;if(k!==1){console.log('âncora '+k+'x: '+de.slice(0,50));process.exit(1)}
 const f=path.join(tmp,'acoes-setores-p.mjs');fs.writeFileSync(f,fonte.replace(de,()=>para));n++;
 const r=await tentar(f,copiaAssets(ATV));if(!r.falhas.length)cegos.push('camada: '+de.slice(0,60))}
fs.copyFileSync(path.join(S,'acoes-setores-p.mjs'),path.join(tmp,'acoes-setores-p.mjs'));
for(const [arq,de,para] of MUT_TELA){const a=copiaAssets(ATV),f=path.join(a,arq),src=fs.readFileSync(f,'utf8'),k=src.split(de).length-1;if(k!==1){console.log('âncora '+k+'x: '+de.slice(0,50));process.exit(1)}
 fs.writeFileSync(f,src.replace(de,()=>para));n++;const r=await tentar(path.join(tmp,'acoes-setores-p.mjs'),a);if(!r.falhas.length)cegos.push('tela: '+de.slice(0,60))}
if(cegos.length){console.log(JSON.stringify({cegos}));process.exit(1)}
console.log(base.total+'/'+base.total+' · mutantes '+n+'/'+n+' reprovados (zero cegos)');
