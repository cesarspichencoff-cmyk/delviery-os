// Teste da revisão 07/12-q (saúde do caixa na Gerência). Camada REAL (saude-caixa-q.mjs) com chave Ed25519 real, loja em
// memória com a mesma regra do D1 (só grava sequência maior), e o cartão REAL da tela (surfaces/saude-caixa.js).
// Depois, mutantes da camada e do cartão: cada um precisa reprovar a suíte (zero cegos).
// Uso: node saude-caixa-q.test.mjs [pasta-servidor] [pasta-assets]
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {pathToFileURL} from 'node:url';import {webcrypto} from 'node:crypto';
const raiz=path.join(import.meta.dirname,'..');
const S=path.resolve(process.argv[2]??path.join(raiz,'servidor')),ATV=path.resolve(process.argv[3]??path.join(raiz,'assets'));
const ORIGEM='https://tata.test',T0=Date.parse('2026-12-07T19:00:00Z');
const hex=b=>Buffer.from(b).toString('hex');
const par=await webcrypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']),outro=await webcrypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
const retrato=(x={})=>({em:new Date(T0).toISOString(),componentes:{leitor_5298:{nome:'leitura do Gestor (5298)',ok:true,desde:null},entregas_5195:{nome:'Entregas (5195)',ok:true,desde:null}},problemas:[],instalacoes:{gatilho:null,salao:null},...x});
const PROBLEMA={categoria:'leitor',problema:'Leitor do Salão parado',desde:'2026-12-07T18:20:00Z',impacto:'o Salão e o Copiloto ficam sem pedidos novos',tentativa:'12 religadas pela tarefa do leitor, sem sucesso',situacao:'continua fora'};
async function pacote(saude,{seq=1,em=T0,chave=par.privateKey,canon,mexer}={}){
 const e={schema:'deliveryos-itaim-caixa-saude@1',source:'itaim-caixa-supervisor',unit:'ITAIM',issued_at:em,sequence:seq,saude};
 const sig=hex(await webcrypto.subtle.sign('Ed25519',chave,new TextEncoder().encode(canon(e))));
 if(mexer)mexer(e);return JSON.stringify({envelope:e,signature:sig});
}
function memoria(){const m=new Map();return {m,falha:false,async ultimo(u){if(this.falha)throw Error('D1');return m.get(u)??null},async gravar(u,seq,env,agora){if(this.falha)throw Error('D1');const p=m.get(u);if(p&&!(seq>p.sequence))return false;m.set(u,{sequence:seq,envelope:env,received_at:agora});return true}}}
const copia=(dir,nome)=>{const t=fs.mkdtempSync(path.join(os.tmpdir(),nome));fs.cpSync(dir,t,{recursive:true});fs.writeFileSync(path.join(t,'package.json'),'{"type":"module"}');return t};

