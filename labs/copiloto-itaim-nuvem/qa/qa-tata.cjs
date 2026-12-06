'use strict';
// QA de navegador da assistente Tatá e da Expedição (revisão 05/12-d). Fixture SINTÉTICA cujos minutos andam com o
// relógio falso — prova comportamento da tela, não o turno.  node qa/qa-tata.cjs <assets> [pasta-capturas]
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const fs=require('fs'),path=require('path');
const root=path.resolve(process.argv[2]||'assets'),shots=process.argv[3];
const T0=Date.parse('2026-12-05T23:00:00Z');let mode='ok',writes=0;const errors=[];
const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
const it=(...s)=>s.map(station=>({station,quantity:1,sku:null,note:false}));
function fixture(now){const cap=now-1000,at=cap-30000,m=Math.floor((now-T0)/60000);
 const production={schema:'deliveryos-production-tv@1',unit:'ITAIM',authority:false,source_at:at,day:day(cap),status:'OBSERVED_PARTIAL',reason:null,revision:1,slots:[],waiting:2,orders:[
  {key:'a'.repeat(64),code:'1234',courier:true,hour:null,sequence:'247',minutes:38+m,passed:12+m,remaining:null,items:it('combinados','enrolados')},
  {key:'b'.repeat(64),code:'5678',courier:false,hour:null,sequence:'251',minutes:9+m,passed:null,remaining:20,items:it('enrolados_quentes','cozinha_quentes')}]};
 const motoboys={schema:'deliveryos-motoboys-tv@1',unit:'ITAIM',source:'LOCAL_5397_GESTOR_VM',source_at:at,authority:false,coverage:'PARTIAL',
  rows:[{codigo:'1234',entrega_ate:'20:15',etapa:'em preparo',ha_min:7+m,nome:'Joel'}],
  signals:[{codigo:'1234',etapa:'em preparo',minutos:38+m,passou_min:12+m,pronto_ha_min:null},{codigo:'4444',etapa:'pronto',minutos:null,passou_min:null,pronto_ha_min:17+m},{codigo:'7777',etapa:'pronto',minutos:null,passou_min:null,pronto_ha_min:90+m}]};
 const gestor={schema:'deliveryos-gestor-status@1',unit:'ITAIM',source:'LOCAL_5397_GESTOR_VM',source_at:at,authority:false,coverage:'ACTIVE_ROWS_RECONCILED',preparo:2,prontos:2,rota:1,aceite:0,chegada:1,ativos:5};
 return {schema:'deliveryos-real-viewmodels@1',unit:'ITAIM',somente_leitura:true,demonstracao:false,operational_authority:false,observed_at:cap,gestor_status:gestor,production_tv:production,motoboys_tv:motoboys,
  dispatch_overview:{observed_at:cap,trips:[{delivered:1,rider:'Filho',state:'em_rota',stops:2}]},delivery:{status:'UNKNOWN',orders:null,actions:false},salao:null}}
