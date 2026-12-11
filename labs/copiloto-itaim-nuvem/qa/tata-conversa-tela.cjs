'use strict';
// Assistente Tatá na tela (08/12, revisão t), com a fixture SINTÉTICA de qa-tata.cjs: prova a interface, não a operação.
// Em 1024 × 768 com toque (monitor 4:3), 375 × 812 com toque (celular) e 1440 × 900: a Kai no topo como botão ≥ 48 px
// (≥ 56 na estação touch), o painel dentro da tela, alvos ≥ 48 px, texto ≥ 14 px, sem rolagem lateral; a síntese do turno
// aparece primeiro, com a Kai no estado da operação; as perguntas sugeridas e as doze perguntas respondem; a previsão do
// motor preditivo sai tracejada (nunca como fato); leitura nova não reescreve o que não mudou, não troca as sugestões e
// não mexe no texto digitado, no foco nem na rolagem; Esc devolve o foco; o balão aprovado não muda; o ciclo de vida vale
// no balão e no painel (Pronto do iFood tira o 1234, leitura antiga não o ressuscita); sem leitura a Kai se apaga e nada
// diz "tudo bem"; com movimento reduzido nada se anima. Nenhuma escrita sai (POST abortado), nenhum erro de página.
//   node qa/tata-conversa-tela.cjs <assets> [pasta-capturas]
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'C:/Users/italo/deliveryos-android-opus-review-20261020/node_modules/playwright');
const fs=require('fs'),path=require('path');
const root=path.resolve(process.argv[2]||'assets'),shots=process.argv[3];if(shots)fs.mkdirSync(shots,{recursive:true});
const src=fs.readFileSync(path.join(__dirname,'qa-tata.cjs'),'utf8'),ini=src.indexOf('const T0='),fim=src.indexOf('(async()=>');
const {T0,fixture}=new Function('require','path','fs',src.slice(ini,fim).replace("let mode='ok',writes=0;const errors=[];",'')+';return {T0,fixture}')(require,path,fs);
const O='http://127.0.0.1:8307',BASE=O+'/operacao-real#/copiloto?unidade=ITAIM&menu=';
let ok=0,n=0;const t=(nome,c,extra)=>{n++;if(c)ok++;else console.log('FALHA '+nome+(extra!==undefined?' · '+JSON.stringify(extra).slice(0,700):''))};
const dia=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(T0);
const previsao={today:dia,requested:dia,requestedIssued:null,versions:[],history:[],guide:null,forecast:{schema:'tata.forecast.app.v1',unit:'ITAIM',target:dia,authority:false,issued:T0-3600_000,model:'R85',
 rows:[{channel:'delivery',family:'Hot rolls',qty:40,sku:'1',name:'x',base:1},{channel:'delivery',family:'Temaki',qty:25,sku:'2',name:'y',base:1}],channels:{delivery:{total:65,count:2,cutoff:null},salon:{total:99,count:1,cutoff:null}}}};
