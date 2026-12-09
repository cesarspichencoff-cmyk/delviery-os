'use strict';
// Q-048 (César, 09/12): impressão prática — um toque gera o bilhete pedido, pronto no diálogo do Chrome (impressora
// padrão CAIXA, sem roteamento para as praças), e nunca um documento duplicado. Página real, Chromium, corpo REAL da
// leitura com os horários deslocados para agora, e o window.print REAL do Chromium: no headless ele dispara beforeprint e
// afterprint como o Chrome do caixa, só não abre o diálogo. Não sai papel.
// Achado de 09/12 (reproduzido aqui): no bilhete rápido da praça, o beforeprint trocava o bilhete inteiro por "Leitura
// indisponível ou alterada. Gere uma nova prévia." — a conferência era da prévia, e o bilhete rápido não tem prévia.
// O teste antigo (impressao-praca-aviso.cjs) trocava o window.print por um contador e nunca via o beforeprint.
// Cada etapa usa uma aba nova: o Chromium ignora print() de script depois de vários diálogos seguidos sem confirmação.
// Não prova a fila do Windows nem a Epson: isso é conferência no caixa, com papel.
// node qa/impressao-um-toque.cjs <assets> <corpo-api-real.json>   (sem a leitura real: PULADO em voz alta)
const fs=require('fs'),path=require('path');
const ativos=path.resolve(process.argv[2]??path.join(__dirname,'..','assets')),corpoArq=process.argv[3];
if(!corpoArq||!fs.existsSync(corpoArq)){console.log('PULADO leitura real ausente — nada foi provado');process.exit(0)}
const {chromium}=require(process.env.PLAYWRIGHT_DIR??'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const corpo=JSON.parse(fs.readFileSync(corpoArq,'utf8')),O='http://127.0.0.1:8311';
const diaSP=ms=>new Date(ms).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
const deslocaRel=(x,d)=>Array.isArray(x)?x.map(y=>deslocaRel(y,d)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,/(_at|At|_em|_before)$/.test(k)&&Number.isSafeInteger(v)&&v>1.6e12?v+d:deslocaRel(v,d)])):x;
const desloca=(c,d)=>{const r=deslocaRel(c,d);if(r.production_tv&&typeof r.production_tv.day==='string'&&Number.isSafeInteger(r.production_tv.source_at))r.production_tv={...r.production_tv,day:diaSP(r.production_tv.source_at)};return r};
const TIPO=p=>p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'application/octet-stream';
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,400))}};
(async()=>{const b=await chromium.launch(),erros=[];try{
 async function aba(){const ctx=await b.newContext({viewport:{width:1280,height:900},hasTouch:true}),page=await ctx.newPage();
  page.on('pageerror',e=>erros.push(e.message.split('\n')[0]));
  // Conta pelo beforeprint e fotografa o papel no afterprint, antes de a página limpá-lo (ouvintes daqui rodam primeiro).
  // E conta as chamadas a window.print(): o Chromium engole o 2º diálogo seguido, então só o beforeprint esconderia uma
  // duplicata. Uma impressão = uma chamada E um beforeprint.
  await page.addInitScript(()=>{window.__n=0;window.__c=0;window.__papeis=[];const orig=window.print.bind(window);window.print=()=>{window.__c++;return orig()};addEventListener('beforeprint',()=>{window.__n++});
   addEventListener('afterprint',()=>{const ps=[...document.querySelectorAll('#selective-print-paper,#impressao-termica')];window.__papeis.push({qtd:ps.length,texto:ps.map(p=>p.innerText).join('\n---\n')})})});
  await ctx.route('**/*',async r=>{const u=new URL(r.request().url()),p=u.pathname;if(r.request().method()!=='GET'||u.origin!==O)return r.abort();
   if(p==='/api/operacao-real'){const T=await page.evaluate(()=>Date.now()).catch(()=>Date.now());return r.fulfill({json:desloca(corpo,T-3000-corpo.observed_at)})}
   if(p.startsWith('/api/'))return r.fulfill({status:404,json:{}});
   const f=path.join(ativos,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
   return r.fulfill({path:f,contentType:p==='/operacao-real'?'text/html':TIPO(p)})});
  const agora=async()=>{await page.goto(O+'/operacao-real#/copiloto?unidade=ITAIM&menu=agora');await page.waitForTimeout(2500)};
  const n=()=>page.evaluate(()=>window.__n),c=()=>page.evaluate(()=>window.__c),ult=()=>page.evaluate(()=>window.__papeis.at(-1)??null),aviso=()=>page.evaluate(()=>document.querySelector('[data-aviso-impressao]')?.textContent??'');
  await agora();return {ctx,page,agora,n,c,ult,aviso}}
 // 1. Um toque em cada praça (cada uma numa aba nova): uma impressão, um papel, e o papel é o DESSA praça.
 let A=await aba();const ids=await A.page.$$eval('a.fluxo__imprimir',a=>a.map(x=>({id:x.dataset.imprimirPraca,nome:(x.getAttribute('aria-label')||x.title||'').replace(/^Imprimir\s*(a lista de\s*)?/i,'')})));
 t('Agora: um ícone de imprimir por praça ('+ids.length+')',ids.length>=4,ids);
 const res=[];
 for(const x of ids){if(res.length){await A.ctx.close();A=await aba()}const n0=await A.n(),c0=await A.c();await A.page.locator('a.fluxo__imprimir[data-imprimir-praca="'+x.id+'"]').tap();await A.page.waitForTimeout(1500);
  res.push({...x,n:(await A.n())-n0,c:(await A.c())-c0,ult:await A.ult(),aviso:await A.aviso()})}
 await A.ctx.close();
 const impressas=res.filter(r=>r.n===1&&r.c===1);
 t('um toque: nenhuma praça imprime mais de uma vez (uma chamada a print, um beforeprint)',res.every(r=>r.n<=1&&r.c<=1&&r.c===r.n),res.map(r=>[r.id,r.n,r.c]));
 t('um toque: praça que não imprime diz por quê',res.every(r=>r.n===1||/Não imprimi/.test(r.aviso)),res.filter(r=>r.n!==1).map(r=>[r.id,r.aviso.slice(0,80)]));
 t('um toque: ao menos uma praça imprimiu ('+impressas.length+')',impressas.length>0);
 t('papel: um só por impressão (nunca dois documentos no mesmo trabalho)',impressas.every(r=>r.ult?.qtd===1),impressas.map(r=>r.ult?.qtd));
 t('papel: o bilhete é da praça tocada, não o aviso',impressas.every(r=>r.nome&&r.ult.texto.toLowerCase().includes(r.nome.toLowerCase())&&!/Gere uma nova prévia/.test(r.ult.texto)),impressas.map(r=>[r.nome,r.ult?.texto.split('\n').slice(0,3).join(' | ')]));
 t('papel: cabeçalho e comanda',impressas.every(r=>/TATÁ · ITAIM/.test(r.ult.texto)&&/Comanda \d+/.test(r.ult.texto)));
 t('papel: um cabeçalho só (o bilhete não sai duas vezes no mesmo documento)',impressas.every(r=>(r.ult.texto.match(/TATÁ · ITAIM/g)||[]).length===1),impressas.map(r=>(r.ult.texto.match(/TATÁ · ITAIM/g)||[]).length));
 const alvo=impressas[0]?.id;
 if(alvo){
  // 2. Toque duplo: dois toques no MESMO ponto da tela, 120 ms entre eles (o dedo não espera o ícone voltar).
  const B=await aba(),l=B.page.locator('a.fluxo__imprimir[data-imprimir-praca="'+alvo+'"]'),bx=await l.boundingBox(),px=bx.x+bx.width/2,py=bx.y+bx.height/2;
  const n0=await B.n(),cB=await B.c();await B.page.touchscreen.tap(px,py);await B.page.waitForTimeout(120);await B.page.touchscreen.tap(px,py);await B.page.waitForTimeout(2500);
  t('toque duplo em 120 ms: uma impressão só (uma chamada a print)',(await B.n())-n0===1&&(await B.c())-cB===1,{impressoes:(await B.n())-n0,chamadas:(await B.c())-cB,aviso:await B.aviso()});
  // 3. Outra cópia pedida de propósito, depois que o diálogo fechou: imprime de novo (não é duplicata).
  await B.page.waitForTimeout(4000);await B.agora();const n2=await B.n();await B.page.locator('a.fluxo__imprimir[data-imprimir-praca="'+alvo+'"]').tap();await B.page.waitForTimeout(2000);
  t('outra cópia pedida depois (4 s): imprime de novo, o mesmo bilhete',(await B.n())-n2===1&&/TATÁ · ITAIM/.test((await B.ult())?.texto??''),{impressoes:(await B.n())-n2,aviso:await B.aviso()});
  // 4. Voltar e avançar no navegador não reimprime; 5. recarregar não reimprime.
  const n3=await B.n();await B.page.goBack().catch(()=>{});await B.page.waitForTimeout(1500);await B.page.goForward().catch(()=>{});await B.page.waitForTimeout(1500);
  t('voltar/avançar no navegador não reimprime',(await B.n())===n3,(await B.n())-n3);
  await B.page.reload();await B.page.waitForTimeout(3000);t('recarregar não reimprime',(await B.n())===0);
  await B.ctx.close();
  // 6. Dois cliques na mesma tarefa da tela (antes de qualquer desenho): um documento.
  const C=await aba(),n5=await C.n(),c5=await C.c();await C.page.evaluate(id=>{const a=document.querySelector('a.fluxo__imprimir[data-imprimir-praca="'+id+'"]');a.click();a.click()},alvo);await C.page.waitForTimeout(2500);
  t('dois cliques na mesma tarefa da tela: uma impressão só (uma chamada a print)',(await C.n())-n5===1&&(await C.c())-c5===1,[(await C.n())-n5,(await C.c())-c5]);await C.ctx.close();
 }
 // 7. As sete opções aprovadas (Imprimir relatórios): prévia → Imprimir seleção. Clique duplo = um documento; o papel é
 //    a prévia conferida (não o aviso); outra cópia exige nova prévia e imprime de novo.
 {const D=await aba();await D.page.goto(O+'/operacao-real#/copiloto?unidade=ITAIM&menu=imprimir');await D.page.waitForTimeout(3000);
  const op=await D.page.evaluate(()=>{const xs=[...document.querySelectorAll('input[name="selective-rel"]')];const x=xs.find(i=>/Disponível/.test(i.closest('label')?.textContent??''));return {total:xs.length,id:x?.value??null}});
  t('Imprimir relatórios: as sete opções aprovadas na tela ('+op.total+')',op.total===7,op);
  if(op.id){await D.page.check('input[name="selective-rel"][value="'+op.id+'"]');await D.page.waitForTimeout(300);await D.page.click('[data-selective-preview]');await D.page.waitForTimeout(500);
   const n0=await D.n(),cD=await D.c();await D.page.evaluate(()=>{const b=document.querySelector('[data-selective-confirm]');b.click();document.querySelector('[data-selective-confirm]')?.click()});await D.page.waitForTimeout(1500);
   const u=await D.ult(),st=await D.page.evaluate(()=>document.querySelector('[data-selective-status]')?.textContent??'');
   t('seleção: clique duplo em Imprimir seleção = uma impressão só (uma chamada a print)',(await D.n())-n0===1&&(await D.c())-cD===1,[(await D.n())-n0,(await D.c())-cD]);
   t('seleção: o papel é a prévia conferida, um documento só',u?.qtd===1&&/TATÁ · ITAIM|Comanda|Combinados|Enrolados|Quentes/.test(u.texto)&&!/Gere uma nova prévia/.test(u.texto),u?.texto.slice(0,160));
   // O Chromium de teste também ignora o 2º print() seguido (trava dele); no caixa, depois de o diálogo ser confirmado, não
   // ignora. Por isso a prova determinística é o botão: depois de imprimir, "Imprimir seleção" fica desligado até nova prévia.
   t('seleção: depois de imprimir, Imprimir seleção desligado até nova prévia',await D.page.evaluate(()=>document.querySelector('[data-selective-confirm]')?.disabled===true));
   t('seleção: a tela diz que foi enviado e como pedir outra cópia',/Enviado à impressão às \d\d:\d\d\. Para outra cópia, gere a prévia de novo\./.test(st),st);
   await D.page.click('[data-selective-preview]');await D.page.waitForTimeout(500);const n1=await D.n();await D.page.click('[data-selective-confirm]');await D.page.waitForTimeout(1500);
   t('seleção: outra cópia, com nova prévia, imprime de novo',(await D.n())-n1===1);}
  else t('seleção: alguma opção disponível na leitura real',false,op);
  await D.ctx.close()}
 t('sem erro de página',erros.length===0,erros);
}finally{await b.close()}console.log(pass+'/'+(pass+fail));process.exit(fail?1:0)})().catch(e=>{console.log('FAIL execução '+e.message);process.exit(1)});