async function suite(dirS,dirA){
 const falhas=[],ok=(c,n)=>{if(!c)falhas.push(n)};
 const {saudeCaixa,retratoValido}=await import(pathToFileURL(path.join(dirS,'saude-caixa-q.mjs')).href+'?v='+Math.random());
 const {canonical}=await import(pathToFileURL(path.join(dirS,'transporte-dois-leitores-v1.mjs')).href);
 let agora=T0+1000;const loja=memoria(),base={fetch:async()=>new Response('base',{status:299})};
 const quem={dono:false,gerente:false};
 const w=saudeCaixa(base,{chave:async()=>par.publicKey,loja:()=>loja,dono:async()=>quem.dono,gerenteIndividual:async()=>quem.gerente,relogio:()=>agora});
 const post=async body=>{const r=await w.fetch(new Request(ORIGEM+'/api/caixa-saude/ingest',{method:'POST',body}),{},{});return [r.status,(await r.json().catch(()=>null))]};
 const get=async(hd={},q='')=>{const r=await w.fetch(new Request(ORIGEM+'/api/gerencia/saude-caixa'+q,{headers:hd}),{},{});return [r.status,await r.json().catch(()=>null)]};
 const P=(s,o)=>pacote(s,{canon:canonical,...o});
 // ingestão
 ok((await post(await P(retrato())))[0]===200,'S1 retrato assinado aceito');
 ok((await post(await P(retrato())))[0]===409,'S2 mesma sequência recusada (replay)');
 ok((await post(await P(retrato(),{seq:2,chave:outro.privateKey})))[0]===403,'S3 outra chave recusada');
 ok((await post(await P(retrato(),{seq:3,mexer:e=>{e.saude.componentes.leitor_5298.ok=false}})))[0]===403,'S4 adulterado depois de assinar');
 ok((await post(await P(retrato(),{seq:4,em:T0-3*60_000})))[0]===400,'S5 retrato velho (> 2 min)');
 ok((await post(await P(retrato({cliente:'x'}),{seq:5})))[0]===400,'S6 campo a mais recusado');
 ok((await post(await P(retrato({problemas:[{...PROBLEMA,categoria:'outra'}]}),{seq:6})))[0]===400,'S7 categoria fora da lista');
 ok((await post(await P(retrato({problemas:[{...PROBLEMA,impacto:'<script>'}]}),{seq:7})))[0]===400,'S8 texto com marcação recusado');
 ok((await w.fetch(new Request(ORIGEM+'/api/caixa-saude/ingest'),{},{})).status===405,'S9 GET na ingestão = 405');
 ok((await post('x'.repeat(9000)))[0]===413,'S10 pacote grande = 413');
 ok(!retratoValido(retrato({componentes:{}})),'S11 sem componente recusado');
 // leitura
 ok((await get())[0]===401,'S12 anônimo = 401');
 quem.dono=true;
 ok((await get({'Sec-Fetch-Site':'cross-site'}))[0]===403,'S13 outro site = 403');
 ok((await get({},'?x=1'))[0]===400,'S14 parâmetro = 400');
 let [st,b]=await get();ok(st===200&&b.estado==='EM_DIA'&&b.saude?.componentes?.entregas_5195?.ok===true&&b.idade_s===0,'S15 dono lê o último retrato');
 ok((await post(await P(retrato({problemas:[PROBLEMA]}),{seq:8})))[0]===200,'S16 sequência maior aceita');
 [st,b]=await get();ok(b.saude?.problemas?.[0]?.problema===PROBLEMA.problema,'S17 lê o mais novo');
 quem.dono=false;quem.gerente=true;ok((await get())[0]===200,'S18 gerência individual lê');
 quem.gerente=false;ok((await get())[0]===401,'S19 outra conta = 401');
 quem.dono=true;agora=T0+16*60_000;[st,b]=await get();ok(b.estado==='SEM_NOTICIA'&&b.saude!==null,'S20 sem notícia há 15 min = perda de comunicação');
 agora=T0+14*60_000;[st,b]=await get();ok(b.estado==='EM_DIA','S21 14 min ainda em dia');
 loja.m.clear();[st,b]=await get();ok(st===200&&b.estado==='SEM_NOTICIA'&&b.saude===null,'S22 nunca recebido = sem notícia');
 loja.falha=true;ok((await get())[0]===503,'S23 D1 fora = 503');loja.falha=false;
 ok((await w.fetch(new Request(ORIGEM+'/api/outra'),{},{})).status===299,'S24 resto segue para a p');
 // loja do D1 (node:sqlite com a mesma interface do D1)
 const {lojaD1}=await import(pathToFileURL(path.join(dirS,'saude-caixa-q.mjs')).href+'?v='+Math.random());
 const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(':memory:');
 const d1={prepare:q=>{const st=db.prepare(q);let a=[];const o={bind:(...x)=>{a=x;return o},run:async()=>{const r=st.run(...a);return {meta:{changes:Number(r.changes)}}},first:async()=>st.get(...a)??null};return o}};
 const L=lojaD1(d1);ok(await L.gravar('ITAIM',5,'{"a":5}',1)===true,'L1 D1 grava');ok(await L.gravar('ITAIM',4,'{"a":4}',2)===false&&(await L.ultimo('ITAIM')).sequence===5,'L2 D1 recusa sequência menor');
 ok(await L.gravar('ITAIM',6,'{"a":6}',3)===true&&(await L.ultimo('ITAIM')).envelope==='{"a":6}','L3 D1 troca pelo mais novo');
 // cartão da tela
 const tela=async(resp,agoraTela=T0+60_000)=>{const m=await import(pathToFileURL(path.join(dirA,'surfaces','saude-caixa.js')).href+'?v='+Math.random());let n=0;
  m.ligarSaude(()=>{n++},async()=>resp);m.cartaoSaude(agoraTela);await new Promise(r=>setTimeout(r,5));return m.cartaoSaude(agoraTela)};
 const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json'}});
 let h=await tela(J({estado:'EM_DIA',recebido_em:new Date(T0).toISOString(),idade_s:60,saude:retrato()}));
 ok(/tudo funcionando/.test(h)&&/16h00/.test(h)&&!/<section/.test(h),'U1 tudo bem = uma linha discreta');
 h=await tela(J({estado:'EM_DIA',recebido_em:new Date(T0).toISOString(),idade_s:60,saude:retrato({problemas:[PROBLEMA]})}));
 ok(/Leitor do Salão parado/.test(h)&&/desde 15h20/.test(h)&&/Impacto: o Salão/.test(h)&&/Recuperação: 12 religadas/.test(h)&&/Agora: continua fora/.test(h),'U2 problema, horário, impacto, tentativa e situação');
 h=await tela(J({error:'AUTH_REQUIRED'},401));ok(h==='','U3 quem não é gerência não vê nada');
 h=await tela(J({estado:'SEM_NOTICIA',recebido_em:new Date(T0-40*60_000).toISOString(),idade_s:2400,saude:retrato({em:new Date(T0-40*60_000).toISOString()})}));
 ok(/sem comunicação/.test(h)&&/15h20/.test(h),'U4 sem notícia = perda de comunicação com o horário');
 h=await tela(J({estado:'EM_DIA',recebido_em:new Date(T0).toISOString(),idade_s:60,saude:retrato({problemas:[{...PROBLEMA,problema:'A<b>'}]})}));
 ok(h.includes('A&lt;b&gt;')&&!h.includes('A<b>'),'U5 texto escapado');
 h=await tela(J({estado:'EM_DIA',recebido_em:new Date(T0).toISOString(),idade_s:60,saude:retrato({componentes:{leitor_5298:{nome:'x',ok:false,desde:null}}})}));
 ok(/se recuperando, sem impacto/.test(h),'U6 componente fora sem impacto não vira alerta');
 return falhas;
}

