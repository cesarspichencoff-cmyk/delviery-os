'use strict';
// Auditoria de toque (06/12): alvos >= 48x48, rolagem horizontal e texto < 14 px, em 13 menus x 3 telas com toque.
// Mesma fixture SINTÉTICA, rede isolada e relógio falso de qa-tata.cjs (lida do próprio arquivo, sem copiar).
// Mede a tela, não o turno. Nenhuma escrita sai (POST abortado).  node qa/qa-toque.cjs <assets> [saida.json]
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const fs=require('fs'),path=require('path');
const root=path.resolve(process.argv[2]||'assets'),out=process.argv[3],shots=process.argv[4]; // [pasta-capturas]: agora, delivery e imprimir por tela
const src=fs.readFileSync(path.join(__dirname,'qa-tata.cjs'),'utf8'),ini=src.indexOf('const T0='),fim=src.indexOf('(async()=>');
const {T0,fixture}=new Function('require','path','fs',src.slice(ini,fim).replace("let mode='ok',writes=0;const errors=[];",'')+';return {T0,fixture}')(require,path,fs);
const MENUS=['agora','salao','delivery','rua','mapa','previsao','motoboys','imprimir','sacolas','pracas','atendimento','relatorios','fontes','operacao','gestao'];
const TELAS=[['caixa-1024x768',1024,768,false],['tablet-768x1024',768,1024,true],['celular-375x812',375,812,true]];
(async()=>{const browser=await chromium.launch();const rel={gerado_em:new Date().toISOString(),fixture:'sintetica qa-tata',telas:{}};let writes=0;
 try{for(const [nome,w,h,mobile] of TELAS){
  const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:true,isMobile:mobile,deviceScaleFactor:1}),page=await ctx.newPage(),erros=[];
  await page.clock.install({time:new Date(T0)});page.on('pageerror',e=>erros.push(e.message.split('\n')[0]));
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;
   if(route.request().method()!=='GET'){writes++;return route.abort()}
   if(u.origin!=='http://127.0.0.1:8307')return route.abort();
   if(p==='/api/operacao-real')return route.fulfill({json:fixture(await page.evaluate(()=>Date.now()))});
   if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
   const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
   if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'application/octet-stream'})});
  const tela=rel.telas[nome]={menus:{}};
  for(const m of MENUS){
   await page.goto('http://127.0.0.1:8307/operacao-real#/copiloto?unidade=ITAIM&menu='+m);await page.waitForTimeout(900);
   if(shots&&['agora','delivery','imprimir','salao','sacolas'].includes(m))await page.screenshot({path:path.join(shots,nome+'-'+m+'.png'),fullPage:m==='salao'});
   tela.menus[m]=await page.evaluate(()=>{
    const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&!e.closest('[hidden],[aria-hidden=true]')};
    const nomeDe=e=>(e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(e.dataset&&Object.keys(e.dataset)[0]?'[data-'+Object.keys(e.dataset)[0].replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+']':'')+' "'+(e.getAttribute('aria-label')||e.textContent||'').trim().replace(/\s+/g,' ').replace(/\d{3,}/g,'#').slice(0,28)+'"');
    const alvos=[...document.querySelectorAll('a[href],button,[role=button],input:not([type=hidden]),select,textarea,summary,[tabindex]:not([tabindex="-1"])')].filter(vis);
    const peq=[];for(const e of alvos){const lab=e.tagName==='INPUT'&&e.closest('label'),r=(lab||e).getBoundingClientRect(); // a caixinha dentro do rótulo: o alvo é o rótulo inteiro
     const mapa=!!e.closest('svg'); // mesa na planta do salão: geometria da sala, contada à parte
     // Link dentro de frase é exceção da WCAG 2.5.5/2.5.8; contado à parte.
     const inline=e.tagName==='A'&&getComputedStyle(e).display==='inline'&&/\S/.test((e.parentElement?.textContent||'').replace(e.textContent,''));
     if(r.width<48||r.height<48)peq.push({alvo:nomeDe(e),w:Math.round(r.width),h:Math.round(r.height),inline,mapa})}
    // Planta do salão (06/12): largura desenhada, tamanho de cada mesa na tela e menor distância entre centros vizinhos.
    const svg=document.querySelector('svg.salon-floor'),mesas=svg?[...svg.querySelectorAll('a[href]')].filter(vis).map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2}}):[];
    const ord=a=>[...a].sort((x,y)=>x-y),med=a=>a.length?Math.round(ord(a)[a.length>>1]):null,lado=mesas.map(m=>Math.min(m.w,m.h));
    const dist=mesas.map((m,i)=>Math.min(...mesas.filter((_,j)=>j!==i).map(o=>Math.hypot(o.cx-m.cx,o.cy-m.cy)))).filter(Number.isFinite);
    const planta=svg?{largura:Math.round(svg.getBoundingClientRect().width),mesas:mesas.length,lado_min:Math.round(Math.min(...lado)),lado_mediano:med(lado),abaixo_48:lado.filter(x=>x<48).length,vizinho_min:Math.round(Math.min(...dist)),vizinho_mediano:med(dist)}:null;
    let pequenos=0;
    const tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n,txt=0;const fontes={},origens={};
    while((n=tw.nextNode())){if(!n.textContent.trim())continue;const el=n.parentElement;if(!el||!vis(el))continue;txt++;const f=parseFloat(getComputedStyle(el).fontSize);if(f<14){pequenos++;fontes[f]=(fontes[f]||0)+1;const k=el.tagName.toLowerCase()+(el.classList[0]?'.'+el.classList[0]:'')+(el.closest('svg')?' (svg)':'')+' '+f;origens[k]=(origens[k]||0)+1}}
    return {alvos:alvos.length,abaixo_48:peq.filter(x=>!x.inline&&!x.mapa).length,inline_abaixo_48:peq.filter(x=>x.inline).length,mapa_abaixo_48:peq.filter(x=>x.mapa).length,exemplos:peq.filter(x=>!x.inline&&!x.mapa).slice(0,40),
     planta,rolagem_horizontal:document.documentElement.scrollWidth>innerWidth+1?document.documentElement.scrollWidth-innerWidth:0,textos:txt,textos_menor_14px:pequenos,tamanhos_pequenos:fontes,origens_pequenas:Object.fromEntries(Object.entries(origens).sort((a,b)=>b[1]-a[1]).slice(0,25))};
   });
  }
  tela.erros=[...new Set(erros)].slice(0,10);await ctx.close();
 }}finally{await browser.close()}
 rel.escritas_bloqueadas=writes;
 for(const [t,v] of Object.entries(rel.telas)){const ms=Object.values(v.menus);console.log(t,'· alvos',ms.reduce((s,x)=>s+x.alvos,0),'· <48',ms.reduce((s,x)=>s+x.abaixo_48,0),'· inline',ms.reduce((s,x)=>s+x.inline_abaixo_48,0),'· mapa',ms.reduce((s,x)=>s+x.mapa_abaixo_48,0),'· rolagem-h',Object.entries(v.menus).filter(([,x])=>x.rolagem_horizontal).map(([k,x])=>k+'+'+x.rolagem_horizontal).join(',')||'nenhuma','· texto<14px',ms.reduce((s,x)=>s+x.textos_menor_14px,0)+'/'+ms.reduce((s,x)=>s+x.textos,0),'· erros',v.erros.length)}
 if(out)fs.writeFileSync(out,JSON.stringify(rel,null,1));
})().catch(e=>{console.error(e);process.exitCode=2});
