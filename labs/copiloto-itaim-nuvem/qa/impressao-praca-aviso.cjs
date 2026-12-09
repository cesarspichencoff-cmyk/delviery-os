'use strict';
// Impressão por praça (homologação 08/12, item 8): o ícone de imprimir de cada praça, tocado como a equipe faz.
// - Leitura fresca: uma impressão por toque, e na MÍDIA DE IMPRESSÃO só o bilhete aparece, com texto (PDF real do Chromium).
// - Leitura parada há mais de 46 s: não imprime e DIZ por quê (antes o atalho sumia em silêncio).
// Não prova a fila do Windows nem a Epson do caixa: isso é conferência no próprio caixa.
// node qa/impressao-praca-aviso.cjs <assets> <corpo-api-real.json>   (sem a leitura real: PULADO em voz alta)
const fs=require('fs'),path=require('path');
const ativos=path.resolve(process.argv[2]??path.join(__dirname,'..','assets')),corpoArq=process.argv[3];
if(!corpoArq||!fs.existsSync(corpoArq)){console.log('PULADO leitura real ausente — nada foi provado');process.exit(0)}
const {chromium}=require(process.env.PLAYWRIGHT_DIR??'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const corpo=JSON.parse(fs.readFileSync(corpoArq,'utf8')),O='http://127.0.0.1:8307';
const desloca=(x,d)=>Array.isArray(x)?x.map(y=>desloca(y,d)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,/(_at|At|_em|_before)$/.test(k)&&Number.isSafeInteger(v)&&v>1.6e12?v+d:desloca(v,d)])):x;
const TIPO=p=>p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'application/octet-stream';
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
(async()=>{const b=await chromium.launch();try{
 let parar=false;const ctx=await b.newContext({viewport:{width:1280,height:900},hasTouch:true}),page=await ctx.newPage(),erros=[];
 page.on('pageerror',e=>erros.push(e.message.split('\n')[0]));
 await page.addInitScript(()=>{window.__n=0;window.print=()=>{window.__n++}});
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url()),p=u.pathname;if(r.request().method()!=='GET'||u.origin!==O)return r.abort();
  if(p==='/api/operacao-real'){if(parar)return r.fulfill({status:503,json:{error:'SOURCE_UNAVAILABLE'}});const T=await page.evaluate(()=>Date.now()).catch(()=>Date.now());return r.fulfill({json:desloca(corpo,T-3000-corpo.observed_at)})}
  if(p.startsWith('/api/'))return r.fulfill({status:404,json:{}});
  const f=path.join(ativos,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
  return r.fulfill({path:f,contentType:p==='/operacao-real'?'text/html':TIPO(p)})});
 await page.goto(O+'/operacao-real#/copiloto?unidade=ITAIM&menu=agora');await page.waitForTimeout(5000);
 const ids=await page.$$eval('a.fluxo__imprimir',a=>a.map(x=>x.dataset.imprimirPraca));
 t('Agora mostra um ícone de imprimir por praça ('+ids.length+')',ids.length>=4);
 const id=ids[0];await page.locator('a.fluxo__imprimir[data-imprimir-praca="'+id+'"]').tap();await page.waitForTimeout(2000);
 t('leitura fresca: um toque, uma impressão',await page.evaluate(()=>window.__n)===1);
 await page.emulateMedia({media:'print'});
 const pr=await page.evaluate(()=>{const p=document.getElementById('selective-print-paper');return {papel:!!p,altura:p?p.getBoundingClientRect().height:0,
  texto:p?p.innerText:'',outros:[...document.body.children].filter(e=>e!==p&&getComputedStyle(e).display!=='none').length}});
 t('mídia de impressão: só o bilhete visível',pr.papel&&pr.outros===0);
 t('mídia de impressão: bilhete com conteúdo (cabeçalho, praça e comanda)',pr.altura>100&&/TATÁ · ITAIM/.test(pr.texto)&&/Comanda \d+/.test(pr.texto));
 t('bilhete sem nome de cliente',!/cliente/i.test(pr.texto)||/sem nome de cliente/i.test(pr.texto));
 const pdf=await page.pdf({preferCSSPageSize:true});t('PDF real gerado ('+pdf.length+' bytes)',pdf.length>3000);
 await page.emulateMedia({media:'screen'});
 parar=false;await page.goto(O+'/operacao-real#/copiloto?unidade=ITAIM&menu=agora');await page.waitForTimeout(4000);parar=true;await page.waitForTimeout(50000);
 const n0=await page.evaluate(()=>window.__n);await page.locator('a.fluxo__imprimir[data-imprimir-praca="'+id+'"]').tap();await page.waitForTimeout(2500);
 t('leitura parada > 46 s: não imprime',(await page.evaluate(()=>window.__n))===n0);
 const aviso=await page.evaluate(()=>document.querySelector('[data-aviso-impressao]')?.textContent??'');
 t('leitura parada: diz por que não imprimiu',/Não imprimi: a leitura tem mais de 46 s/.test(aviso));
 t('sem erro de página',erros.length===0);
}finally{await b.close()}console.log(pass+'/'+(pass+fail));process.exit(fail?1:0)})();
