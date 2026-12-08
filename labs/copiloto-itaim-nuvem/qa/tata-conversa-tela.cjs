'use strict';
// Perguntar à Tatá e ciclo de vida dos avisos, na tela (08/12), com a fixture SINTÉTICA de qa-tata.cjs.
// Em 1024 × 768 com toque (monitor 4:3), 375 × 812 com toque (celular) e 1440 × 900: botão no topo com ≥ 48 px, janela
// dentro da tela, alvos ≥ 48 px, texto ≥ 14 px, sem rolagem horizontal, cada pergunta responde, previsão do motor preditivo
// com borda tracejada (nunca como fato), resposta igual não é reescrita (sem piscar), Esc fecha e devolve o foco, setor pelo
// menu. Ciclo: quando o iFood diz READY_TO_PICKUP para o 1234 (que a lista do Gestor ainda mostra em preparo), o balão
// deixa de falar dele na leitura seguinte e não volta na outra. Nenhuma escrita sai (POST abortado).
//   node qa/tata-conversa-tela.cjs <assets> [pasta-capturas]
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const fs=require('fs'),path=require('path');
const root=path.resolve(process.argv[2]||'assets'),shots=process.argv[3];
const src=fs.readFileSync(path.join(__dirname,'qa-tata.cjs'),'utf8'),ini=src.indexOf('const T0='),fim=src.indexOf('(async()=>');
const {T0,fixture}=new Function('require','path','fs',src.slice(ini,fim).replace("let mode='ok',writes=0;const errors=[];",'')+';return {T0,fixture}')(require,path,fs);
const O='http://127.0.0.1:8307',BASE=O+'/operacao-real#/copiloto?unidade=ITAIM&menu=';
let ok=0,n=0;const t=(nome,c,extra)=>{n++;if(c)ok++;else console.log('FALHA '+nome+(extra!==undefined?' · '+JSON.stringify(extra).slice(0,700):''))};
const dia=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(T0);
const previsao={today:dia,requested:dia,requestedIssued:null,versions:[],history:[],guide:null,forecast:{schema:'tata.forecast.app.v1',unit:'ITAIM',target:dia,authority:false,issued:T0-3600_000,model:'R85',
 rows:[{channel:'delivery',family:'Hot rolls',qty:40,sku:'1',name:'x',base:1},{channel:'delivery',family:'Temaki',qty:25,sku:'2',name:'y',base:1}],channels:{delivery:{total:65,count:2,cutoff:null},salon:{total:99,count:1,cutoff:null}}}};
const medirDialogo=()=>{const d=document.getElementById('tata-conversa');if(!d)return null;const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'};
 const peq=[...d.querySelectorAll('button,input,a[href]')].filter(vis).map(e=>{const r=e.getBoundingClientRect();return {e:(e.dataset.q||e.dataset.c||e.tagName),w:Math.round(r.width),h:Math.round(r.height)}}).filter(x=>x.w<48||x.h<48);
 let menores=[];const tw=document.createTreeWalker(d,NodeFilter.SHOW_TEXT);let x;while((x=tw.nextNode())){if(!x.textContent.trim())continue;const el=x.parentElement;if(!vis(el))continue;const f=parseFloat(getComputedStyle(el).fontSize);if(f<14)menores.push(el.tagName+' '+f)}
 const r=d.getBoundingClientRect();
 return {aberta:d.open,dentro:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,rolagemInterna:d.scrollWidth>d.clientWidth+1,peq,menores,
  titulo:d.querySelector('[data-c=resposta] h3')?.textContent??null,tipos:[...d.querySelectorAll('[data-c=resposta] li')].map(li=>li.dataset.tipo),
  contexto:d.querySelector('[data-c=contexto]')?.textContent??'',pressionada:d.querySelector('[data-q][aria-pressed=true]')?.dataset.q??null,foco:document.activeElement?.dataset?.q??document.activeElement?.id??null,
  tracejada:[...d.querySelectorAll('li[data-tipo=previsao]')].every(li=>getComputedStyle(li).borderTopStyle==='dashed'),nPrev:d.querySelectorAll('li[data-tipo=previsao]').length,
  texto:d.querySelector('[data-c=resposta]')?.textContent??''}};
