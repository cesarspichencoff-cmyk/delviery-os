'use strict';
// Q-046 (09/12-y): o resumo do atendimento na tela da nuvem e na Kai. Página real do Delivery OS no Chromium, relógio
// controlado, corpo REAL da leitura (api-body) com o bloco `atendimento` sintético por cima; nada é escrito (POST abortado).
// A Kai é exercitada pelo motor real (tata-conversa.js) no Node. Não é prova de produção: prova a tela e a regra.
//   node qa/atendimento-tela-y.cjs <assets> <corpo-real.json>
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url');
const root=path.resolve(process.argv[2]||'assets'),corpo=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const O='http://127.0.0.1:8309',T0=Date.parse('2026-12-10T23:30:00.000Z');
let ok=0,n=0;const t=(nome,c,extra)=>{n++;if(c){ok++;console.log('PASS '+nome)}else console.log('FALHA '+nome+(extra!==undefined?' · '+JSON.stringify(extra).slice(0,500):''))};
const desloca=(x,d)=>Array.isArray(x)?x.map(y=>desloca(y,d)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,/(_at|At|_em|_before)$/.test(k)&&Number.isSafeInteger(v)&&v>1.6e12?v+d:desloca(v,d)])):x;
const TIPO=p=>p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':p.endsWith('.webp')?'image/webp':p.endsWith('.png')?'image/png':p.endsWith('.html')?'text/html':'application/octet-stream';
const BLOCO={lido_em:corpo.observed_at-40000,parcial:true,aguardando:3,nao_lidas:1,mais_antiga_min:12,antigas:9,
 comandas:[{codigo:'4821',espera_min:12,nao_lida:true,em_andamento:true},{codigo:'0377',espera_min:null,nao_lida:false,em_andamento:false}]};
const comBloco=b=>{const c={...corpo};if(b)c.atendimento=b;else delete c.atendimento;return c};

