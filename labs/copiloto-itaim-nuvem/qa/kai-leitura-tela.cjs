'use strict';
// Kai e leitura da operação (homologação 08/12): a página real do Delivery OS e a TATÁ Central no Chromium, relógio
// controlado, e uma fonte que reproduz o que o caixa fez HOJE (health-r90-2026-12-08.jsonl, 20h32–21h09):
//  · cadência medida entre capturas (21–31 s) e atraso de ingestão medido (5–10 s);
//  · um ciclo perdido como o das 20:49:35 (LOCAL_FAILURE: 46 s entre capturas aceitas);
//  · três ciclos perdidos como os das 20:39:35–20:41:12 (SOURCE_TIMEOUT: 142 s entre capturas aceitas);
//  · uma consulta recusada pela leitura (503 UNKNOWN), 60 s de sessão sem renovação (503 SESSION_RENEWAL_UNAVAILABLE),
//    uma falha de desenho da tela (exceção injetada uma vez), e a aba escondida por 2 min.
// O corpo da leitura é o REAL do D1 (montado pelo código do servidor), com os horários deslocados para a linha do
// tempo da bancada: leitura real, horário sintético; não é prova de produção. Nada é escrito: todo POST é abortado.
// Mede, a cada segundo de relógio, em cada tela:
//  · ANTIGA COMO ATUAL: a Kai diz que tem leitura atual, mas a tela não recebe leitura nova há mais que a validade
//    da própria tela (Delivery OS: 75 s, STALE_LABEL_MS; Central: 46 s, a validade da Inteligência);
//  · RECUPERAÇÃO: depois que a fonte e a API voltam, quanto tempo a Kai leva para voltar sozinha, sem recarregar;
//  · PISCADA: Kai em "sem leitura" com a fonte saudável (leitura servida com menos de 40 s).
//   node qa/kai-leitura-tela.cjs <assets> <corpo-real.json> [servidor]
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const root=path.resolve(process.argv[2]||'assets'),corpo=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const servidor=path.resolve(process.argv[4]||path.join(__dirname,'..','servidor'));
const O='http://127.0.0.1:8307';
const T0=Date.parse('2026-12-08T23:30:00.000Z');// 20h30 em São Paulo
let ok=0,n=0;const t=(nome,c,extra)=>{n++;if(c){ok++;console.log('PASS '+nome)}else console.log('FALHA '+nome+(extra!==undefined?' · '+JSON.stringify(extra).slice(0,600):''))};
const desloca=(x,d)=>Array.isArray(x)?x.map(y=>desloca(y,d)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,/(_at|At|_em|_before)$/.test(k)&&Number.isSafeInteger(v)&&v>1.6e12?v+d:desloca(v,d)])):x;
const TIPO=p=>p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':p.endsWith('.webp')?'image/webp':p.endsWith('.png')?'image/png':p.endsWith('.html')?'text/html':'application/octet-stream';

// Fonte: capturas com a cadência medida; falhas = capturas que nunca chegam (o caixa recusou o ciclo).
const GAPS=[29,22,23,25,23,29,22,24,21,22,29,22,24,22,22,30,23,22,22,27],ATRASO=[6,8,6,6,6,8,6,7,6,5,7,6,7,6,8,6,6,6,5,6];
// Linha do tempo (s desde T0). Cada perturbação tem início e fim "saudável" para medir a recuperação.
const SEM_CAPTURA=[[150,190],[300,430]];// 150–190: 1 ciclo perdido (46 s); 300–430: 3 ciclos (≈142 s)
const API={unknown:[[520,526]],sessao:[[600,660]]};
const QUEBRA_DESENHO=720,ESCONDE=[[820,940]],FIM=1060;
function capturas(){const xs=[];let c=T0-60_000,i=0;while(c<T0+FIM*1000+60_000){const off=(c-T0)/1000;if(!SEM_CAPTURA.some(([a,b])=>off>=a&&off<b))xs.push({c,pronta:c+ATRASO[i%ATRASO.length]*1000});c+=GAPS[i%GAPS.length]*1000;i++}return xs}
const CAP=capturas();
const leituraEm=T=>{let r=null;for(const x of CAP)if(x.pronta<=T)r=x;return r};
const dentro=(xs,off)=>xs.some(([a,b])=>off>=a&&off<b);

