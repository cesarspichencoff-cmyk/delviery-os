// SAC da loja (T2) na 5397: rota /api/sac/chat, tela /sac e lista fechada de assets — servidor HTTP real + Chromium.
// Robô SINTÉTICO (nenhum dado de cliente). Monta a pasta EXATAMENTE como o instalador monta no caixa (montarPasta).
// node qa/sac-loja-5397.test.mjs [pasta-capturas]
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import http from 'node:http';
import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),aqui=path.dirname(fileURLToPath(import.meta.url)),raiz=path.join(aqui,'..');
const {montarPasta,aplicarGancho,DEF,ROTA}=require(path.join(raiz,'sac-5397','instalar-sac-loja.cjs'));
const {PINO_ITAIM}=await import('../sac-5397/identidade-loja-gestor.mjs');
const shots=process.argv[2];
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sac-loja-'));process.on('exit',()=>fs.rmSync(tmp,{recursive:true,force:true}));
const dir=path.join(tmp,'sac-loja');montarPasta(raiz,dir);
const {criar,ASSETS,CSP}=require(path.join(dir,'sac-loja-5397.cjs'));

const SEGREDO='Rua das Flores 123, apto 45, faltou o temaki';
const REG={id:PINO_ITAIM.merchant_id,short_id:'53069',rua:'Rua João Cachoeira',numero:'278',cep:'04535000'};
const LJ={schema:'deliveryos-gestor-loja@1',restaurant_ids:[PINO_ITAIM.merchant_id],registros:[REG],marca_sessao:'1796537048632'};
const L=[{codigo:'1234',hora:'20:01',antiga:false,trecho:SEGREDO,nao_lidas:2,autor:'cliente'},{codigo:'2345',hora:'19:50',antiga:false,trecho:'quanto tempo demora?',nao_lidas:0,autor:'cliente'},
 {codigo:'3456',hora:'19:40',antiga:false,trecho:'Seu pedido saiu',nao_lidas:0,autor:'loja'}];
let agora=Date.now(),modo='ok',chamadas=0;
const robo=async()=>{chamadas++;await new Promise(r=>setTimeout(r,40));
 if(modo==='lanca')throw new Error('robo caiu');
 if(modo==='parado')return {cobertura:'indisponivel',motivo:'gestor_fechado'};
 return {cobertura:'leitura',versao:'autor-20261127',lido_em:new Date(agora-20_000).toISOString(),lista:L,nao_lidas:{clientes:2,atendimento:0},completa:true,loja:modo==='outra'?{...LJ,registros:[{...REG,cep:'01000000'}]}:LJ}};
const sac=criar({mensagens:robo,dir,agora:()=>agora,cacheMs:15000});
// Mesmo desenho da 5397: Host local primeiro, depois o gancho; o resto cai no "Copiloto" (aqui, 418).
const srv=http.createServer((req,res)=>{if(!/^(127\.0\.0\.1|localhost):\d+$/.test(String(req.headers.host||''))){res.writeHead(421);return res.end()}
 const u=new URL(req.url,'http://127.0.0.1');if(sac.tratar(req,res,u))return;res.writeHead(418);res.end('copiloto')});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port;