(async()=>{const results=[];let browser;try{
 browser=await chromium.launch();const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage();
 await page.clock.install({time:new Date(T0)});page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;
  if(route.request().method()!=='GET'){writes++;return route.abort()}
  if(u.origin!=='http://127.0.0.1:8307')return route.abort();
  if(p==='/api/operacao-real'){if(mode!=='ok')return route.fulfill({status:503,json:{status:'UNKNOWN'}});return route.fulfill({json:fixture(await page.evaluate(()=>Date.now()))})}
  if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
  const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
  if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'application/octet-stream'})});
 const t=async(n,f)=>{try{results.push([(await(typeof f==='function'?f():f))?'PASS':'FAIL',n])}catch(e){results.push(['FAIL',n+' · '+e.message.split('\n')[0]])}};
 const tata=()=>page.locator('#tata-assistente').textContent({timeout:3000}).catch(()=>'');
 const visivel=()=>page.locator('#tata-assistente:not([hidden])').count();
 const passo=async ms=>{await page.clock.runFor(ms);await page.waitForTimeout(250)};
 await page.goto('http://127.0.0.1:8307/operacao-real#/copiloto?unidade=ITAIM&menu=rua');await page.waitForSelector('[data-expedicao]',{timeout:8000});await page.waitForTimeout(400);
 await t('Expedição: crítico no topo, com motoboy, prazo e praças',async()=>{const h=await page.locator('[data-expedicao] li[data-nivel=critico]').first().textContent();return h.includes('Comanda 247 · iFood 1234')&&h.includes('Joel na loja há 7 min')&&h.includes('passou 12 min do prazo')&&h.includes('Puxar nas praças: Combinados, Enrolados')});
 await t('Expedição: pronto há 90 min fica em "Conferir no Gestor"',async()=>(await page.locator('#exp-conferir').textContent()).includes('iFood 7777'));
 await t('Expedição: entrega própria em rota',async()=>(await page.locator('[data-expedicao]').textContent()).includes('Filho · em rota · 2 parada(s), 1 entregue(s)'));
 await t('Expedição abre sem lista do delivery',async()=>(await page.locator('[data-expedicao] h2').textContent())==='Expedição agora');
 await t('Tatá: primeiro aviso é o crítico',async()=>{const s=await tata();return s.toLowerCase().includes('crítico')&&s.includes('iFood 1234')});
 await t('Tatá: rótulo de nível e fila',async()=>/Crítico · mais \d+ na fila/i.test(await page.locator('#tata-assistente [data-nivel-rotulo]').textContent()));
 await t('Tatá: balão abre espaço embaixo (não cobre a navegação)',async()=>(await page.evaluate(()=>parseInt(document.body.style.paddingBottom||'0')))>40);
 await t('Tatá: crítico não some sozinho em 60 s',async()=>{await passo(60000);return (await tata()).includes('iFood 1234')});
 if(shots)await page.screenshot({path:path.join(shots,'expedicao-tata.png'),fullPage:false});
 await page.locator('#tata-assistente [data-a=ok]').click();await page.waitForTimeout(150);
 await t('Tatá: depois do Ok vem o próximo (atenção: pronto 4444)',async()=>(await tata()).includes('iFood 4444'));
 await t('Tatá: Ok não repete o crítico no mesmo degrau',async()=>{await passo(24000);return !(await tata()).includes('iFood 1234')});
 await page.locator('#tata-assistente [data-a=ok]').click();await page.waitForTimeout(150);
 await t('Tatá: crítico volta quando piora (motoboy 5 min a mais)',async()=>{await passo(5*60000);return (await tata()).includes('iFood 1234')&&(await tata()).includes('Joel na loja há 1')});
 for(let k=0;k<3;k++){await page.locator('#tata-assistente [data-a=ok]').click().catch(()=>{});await passo(5*60000)}
 await t('Tatá: crítico dispensado 3 vezes continua voltando quando piora',async()=>{await passo(5*60000);return (await tata()).includes('iFood 1234')});
 await t('Tatá: informativo "conferir saída" nunca aparece antes de crítico',async()=>!(await tata()).includes('sem saída registrada')||!(await tata()).includes('1234'));
 // Ver leva ao pedido na Expedição.
 await page.goto('http://127.0.0.1:8307/operacao-real#/copiloto?unidade=ITAIM&menu=agora');await passo(24000);
 await page.locator('#tata-assistente [data-a=ver]').click().catch(()=>{});await passo(1000);
 await t('Tatá: Ver abre a Expedição',async()=>page.evaluate(()=>location.hash.includes('menu=rua')));
 // 06/12: revisão dos avisos no aparelho. O silêncio é semeado no localStorage (SINTÉTICO) para provar a fiação da tela.
 await t('Revisão: Expedição mostra os avisos de hoje com dispensas contadas',async()=>/dispensado [1-9]/.test(await page.locator('#tata-revisao').textContent()));
 await page.evaluate(()=>{const k='tata-assistente-turno-v2',s=JSON.parse(localStorage.getItem(k));s.mudo['teste-silencio']=1;s.uso['teste-silencio']={abertos:0,dispensados:3};localStorage.setItem(k,JSON.stringify(s))});
 await passo(24000);await page.evaluate(()=>{document.getElementById('tata-revisao').open=true});
 await t('Revisão: Reativar tem alvo de toque de 48 px',async()=>{const b=await page.locator('[data-tata-reativar="teste-silencio"]').boundingBox();return b&&b.width>=48&&b.height>=48});
 await page.locator('[data-tata-reativar="teste-silencio"]').click();await page.waitForTimeout(200);
 await t('Revisão: Reativar desfaz o silêncio na tela e no aparelho',async()=>(await page.locator('[data-tata-reativar]').count())===0&&await page.evaluate(()=>!('teste-silencio' in JSON.parse(localStorage.getItem('tata-assistente-turno-v2')).mudo)));
 // Leitura anterior cala a assistente.
 mode='503';await passo(100000);
 await t('Tatá: cala com leitura anterior',async()=>(await visivel())===0&&(await page.evaluate(()=>document.body.style.paddingBottom))==='');
 await t('sem erro de página',errors.length===0);
 await t('sem escrita',writes===0);
}catch(e){results.push(['FAIL','harness · '+e.message.split('\n')[0]])}finally{await browser?.close()}
 for(const [s,n] of results)console.log(s+'  '+n);if(errors.length)console.log('erros:',errors.slice(0,5));
 console.log(results.filter(r=>r[0]==='PASS').length+'/'+results.length);process.exitCode=results.every(r=>r[0]==='PASS')?0:1;
})();
