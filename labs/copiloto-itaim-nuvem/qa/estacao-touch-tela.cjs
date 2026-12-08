'use strict';
// Estações e Telas (08/12): a estação touch num monitor 4:3 de 1024 × 768, com toque, na fixture SINTÉTICA de qa-tata.cjs.
// Mede, com o modo estação touch DESLIGADO e LIGADO, nos menus do Touch Salão e do Touch Delivery: alvos < 48 px, menu
// < 56 px, rolagem horizontal, texto < 14 px e erros da página. Liga pelo link da estação (…&estacao=touch-delivery),
// confere que a escolha sobrevive ao recarregar sem o fim do link (o login descarta o hash) e que Conta → Desligar desliga.
// Na Gestão: sete equipamentos em dois grupos, Copiar link escreve na área de transferência e diz "Link copiado".
// Texto < 14 px exclui o que o piso de 06/12 deixou fora por desenho: selo da marca e rótulos do diagrama de fluxo.
// Nenhuma escrita sai (POST abortado); /api/gerencia/tvs responde com códigos sintéticos.
//   node qa/estacao-touch-tela.cjs <assets> [saida.json] [pasta-capturas]
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const fs=require('fs'),path=require('path');
const root=path.resolve(process.argv[2]||'assets'),out=process.argv[3],shots=process.argv[4];
const src=fs.readFileSync(path.join(__dirname,'qa-tata.cjs'),'utf8'),ini=src.indexOf('const T0='),fim=src.indexOf('(async()=>');
const {T0,fixture}=new Function('require','path','fs',src.slice(ini,fim).replace("let mode='ok',writes=0;const errors=[];",'')+';return {T0,fixture}')(require,path,fs);
const O='http://127.0.0.1:8307',BASE=O+'/operacao-real#/copiloto?unidade=ITAIM&menu=';
const MENUS=['delivery','salao','agora','operacao','imprimir','sacolas','pracas','atendimento','gestao'];
const TVS=['sushi-1','sushi-2','sushi-3','cozinha-1','motoboys'].map((tela,i)=>({tela,titulo:tela,url:O+'/tv#t='+'ABCDEFGHJKLMNPQR'.slice(i)+'S'.repeat(i)}));
let ok=0,n=0;const t=(nome,c,extra)=>{n++;if(c)ok++;else console.log('FALHA '+nome+(extra?' · '+JSON.stringify(extra).slice(0,600):''))};
const medir=()=>{
 const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&!e.closest('[hidden],[aria-hidden=true]')};
 const nomeDe=e=>(e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ')[0]:'')+' "'+(e.getAttribute('aria-label')||e.textContent||'').trim().replace(/\s+/g,' ').slice(0,28)+'"');
 const alvos=[...document.querySelectorAll('a[href],button,[role=button],input:not([type=hidden]),select,textarea,summary')].filter(vis);
 const peq=[];for(const e of alvos){const lab=e.tagName==='INPUT'&&e.closest('label'),r=(lab||e).getBoundingClientRect();
  const inline=e.tagName==='A'&&getComputedStyle(e).display==='inline'&&/\S/.test((e.parentElement?.textContent||'').replace(e.textContent,''));
  if((r.width<48||r.height<48)&&!inline&&!e.closest('svg'))peq.push({alvo:nomeDe(e),w:Math.round(r.width),h:Math.round(r.height)})}
 const nav=[...document.querySelectorAll('.real-nav a')].filter(vis).map(a=>Math.round(a.getBoundingClientRect().height));
 let pequenos=0;const tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let x;const origens={};
 while((x=tw.nextNode())){if(!x.textContent.trim())continue;const el=x.parentElement;if(!el||!vis(el)||el.closest('.real-header small,[class^="fluxo__"],[class*=" fluxo__"]'))continue;const f=parseFloat(getComputedStyle(el).fontSize);if(f<14){pequenos++;const anc=el.parentElement?.closest('[class],[id]'),k=(anc?(anc.id?'#'+anc.id:'.'+anc.classList[0])+' ':'')+el.tagName.toLowerCase()+(el.classList[0]?'.'+el.classList[0]:'')+' '+f;origens[k]=(origens[k]||0)+1}}
 const navEl=document.querySelector('.real-nav'),navPos=navEl?getComputedStyle(navEl).position:null;
 return {modo:document.body.classList.contains('estacao-touch'),estacao:document.body.dataset.estacao||null,alvos:alvos.length,abaixo_48:peq.length,exemplos:peq.slice(0,12),nav_min:nav.length?Math.min(...nav):null,nav_pos:navPos,
  rolagem_horizontal:document.documentElement.scrollWidth>innerWidth+1?document.documentElement.scrollWidth-innerWidth:0,texto_menor_14:pequenos,origens_pequenas:origens,
  fonte_base:parseFloat(getComputedStyle(document.body).fontSize),status:document.getElementById('estacao-touch-status')?.hidden===false?document.getElementById('estacao-touch-status').textContent:null};
};
(async()=>{const browser=await chromium.launch();const rel={gerado_em:new Date().toISOString(),fixture:'sintetica qa-tata',tela:'1024x768 toque',desligado:{},ligado:{}};let writes=0;const erros=[];
 try{
  const ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,deviceScaleFactor:1,permissions:['clipboard-read','clipboard-write']}),page=await ctx.newPage();
  await page.clock.install({time:new Date(T0)});page.on('pageerror',e=>erros.push(e.message.split('\n')[0]));
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;
   if(route.request().method()!=='GET'){writes++;return route.abort()}
   if(u.origin!==O)return route.abort();
   if(p==='/api/operacao-real')return route.fulfill({json:fixture(await page.evaluate(()=>Date.now()))});
   if(p==='/api/gerencia/tvs')return route.fulfill({json:{telas:TVS}});
   if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
   const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
   if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':p.endsWith('.webmanifest')?'application/manifest+json':'application/octet-stream'})});
  const ir=async(m,extra='')=>{await page.goto(BASE+m+extra);await page.waitForTimeout(900)};
  // 1. Desligado: a tela de sempre (referência).
  for(const m of MENUS){await ir(m);rel.desligado[m]=await page.evaluate(medir);if(shots&&['delivery','salao','gestao'].includes(m))await page.screenshot({path:path.join(shots,'1024x768-normal-'+m+'.png')})}
  t('desligado por padrão em todos os menus',Object.values(rel.desligado).every(x=>!x.modo&&x.status===null));
  // 2. O link da estação liga o modo; recarregar sem o fim do link (como depois do login) mantém.
  await ir('delivery','&estacao=touch-delivery');const l1=await page.evaluate(medir);
  t('link do Touch Delivery liga o modo e avisa "Estação touch ligada"',l1.modo&&l1.estacao==='touch-delivery'&&l1.status==='Estação touch ligada',l1);
  await page.goto(O+'/operacao-real#/copiloto?unidade=ITAIM&menu=delivery');await page.reload();await page.waitForTimeout(900);
  t('sobrevive ao recarregar sem o fim do link (o login descarta o hash)',(await page.evaluate(medir)).modo);
  for(const m of MENUS){await ir(m);rel.ligado[m]=await page.evaluate(medir);if(shots&&['delivery','salao','agora','operacao','imprimir','gestao'].includes(m))await page.screenshot({path:path.join(shots,'1024x768-touch-'+m+'.png')})}
  for(const [m,x] of Object.entries(rel.ligado)){
   t(m+': modo ligado',x.modo);
   t(m+': nenhum alvo de toque abaixo de 48 px',x.abaixo_48===0,x.exemplos);
   t(m+': menu do topo com ≥ 56 px e fixo no alto',x.nav_min>=56&&x.nav_pos==='sticky',{nav_min:x.nav_min,pos:x.nav_pos});
   t(m+': sem rolagem horizontal em 1024',x.rolagem_horizontal===0,x.rolagem_horizontal);
   t(m+': nenhum texto menor que 14 px',x.texto_menor_14===0,x.origens_pequenas);
   t(m+': não piora alvos pequenos em relação à tela normal',x.abaixo_48<=rel.desligado[m].abaixo_48);
  }
  // 3. Conta → Desligar modo estação touch, e Ligar de novo.
  await ir('salao');await page.locator('.real-session-menu summary').first().click();await page.waitForTimeout(200);
  const bt=page.locator('#estacao-touch-alternar');const hb=await bt.boundingBox();
  t('Conta: botão do modo touch visível com ≥ 48 px',hb&&hb.height>=48,hb);
  if(shots)await page.screenshot({path:path.join(shots,'1024x768-touch-conta.png')});
  await bt.click();await page.waitForTimeout(200);t('Conta → Desligar: volta ao normal',!(await page.evaluate(medir)).modo);
  await bt.click();await page.waitForTimeout(200);const l2=await page.evaluate(medir);t('Conta → Ligar no menu Salão: Touch Salão',l2.modo&&l2.estacao==='touch-salao',l2);
  // 4. Gestão: Estações e Telas, Copiar link e Mostrar.
  await ir('gestao');
  const g=await page.evaluate(()=>{const c=document.querySelector('[data-gerencia-tvs]');return c?{h2:c.querySelector('h2')?.textContent,grupos:[...c.querySelectorAll('[data-grupo]')].map(x=>x.dataset.grupo),nomes:[...c.querySelectorAll('h4')].map(x=>x.textContent),qr:c.querySelectorAll('svg.gerencia-tv__qr').length,tv:/tv#t=/.test(c.innerHTML)}:null});
  t('Gestão: "Estações e Telas" com dois grupos e sete equipamentos',g&&g.h2==='Estações e Telas'&&g.grupos.join()==='interativas,paineis'&&g.nomes.join('|')==='Touch Salão|Touch Delivery|Sushi 1|Sushi 2|Sushi 3|Cozinha|Motoboys',g);
  t('Gestão fechada: QR só dos dois touch, nenhum link de TV',g&&g.qr===2&&!g.tv,g);
  await page.locator('[data-estacao="touch-delivery"] [data-copiar]').click();await page.waitForTimeout(300);
  const clip=await page.evaluate(()=>navigator.clipboard.readText()),msg=await page.locator('[data-estacao="touch-delivery"] .estacao-tela__copiado').textContent();
  t('Copiar link do Touch Delivery: área de transferência = link da estação, "Link copiado"',clip===O+'/operacao-real#/copiloto?unidade=ITAIM&menu=delivery&estacao=touch-delivery'&&msg==='Link copiado',{clip,msg});
  if(shots)await page.locator('[data-gerencia-tvs]').screenshot({path:path.join(shots,'1024x768-gestao-estacoes-fechado.png')});
  await page.locator('[data-gerencia-tvs-abrir]').click();await page.waitForTimeout(400);
  const ab=await page.evaluate(()=>{const c=document.querySelector('[data-gerencia-tvs]');return {qr:c.querySelectorAll('svg.gerencia-tv__qr').length,copiar:c.querySelectorAll('[data-copiar]').length,links:[...c.querySelectorAll('.gerencia-tv__link a')].map(a=>a.href)}});
  t('Mostrar: sete QR, sete Copiar, cinco links de TV na ordem',ab.qr===7&&ab.copiar===7&&JSON.stringify(ab.links.slice(2))===JSON.stringify(TVS.map(x=>x.url)),ab);
  rel.gestao_aberta=await page.evaluate(medir);t('Gestão aberta em modo touch: sem rolagem horizontal e sem alvo < 48',rel.gestao_aberta.rolagem_horizontal===0&&rel.gestao_aberta.abaixo_48===0,rel.gestao_aberta.exemplos);
  if(shots)await page.locator('[data-gerencia-tvs]').screenshot({path:path.join(shots,'1024x768-gestao-estacoes-aberto.png')});
  // 5. Manifesto para o atalho na tela inicial.
  const man=await page.evaluate(()=>document.querySelector('link[rel=manifest]')?.getAttribute('href'));t('página aponta o manifesto (atalho na tela inicial)',!!man);
  await ctx.close();
 }finally{await browser.close()}
 rel.erros=[...new Set(erros)].slice(0,10);rel.escritas_bloqueadas=writes;
 t('nenhum erro de página',rel.erros.length===0,rel.erros);
 if(out)fs.writeFileSync(out,JSON.stringify(rel,null,1));
 console.log((ok===n?'APROVADO ':'REPROVADO ')+ok+'/'+n);process.exitCode=ok===n?0:1;
})().catch(e=>{console.error(e);process.exitCode=2});
