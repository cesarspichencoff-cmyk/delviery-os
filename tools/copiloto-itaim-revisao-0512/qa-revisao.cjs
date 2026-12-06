'use strict';
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path');
const root=path.resolve(process.argv[2]);const shots=process.argv[3];
const results=[],errors=[];let mode='ok',lag=1000,calls=0,writes=0,externals=[];
const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
function fixture(now){
 const cap=now-lag,at=cap-50000,d=day(cap);
 const items=(...st)=>st.map((station,i)=>({station,quantity:1,sku:null,note:false}));
 const production={schema:'deliveryos-production-tv@1',unit:'ITAIM',authority:false,source_at:at,day:d,status:'OBSERVED_PARTIAL',reason:null,revision:1,slots:[],waiting:3,orders:[
  {key:'a'.repeat(64),code:'1234',courier:true,hour:null,sequence:'247',minutes:38,passed:12,remaining:null,items:items('combinados','enrolados')},
  {key:'b'.repeat(64),code:'5678',courier:false,hour:null,sequence:'251',minutes:9,passed:null,remaining:20,items:items('enrolados_quentes','cozinha_quentes')},
  {key:'c'.repeat(64),code:'9012',courier:false,hour:null,sequence:'252',minutes:6,passed:null,remaining:25,items:items('enrolados_quentes','enrolados')}]};
 const motoboys={schema:'deliveryos-motoboys-tv@1',unit:'ITAIM',source:'LOCAL_5397_GESTOR_VM',source_at:at,authority:false,coverage:'PARTIAL',
  rows:[{codigo:'1234',entrega_ate:'20:15',etapa:'em preparo',ha_min:7,nome:'Joel'},{codigo:'3333',entrega_ate:null,etapa:'pronto · entregador na loja',ha_min:2,nome:'Bia'}],
  signals:[{codigo:'1234',etapa:'em preparo',minutos:38,passou_min:12,pronto_ha_min:null},{codigo:'4444',etapa:'pronto',minutos:null,passou_min:null,pronto_ha_min:17}]};
 const gestor={schema:'deliveryos-gestor-status@1',unit:'ITAIM',source:'LOCAL_5397_GESTOR_VM',source_at:at,authority:false,coverage:'ACTIVE_ROWS_RECONCILED',preparo:3,prontos:1,rota:2,aceite:0,chegada:0,ativos:6};
 return {schema:'deliveryos-real-viewmodels@1',unit:'ITAIM',somente_leitura:true,demonstracao:false,operational_authority:false,observed_at:cap,
  gestor_daily:{schema:'deliveryos-gestor-daily@1',unit:'ITAIM',day:d,authority:false,source_at:at,lunch:31,dinner:12,outside:0,total:43},gestor_status:gestor,production_tv:production,motoboys_tv:motoboys,delivery:{status:'UNKNOWN',orders:null,actions:false},salao:null};
}
(async()=>{let browser;try{
 browser=await chromium.launch();
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1}),page=await ctx.newPage();
 await page.clock.install({time:new Date('2026-12-05T23:00:00Z')});
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;
  if(route.request().method()!=='GET'){writes++;return route.abort()}
  if(u.origin!=='http://127.0.0.1:8307'){externals.push(u.hostname);return route.abort()}
  if(p==='/api/operacao-real'){calls++;if(mode==='network')return route.abort('internetdisconnected');if(mode==='503'||mode==='401')return route.fulfill({status:Number(mode),json:{status:'UNKNOWN'}});
   return route.fulfill({json:fixture(await page.evaluate(()=>Date.now()))})}
  if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
  const file=path.join(root,p==='/operacao-real'?'operacao-real.html':p.slice(1));
  if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'application/octet-stream'});
 });
 const t=async(name,fn)=>{try{const r=await (typeof fn==='function'?fn():fn);results.push([r?'PASS':'FAIL',name])}catch(e){results.push(['FAIL',name+' · '+e.message.split('\n')[0]])}};
 const txt=s=>page.locator(s).first().textContent({timeout:4000});
 // Leitura com 70 s de rede+fonte: produção tem 120 s de idade no relógio real (>90 s) mas 55 s na lente.
 lag=70000;
 await page.goto('http://127.0.0.1:8307/operacao-real#/copiloto?unidade=ITAIM&menu=agora');
 await page.waitForSelector('[data-turno-sinais]',{timeout:8000});
 await page.waitForTimeout(300);
 await t('faixa abaixo do mapa principal',page.evaluate(()=>{const a=document.querySelector('[data-agora-organismo]'),s=document.querySelector('[data-turno-sinais]');return !!a&&!!s&&!!(a.compareDocumentPosition(s)&Node.DOCUMENT_POSITION_FOLLOWING)}));
 const count=id=>page.locator('[data-sinal="'+id+'"] summary b').textContent();
 await t('lente: produção com 120 s no relógio real ainda aparece (só quentes = 1)',(await count('so-quentes'))==='1');
 await t('quentes + enrolados = 1',(await count('quentes-enrolados'))==='1');
 await t('preparo longo = 1',(await count('preparo-longo'))==='1');
 await t('pronto parado = 1',(await count('pronto-parado'))==='1');
 await t('motoboy esperando = 1 (Joel, 1234)',(await count('motoboy-esperando'))==='1'&&(await page.locator('[data-sinal="motoboy-esperando"]').textContent()).includes('Joel na loja há 7 min'));
 await t('mensagens = — (nuvem)',(await count('mensagens'))==='—');
 await t('preparo longo mostra a comanda pela produção',(await page.locator('[data-sinal="preparo-longo"]').textContent()).includes('Comanda 247 · iFood 1234'));
 await page.locator('[data-sinal="so-quentes"] summary').click();
 await t('bolinha abre a lista inteira',(await page.locator('[data-sinal="so-quentes"] li').count())===1);
 // Desde 05/12-d a Tatá ordena por risco: o crítico (motoboy esperando com pedido atrasado) vem antes do pronto parado,
 // que fica na fila. Ok no crítico mostra o próximo.
 await t('assistente mostra primeiro o crítico (Joel, 1234) com o pronto na fila',(await txt('#tata-assistente')).includes('iFood 1234: Joel na loja')&&(await txt('#tata-assistente')).includes('mais 1 na fila'));
 await page.locator('#tata-assistente [data-a=ok]').click();await page.waitForTimeout(100);
 await t('assistente avisou pronto parado',(await txt('#tata-assistente')).includes('iFood 4444: Pronto há 17 min'));
 await t('mascote Tatá no aviso',await page.locator('#tata-assistente img[src="icons/tata-simbolo.svg"]').count()===1);
 if(shots)await page.screenshot({path:shots+'/1-agora.png',fullPage:true});
 // Impressão: linha do motoboy herda a sequência que a produção emparelhou.
 await t('impressão: motoboy 1234 sai com comanda 247',page.evaluate(async()=>{const m=await import('/surfaces/impressao-seletiva-observada.js');const r=await fetch('/api/operacao-real').then(r=>r.json());const plan=m.printPlan(r,r.observed_at+2000);const mb=plan.find(x=>x.id==='motoboy');return mb.rows.some(y=>y.code==='1234'&&y.sequence==='247')&&mb.rows.some(y=>y.code==='3333'&&y.sequence===null)}));
 // Falha de rede: a tela segura a última leitura com o horário à vista.
 await page.locator('#tata-assistente [data-a=ok]').click();
 mode='network';await page.clock.runFor(24000);await page.waitForTimeout(300);
 await t('falha de rede: mapa continua',await page.locator('[data-agora-organismo]').count()===1&&(await count('so-quentes'))==='1');
 await t('falha de rede: diz "Última leitura às"',(await txt('#real-status')).includes('Última leitura às'));
 await t('falha de rede: body marcado leitura anterior',await page.evaluate(()=>document.body.dataset.leitura)==='anterior');
 await t('assistente cala com leitura anterior',await page.locator('#tata-assistente:not([hidden])').count()===0);
 if(shots)await page.screenshot({path:shots+'/2-leitura-anterior.png'});
 // Reconexão em passos de 1 s: um salto único de 24 s vence o timeout de 10 s da requisição enquanto a resposta
 // simulada ainda espera a página (artefato do relógio falso; em produção a resposta chega em tempo real).
 mode='ok';lag=1000;for(let i=0;i<24;i++){await page.clock.runFor(1000);await page.waitForTimeout(25)}await page.waitForTimeout(300);
 // O relógio falso já passou do ciclo; espera só o processamento real da resposta (até 5 s), sem avançar o tempo.
 await page.waitForFunction(()=>document.body.dataset.leitura==='atual',null,{timeout:5000}).catch(()=>{});
 await t('reconexão: volta a leitura atual',await page.evaluate(()=>document.body.dataset.leitura)==='atual'&&!(await txt('#real-status')).includes('Última leitura'));
 await t('assistente não repete o que já foi dispensado',!(await page.locator('#tata-assistente:not([hidden])').textContent().catch(()=>'')).includes('4444'));
 // Depois de 10 min sem leitura, larga.
 mode='503';await page.clock.runFor(11*60_000);await page.waitForTimeout(300);
 await t('10 min sem leitura: larga os dados',await page.locator('[data-sinal="so-quentes"] summary b').count()===0||await page.evaluate(()=>document.body.dataset.leitura)==='sem');
 mode='ok';await page.clock.runFor(24000);await page.waitForTimeout(300);
 mode='401';await page.clock.runFor(24000);await page.waitForTimeout(300);
 await t('401: limpa tudo, sem leitura anterior',await page.evaluate(()=>document.body.dataset.leitura)!=='anterior'&&await page.locator('[data-sinal="so-quentes"]').count()===0);
 await t('sem erro de página',errors.length===0);
 await t('sem escrita e sem rede externa',writes===0&&externals.length===0);
}catch(e){results.push(['FAIL','harness · '+e.message.split('\n')[0]])}finally{await browser?.close()}
 console.log("externos",JSON.stringify(externals),"escritas",writes);for(const [s,n] of results)console.log(s+'  '+n);if(errors.length)console.log('erros:',errors.slice(0,5));
 console.log(results.filter(r=>r[0]==='PASS').length+'/'+results.length);process.exitCode=results.every(r=>r[0]==='PASS')?0:1;
})();