async function cartao(browser,b,{local=false}={}){
 const ctx=await browser.newContext({viewport:{width:1280,height:900}}),page=await ctx.newPage(),erros=[];
 await page.clock.install({time:new Date(T0)});page.on('pageerror',e=>erros.push(e.message.split('\n')[0]));
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(req.method()!=='GET'||u.origin!==O)return route.abort();
  if(p==='/api/operacao-real'){const T=await page.evaluate(()=>Date.now());return route.fulfill({json:desloca(comBloco(b),T-8000-corpo.observed_at),headers:{'Cache-Control':'private, no-store'}})}
  if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
  const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
  if(!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':TIPO(p)})});
 await page.goto(O+'/operacao-real#/copiloto?unidade=ITAIM&menu=atendimento');
 await page.clock.runFor(4000);
 await page.waitForSelector('.sac-acao',{timeout:15000});
 const r=await page.evaluate(()=>{const s=document.querySelector('.sac-acao');return {txt:s.innerText,html:s.innerHTML,itens:[...s.querySelectorAll('[data-sac-comandas] li')].map(x=>x.innerText.replace(/\s+/g,' ').trim())}});
 await ctx.close();return {...r,erros};
}

(async()=>{
 // ---------- 1. Kai: o motor real decide quando o atendimento é relevante ----------
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'atend-y-'));process.on('exit',()=>fs.rmSync(tmp,{recursive:true,force:true}));
 fs.cpSync(root,tmp,{recursive:true});fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}');
 const K=await import(pathToFileURL(path.join(tmp,'surfaces','tata-conversa.js')).href);
 const agora=corpo.observed_at+8000,v=b=>comBloco(b);
 const ids=(b,setor='delivery',now=agora)=>K.problemas(K.panorama(v(b),now,{setor})).map(p=>p.id);
 const kai=K.problemas(K.panorama(v(BLOCO),agora,{setor:'delivery'})).find(p=>p.id==='cliente-aguardando');
 t('Kai: cliente de pedido em andamento esperando entra nos problemas do delivery',!!kai,ids(BLOCO));
 t('Kai: diz o código iFood, a espera e onde responder',!!kai&&kai.detalhe.includes('iFood 4821')&&kai.detalhe.includes('12 min')&&kai.acao.includes('chat do Gestor'),kai);
 t('Kai: lista incompleta vira "pelo menos"',!!kai&&kai.detalhe.includes('Pelo menos 3 conversas'),kai?.detalhe);
 t('Kai: diz a hora da leitura do chat',!!kai&&/Leitura do chat às \d\d:\d\d/.test(kai.detalhe));
 t('Kai: nunca crítico (o chat não é emergência da cozinha)',!!kai&&kai.nivel==='atencao');
 t('Kai: produção não recebe',!ids(BLOCO,'producao').includes('cliente-aguardando'));
 t('Kai: salão não recebe',!ids(BLOCO,'salao').includes('cliente-aguardando'));
 t('Kai: gerência recebe',ids(BLOCO,'gerencia').includes('cliente-aguardando'));
 const lidasSoAntigas={...BLOCO,nao_lidas:0,aguardando:2,mais_antiga_min:40,antigas:9,comandas:[{codigo:'0377',espera_min:40,nao_lida:false,em_andamento:false}]};
 t('Kai: conversa lida de pedido encerrado e conversas antigas não viram alerta',!ids(lidasSoAntigas).includes('cliente-aguardando'));
 t('Kai: só não lida, sem comanda ligada, ainda conta',ids({...BLOCO,comandas:[],aguardando:1,nao_lidas:1}).includes('cliente-aguardando'));
 t('Kai: leitura do chat com mais de 3 min não fala',!ids({...BLOCO,lido_em:agora-180001}).includes('cliente-aguardando'));
 t('Kai: sem bloco, nada sobre o chat',!ids(null).includes('cliente-aguardando'));
 const panCalmo=b=>({semLeitura:false,setor:'delivery',logistica:{fonteMotoboys:null,esperandoPreparo:[],prontosParados:[]},emPreparo:[],producaoLida:true,pracas:[],gargalo:null,fluxo:null,
  atendimento:b});
 const A0={aguardando:0,naoLidas:0,maisAntiga:null,antigas:4,parcial:false,lido:agora-20000,comandas:[]};
 t('Kai calma: "nenhum cliente aguardando" só com a lista inteira',K.sintese(panCalmo(A0)).detalhe.includes('nenhum cliente aguardando resposta no chat')&&!K.sintese(panCalmo({...A0,parcial:true})).detalhe.includes('cliente'));
 t('Kai calma: sem leitura do chat, não afirma nada sobre o chat',!K.sintese(panCalmo(null)).detalhe.includes('cliente'));
 t('Kai calma: produção não ouve sobre o chat',!K.sintese({...panCalmo(A0),setor:'producao'}).detalhe.includes('cliente'));

 // ---------- 2. tela da nuvem (Chromium) ----------
 const browser=await chromium.launch();
 try{
  const a=await cartao(browser,BLOCO);
  t('tela: "pelo menos" com a lista incompleta',a.txt.includes('Pelo menos 3 clientes aguardando resposta'),a.txt.slice(0,300));
  t('tela: não lida, mais antiga e hora da leitura do chat',/1 não lida · a mais antiga há 12 min · leitura do chat às \d\d:\d\d/.test(a.txt));
  t('tela: as duas comandas ligadas pelo Gestor, com espera e estado',a.itens.length===2&&a.itens[0].startsWith('iFood 4821')&&a.itens[0].includes('Aguardando há 12 min · não lida · pedido em andamento')&&a.itens[1].includes('Aguardando, hora a conferir')&&a.itens[1].includes('pedido encerrado'),a.itens);
  t('tela: antigas separadas e o limite dito',a.txt.includes('Lista incompleta.')&&a.txt.includes('Mais 9 conversas de dias anteriores sem resposta na lista.')&&a.txt.includes('nome e conversa ficam no Gestor'));
  t('tela: sem erro de página',a.erros.length===0,a.erros);
  const z=await cartao(browser,{...BLOCO,aguardando:0,nao_lidas:0,mais_antiga_min:null,comandas:[],antigas:0});
  t('tela: zero com lista incompleta não vira "ninguém esperando"',z.txt.includes('Nenhum cliente aguardando na parte lida do chat')&&!z.html.includes('data-sac-comandas'),z.txt.slice(0,300));
  const s=await cartao(browser,null);
  t('tela: sem bloco, "Aguardando resposta: —" e o Gestor',s.txt.includes('Aguardando resposta: —')&&s.txt.includes('Consulte o Gestor de Pedidos'),s.txt.slice(0,300));
 }finally{await browser.close()}
 console.log(ok+'/'+n);process.exit(ok===n?0:1);
})().catch(e=>{console.log('FALHA execução: '+e.message);process.exit(1)});
