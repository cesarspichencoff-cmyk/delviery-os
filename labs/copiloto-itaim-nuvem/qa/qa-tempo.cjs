'use strict';
// Bancada temporal do Copiloto Itaim (nuvem). Serve uma árvore de assets e responde /api/operacao-real a partir de um
// PACOTE REAL lido do D1 (só leitura). O relógio do navegador é falso (page.clock) e avança segundo a segundo; a cada
// leitura o pacote é "recapturado": todos os carimbos andam junto com o relógio, exceto o que o cenário congelar.
// Mede, por segundo simulado: conteúdo sumido (pisca), presença do bloco esperado, temporizadores pendentes, mutações
// do DOM e escrita em Date.now global. Isto é SIMULAÇÃO DERIVADA DE DADO REAL, não prova de turno.
//
// Uso: node qa-tempo.cjs <assets> <api-body.json> <saida.json> [cenario ...]
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const fs=require('fs'),path=require('path');
const root=path.resolve(process.argv[2]),base=JSON.parse(fs.readFileSync(process.argv[3],'utf8')),outFile=process.argv[4];
const T0=base.observed_at;
// Todo número que parece carimbo (entre 2 dias antes e 1 dia depois da captura) anda Δ; congelados ficam.
function shift(x,d,frozen,k=''){if(typeof x==='number'&&x>T0-2*864e5&&x<T0+864e5)return frozen(k)?x:x+d;
 if(Array.isArray(x))return x.map(y=>shift(y,d,frozen,k));if(x&&typeof x==='object'){const o={};for(const [kk,v] of Object.entries(x))o[kk]=shift(v,d,frozen,kk);return o}return x}