const TIPO=p=>p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':p.endsWith('.webp')?'image/webp':p.endsWith('.png')?'image/png':'application/octet-stream';
const medir=()=>{const d=document.getElementById('tata-conversa');if(!d)return null;const vis=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>1&&r.height>1&&s.visibility!=='hidden'&&s.display!=='none'};
 const peq=[...d.querySelectorAll('button,input,a[href],summary')].filter(vis).map(e=>{const r=e.getBoundingClientRect();return {e:(e.dataset.q||e.dataset.c||e.tagName),w:Math.round(r.width),h:Math.round(r.height)}}).filter(x=>x.w<48||x.h<48);
 const menores=[];const tw=document.createTreeWalker(d,NodeFilter.SHOW_TEXT);let x;while((x=tw.nextNode())){if(!x.textContent.trim())continue;const el=x.parentElement;if(!vis(el))continue;const f=parseFloat(getComputedStyle(el).fontSize);if(f<14)menores.push(el.tagName+' '+f+' '+x.textContent.slice(0,20))}
 const r=d.getBoundingClientRect(),campo=d.querySelector('[data-c=livre]').getBoundingClientRect(),kai=d.querySelector('.tata-kai');
 return {aberta:d.open,estado:d.dataset.estado,dentro:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,largura:Math.round(r.width),rolagemLateral:d.scrollWidth>d.clientWidth+1||d.querySelector('[data-c=corpo]').scrollWidth>d.querySelector('[data-c=corpo]').clientWidth+1,
  campoVisivel:campo.top>=0&&campo.bottom<=innerHeight+1,peq,menores,
  sintese:d.querySelector('[data-c=titulo]').textContent,detalhe:d.querySelector('[data-c=detalhe]').textContent,fazer:d.querySelector('[data-c=fazer]').hidden?'':d.querySelector('[data-c=fazer]').textContent,
  estadoTxt:d.querySelector('[data-c=estado]').textContent,contexto:d.querySelector('[data-c=contexto]')?.textContent??'',sinais:[...d.querySelectorAll('[data-c=sinais]>div')].map(x=>x.querySelector('dt').textContent+'='+x.querySelector('dd').textContent),
  sugestoes:[...d.querySelectorAll('[data-c=sugestoes] [data-q]')].map(b=>b.dataset.q),
  titulo:d.querySelector('[data-c=resposta] h3')?.textContent??null,tipos:[...d.querySelectorAll('[data-c=resposta] li')].map(li=>li.dataset.tipo),
  pressionada:d.querySelector('nav [data-q][aria-pressed=true]')?.dataset.q??null,foco:document.activeElement?.dataset?.q??document.activeElement?.id??null,
  tracejada:[...d.querySelectorAll('li[data-tipo=previsao]')].every(li=>getComputedStyle(li).borderTopStyle==='dashed'),nPrev:d.querySelectorAll('li[data-tipo=previsao]').length,
  kaiPainel:kai?.dataset.kai,kaiTopo:document.querySelector('#tata-perguntar .tata-kai')?.dataset.kai,
  texto:d.querySelector('[data-c=resposta]')?.textContent??'',topo:d.querySelector('.tata-painel__topo').textContent,
  fila:[...d.querySelectorAll('[data-c=fila] [data-p]')].map(b=>({p:b.dataset.p,t:b.textContent,h:Math.round(b.getBoundingClientRect().height)})),filaRotulo:d.querySelector('[data-c=fila]')?.getAttribute('aria-label')??null,
  mono:(()=>{const n=[...d.querySelectorAll('[data-c=resposta] .tata-num')];return {n:n.length,ff:n[0]?getComputedStyle(n[0]).fontFamily:null,tab:n[0]?getComputedStyle(n[0]).fontVariantNumeric:null,txt:n.slice(0,4).map(x=>x.textContent)}})(),
  como:d.querySelector('.tata-painel__como')?{aberto:d.querySelector('.tata-painel__como').open,fontesVisiveis:d.querySelector('[data-c=fontes]').checkVisibility()&&vis(d.querySelector('[data-c=fontes]'))}:null,
  laco:document.getAnimations().filter(a=>a.effect?.target?.closest?.('.tata-kai,#tata-conversa,#tata-perguntar')&&a.effect.getTiming().iterations===Infinity).map(a=>({n:a.animationName,props:[...new Set(a.effect.getKeyframes().flatMap(k=>Object.keys(k).filter(x=>!['offset','computedOffset','easing','composite'].includes(x))))]}))}};