const ATVc=copia(ATV,'saude-a-');const falhas=await suite(S,ATVc);fs.rmSync(ATVc,{recursive:true,force:true});
if(falhas.length){console.log('FALHOU',JSON.stringify(falhas));process.exit(1)}
if(process.env.SAUDE_SEM_MUTANTES){console.log('SAUDE_CAIXA_Q 33/33');process.exit(0)}
const MUT=[
 ['servidor','saude-caixa-q.mjs',"if(!ok)return json(403,{error:'SIGNATURE'});",''],
 ['servidor','saude-caixa-q.mjs','WHERE excluded.sequence>caixa_saude_q.sequence',''],
 ['servidor','saude-caixa-q.mjs','agora-e.issued_at<=120000','agora-e.issued_at<=1e9'],
 ['servidor','saude-caixa-q.mjs',"if(!chaves(s,['em','componentes','problemas','instalacoes']))return false;",''],
 ['servidor','saude-caixa-q.mjs','!CATEGORIAS.includes(p.categoria)||','',],
 ['servidor','saude-caixa-q.mjs',"!/[\\u0000-\\u001f<>]/.test(x)",'true'],
 ['servidor','saude-caixa-q.mjs',"if(!pode)return json(401,{error:'AUTH_REQUIRED'});",''],
 ['servidor','saude-caixa-q.mjs',"if(site==='cross-site'||site==='same-site')return json(403,{error:'ORIGIN'});",''],
 ['servidor','saude-caixa-q.mjs','idade>SEM_NOTICIA_MS','idade>SEM_NOTICIA_MS*10'],
 ['servidor','saude-caixa-q.mjs','await dono(req,env,ctx)||await gerenteIndividual(req,env)','await dono(req,env,ctx)'],
 ['assets','surfaces/saude-caixa.js',"dados:r.ok?await r.json():null","dados:await r.json()"],
 ['assets','surfaces/saude-caixa.js',"'. Recuperação: '+esc(p.tentativa)",""],
 ['assets','surfaces/saude-caixa.js',"'. Agora: '+esc(p.situacao)",""],
 ['assets','surfaces/saude-caixa.js',"esc(p.problema)","p.problema"],
 ['assets','surfaces/saude-caixa.js',"if(!s?.problemas?.length)","if(!s?.problemas?.length&&!fora)"],
];
let cegos=0;
for(const [onde,arq,de,para] of MUT){
 const dS=copia(S,'mut-s-'),dA=copia(ATV,'mut-a-'),f=path.join(onde==='servidor'?dS:dA,arq),t=fs.readFileSync(f,'utf8');
 if(t.split(de).length!==2){console.log('MUTANTE SEM ALVO',arq,de.slice(0,60));process.exit(1)}
 fs.writeFileSync(f,t.replace(de,para));let f2;try{f2=await suite(dS,dA)}catch{f2=['quebrou']}
 if(!f2.length){cegos++;console.log('MUTANTE CEGO',arq,de.slice(0,60))}
 fs.rmSync(dS,{recursive:true,force:true});fs.rmSync(dA,{recursive:true,force:true});
}
if(cegos){console.log('FALHOU',cegos,'mutantes cegos');process.exit(1)}
console.log('SAUDE_CAIXA_Q 33/33 + '+MUT.length+' mutantes vermelhos');