const CENARIOS={
 // Leitor saudável: pacote novo a cada leitura, rede e fonte com o atraso medido em 05/12 (captura 20 s antes).
 estavel:{menus:['agora','atrasos','rua','sacolas','pracas','delivery','salao'],min:6,resp:(t)=>({status:200,lag:20000})},
 // Horário calmo: o leitor segue capturando, mas nenhum pedido muda (carimbos de mudança congelados).
 calmo:{menus:['atrasos','rua','sacolas','delivery','agora'],min:6,resp:()=>({status:200,lag:20000}),frozen:k=>k==='latest_observed_at'||k==='observado_em'},
 // Falhas intermitentes: 1 em cada 3 leituras falha (503 ou rede).
 calmo_real:{menus:['atrasos','rua','sacolas','delivery','pracas','agora'],min:8,resp:()=>({status:200,lag:20000}),frozen:k=>k==='latest_observed_at'||k==='observado_em',
  post:(b,cap)=>b.delivery&&cap-b.delivery.latest_observed_at>150000?{...b,delivery:{status:'UNKNOWN',orders:null,stations:null,retained:null,dailyTotal:null,pending:null,actions:false}}:b},
 // Recarregar a página no meio do horário calmo (lista guardada na aba).
 intermitente:{menus:['agora','atrasos','rua'],min:6,resp:(t,n)=>n%3===1?{status:503}:n%3===2?{status:'rede'}:{status:200,lag:20000}},
 // Leitor parado: a nuvem segue servindo o MESMO pacote cada vez mais velho (o servidor já devolve 503 depois de 90 s).
 leitor_parado:{menus:['agora','atrasos'],min:12,resp:(t)=>t<60000?{status:200,lag:20000}:{status:503}},
 longo:{menus:['agora','atrasos'],min:30,resp:()=>({status:200,lag:20000})},
 // Sessão expira no meio.
 sessao:{menus:['agora'],min:3,resp:(t)=>t<90000?{status:200,lag:20000}:{status:401}},
};
const EXPECT={agora:'[data-agora-organismo]',atrasos:'details[id^="prazo-"]',rua:'[data-expedicao], details[id^="exp-"], [data-turno-sinais]',sacolas:'details',pracas:'#production-checks, details',delivery:'details[id^="pedido-"]',salao:'section,details'};
const INIT=`(()=>{window.__q={pend:new Set(),set:0,clr:0,mut:0,blank:0,maxPend:0,nowAssign:0};let cur=Date.now;Object.defineProperty(Date,'now',{configurable:true,get(){return cur},set(f){__q.nowAssign++;cur=f}});
 const st=window.setTimeout,ct=window.clearTimeout;
 window.setTimeout=function(f,ms,...a){const id=st.call(window,(...b)=>{__q.pend.delete(id);return typeof f==='function'?f(...b):undefined},ms,...a);__q.pend.add(id);__q.set++;if(__q.pend.size>__q.maxPend)__q.maxPend=__q.pend.size;return id};
 window.clearTimeout=function(id){__q.pend.delete(id);__q.clr++;return ct.call(window,id)};
 setInterval.call(window,()=>{},1e9);
 new MutationObserver(r=>{__q.mut+=r.length}).observe(document,{subtree:true,childList:true,characterData:true});
})();`;
(async()=>{const browser=await chromium.launch(),res={};const pick=process.argv.slice(5);
 for(const [nome,c] of Object.entries(CENARIOS)){if(pick.length&&!pick.includes(nome))continue;res[nome]={};
  for(const menu of c.menus){
   const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage(),errors=[];let n=0,writes=0,start=null;
   await page.clock.install({time:new Date(T0+3000)});
   await page.addInitScript(INIT);
   const cdp=await ctx.newCDPSession(page);await cdp.send('Performance.enable');const heap=async()=>{await cdp.send('HeapProfiler.enable');await cdp.send('HeapProfiler.collectGarbage');const m=(await cdp.send('Performance.getMetrics')).metrics;return +(m.find(x=>x.name==='JSHeapUsedSize').value/1e6).toFixed(1)};
   page.on('pageerror',e=>errors.push(e.message.split('\n')[0]));
   await ctx.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;
    if(route.request().method()!=='GET'){writes++;return route.abort()}
    if(u.origin!=='http://127.0.0.1:8307')return route.abort();
    if(p==='/api/operacao-real'){const now=await page.evaluate(()=>Date.now());if(start===null)start=now;const r=c.resp(now-start,n++);
     if(r.status==='rede')return route.abort('internetdisconnected');if(r.status!==200)return route.fulfill({status:r.status,json:{status:'UNKNOWN'}});
     const d=(now-r.lag)-T0;let b=shift(base,d,c.frozen||(()=>false));if(c.post)b=c.post(b,now-r.lag);return route.fulfill({json:b})}
    if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
    const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
    if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
    const ext=path.extname(file);return route.fulfill({path:file,contentType:{'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'});
   });
   await page.goto('http://127.0.0.1:8307/operacao-real#/copiloto?unidade=ITAIM&menu='+menu);
   await page.waitForTimeout(1500);
   const samples=[];const sel=EXPECT[menu];const h0=await heap();
   const serie=[];
   for(let s=0;s<c.min*60;s++){await page.clock.runFor(1000);if(s%5===0)await page.waitForTimeout(30);if(s>0&&s%300===0)serie.push(await heap());
    samples.push(await page.evaluate(sel=>{const c=document.querySelector('#real-content');const len=c?c.textContent.length:0;
     return {len,has:!!document.querySelector(sel),leitura:document.body.dataset.leitura||'',pend:__q.pend.size,mut:__q.mut,status:(document.querySelector('#real-status')?.textContent||'').slice(0,70),nowAssign:__q.nowAssign}},sel))}
   const lens=samples.map(x=>x.len),has=samples.map(x=>x.has);
   let flips=0;for(let i=1;i<has.length;i++)if(has[i]!==has[i-1])flips++;
   let dips=0;for(let i=1;i<lens.length;i++)if(lens[i-1]>800&&lens[i]<lens[i-1]*0.4)dips++;
   const firstMissing=has.findIndex(x=>!x);
   res[nome][menu]={segundos:samples.length,leituras:n,ausente_s:has.filter(x=>!x).length,primeira_ausencia_s:firstMissing,alternancias:flips,quedas_de_conteudo:dips,
    mutacoes:samples.at(-1).mut,timers_max:Math.max(...samples.map(x=>x.pend)),timers_fim:samples.at(-1).pend,heap_ini_mb:h0,heap_fim_mb:await heap(),heap_serie_5min_mb:serie,
    estados:[...new Set(samples.map(x=>x.leitura))],ultimo_status:samples.at(-1).status,atribuicoes_date_now:samples.at(-1).nowAssign,aviso_lista_carregada:await page.locator('[data-lista-carregada]').count(),erros:errors.slice(0,3),escritas:writes};
   console.log(nome.padEnd(14),menu.padEnd(9),JSON.stringify(res[nome][menu]));
   await ctx.close();
  }}
 await browser.close();fs.writeFileSync(outFile,JSON.stringify(res,null,1));
})();