(async()=>{const browser=await chromium.launch();let writes=0;const erros=[];
 try{
  for(const [w,h,toque] of [[1024,768,true],[375,812,true],[1440,900,false]]){
   const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:toque,deviceScaleFactor:1}),page=await ctx.newPage(),nome=w+'x'+h;
   await page.clock.install({time:new Date(T0)});page.on('pageerror',e=>erros.push(nome+': '+e.message.split('\n')[0]));
   let modo=false,previsoes=0,servidas=[];const pedidos=[];
   await ctx.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;pedidos.push(p);
    if(route.request().method()!=='GET'){writes++;return route.abort()}
    if(u.origin!==O)return route.abort();
    if(p==='/api/operacao-real'){servidas.push(modo);if(modo==='falha')return route.fulfill({status:503,json:{}});
     const agora=await page.evaluate(()=>Date.now()),v=fixture(agora);
     if(modo==='ifood')v.delivery={status:'OBSERVED_PARTIAL',actions:false,orders:[{codigo_curto:'1234',prazo:{claim:'READY_TO_PICKUP',ready:agora-5000,latest:agora-5000,inicio:T0-38*60_000,kind:'PROVIDER_RECORDED_TIMING',deadline:null,physical:null},gestor:{classe:null,em:null,estado:'UNKNOWN',evento:null},observado_em:agora-2000,turno:'JANTAR',retido:false,itens:[]}]};
     return route.fulfill({json:v})}
    if(p==='/api/previsao-diaria'){previsoes++;return route.fulfill({json:previsao})}
    if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
    const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));
    if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':TIPO(p)})});
   const novaLeitura=async marca=>{modo=marca;const antes=servidas.length;for(let i=0;i<60;i++){await page.clock.runFor(1000);await page.waitForTimeout(60);if(servidas.slice(antes).includes(marca))break}
    await page.waitForTimeout(600);return {servida:servidas.slice(antes).includes(marca),leitura:await page.evaluate(()=>document.body.dataset.leitura)}};
   const foto=async s=>{if(shots)await page.screenshot({path:path.join(shots,'tata-'+nome+'-'+s+'.png')})};
   await page.goto(BASE+'delivery');await page.waitForTimeout(1500);
   // Recolhido: a Kai no topo, viva e calada.
   const b=await page.evaluate(()=>{const e=document.getElementById('tata-perguntar');if(!e)return null;const r=e.getBoundingClientRect(),k=e.querySelector('.tata-kai'),cv=k?.querySelector('.tata-kai__arte');
    const px=cv?cv.getContext('2d').getImageData(cv.width>>1,cv.height>>1,1,1).data:[0,0,0,0];
    return {w:r.width,h:r.height,dentro:r.right<=innerWidth+1&&r.left>=0&&r.top>=0,rolagem:document.documentElement.scrollWidth>innerWidth+1,rotulo:e.getAttribute('aria-label'),kai:k?.dataset.kai,oculta:k?.getAttribute('aria-hidden'),
     arte:cv?.dataset.arte,tam:cv?cv.width+'x'+cv.height:null,carregada:px[3]>0,anima:document.getAnimations().filter(a=>a.effect?.target?.closest?.('#tata-perguntar')).length,aberta:document.getElementById('tata-conversa')?.open,
     laco:document.getAnimations().filter(a=>a.effect?.target?.closest?.('#tata-perguntar')&&a.effect.getTiming().iterations===Infinity).map(a=>({n:a.animationName,props:[...new Set(a.effect.getKeyframes().flatMap(k=>Object.keys(k).filter(x=>!['offset','computedOffset','easing','composite'].includes(x))))]}))}});
   t(nome+': Kai no topo como botão "Perguntar à Tatá", ≥ 48 px, dentro da tela', b&&b.w>=48&&b.h>=48&&b.dentro&&b.rotulo==='Perguntar à Tatá'&&b.oculta==='true',b);
   t(nome+': arte da Kai desenhada a partir dos bytes da Academia (concentrada, quadro no tamanho de exibição)', b&&b.carregada&&b.arte==='concentrado'&&b.tam==='60x60',b);
   t(nome+': nenhuma imagem buscada como arquivo; só os módulos das expressões usadas', !pedidos.some(u=>/\.webp/.test(u))&&pedidos.some(u=>/kai\/arte-concentrado\.js$/.test(u))&&!pedidos.some(u=>/kai\/arte-feliz\.js$/.test(u)),pedidos.filter(u=>/kai|webp/.test(u)));
   // 09/12 (reformulação da Kai): continua viva (anima>0), mas o ambiente em laço é só de opacidade — nada de transform
   // infinito tremendo no topo da tela; o corpo da Kai só se mexe quando o estado muda.
   t(nome+': recolhido, a Kai observa a operação (atenção → concentrada) e está viva, com ambiente só de opacidade', b&&!b.aberta&&b.kai==='observe'&&b.anima>0&&b.laco.length>0&&b.laco.every(x=>x.props.length>0&&x.props.every(p=>p==='opacity')),b);
   t(nome+': sem rolagem horizontal com a Kai', b&&!b.rolagem,b);
   const balao0=await page.evaluate(()=>{const e=document.getElementById('tata-assistente');if(!e||e.hidden)return null;const s=getComputedStyle(e);return {texto:e.textContent,bg:s.backgroundColor,pos:s.position}});
   t(nome+': balão aprovado continua igual (creme/crítico, fixo) e avisa o 1234', balao0&&['rgb(234, 229, 217)','rgb(244, 214, 204)'].includes(balao0.bg)&&balao0.pos==='fixed'&&/1234/.test(balao0.texto),balao0);
   await foto('recolhido');
   // Aberto: síntese primeiro.
   await page.click('#tata-perguntar');await page.waitForTimeout(500);
   let d=await page.evaluate(medir);
   t(nome+': abre com a síntese do turno antes de tudo', d?.aberta&&['atencao','critico'].includes(d.estado)&&d.sintese.length>3&&d.detalhe.length>10&&/^Fazer · /.test(d.fazer)&&d.estadoTxt!=='Sem leitura',d);
   t(nome+': painel dentro da tela, sem rolagem lateral, campo de pergunta visível', d.dentro&&!d.rolagemLateral&&d.campoVisivel&&(w>640?d.largura<=470:d.largura>=w-1),d);
   t(nome+': alvos ≥ 48 px e texto ≥ 14 px no painel', !d.peq.length&&!d.menores.length,{peq:d.peq,menores:d.menores.slice(0,6)});
   t(nome+': contexto do setor (Delivery) e da leitura', /^ · leitura das \d\d:\d\d$|^Delivery · leitura das \d\d:\d\d$/.test(d.contexto)&&d.contexto.startsWith('Delivery'),d.contexto);
   // 08/12 (item 12 do César): a Kai não é painel de indicadores; sem a faixa, e nenhum número quebrado no painel inteiro.
   t(nome+': sem faixa de indicadores no painel, nenhum número quebrado', !d.sinais.length&&!/NaN|undefined|\bnull\b/.test(d.topo+d.texto),d.sinais);
   t(nome+': quatro perguntas sugeridas pelo que está acontecendo, foco na primeira', d.sugestoes.length===4&&new Set(d.sugestoes).size===4&&d.foco===d.sugestoes[0]&&!d.sugestoes.includes('atencao'),d);
   t(nome+': resposta inicial "O que merece minha atenção agora?"', d.titulo==='O que merece minha atenção agora?'&&d.pressionada==='atencao'&&d.tipos.length>0,d);
   t(nome+': Kai do painel concentrada/indicando, nunca feliz com problema', ['observe','point'].includes(d.kaiPainel)&&d.kaiTopo==='observe',d);
   await foto('aberto');
   const mais=Number((d.detalhe.match(/Mais (\d+) pontos? de atenção/)||[0,0])[1]);
   t(nome+': os outros pontos aparecem quietos sob a síntese (até três, na ordem), cada um ≥ 48 px', d.fila.length===Math.min(3,mais)&&d.fila.every((x,i)=>x.p===String(i+1)&&x.t.trim().length>3&&x.h>=48)&&d.filaRotulo==='Também pedem atenção',{mais,fila:d.fila});
   t(nome+': números da resposta em fonte mono tabular', d.mono.n>0&&/Mono/.test(d.mono.ff)&&/tabular-nums/.test(d.mono.tab),d.mono);
   t(nome+': fontes e legenda recolhidas em "Como a Tatá sabe"', d.como&&!d.como.aberto&&!d.como.fontesVisiveis,d.como);
   t(nome+': painel aberto sem laço de transform (só opacidade em laço)', d.laco.every(x=>x.props.every(p=>p==='opacity')),d.laco);
   if(d.fila.length){const alvo=d.fila[0];await page.click('[data-c=fila] [data-p="1"]');await page.waitForTimeout(300);const d1=await page.evaluate(medir);
    t(nome+': tocar num ponto abre o próprio ponto (o que foi visto e o que fazer)', d1.titulo===alvo.t.trim()&&d1.tipos[0]==='fato'&&d1.tipos.every(x=>['fato','acao'].includes(x))&&d1.pressionada===null&&!/undefined|NaN/.test(d1.texto),{alvo,titulo:d1.titulo,tipos:d1.tipos});
   }
   if(await page.$('#tata-conversa .tata-painel__como>summary'))await page.click('#tata-conversa .tata-painel__como>summary');await page.waitForTimeout(150);const dc=await page.evaluate(medir);
   t(nome+': "Como a Tatá sabe" abre e mostra as fontes desta leitura, com alvos ≥ 48 px e texto ≥ 14 px', dc.como?.aberto&&dc.como.fontesVisiveis&&!dc.peq.length&&!dc.menores.length,{como:dc.como,peq:dc.peq,menores:dc.menores.slice(0,6)});
   await foto('como-sabe');
   // Pergunta sugerida.
   // 11/12 (César, toque fluido): a pergunta tocada fica no mesmo lugar, só marcada; as outras não andam.
   const s0=d.sugestoes[0],antes=d.sugestoes.join();await page.click('[data-c=sugestoes] [data-q='+s0+']');await page.waitForTimeout(250);d=await page.evaluate(medir);
   const marcada=await page.evaluate(()=>[...document.querySelectorAll('[data-c=sugestoes] [data-q][aria-pressed=true]')].map(b=>b.dataset.q));
   t(nome+': pergunta sugerida responde, fica no mesmo lugar e marcada', d.pressionada===s0&&d.tipos.length>0&&d.sugestoes.join()===antes&&marcada.join()===s0,{d,marcada});
   // Todas as perguntas.
   await page.click('#tata-conversa summary');await page.waitForTimeout(200);
   await page.click('nav [data-q=antecipar]');await page.waitForTimeout(400);d=await page.evaluate(medir);
   t(nome+': previsão do dia lida do motor e marcada como previsão (tracejada)', previsoes>=1&&d.titulo.startsWith('O que')&&d.nPrev>=1&&d.tracejada&&/Previsão do dia \(modelo R85/.test(d.texto),{previsoes,d});
   await foto('antecipar');
   for(const q of ['problema','tempo','praca','priorizar','motoboys','mudou','demanda','comparar','atraso','montagem']){await page.click('nav [data-q='+q+']');await page.waitForTimeout(120);d=await page.evaluate(medir);
    t(nome+': pergunta '+q+' responde com itens tipados', d.pressionada===q&&d.tipos.length>0&&d.tipos.every(x=>['fato','estimativa','previsao','acao','limite'].includes(x))&&!/undefined|NaN/.test(d.texto),d)}
   await page.fill('#tata-conversa-texto','Vamos precisar de mais motoboys?');await page.press('#tata-conversa-texto','Enter');await page.waitForTimeout(200);d=await page.evaluate(medir);
   t(nome+': pergunta escrita de outro jeito cai em motoboys e mostra o que foi perguntado', d.titulo==='Temos motoboys suficientes?'&&/Você perguntou: “Vamos precisar de mais motoboys\?”/.test(d.texto)&&/retorno/.test(d.texto),d);
   await page.fill('#tata-conversa-texto','qual a senha do wi-fi?');await page.press('#tata-conversa-texto','Enter');await page.waitForTimeout(200);d=await page.evaluate(medir);
   t(nome+': fora do repertório, não inventa', d.tipos.every(x=>x==='limite')&&d.tipos.length>0,d);
   await page.click('nav [data-q=priorizar]');await page.waitForTimeout(200);
   // Atualização durante a interação: nada que não mudou é reescrito; texto digitado, foco, rolagem e sugestões ficam.
   await page.fill('#tata-conversa-texto','Qual praça');await page.focus('#tata-conversa-texto');
   await page.evaluate(()=>{const c=document.querySelector('#tata-conversa [data-c=corpo]');c.scrollTop=Math.min(60,c.scrollHeight-c.clientHeight);window.__rol=c.scrollTop;
    const d=document.getElementById('tata-conversa'),obs=(sel,k)=>{window[k]=0;new MutationObserver(m=>window[k]+=m.length).observe(d.querySelector(sel),{childList:true,subtree:true,characterData:true})};
    window.__html=d.querySelector('[data-c=resposta]').innerHTML;window.__tit=d.querySelector('[data-c=titulo]').textContent;window.__sug=d.querySelector('[data-c=sugestoes]').innerHTML;
    obs('[data-c=resposta]','__mr');obs('[data-c=titulo]','__mt');obs('[data-c=sugestoes]','__ms')});
   const lt=await novaLeitura(false);await page.clock.runFor(16_000);await page.waitForTimeout(500);
   const sp=await page.evaluate(()=>{const d=document.getElementById('tata-conversa'),c=d.querySelector('[data-c=corpo]');
    return {aberta:d.open,mr:window.__mr,mt:window.__mt,ms:window.__ms,igualR:d.querySelector('[data-c=resposta]').innerHTML===window.__html,igualT:d.querySelector('[data-c=titulo]').textContent===window.__tit,
     igualS:d.querySelector('[data-c=sugestoes]').innerHTML===window.__sug,valor:document.getElementById('tata-conversa-texto').value,foco:document.activeElement?.id,rol:c.scrollTop,rol0:window.__rol}});
   t(nome+': controle: leituras novas chegaram com o painel aberto', lt.servida&&lt.leitura==='atual',lt);
   t(nome+': leitura nova com a mesma resposta não reescreve (sem piscar)', sp.aberta&&(sp.igualR?sp.mr===0:sp.mr>0)&&(sp.igualT?sp.mt===0:sp.mt>0),sp);
   t(nome+': sugestões não trocam de lugar durante a leitura', sp.igualS&&sp.ms===0,sp);
   t(nome+': texto digitado, foco e rolagem ficam onde estavam', sp.valor==='Qual praça'&&sp.foco==='tata-conversa-texto'&&Math.abs(sp.rol-sp.rol0)<=1,sp);
   await page.keyboard.press('Escape');await page.waitForTimeout(200);
   const fe=await page.evaluate(()=>({aberta:document.getElementById('tata-conversa').open,foco:document.activeElement?.id,exp:document.getElementById('tata-perguntar').getAttribute('aria-expanded')}));
   t(nome+': Esc recolhe e devolve o foco à Kai', !fe.aberta&&fe.foco==='tata-perguntar'&&fe.exp==='false',fe);
   // Ciclo de vida: o iFood diz pronto; a lista do Gestor e a TV de motoboys ainda mostram preparo.
   const l1=await novaLeitura('ifood');t(nome+': controle: leitura com o Pronto do iFood servida e atual',l1.servida&&l1.leitura==='atual',l1);
   const b1=await page.evaluate(()=>{const e=document.getElementById('tata-assistente');return e&&!e.hidden?e.textContent:''});
   t(nome+': depois do Pronto, o balão não fala mais do 1234 na leitura seguinte', !/1234/.test(b1),b1);
   const l2=await novaLeitura(false);t(nome+': controle: leitura sem o iFood servida e atual',l2.servida&&l2.leitura==='atual',l2);
   const b2=await page.evaluate(()=>{const e=document.getElementById('tata-assistente');return e&&!e.hidden?e.textContent:''});
   t(nome+': leitura seguinte sem o iFood não ressuscita o aviso do 1234', !/1234/.test(b2),b2);
   await page.click('#tata-perguntar');await page.waitForTimeout(300);d=await page.evaluate(medir);
   t(nome+': no painel, o 1234 também saiu (síntese e resposta)', !/1234/.test(d.texto)&&!/1234/.test(d.topo),{texto:d.texto,topo:d.topo});
   await page.keyboard.press('Escape');await page.waitForTimeout(100);
   // Sem leitura: a Kai se apaga, nada de "tudo bem", nenhum número.
   modo='falha';for(let i=0;i<70;i++){await page.clock.runFor(1000);await page.waitForTimeout(30)}await page.waitForTimeout(600);
   await page.click('#tata-perguntar');await page.waitForTimeout(400);d=await page.evaluate(medir);
   const ab=await page.evaluate(()=>{const d=document.getElementById('tata-conversa'),c=d.querySelector('[data-c=corpo]'),h=d.querySelector('[data-c=resposta] h3').getBoundingClientRect(),r=c.getBoundingClientRect();return {rol:c.scrollTop,todas:d.querySelector('.tata-painel__todas').open,como:d.querySelector('.tata-painel__como')?.open,h3:h.top>=r.top-1&&h.bottom<=r.bottom+1}});
   t(nome+': reabrir começa do topo, com a lista completa e "Como a Tatá sabe" recolhidos', ab.rol===0&&!ab.todas&&ab.como===false&&ab.h3,ab);
   t(nome+': sem leitura: estado próprio, Kai apagada, nenhum número, nada de normalidade', d.estado==='sem_leitura'&&d.kaiTopo==='ausente'&&d.kaiPainel==='ausente'&&!d.sinais.length&&!/tudo bem|fluindo|tranquil/i.test((d.topo+d.texto).replace(/Não dá para dizer que está tudo bem/g,'')),d);
   await foto('sem-leitura');await page.keyboard.press('Escape');
   const l3=await novaLeitura(false);await page.clock.runFor(3000);await page.waitForTimeout(600);
   await page.click('#tata-perguntar');await page.waitForTimeout(400);d=await page.evaluate(medir);await page.keyboard.press('Escape');
   t(nome+': leitura volta e a Kai segue o estado da operação', l3.servida&&d.estado!=='sem_leitura'&&d.kaiTopo===(['atencao','critico'].includes(d.estado)?'observe':'idle')&&d.sintese.trim().length>0&&!/sem leitura/i.test(d.sintese),{l3,estado:d.estado,kai:d.kaiTopo,sintese:d.sintese,detalhe:d.detalhe,sinais:d.sinais});
   if(w===1440)console.log('depois da volta: '+d.estado+' · '+d.sintese+' — '+d.detalhe+' · '+d.sinais.join(' | ')+' · Kai '+d.kaiTopo);
   if(w===1024){await page.goto(BASE+'agora');await page.waitForTimeout(1200);await page.click('#tata-perguntar');await page.waitForTimeout(300);d=await page.evaluate(medir);
    t(nome+': no Agora, setor Produção, sem alerta que é só da expedição', d.contexto.startsWith('Produção')&&!/Prontos parados/.test(d.topo+d.texto),d);await page.keyboard.press('Escape');
    await page.goto(BASE+'delivery&estacao=touch-delivery');await page.waitForTimeout(1200);
    const tb=await page.evaluate(()=>{const r=document.getElementById('tata-perguntar').getBoundingClientRect();return {h:r.height,w:r.width,touch:document.body.classList.contains('estacao-touch')}});
    t(nome+': estação touch: Kai com ≥ 56 px', tb.touch&&tb.h>=56&&tb.w>=56,tb);
    await page.click('#tata-perguntar');await page.waitForTimeout(400);d=await page.evaluate(medir);
    t(nome+': estação touch: painel dentro da tela, alvos ≥ 48 px', d.dentro&&!d.peq.length&&!d.menores.length,d);
    await foto('touch-delivery')}
   await ctx.close()}
  // Movimento reduzido: nada se anima (Kai e painel).
  const ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,reducedMotion:'reduce'}),page=await ctx.newPage();await page.clock.install({time:new Date(T0)});
  page.on('pageerror',e=>erros.push('reduzido: '+e.message.split('\n')[0]));
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;if(route.request().method()!=='GET'){writes++;return route.abort()}if(u.origin!==O)return route.abort();
   if(p==='/api/operacao-real')return route.fulfill({json:fixture(await page.evaluate(()=>Date.now()))});if(p.startsWith('/api/'))return route.fulfill({status:404,json:{}});
   const file=path.join(root,p==='/operacao-real'?'operacao-real.html':decodeURIComponent(p.slice(1)));if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({path:file,contentType:p==='/operacao-real'?'text/html':TIPO(p)})});
  await page.goto(BASE+'delivery');await page.waitForTimeout(1500);await page.click('#tata-perguntar');await page.waitForTimeout(400);
  const an=await page.evaluate(()=>document.getAnimations().filter(a=>a.effect?.target?.closest?.('.tata-kai,#tata-conversa,#tata-perguntar')).map(a=>a.animationName||a.constructor.name));
  t('movimento reduzido: Kai e painel não se animam', an.length===0,an);await ctx.close();
  t('nenhuma escrita saiu', writes===0,writes);
  t('nenhum erro de página', !erros.length,erros);
 }finally{await browser.close()}
 console.log((ok===n?'APROVADO ':'REPROVADO ')+ok+'/'+n);process.exitCode=ok===n?0:1})();
