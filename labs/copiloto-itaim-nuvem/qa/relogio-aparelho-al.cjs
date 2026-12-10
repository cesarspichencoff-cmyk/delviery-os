'use strict';
// Revisão 10/12-al — relógio do aparelho. César, 09/12 (foto do touch do delivery): "pelo celular tava funcionando e pelo
// touch não tava funcionando ... Precisa funcionar em tudo." Reproduzido: com a MESMA leitura, o aparelho de relógio
// atrasado (≥ 30 s) mostrava "Delivery sem leitura" e a Central "Sem leitura"; o de relógio certo, "Lendo".
// Aqui, no Chromium, a página real do Delivery OS e a TATÁ Central, relógio do aparelho deslocado em relação ao do
// servidor; a leitura é o corpo REAL (horários deslocados para a bancada: leitura real, horário sintético). Nada é escrito.
//  · com o cabeçalho Date do servidor, todo aparelho (atrasado, adiantado ou certo) mostra a leitura como atual;
//  · controle: SEM o cabeçalho, o aparelho atrasado continua mostrando "sem leitura" (o teste enxerga o defeito).
//   node qa/relogio-aparelho-al.cjs <assets> <corpo-real.json> [servidor]
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const root=path.resolve(process.argv[2]||'assets'),corpo=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const servidor=path.resolve(process.argv[4]||path.join(__dirname,'..','servidor'));
const O='http://127.0.0.1:8309',S0=Date.parse('2026-12-08T23:30:00.000Z');// 20h30 em São Paulo, no expediente
let ok=0,n=0;const t=(nome,c,extra)=>{n++;if(c){ok++;console.log('PASS '+nome)}else console.log('FALHA '+nome+(extra!==undefined?' · '+JSON.stringify(extra).slice(0,500):''))};
const desloca=(x,d)=>Array.isArray(x)?x.map(y=>desloca(y,d)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,/(_at|At|_em|_before)$/.test(k)&&Number.isSafeInteger(v)&&v>1.6e12?v+d:desloca(v,d)])):x;
const TIPO=p=>p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':p.endsWith('.webp')?'image/webp':p.endsWith('.png')?'image/png':p.endsWith('.html')?'text/html':'application/octet-stream';

// atraso = servidor − aparelho (positivo: relógio do aparelho atrasado).
async function cenario(browser,url,atrasoS,comDate){
 const ctx=await browser.newContext({viewport:{width:1280,height:900}}),page=await ctx.newPage(),erros=[];
 await page.clock.install({time:new Date(S0-atrasoS*1000)});page.on('pageerror',e=>erros.push(e.message.split('\n')[0]));
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(req.method()!=='GET'||u.origin!==O)return route.abort();
  if(p==='/api/operacao-real'){const srv=await page.evaluate(()=>Date.now())+atrasoS*1000,cap=srv-20_000;// lida pelo caixa há 20 s
   const headers={'Cache-Control':'private, no-store'};if(comDate)headers.Date=new Date(srv).toUTCString();
   return route.fulfill({json:desloca(corpo,cap-corpo.observed_at),headers})}
  if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
  if(p==='/central')return route.fulfill({body:global.central,contentType:'text/html; charset=utf-8'});
  const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
  if(!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':TIPO(p)})});
 await page.goto(O+url);
 const amostras=[];
 for(let s=0;s<100;s++){await page.clock.runFor(1000);await page.waitForTimeout(30);
  if(process.env.DEPURAR&&s===12)console.log(url,atrasoS,comDate,JSON.stringify(await page.evaluate(async()=>{const m=await import('/surfaces/relogio-leitura.js');return {desvio:m.desvioDoAparelho(),txt:document.body.innerText.slice(0,700),apps:[...document.querySelectorAll('[data-estado-app]')].map(e=>e.dataset.estadoApp+'='+e.textContent)}})));
  if(s>=8)amostras.push(await page.evaluate(()=>{const b=document.body.innerText,k=document.querySelector('.real-header .tata-kai')?.dataset.estado??document.getElementById('central-kai')?.dataset.estado??null;
   const central=!!document.getElementById('central-kai');
   // Os textos que a foto do touch mostrava (09/12) e o que a tela mostra quando lê.
   const sem=/Delivery sem leitura|Sem leitura atual · não significa|Sem leitura atual da operação|Em preparo\n—\nsem leitura/.test(b),lendo=central?/INTELIGÊNCIA TATÁ\n(?!Sem leitura)/.test(b):/Pedidos em preparo\n\d+/.test(b);
   return {s:Math.round(performance.now()/1000),semLeitura:sem||!lendo,kai:k,trecho:central?b.slice(b.indexOf('INTELIGÊNCIA'),b.indexOf('INTELIGÊNCIA')+60):null}}))}
 await ctx.close();return {amostras,erros};
}

(async()=>{
 const {centralTata}=await import(pathToFileURL(path.join(servidor,'central-v.mjs')).href);
 const base={fetch:async()=>new Response('{}',{status:404})},ASSETS={fetch:async r=>{const p=decodeURIComponent(new URL(r.url).pathname),f=path.join(root,p);return fs.existsSync(f)?new Response(fs.readFileSync(f),{headers:{'Content-Type':TIPO(p)}}):new Response('',{status:404})}};
 global.central=await (await centralTata(base,{perfil:async()=>'dono'}).fetch(new Request(O+'/central'),{ASSETS},{})).text();
 const browser=await chromium.launch();
 try{
  const telas=[['Delivery OS','/operacao-real#/copiloto?unidade=ITAIM&menu=agora'],['Central','/central']];
  for(const [nome,url] of telas){
   for(const atraso of [0,60,600,-120]){const r=await cenario(browser,url,atraso,true),ruins=r.amostras.filter(a=>a.semLeitura||a.kai==='sem_leitura');
    t(nome+': relógio do aparelho '+(atraso>0?atraso+' s atrasado':atraso<0?(-atraso)+' s adiantado':'certo')+' → leitura atual (92 amostras, 3 ciclos de leitura)',r.amostras.length===92&&ruins.length===0&&!r.erros.length,{ruins:ruins.slice(0,3),erros:r.erros})}
   const c=await cenario(browser,url,60,false);
   t(nome+': controle sem o cabeçalho do servidor — aparelho 60 s atrasado ainda cai em "sem leitura" (o teste enxerga o defeito)',c.amostras.some(a=>a.semLeitura||a.kai==='sem_leitura'),c.amostras.slice(0,2));
  }
 }finally{await browser.close()}
 console.log((ok===n?'APROVADO ':'REPROVADO ')+ok+'/'+n);process.exitCode=ok===n?0:1;
})().catch(e=>{console.error(e);process.exitCode=1});
