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
// Desloca os carimbos para "agora" e, junto, a data civil da leitura (production_tv.day): o contrato confere que o dia
// bate com source_at, e uma leitura de outro dia deslocada só no relógio seria recusada por motivo do teste, não da tela.
const diaSP=ms=>new Date(ms).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
const deslocaRel=(x,d)=>Array.isArray(x)?x.map(y=>deslocaRel(y,d)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,/(_at|At|_em|_before)$/.test(k)&&Number.isSafeInteger(v)&&v>1.6e12?v+d:deslocaRel(v,d)])):x;
const desloca=(c,d)=>{const r=deslocaRel(c,d);if(r.production_tv&&typeof r.production_tv.day==='string'&&Number.isSafeInteger(r.production_tv.source_at))r.production_tv={...r.production_tv,day:diaSP(r.production_tv.source_at)};return r};
const TIPO=p=>p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'application/octet-stream';
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x))}};
(async()=>{const b=await chromium.launch();try{
 let parar=false,quebrar=false;const ctx=await b.newContext({viewport:{width:1280,height:900},hasTouch:true}),page=await ctx.newPage(),erros=[];
 page.on('pageerror',e=>erros.push(e.message.split('\n')[0]));
 await page.addInitScript(()=>{window.__n=0;window.print=()=>{window.__n++}});
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url()),p=u.pathname;if(r.request().method()!=='GET'||u.origin!==O)return r.abort();
  if(p==='/api/operacao-real'){if(parar)return r.fulfill({status:503,json:{error:'SOURCE_UNAVAILABLE'}});const T=await page.evaluate(()=>Date.now()).catch(()=>Date.now());const j=desloca(corpo,T-3000-corpo.observed_at);
   // Produção não confirmada: dia civil que não bate com a leitura (o contrato recusa, como recusaria um Gestor divergente).
   if(quebrar)j.production_tv={...j.production_tv,day:'2000-01-01'};return r.fulfill({json:j})}
  if(p.startsWith('/api/'))return r.fulfill({status:404,json:{}});
  const f=path.join(ativos,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
  return r.fulfill({path:f,contentType:p==='/operacao-real'?'text/html':TIPO(p)})});
 await page.goto(O+'/operacao-real#/copiloto?unidade=ITAIM&menu=agora');await page.waitForTimeout(5000);
 const ids=await page.$$eval('a.fluxo__imprimir',a=>a.map(x=>x.dataset.imprimirPraca));
 t('Agora mostra um ícone de imprimir por praça ('+ids.length+')',ids.length>=4);
 // Toca praça por praça até uma imprimir. Praça sem item não imprime, mas tem de DIZER por quê (nunca silêncio).
 let id=null;const caladas=[],semItem=[];
 for(const x of ids){await page.goto(O+'/operacao-real#/copiloto?unidade=ITAIM&menu=agora');await page.waitForTimeout(2500);const n0=await page.evaluate(()=>window.__n);
  await page.locator('a.fluxo__imprimir[data-imprimir-praca="'+x+'"]').tap();await page.waitForTimeout(2000);
  if((await page.evaluate(()=>window.__n))===n0+1){id=x;break}
  const av=await page.evaluate(()=>document.querySelector('[data-aviso-impressao]')?.textContent??'');(/não está confirmada/.test(av)?semItem:caladas).push(x)}
 t('leitura fresca e produção confirmada: a primeira praça tocada imprime com um toque ('+(id??'nenhuma')+')',id!==null&&semItem.length===0,{semItem});
 t('leitura fresca: nenhuma praça fica em silêncio',caladas.length===0,caladas);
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
 // Leitura fresca, mas a produção das praças não está confirmada: não imprime e não diz "sem itens" (seria falso).
 // Leitura fresca, produção não confirmada: o ícone continua na tela; o toque não imprime e diz o motivo verdadeiro.
 parar=false;await page.goto(O+'/operacao-real#/copiloto?unidade=ITAIM&menu=agora');quebrar=true;await page.reload();await page.waitForTimeout(4000); // reload: goto com # não recarrega
 const n1=await page.evaluate(()=>window.__n);await page.locator('a.fluxo__imprimir[data-imprimir-praca="'+id+'"]').tap();await page.waitForTimeout(2500);
 const aviso2=await page.evaluate(()=>document.querySelector('[data-aviso-impressao]')?.textContent??'');
 t('produção não confirmada: não imprime e diz isso (nunca "sem itens")',(await page.evaluate(()=>window.__n))===n1&&/produção das praças não está confirmada/.test(aviso2)&&!/nenhum item/i.test(aviso2),aviso2);
 quebrar=false;
 t('sem erro de página',erros.length===0);
}finally{await b.close()}console.log(pass+'/'+(pass+fail));process.exit(fail?1:0)})();