async function abrir(browser,url,nome){
 const ctx=await browser.newContext({viewport:{width:1280,height:900}}),page=await ctx.newPage();const est={servida:null,gets:0,erros:[]};
 await page.clock.install({time:new Date(T0)});page.on('pageerror',e=>est.erros.push(e.message.split('\n')[0]));
 await page.addInitScript(()=>{const g=URLSearchParams.prototype.get;URLSearchParams.prototype.get=function(...a){if(globalThis.__quebrarUmaVez&&!globalThis.__quebrou&&new Error().stack.includes('renderLens0')){globalThis.__quebrou=true;throw Error('falha de desenho injetada pela bancada')}return g.apply(this,a)}});
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(req.method()!=='GET')return route.abort();
  if(u.origin!==O)return route.abort();
  if(p==='/api/operacao-real'){est.gets++;est.log=(est.log??[]);const T=await page.evaluate(()=>Date.now()),off=(T-T0)/1000;est.log.push(Math.round(off));
   if(dentro(API.unknown,off))return route.fulfill({status:503,json:{status:'UNKNOWN',unit:'ITAIM',salao:null,delivery:null}});
   if(dentro(API.sessao,off))return route.fulfill({status:503,json:{error:'SESSION_RENEWAL_UNAVAILABLE'}});
   const x=leituraEm(T);if(!x||T-x.c>90_000)return route.fulfill({status:503,json:{status:'UNKNOWN',unit:'ITAIM',salao:null,delivery:null}});
   est.servida=x.c;return route.fulfill({json:desloca(corpo,x.c-corpo.observed_at),headers:{'Cache-Control':'private, no-store'}})}
  if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
  if(p==='/central')return route.fulfill({body:central,contentType:'text/html; charset=utf-8'});
  const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
  if(!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':TIPO(p)})});
 await page.goto(O+url);
 return {ctx,page,est,nome};
}
const ler={
 dos:page=>page.evaluate(()=>{const agora=Date.now(),d=document.getElementById('tata-conversa'),c=d?.querySelector('[data-c=contexto]')?.textContent??'';return {agora,vis:document.visibilityState,atual:c.includes('leitura das'),txt:c,estado:d?.dataset.estado??null,resposta:d?.querySelector('[data-c=resposta]')?.textContent?.slice(0,140)??'',status:document.getElementById('real-status')?.textContent??'',leitura:document.body.dataset.leitura,balao:(()=>{const a=document.getElementById('tata-assistente');return !!a&&!a.hidden&&getComputedStyle(a).display!=='none'&&a.textContent.trim().length>0})(),balaoTxt:(document.getElementById('tata-assistente')?.textContent??'').slice(0,80)}}),
 central:page=>page.evaluate(()=>{const s=document.getElementById('central-kai');return {agora:Date.now(),vis:document.visibilityState,atual:!!s&&!['sem_leitura','carregando'].includes(s.dataset.estado),txt:document.getElementById('central-kai-titulo')?.textContent??'',estado:s?.dataset.estado??null}})
};

(async()=>{
 const {centralTata}=await import(pathToFileURL(path.join(servidor,'central-v.mjs')).href);
 const base={fetch:async()=>new Response('{}',{status:404})},ASSETS={fetch:async r=>{const p=decodeURIComponent(new URL(r.url).pathname),f=path.join(root,p);return fs.existsSync(f)?new Response(fs.readFileSync(f),{headers:{'Content-Type':TIPO(p)}}):new Response('',{status:404})}};
 const resp=await centralTata(base,{perfil:async()=>'dono'}).fetch(new Request(O+'/central'),{ASSETS},{});
 global.central=await resp.text();
 const browser=await chromium.launch();
 try{
  const telas=[await abrir(browser,'/operacao-real#/copiloto?unidade=ITAIM&menu=agora','Delivery OS'),await abrir(browser,'/central','Central')];
  for(const x of telas){await x.page.clock.runFor(1500);await x.page.waitForTimeout(800)}
  // Delivery OS: painel da Kai aberto para ler o que ela diz.
  await telas[0].page.waitForSelector('#tata-perguntar',{timeout:15000});await telas[0].page.click('#tata-perguntar');
  const amostras={dos:[],central:[]};const feito=new Set();
  // A linha do tempo corre no relógio de CADA página (o relógio falso também anda com o tempo real da bancada).
  for(let s=2;s<=FIM+40;s++){
   for(const x of telas){const k=x.nome==='Central'?'central':'dos';
    const agora=await x.page.evaluate(()=>Date.now()),off=Math.floor((agora-T0)/1000);if(off>FIM){x.fim=true;continue}
    const uma=(id,f)=>{const c=x.nome+id;if(feito.has(c))return null;feito.add(c);return f()};
    if(off>=QUEBRA_DESENHO&&k==='dos')await uma('q',()=>x.page.evaluate(()=>{globalThis.__quebrarUmaVez=true}));
    for(const [a,b] of ESCONDE){
     if(off>=a)await uma('e'+a,()=>x.page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'))}));
     if(off>=b)await uma('v'+b,()=>x.page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});document.dispatchEvent(new Event('visibilitychange'))}));
    }
    await x.page.clock.runFor(1000);await x.page.waitForTimeout(25);
    const r=await ler[k](x.page),T=r.agora,o=(T-T0)/1000,fonte=leituraEm(T),saudavel=!!fonte&&T-fonte.c<=40_000&&!dentro(API.unknown,o)&&!dentro(API.sessao,o)&&!dentro(ESCONDE,o);
    amostras[k].push({s:Math.floor(o),T,...r,servida:x.est.servida,saudavel:saudavel&&r.vis==='visible',escondida:r.vis!=='visible'});
   }
   if(telas.every(x=>x.fim))break;
  }
  for(const x of telas){const k=x.nome==='Central'?'central':'dos',V=k==='central'?46_000:75_000,a=amostras[k];
   const idade=m=>m.servida===null?null:Math.round((m.T-m.servida)/1000),bom=m=>m.atual&&m.servida!==null&&m.T-m.servida<=V+1500;
   const antiga=a.filter(m=>!m.escondida&&m.atual&&!bom(m));
   t(x.nome+': nunca mostra leitura antiga como atual (validade '+V/1000+' s)',antiga.length===0,{segundos:antiga.length,primeiros:antiga.slice(0,4).map(m=>({s:m.s,idade:idade(m),txt:m.txt}))});
   // Recuperação: do primeiro segundo saudável depois de cada perturbação até a Kai voltar a "atual" com leitura válida.
   const fins=k==='dos'?[190,430,526,660,QUEBRA_DESENHO,940]:[190,430,526,660,940],lim=k==='central'?10:25,rec=[],janelas=[];
   for(const f of fins){const ini=a.find(m=>m.s>=f&&m.saudavel);if(!ini){rec.push({f,s:null});continue}
    // Depois da falha de desenho a leitura segue boa; o que importa é a Kai continuar atual 2 min depois.
    const alvo=f===QUEBRA_DESENHO?a.filter(m=>m.s>=f+90&&m.s<ESCONDE[0][0]):null;
    if(alvo){const ruins=alvo.filter(m=>m.saudavel&&!bom(m));rec.push({f,s:ruins.length?'presa '+ruins.length+' s':0});janelas.push([f,f+lim]);continue}
    const volta=a.find(m=>m.s>=ini.s&&bom(m));rec.push({f,s:volta?volta.s-ini.s:null});janelas.push([f,(volta?volta.s:ini.s+lim)+1])}
   t(x.nome+': volta sozinha depois de cada perturbação (≤ '+lim+' s após a fonte e a API voltarem)',rec.every(r=>r.s===0||(typeof r.s==='number'&&r.s<=lim)),rec);
   const pisca=a.filter(m=>m.saudavel&&!m.atual&&m.s>15&&!janelas.some(([i,f])=>m.s>=i&&m.s<f));
   t(x.nome+': não pisca "sem leitura" com a fonte saudável',pisca.length===0,{segundos:pisca.length,primeiros:pisca.slice(0,5).map(m=>({s:m.s,txt:m.txt,idade:idade(m)}))});
   const naoInj=x.est.erros.filter(e=>!e.includes('falha de desenho injetada'));
   t(x.nome+': nenhum erro de página além do injetado',naoInj.length===0,naoInj.slice(0,3));
   console.log('  '+x.nome+': '+x.est.gets+' consultas à API em '+FIM+' s de relógio');
  }
  // Balão de notificações (visual aprovado, assistente-turno.js): aparece com leitura atual, some com leitura vencida e
  // volta sozinho. A leitura real das 21h15 tem 5 avisos CRÍTICOS (nunca somem sozinhos), então "atual" = balão à vista.
  {const a=amostras.dos,atuais=a.filter(m=>m.saudavel&&m.atual&&m.leitura==='atual'),com=atuais.filter(m=>m.balao);
   t('Notificações: o balão aparece com a leitura atual (crítico na leitura real)',atuais.length>0&&com.length/atuais.length>=0.95,{atuais:atuais.length,com:com.length});
   const velho=a.filter(m=>!m.escondida&&m.balao&&m.leitura!=='atual');
   t('Notificações: nenhum aviso com leitura vencida ou ausente',velho.length===0,velho.slice(0,3).map(m=>({s:m.s,leitura:m.leitura,txt:m.balaoTxt})));
   const rec=[];for(const f of [190,430,526,660,QUEBRA_DESENHO,940]){const ini=a.find(m=>m.s>=(f===QUEBRA_DESENHO?f+90:f)&&m.saudavel);if(!ini){rec.push({f,s:null});continue}const volta=a.find(m=>m.s>=ini.s&&m.balao);rec.push({f,s:volta?volta.s-ini.s:null})}
   t('Notificações: o balão volta sozinho depois de cada perturbação (≤ 25 s)',rec.every(r=>typeof r.s==='number'&&r.s<=25),rec);}
  const dosLog=telas[0].est.log,injetou=telas[0].est.erros.some(e=>e.includes('falha de desenho injetada'));
  t('Delivery OS: a falha de desenho injetada aconteceu (controle da bancada)',injetou);
  const depois=dosLog.filter(o=>o>QUEBRA_DESENHO+30&&o<ESCONDE[0][0]);
  t('Delivery OS: as consultas continuam depois de uma falha de desenho',depois.length>=3,{consultas:depois});
  if(process.env.KAI_DUMP)fs.writeFileSync(process.env.KAI_DUMP,JSON.stringify({amostras,erros:telas.map(x=>({nome:x.nome,erros:x.est.erros,gets:x.est.gets,log:x.est.log}))}));
  const sess=amostras.dos.filter(m=>m.s>=606&&m.s<660);
  t('Delivery OS: sessão sem renovação não é dita como leitor fora',sess.length>0&&sess.every(m=>!/leitor|leitores/i.test(m.resposta+' '+m.status)),sess.slice(0,2));
 }finally{await browser.close()}
 console.log(ok+'/'+n+' verificações');process.exit(ok===n?0:1);
})().catch(e=>{console.error(e);process.exit(2)});
