'use strict';
// Fluidez do toque (11/12, pedido do César): no monitor touch 4:3 (1024 × 768), na fixture SINTÉTICA de qa-tata.cjs,
// com o modo estação touch do Delivery ligado. Mede o que ele sentiu no turno:
//  1. Sinais do turno: tocar numa bolinha não tira as outras do lugar (nenhuma pula de linha) e o detalhe abre embaixo
//     da fileira; tocar em outra troca o detalhe; tocar de novo fecha.
//  2. Tatá: tocar numa pergunta rápida não embaralha os botões; o tocado fica marcado no mesmo lugar.
//  3. Tatá com teclado na tela: quando a área visível encolhe, o campo de pergunta continua visível e o painel não passa
//     da tela.
// Nenhuma escrita sai (POST abortado).  node qa/fluidez-touch-tela.cjs <assets> [pasta-capturas]
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const fs=require('fs'),path=require('path');
const root=path.resolve(process.argv[2]||'assets'),shots=process.argv[3];
const src=fs.readFileSync(path.join(__dirname,'qa-tata.cjs'),'utf8'),ini=src.indexOf('const T0='),fim=src.indexOf('(async()=>');
const {T0,fixture}=new Function('require','path','fs',src.slice(ini,fim).replace("let mode='ok',writes=0;const errors=[];",'')+';return {T0,fixture}')(require,path,fs);
const O='http://127.0.0.1:8307',BASE=O+'/operacao-real#/copiloto?unidade=ITAIM&menu=';
let ok=0,n=0;const t=(nome,c,extra)=>{n++;if(c)ok++;else console.log('FALHA '+nome+(extra!==undefined?' · '+JSON.stringify(extra).slice(0,500):''))};
const foto=async(page,nome,opt={})=>{if(shots)await page.screenshot({path:path.join(shots,nome+'.png'),...opt})};
(async()=>{const browser=await chromium.launch();let writes=0;const erros=[];
 try{
  const ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,deviceScaleFactor:1}),page=await ctx.newPage();
  await page.clock.install({time:new Date(T0)});page.on('pageerror',e=>erros.push(e.message.split('\n')[0]));
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;
   if(route.request().method()!=='GET'){writes++;return route.abort()}
   if(u.origin!==O)return route.abort();
   if(p==='/api/operacao-real')return route.fulfill({json:fixture(await page.evaluate(()=>Date.now()))});
   if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
   const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
   if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'application/octet-stream'})});
  await page.goto(BASE+'agora&estacao=touch-delivery');await page.waitForTimeout(1200);
  // O aviso flutuante do turno é outro assunto (tratado à parte): fechado aqui para não cobrir as medidas.
  await page.evaluate(()=>document.querySelector('#tata-assistente [data-a=ok],#tata-assistente button:last-child')?.click());await page.waitForTimeout(150);
  // 1. Sinais do turno
  const pos=()=>page.evaluate(()=>[...document.querySelectorAll('.turno-sinal>summary')].map(s=>{const r=s.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top+scrollY),Math.round(r.width),Math.round(r.height)]}));
  const sec=page.locator('[data-turno-sinais]');await sec.scrollIntoViewIfNeeded();await page.waitForTimeout(150);
  const p0=await pos();t('sinais: oito bolinhas na fileira',p0.length===8,p0.length);
  await foto(page,'1-sinais-fechados');
  await page.locator('.turno-sinal>summary').nth(4).tap();await page.waitForTimeout(250);
  const p1=await pos(),aberto=await page.evaluate(()=>{const d=document.querySelector('.turno-sinal[open]');const vis=[...document.querySelectorAll('.turno-sinal__corpo')].filter(e=>e.getClientRects().length&&getComputedStyle(e).display!=='none');const row=document.querySelector('.turno-sinais').getBoundingClientRect();return {id:d?.dataset.sinal??null,visiveis:vis.length,abaixo:vis.length?Math.round(vis[0].getBoundingClientRect().top-row.bottom):null}});
  t('sinais: tocar abre o detalhe daquela bolinha',aberto.id==='pronto-parado'&&aberto.visiveis===1,aberto);
  t('sinais: nenhuma bolinha muda de lugar ao abrir',JSON.stringify(p0)===JSON.stringify(p1),{antes:p0,depois:p1});
  t('sinais: o detalhe aparece embaixo da fileira, não no meio dela',aberto.abaixo!==null&&aberto.abaixo>=-1,aberto);
  await foto(page,'2-sinais-um-aberto');
  await page.locator('.turno-sinal>summary').nth(1).tap();await page.waitForTimeout(250);
  const troca=await page.evaluate(()=>[...document.querySelectorAll('.turno-sinal[open]')].map(d=>d.dataset.sinal));
  t('sinais: tocar em outra troca o detalhe (um aberto por vez)',troca.join()==='so-quentes',troca);
  t('sinais: e as bolinhas continuam no lugar',JSON.stringify(await pos())===JSON.stringify(p0));
  await page.locator('.turno-sinal>summary').nth(1).tap();await page.waitForTimeout(250);
  t('sinais: tocar de novo fecha',await page.evaluate(()=>!document.querySelector('.turno-sinal[open]')));
  // 2. Tatá: perguntas rápidas não trocam de lugar
  await page.evaluate(()=>scrollTo(0,0));await page.locator('#tata-perguntar').tap();await page.waitForTimeout(500);
  const chips=()=>page.evaluate(()=>[...document.querySelectorAll('#tata-conversa [data-c=sugestoes] [data-q]')].map(b=>{const r=b.getBoundingClientRect();return {q:b.dataset.q,x:Math.round(r.left),y:Math.round(r.top),on:b.getAttribute('aria-pressed')}}));
  const c0=await chips();await foto(page,'3-tata-aberta');
  await page.locator('#tata-conversa [data-c=sugestoes] [data-q]').first().tap();await page.waitForTimeout(400);
  const c1=await chips();
  t('Tatá: as perguntas rápidas ficam no mesmo lugar depois do toque',c0.length>0&&JSON.stringify(c0.map(c=>[c.q,c.x,c.y]))===JSON.stringify(c1.map(c=>[c.q,c.x,c.y])),{antes:c0,depois:c1});
  t('Tatá: a pergunta tocada fica marcada',c1[0]?.on==='true'&&c1.slice(1).every(c=>c.on!=='true'),c1);
  await foto(page,'4-tata-depois-do-toque');
  // 3. Teclado na tela: a área visível encolhe (≈ 330 px de teclado num 1024 × 768).
  await page.locator('#tata-conversa-texto').tap();await page.setViewportSize({width:1024,height:440});await page.waitForTimeout(400);
  const k=await page.evaluate(()=>{const d=document.getElementById('tata-conversa').getBoundingClientRect(),i=document.getElementById('tata-conversa-texto').getBoundingClientRect(),h=(visualViewport?.height??innerHeight);return {painel_baixo:Math.round(d.bottom),campo_baixo:Math.round(i.bottom),campo_topo:Math.round(i.top),altura_visivel:Math.round(h)}});
  t('Tatá com teclado: o campo continua visível',k.campo_topo>=0&&k.campo_baixo<=k.altura_visivel,k);
  t('Tatá com teclado: o painel não passa da área visível',k.painel_baixo<=k.altura_visivel+1,k);
  await foto(page,'5-tata-com-teclado');
  await page.setViewportSize({width:1024,height:768});
  t('nenhuma escrita saiu',writes===0,writes);
  t('sem erro de página',erros.length===0,erros);
 }finally{await browser.close()}
 console.log((ok===n?'APROVADO ':'REPROVADO ')+ok+'/'+n);process.exitCode=ok===n?0:1})();