(async()=>{const browser=await chromium.launch();let writes=0;const erros=[];
 try{
  for(const [w,h,toque] of [[1024,768,true],[375,812,true],[1440,900,false]]){
   const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:toque,deviceScaleFactor:1}),page=await ctx.newPage(),nome=w+'x'+h;
   await page.clock.install({time:new Date(T0)});page.on('pageerror',e=>erros.push(nome+': '+e.message.split('\n')[0]));
   let pronto1234=false,previsoes=0,servidas=[];
   await ctx.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;
    if(route.request().method()!=='GET'){writes++;return route.abort()}
    if(u.origin!==O)return route.abort();
    if(p==='/api/operacao-real'){const agora=await page.evaluate(()=>Date.now()),v=fixture(agora);
     if(pronto1234==='ifood')v.delivery={status:'OBSERVED_PARTIAL',actions:false,orders:[{codigo_curto:'1234',prazo:{claim:'READY_TO_PICKUP',ready:agora-5000,latest:agora-5000,inicio:T0-38*60_000,kind:'PROVIDER_RECORDED_TIMING',deadline:null,physical:null},gestor:{classe:null,em:null,estado:'UNKNOWN',evento:null},observado_em:agora-2000,turno:'JANTAR',retido:false,itens:[]}]};
     servidas.push(pronto1234);return route.fulfill({json:v})}
    if(p==='/api/previsao-diaria'){previsoes++;return route.fulfill({json:previsao})}
    if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
    const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
    if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'application/octet-stream'})});
   const novaLeitura=async marca=>{pronto1234=marca;const antes=servidas.length;for(let i=0;i<60;i++){await page.clock.runFor(1000);await page.waitForTimeout(60);if(servidas.slice(antes).includes(marca))break}
    await page.waitForTimeout(500);return {servida:servidas.slice(antes).includes(marca),leitura:await page.evaluate(()=>document.body.dataset.leitura)}};
   await page.goto(BASE+'delivery');await page.waitForTimeout(1200);
   const b=await page.evaluate(()=>{const e=document.getElementById('tata-perguntar');if(!e)return null;const r=e.getBoundingClientRect();return {w:r.width,h:r.height,dentro:r.right<=innerWidth+1&&r.left>=0,rolagem:document.documentElement.scrollWidth>innerWidth+1,rotulo:e.getAttribute('aria-label')}});
   t(nome+': botão Perguntar no topo, ≥ 48 px, dentro da tela', b&&b.w>=48&&b.h>=48&&b.dentro&&b.rotulo==='Perguntar à Tatá',b);
   t(nome+': sem rolagem horizontal com o botão', b&&!b.rolagem,b);
   const balao0=await page.evaluate(()=>{const e=document.getElementById('tata-assistente');if(!e||e.hidden)return null;const s=getComputedStyle(e);return {texto:e.textContent,bg:s.backgroundColor,pos:s.position}});
   t(nome+': balão aprovado continua igual (creme/crítico, fixo) e avisa o 1234', balao0&&['rgb(234, 229, 217)','rgb(244, 214, 204)'].includes(balao0.bg)&&balao0.pos==='fixed'&&/1234/.test(balao0.texto),balao0);
   await page.click('#tata-perguntar');await page.waitForTimeout(300);
   let d=await page.evaluate(medirDialogo);
   t(nome+': abre com "O que merece minha atenção agora?"', d?.aberta&&d.titulo==='O que merece minha atenção agora?'&&d.pressionada==='atencao'&&d.tipos.length>0,d);
   t(nome+': janela dentro da tela, sem rolagem lateral', d.dentro&&!d.rolagemInterna,d);
   t(nome+': alvos ≥ 48 px e texto ≥ 14 px na janela', !d.peq.length&&!d.menores.length,{peq:d.peq,menores:d.menores.slice(0,6)});
   t(nome+': setor pelo menu (Delivery) e foco na pergunta', /Setor: Delivery/.test(d.contexto)&&d.foco==='atencao',d);
   if(shots&&w!==1440)await page.screenshot({path:path.join(shots,'tata-conversa-'+nome+'-atencao.png')});
   await page.waitForTimeout(400);
   await page.click('[data-q=antecipar]');await page.waitForTimeout(300);d=await page.evaluate(medirDialogo);
   t(nome+': previsão do dia lida do motor e marcada como previsão (tracejada)', previsoes>=1&&d.titulo.startsWith('O que antecipar')&&d.nPrev>=1&&d.tracejada&&/Previsão do dia \(modelo R85/.test(d.texto),{previsoes,d});
   if(shots&&w!==1440)await page.screenshot({path:path.join(shots,'tata-conversa-'+nome+'-antecipar.png')});
   for(const q of ['atraso','praca','priorizar','comparar','motoboys','montagem']){await page.click('[data-q='+q+']');await page.waitForTimeout(120);d=await page.evaluate(medirDialogo);
    t(nome+': pergunta '+q+' responde com itens tipados', d.pressionada===q&&d.tipos.length>0&&d.tipos.every(x=>['fato','estimativa','previsao','acao','limite'].includes(x)),d)}
   await page.fill('#tata-conversa-texto','Vamos precisar de mais motoboys?');await page.press('#tata-conversa-texto','Enter');await page.waitForTimeout(150);d=await page.evaluate(medirDialogo);
   t(nome+': pergunta escrita cai em motoboys', d.titulo==='Vamos precisar de mais motoboys?'&&/retorno/.test(d.texto),d);
   // Sem piscar: nova leitura com a mesma resposta não reescreve a área de resposta.
   await page.evaluate(()=>{window.__mut=0;window.__html=document.querySelector('#tata-conversa [data-c=resposta]').innerHTML;new MutationObserver(m=>window.__mut+=m.length).observe(document.querySelector('#tata-conversa [data-c=resposta]'),{childList:true,subtree:true,characterData:true})});
   await page.clock.runFor(16_000);await page.waitForTimeout(500);
   const sp=await page.evaluate(()=>({mut:window.__mut,igual:document.querySelector('#tata-conversa [data-c=resposta]').innerHTML===window.__html,aberta:document.getElementById('tata-conversa').open}));
   t(nome+': leitura nova com a mesma resposta não reescreve (sem piscar)', sp.aberta&&(sp.igual?sp.mut===0:sp.mut>0),sp);
   await page.keyboard.press('Escape');await page.waitForTimeout(150);
   const fe=await page.evaluate(()=>({aberta:document.getElementById('tata-conversa').open,foco:document.activeElement?.id}));
   t(nome+': Esc fecha e devolve o foco ao botão', !fe.aberta&&fe.foco==='tata-perguntar',fe);
   // Ciclo de vida na tela: o iFood diz pronto; a lista do Gestor e a TV de motoboys ainda mostram preparo.
   const l1=await novaLeitura('ifood');t(nome+': controle: leitura com o Pronto do iFood servida e atual',l1.servida&&l1.leitura==='atual',l1);
   const b1=await page.evaluate(()=>{const e=document.getElementById('tata-assistente');return e&&!e.hidden?e.textContent:''});
   t(nome+': depois do Pronto, o balão não fala mais do 1234 na leitura seguinte', !/1234/.test(b1),b1);
   const l2=await novaLeitura(false);t(nome+': controle: leitura sem o iFood servida e atual',l2.servida&&l2.leitura==='atual',l2);
   const b2=await page.evaluate(()=>{const e=document.getElementById('tata-assistente');return e&&!e.hidden?e.textContent:''});
   t(nome+': leitura seguinte sem o iFood não ressuscita o aviso do 1234', !/1234/.test(b2),b2);
   await page.click('#tata-perguntar');await page.waitForTimeout(200);d=await page.evaluate(medirDialogo);
   t(nome+': na conversa, o 1234 também saiu de atenção', !/1234/.test(d.texto),d.texto);
   await page.keyboard.press('Escape');
   if(w===1024){await page.goto(BASE+'agora');await page.waitForTimeout(900);await page.click('#tata-perguntar');await page.waitForTimeout(200);d=await page.evaluate(medirDialogo);
    t(nome+': no Agora, setor Produção', /Setor: Produção/.test(d.contexto),d.contexto);await page.keyboard.press('Escape');
    await page.goto(BASE+'delivery&estacao=touch-delivery');await page.waitForTimeout(900);
    const tb=await page.evaluate(()=>{const r=document.getElementById('tata-perguntar').getBoundingClientRect();return {h:r.height,touch:document.body.classList.contains('estacao-touch')}});
    t(nome+': modo estação touch: botão com ≥ 56 px', tb.touch&&tb.h>=56,tb);
    if(shots)await page.screenshot({path:path.join(shots,'tata-conversa-1024x768-touch-topo.png')})}
   await ctx.close()}
  t('nenhuma escrita saiu', writes===0,writes);
  t('nenhum erro de página', !erros.length,erros);
 }finally{await browser.close()}
 console.log((ok===n?'APROVADO ':'REPROVADO ')+ok+'/'+n);process.exitCode=ok===n?0:1})();