const get=async(p,o)=>{const r=await fetch(base+p,o);return {s:r.status,h:r.headers,b:await r.text()}};
try{
// Gancho na 5397: só com as âncoras únicas e na ordem Host -> gancho -> 405/api; aplicar duas vezes recusa.
{const F=["if (!/^(127\.0\.0\.1|localhost):5397$/i.test(String(req.headers.host || ''))) return enviar(res, 421, 'text/plain; charset=utf-8', 'endereco_recusado');",
 "let nucleoHttp = null; try { nucleoHttp = require('./nucleo-http-itaim.cjs'); } catch (e) { console.error('NUCLEO_INDISPONIVEL', e && e.message); }",
 "  if (u.pathname === '/robo-pronto-tela.js') return fs.readFile();","  if (req.method !== 'GET' && req.method !== 'HEAD') return 405;","  if (u.pathname.startsWith('/api/')) {"];
 const CRLF=String.fromCharCode(13,10),LF=String.fromCharCode(10);
 const ok=[F[1],F[0],F[2],F[3],F[4]].join(CRLF)+CRLF,g=aplicarGancho(ok);
 t("gancho aplicado na ordem certa, CRLF preservado",g.ok&&g.texto.includes("SAC_LOJA_INDISPONIVEL")&&g.texto.indexOf("sacLoja.tratar")<g.texto.indexOf("req.method !== 'GET'")&&g.texto.indexOf("endereco_recusado")<g.texto.indexOf("sacLoja.tratar")&&g.texto.split(LF).length===g.texto.split(CRLF).length);
 t("gancho duas vezes: recusado",aplicarGancho(g.texto).motivo==="gancho_ja_aplicado");
 t("ancora ausente: recusado",aplicarGancho(ok.replace(F[2],"x")).motivo==="ancora_rota");
 t("rota depois da API: recusado",aplicarGancho([F[1],F[0],F[4],F[2],F[3]].join(LF)).motivo==="ordem_host_rota_api");}
 let r=await get('/api/sac/chat?unit_id=ITAIM'),j=JSON.parse(r.b);
 t('200 com o contrato deliveryos-sac-chat@1 e proveniencia da sessao',r.s===200&&j.schema==='deliveryos-sac-chat@1'&&j.unit_id==='ITAIM'&&j.estado_leitura==='ok'&&j.proveniencia?.fonte==='sessao_gestor');
 t('contagens: 1 nao lida, 1 aguardando, 1 respondida',j.contagens?.nao_lida===1&&j.contagens?.aguardando_resposta===1&&j.contagens?.respondida===1);
 t('trecho nunca sai (nem endereco nem palavra)',!r.b.includes('Flores')&&!r.b.includes('temaki')&&!r.b.includes('demora')&&j.previas.every(p=>p.trecho===''));
 t('no-store e nosniff',r.h.get('cache-control')==='no-store'&&r.h.get('x-content-type-options')==='nosniff');
 chamadas=0;await Promise.all([1,2,3].map(()=>get('/api/sac/chat?unit_id=ITAIM')));
 t('dentro de 15 s reaproveita a leitura (robo chamado 0 vezes)',chamadas===0);
 agora+=16_000;chamadas=0;await Promise.all([1,2,3,4].map(()=>get('/api/sac/chat?unit_id=ITAIM')));
 t('leituras simultaneas viram UMA chamada ao robo ('+chamadas+')',chamadas===1);
 r=await get('/api/sac/chat?unit_id=MOOCA');t('outra unidade: 400 sem dado',r.s===400&&JSON.parse(r.b).estado_leitura==='indisponivel'&&!r.b.includes('1234'));
 r=await get('/api/sac/chat');t('sem unidade: 400',r.s===400);
 r=await get('/api/sac/chat?unit_id=ITAIM',{method:'POST',body:'{}'});t('POST: 405 somente_consulta',r.s===405);
 modo='outra';agora+=16_000;r=await get('/api/sac/chat?unit_id=ITAIM');j=JSON.parse(r.b);
 t('loja diferente da sessao: 503 loja_nao_comprovada, sem contagem',r.s===503&&j.motivo==='loja_nao_comprovada'&&!('contagens' in j)&&!r.b.includes('1234'));
 modo='parado';agora+=16_000;r=await get('/api/sac/chat?unit_id=ITAIM');j=JSON.parse(r.b);
 t('Gestor fechado: 503 indisponivel com o mesmo schema',r.s===503&&j.schema==='deliveryos-sac-chat@1'&&j.estado_leitura==='indisponivel');
 modo='lanca';agora+=16_000;r=await get('/api/sac/chat?unit_id=ITAIM');j=JSON.parse(r.b);
 t('robo lanca erro: 503 erro_leitura',r.s===503&&j.motivo==='erro_leitura');
 modo='ok';agora+=16_000;r=await get('/api/sac/chat?unit_id=ITAIM');t('volta sozinho depois do erro',r.s===200);
 r=await get('/sac');t('/sac: html com CSP sem inline e frame-ancestors none',r.s===200&&r.h.get('content-security-policy')===CSP&&!/unsafe-inline/.test(CSP)&&!/<script>|<style>| style=/.test(r.b));
 for(const a of ASSETS){r=await get('/sac-assets/'+a);if(r.s!==200){t('asset '+a,false)}}t('os '+ASSETS.size+' assets da lista fechada respondem 200',true);
 fs.writeFileSync(path.join(dir,'assets','fora-da-lista.js'),'segredo');r=await get('/sac-assets/fora-da-lista.js');t('arquivo na pasta mas fora da lista: 404',r.s===404&&!r.b.includes('segredo'));
 for(const p of ['/sac-assets/../sac-loja-5397.cjs','/sac-assets/%2e%2e/sac-loja-5397.cjs','/sac-assets/sac-chat-r115.mjs','/sac-assets/acoes-itaim.js','/sac-assets/'])
  {r=await get(p);t('fora da lista: '+p+' -> '+r.s,r.s===404||r.s===418)}
 r=await get('/index.html');t('rota alheia segue para o Copiloto',r.s===418);
 {const st=await new Promise(ok=>{const q=http.request({host:'127.0.0.1',port:srv.address().port,path:'/api/sac/chat?unit_id=ITAIM',headers:{host:'evil.example'}},rr=>{rr.resume();ok(rr.statusCode)});q.on('error',()=>ok(0));q.end()});t('Host de fora recusado antes do gancho ('+st+')',st===421)}
 agora=Date.now(); // a tela usa o relogio real do navegador
 // Navegador real: a tela desenha a leitura com a sacListView da revisão i, sem erro e sem violar a CSP.
 const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
 const browser=await chromium.launch();
 try{for(const [nome,w,h] of [['caixa-1024x768',1024,768],['celular-375x812',375,812]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:true}),page=await ctx.newPage(),erros=[];
  page.on('pageerror',e=>erros.push(e.message));page.on('console',m=>{if(m.type()==='error')erros.push(m.text())});
  await page.goto(base+'/sac');await page.waitForSelector('.sac-resumo-local',{timeout:8000}).catch(()=>{});
  const txt=await page.textContent('#real-content')||'';
  t(nome+': desenha "Conversas do Gestor" com 1 nao lida',txt.includes('Conversas do Gestor')&&txt.includes('1 conversa não lida'));
  t(nome+': nenhum trecho do cliente na tela',!txt.includes('Flores')&&!txt.includes('temaki'));
  t(nome+': sem erro nem violacao de CSP ('+erros.length+')',erros.length===0);
  const m=await page.evaluate(()=>({sx:document.documentElement.scrollWidth-innerWidth,link:document.querySelector('.sac-loja-rodape a').getBoundingClientRect().height,
   min:Math.min(...[...document.querySelectorAll('main *')].filter(e=>e.childNodes.length&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>parseFloat(getComputedStyle(e).fontSize)))}));
  t(nome+': sem rolagem horizontal ('+m.sx+' px), link de volta '+m.link+' px, menor texto '+m.min+' px',m.sx<=0&&m.link>=48&&m.min>=14);
  if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,'sac-loja-'+nome+'.png'),fullPage:true})}
  await ctx.close()}}finally{await browser.close()}
}finally{srv.close()}
console.log(pass+'/'+(pass+fail));process.exit(fail?1:0);
