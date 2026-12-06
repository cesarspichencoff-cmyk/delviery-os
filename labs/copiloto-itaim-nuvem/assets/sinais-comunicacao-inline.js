/*
 * Faixa integrada do Copiloto Itaim — sinais, mensagens, observações e ações.
 * Não cria rota/menu. Não envia comandos ao iFood.
 * Avisos "atividade de chat" NÃO afirmam mensagem sem resposta: o Gestor só fornece prévia.
 */
(function(){
'use strict';
const GRUPOS={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',
  enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',
  bar_bebidas:'Bar',montagem_outros:'Montagem',sobremesa:'Sobremesas'};
const id='copiloto-faixa-operacional-itaim',css='/sinais-comunicacao-inline.css';
const validKey=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const clean=x=>typeof x==='string'?x.trim():'';
const age=(iso,now)=>{const n=Date.parse(iso||'');return Number.isFinite(n)?now-n:Infinity};
const recent=(o,now)=>o?.disponivel===true&&o.leitura_velha!==true&&
  o.conferencia_ativa!==false&&Array.isArray(o.pedidos)&&
  age(o.gravado_em,now)>=-60000&&age(o.gravado_em,now)<=120000;
const urgentMessage=t=>/(alerg|intoler|gl[uú]ten|lactose|cancela|troca|alterar|endere[cç]o|errad|faltou|n[aã]o receb|problema|reclama|urgente|atras)/i.test(t);
const sentByStore=t=>/Seu pedido foi separado em [0-9]+ sacolas/i.test(t);
const unique=(a)=>[...new Set(a.filter(Boolean))];
function notesFor(o){
 const lookup=new Map(),raw=new Map();
 for(const p of o.pedidos||[])if(validKey(p.chave_gestor)&&p.ativo===true){
   if(lookup.has(p.chave_gestor)){lookup.delete(p.chave_gestor);continue}
   lookup.set(p.chave_gestor,p); raw.set(p.chave_gestor,[]);
   for(const [linha,i] of (p.itens||[]).entries()){
     if(clean(i.observacao))raw.get(p.chave_gestor).push({fonte:'iFood · linha na leitura '+(linha+1)+' · '+clean(i.descricao),texto:clean(i.observacao)});
     for(const n of i.observacoes||[])if(clean(n.texto))raw.get(p.chave_gestor).push({fonte:'iFood · linha na leitura '+(linha+1)+' · '+clean(i.descricao),texto:clean(n.texto)});
     if(clean(i.opcoes?.join?.(' · ')))raw.get(p.chave_gestor).push({fonte:'Opções · linha na leitura '+(linha+1)+' · '+clean(i.descricao),texto:i.opcoes.join(' · ')});
   }
   const lp=p.leitor?.pedido;
   if(lp?.retido===false&&Array.isArray(lp.observacoes_do_pedido))
     for(const t of lp.observacoes_do_pedido)if(clean(t))raw.get(p.chave_gestor).push({fonte:'Teknisa · pedido inteiro',texto:clean(t)});
 }
 const add=(i,g)=>{
  if(!lookup.has(i?.chave_gestor))return;
  const code=clean(i?.produto||i?.descricao),dst=raw.get(i.chave_gestor);
  for(const n of i.observacoes||[])if(clean(n.texto))dst.push({fonte:(g?.rotulo||'Produto')+' · '+code+' · '+clean(n.fonte),texto:clean(n.texto)});
  for(const n of i.opcoes||[])if(clean(n))dst.push({fonte:'Opção · '+code,texto:clean(n)});
  if(i.conferir_observacao===true&&!i.observacoes?.some(n=>clean(n.texto)))
    dst.push({fonte:'Fonte parcial · '+code,texto:'Há indicação de observação, mas o texto não foi disponibilizado nesta leitura.'});
 };
 for(const g of o.previa_por_praca?.grupos||[])for(const item of g.itens||[])add(item,g);
 for(const i of o.previa_por_praca?.pendentes||[])add(i,null);
 const out=[];
 for(const [key,p]of lookup){const seen=new Set(),notes=[];
  for(const n of raw.get(key)||[]){const fingerprint=n.fonte.toLowerCase()+'|'+n.texto.toLowerCase();if(seen.has(fingerprint))continue;seen.add(fingerprint);notes.push(n)}
  if(notes.length)out.push({key,codigo:p.codigo,sequencia:p.teknisa?.sequencia||null,notes,
    atraso:Number(p.preparo?.passou_min)||0});
 }
 return out.sort((a,b)=>b.atraso-a.atraso||String(a.codigo).localeCompare(String(b.codigo)));
}
function pressure(o){
 const by=new Map(),active=new Map((o.pedidos||[]).filter(p=>validKey(p.chave_gestor)&&p.ativo===true&&p.etapa==='em preparo').map(p=>[p.chave_gestor,p]));
 for(const g of o.previa_por_praca?.grupos||[]){if(!GRUPOS[g.praca])continue;
  const v=by.get(g.praca)||{nome:GRUPOS[g.praca],unidades:0,ids:new Set(),urgentes:new Set(),atrasados:new Set()};
  for(const item of g.itens||[]){const p=active.get(item.chave_gestor);if(!p||item.etapa!=='em preparo')continue;
   const n=item.quantidade;if(!Number.isSafeInteger(n)||n<1||n>9999)continue;
   v.unidades+=n;v.ids.add(p.chave_gestor);
   if(Number.isFinite(p.preparo?.passou_min)&&p.preparo.passou_min>0)v.atrasados.add(p.chave_gestor);
   if(v.atrasados.has(p.chave_gestor)||(Number.isFinite(p.preparo?.faltam_min)&&p.preparo.faltam_min<=5))
     v.urgentes.add(p.chave_gestor);
  }by.set(g.praca,v);
 }
 return [...by.values()].map(x=>({nome:x.nome,unidades:x.unidades,pedidos:x.ids.size,urgentes:x.urgentes.size,atrasados:x.atrasados.size}))
 .filter(x=>x.pedidos>0).sort((a,b)=>b.urgentes-a.urgentes||b.atrasados-a.atrasados||b.pedidos-a.pedidos);
}
function summarize(o,m,prev={},now=Date.now()){
 if(!recent(o,now))return {fresh:false,pressure:[],notes:[],messages:[],sacolas:[],ready:[],label:'Sem leitura operacional recente'};
 const known=new Map(),dup=new Set();
 for(const p of o.pedidos){if(!p.ativo||!validKey(p.chave_gestor)||!p.codigo)continue;
  const c=String(p.codigo);if(known.has(c))dup.add(c);else known.set(c,p)}
 const messages=[],newSeen={};
 if(m?.cobertura==='leitura'&&m?.proveniencia?.unit_id==='ITAIM'&&m?.proveniencia?.verified===true&&m?.proveniencia?.binding==='order+revision'&&age(m.lido_em,now)<=120000&&age(m.lido_em,now)>=-60000){
  for(const x of m.lista||[]){if(!/^[0-9]{4}$/.test(String(x.codigo||'')))continue;
   const txt=clean(x.trecho);if(!txt||sentByStore(txt))continue;
   const codigo=String(x.codigo);const p=dup.has(codigo)?null:known.get(codigo);
   // A unidade do Gestor aberto nao foi comprovada: exibir somente pedidos
   // presentes UMA vez na leitura ativa do Itaim. Nao vazar outra loja por codigo.
   if(!p||!p.revisao_gestor||x.chave_gestor!==p.chave_gestor||x.revisao_gestor!==p.revisao_gestor)continue;
   const fp=String(x.hora||'')+'|'+txt;
   newSeen[codigo]=fp;
   messages.push({codigo,hora:x.hora||null,trecho:txt,urgente:urgentMessage(txt),
     nova:prev[codigo]!==undefined&&prev[codigo]!==fp,
     key:p?.chave_gestor||null,ambigua:dup.has(codigo)});
  }
 }
 const candidates=(o.medicao_itaim?.duas_sacolas||[]).filter(x=>validKey(x.chave_gestor))
 .map(x=>({key:x.chave_gestor,codigo:o.pedidos.find(p=>p.chave_gestor===x.chave_gestor&&p.ativo)?.codigo||null}))
 .filter(x=>x.codigo);
 const ready=[...known.values()].filter(p=>p.etapa==='em preparo'&&/^[0-9]{4}$/.test(String(p.codigo))&&!dup.has(String(p.codigo))&&!!p.revisao_gestor&&p.pronto_local?.confirmado===true&&p.pronto_local?.revisao===p.revisao_gestor&&p.embalagem?.conferida===true&&p.embalagem?.revisao===p.revisao_gestor&&p.autorizacao?.pronto===true)
 .sort((a,b)=>(b.preparo?.passou_min||0)-(a.preparo?.passou_min||0)).slice(0,8)
 .map(p=>({key:p.chave_gestor,codigo:p.codigo,sequencia:p.teknisa?.sequencia||null}));
 const missingNotes=(o.previa_por_praca?.notas_gerais||[]).length>0;
 return {fresh:true,pressure:pressure(o),notes:notesFor(o),messages,
  nextSeen:newSeen,sacolas:candidates,ready,missingNotes,
  label:o.previsao_publicada?.pedidos_15m!=null?'Projeção aprovada · '+o.previsao_publicada.pedidos_15m+' pedidos em 15 min':
  'Previsão por 15 min em estudo · só carga observada'};
}
if(typeof module!=='undefined'&&module.exports)module.exports={recent,notesFor,pressure,summarize,urgentMessage};
if(typeof window==='undefined'||typeof document==='undefined')return;
let last=null,seen={},busy=false,triagem=new Map(),confirmados=new Map(); // CHAT_TRIAGEM_V1_SEM_PORTAL
const doc=document;
function elem(tag,cls,txt){const e=doc.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function linkFor(k){return '#/copiloto?unidade=ITAIM&pedido='+encodeURIComponent(k)}
function makeLink(k,text){const a=elem('a','co-pulso__link',text);a.href=linkFor(k);return a}
function line(target,text,kind){const e=elem('p','co-pulso__linha'+(kind?' co-pulso__linha--'+kind:''),text);target.append(e);return e}
function render(){
 const host=doc.querySelector('#superficie');const route=new URLSearchParams(location.hash.split('?')[1]);const visible=host&&doc.body.classList.contains('modo-itaim')&&!route.has('tela')&&['busca','fontes'].includes(route.get('menu'));
 let bar=doc.getElementById(id);if(!visible){bar?.remove();return}
 if(!bar){bar=elem('section','co-pulso');bar.id=id;bar.setAttribute('aria-label','Sinais de operação, chat e observações');
  const target=host.querySelector('.turno-conteudo');if(!target)return;target.append(bar);
  bar.addEventListener('click',evt=>{
   const botao=evt.target.closest?.('button[data-chat-conferir]');
   if(!botao)return;
   const codigo=botao.dataset.chatConferir;
   const marca=triagem.get(codigo);if(!marca)return;
   confirmados.set(codigo,marca);triagem.delete(codigo);
   // Conferido apenas no Copiloto: nao le nem responde no Gestor.
   render();
  });
 }
 const s=summarize(last?.o,last?.m,last?.previous||{});
 bar.replaceChildren();
 const head=elem('div','co-pulso__head');
 head.append(elem('strong','', 'Comunicação e observações'),elem('span','co-pulso__status',s.label));
 const manual=elem('a','co-pulso__link','Manual ilustrado · validação');
 manual.href='/manual/MANUAL_COPILOTO_ITAIM_ILUSTRADO_20261123.pdf';manual.target='_blank';manual.rel='noopener noreferrer';
 if(!doc.getElementById('aviso-homologacao'))head.append(manual);
 bar.append(head);
 if(!s.fresh){line(bar,'Leitura indisponível ou antiga. Sem alertas de clientes ou produção confirmados.');return}
 const pressure=elem('div','co-pulso__pressao');
 if(s.pressure.length){for(const p of s.pressure.slice(0,5)){
  const chip=elem('span','co-pulso__chip'+(p.urgentes?' co-pulso__chip--critico':''),p.nome+' · '+p.pedidos+' '+(p.pedidos===1?'pedido':'pedidos')+' · '+p.unidades+' '+(p.unidades===1?'item':'itens')+(p.atrasados?' · '+p.atrasados+' '+(p.atrasados===1?'atrasado':'atrasados'):''));
  pressure.append(chip)}
 }else line(pressure,'Sem carga por praça comprovada nesta leitura.');
 bar.append(pressure);
 const chat=elem('section','co-pulso__bloco');
 chat.append(elem('h3','', 'Chat de clientes · prévias'));
 const emAnalise=m=>triagem.get(m.codigo)===s.nextSeen?.[m.codigo];
 const revisar=s.messages.filter(emAnalise);
 if(revisar.length){
   const aviso=elem('p','co-pulso__avisos-status',revisar.length+' '+(revisar.length===1?'conversa para conferir':'conversas para conferir')+' no Gestor');
   aviso.setAttribute('role','status');chat.append(aviso);
 }
 const abrir=elem('a','co-pulso__link','Abrir conversas no Gestor');
 abrir.href='https://gestordepedidos.ifood.com.br/#/home/order-display/expedition';
 abrir.target='_blank';abrir.rel='noopener noreferrer';chat.append(abrir);
 if(s.messages.length){
  const lst=elem('ul','co-pulso__lista');
  const ordenadas=s.messages.slice().sort((a,b)=>Number(emAnalise(b))-Number(emAnalise(a)));
  for(const m of ordenadas.slice(0,20)){
   const pendente=emAnalise(m);
   const li=elem('li','co-pulso__mensagem'+(m.urgente?' co-pulso__mensagem--urgente':'')+(pendente?' co-pulso__mensagem--revisar':''));
   li.append(elem('b','', '#'+m.codigo+(pendente?' · REVISAR':m.nova?' · atividade nova':'')+(m.urgente?' · ATENÇÃO':'')+(m.hora?' · '+m.hora:'')));
   li.append(elem('span','',m.trecho));
   if(m.key)li.append(makeLink(m.key,'Abrir pedido'));
   else li.append(elem('small','',m.ambigua?'Código repetido: vínculo não confirmado':'Pedido não localizado na leitura'));
   if(pendente){
     const botao=elem('button','co-pulso__conferi','Conferi no Gestor');botao.type='button';
     botao.dataset.chatConferir=m.codigo;
     botao.setAttribute('aria-label','Marcar prévia do pedido '+m.codigo+' como conferida apenas neste Copiloto');
     li.append(botao);
   }
   lst.append(li);
  }
  chat.append(lst);
  line(chat,'“Conferi no Gestor” limpa apenas o aviso nesta tela. Não marca como lida, não envia resposta nem encerra conversa no iFood.');
  line(chat,'A prévia não confirma remetente ou ausência de resposta. Para urgências, abra a conversa completa.');
 }else line(chat,last?.m?.cobertura==='leitura'?'Nenhuma prévia vinculada de forma única a pedido ativo do Itaim. Isso não prova que todas as conversas foram respondidas.':'Chat sem identidade forte e unidade comprovada no servidor; confira no Gestor. Não presume ausência de mensagens.');
 bar.append(chat);
 const notes=elem('section','co-pulso__bloco');notes.append(elem('h3','', 'Observações · texto visível'));
 if(s.notes.length){
  const lst=elem('ul','co-pulso__lista co-pulso__lista--notas');
  for(const x of s.notes){const li=elem('li','co-pulso__nota');
   li.append(makeLink(x.key,'#'+x.codigo+(x.sequencia?' · Teknisa '+x.sequencia:'')));
   for(const n of x.notes){const div=elem('div','co-pulso__nota-texto');div.append(elem('small','',n.fonte),elem('span','',n.texto));li.append(div)}
   lst.append(li)}
  notes.append(lst);
 }else line(notes,s.missingNotes?'A fonte marcou observações, mas não forneceu textos completos.':'Nenhuma observação textual apareceu na fonte atual.');
 bar.append(notes);
 const controls=elem('section','co-pulso__bloco co-pulso__bloco--acoes');
 controls.append(elem('h3','', 'Sacolas e Pronto · confirmação humana'));
 const quick=elem('div','co-pulso__atalhos');
 if(s.sacolas.length){
  const a=elem('a','co-pulso__link',s.sacolas.length+' '+(s.sacolas.length===1?'pedido previsto':'pedidos previstos')+' para duas sacolas · abrir a lista completa');
  a.href='#/copiloto?unidade=ITAIM&menu=sacolas';quick.append(a);
  const candidates=elem('div','co-pulso__ready');candidates.append(elem('span','','Sacolas · só depois da conferência física:'));
  const acoes=window.__copilotoAcoes,orders=last?.o?.pedidos||[];
  for(const v of s.sacolas.slice(0,8)){
    const p=orders.find(x=>x.chave_gestor===v.key&&x.ativo);
    const box=elem('div','co-pulso__ready-item');box.append(makeLink(v.key,'#'+v.codigo));
    if(!p){candidates.append(box);continue}
    const entry=acoes?.livro?.entradas?.get('volumes:'+v.key);
    const sent=entry?.avisos?.some(x=>x.estado==='enviado'&&x.n===2&&!x.correcao);
    if(sent){box.append(elem('small','','Aviso de 2 sacolas enviado'));candidates.append(box);continue}
    if(entry?.conferidas===2&&entry?.estado!=='revisao_mudou'){
      box.append(elem('small','','2 sacolas conferidas'));
      const pending=entry.avisos?.at(-1);
      if(pending?.n===2&&!pending.correcao&&['previa','pendente'].includes(pending.estado)&&
         (!p.revisao_gestor||entry.revisao===p.revisao_gestor)){
        box.append(elem('small','','Aviso para revisão na ficha · envio automático bloqueado'));
      }
    }else{
      const b=elem('button','co-pulso__confirmar-sacola','Conferi 2 sacolas');b.type='button';
      b.dataset.conferirVolumes='';b.dataset.chave=v.key;b.dataset.n='2';box.append(b)
    }
    candidates.append(box)
  }
  quick.append(candidates)
 }else quick.append(elem('span','','Duas sacolas · sem previsão confirmada nesta leitura.'));
 const info=elem('small','','Após a conferência, use a lista de sacolas para revisar o aviso. Envio automático não liberado neste ambiente.');
 quick.append(info);
 if(s.ready.length){const small=elem('div','co-pulso__ready');small.append(elem('span','', 'Pronto — somente após conferir o pedido inteiro:'));
   for(const p of s.ready){const x=elem('div','co-pulso__ready-item');x.append(makeLink(p.key,'#'+p.codigo));
    x.append(elem('small','','Pronto depende de autorização do servidor'));small.append(x)}
   quick.append(small)}
 controls.append(quick);bar.append(controls);
}
async function update(){
 if(busy||doc.hidden)return;
 busy=true;
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),10000);
 try{
  // Reutiliza a leitura de chat já obtida pelo canal existente; não abre a gaveta outra vez.
  const orders=await fetch('/api/copiloto?unit_id=ITAIM&pedidos=1',{cache:'no-store',headers:{accept:'application/json'},signal:ctl.signal})
    .then(r=>r.ok?r.json():null).catch(()=>null);
  const atual=window.__copilotoAcoes?.mensagens||null;
  const messages=atual?.cobertura==='previa' ? {
    cobertura:'leitura',lista:Array.isArray(atual.previas)?atual.previas:[],
    lido_em:Number.isFinite(atual.lido_em)?new Date(atual.lido_em).toISOString():null,
    proveniencia:atual.proveniencia?.unit_id==='ITAIM'&&atual.proveniencia?.verificada_servidor===true&&atual.proveniencia?.vinculo==='chave+revisao'?{unit_id:'ITAIM',verified:true,binding:'order+revision'}:null
  } : null;
  const o=orders?.operacao_ifood||null;
  if(o){const summary=summarize(o,messages,seen);if(summary.fresh){
    const presentes=new Set();
    for(const msg of summary.messages){
      const marca=summary.nextSeen?.[msg.codigo];if(!marca)continue;
      presentes.add(msg.codigo);
      if(triagem.has(msg.codigo)&&triagem.get(msg.codigo)!==marca)triagem.delete(msg.codigo);
      if((msg.urgente||msg.nova)&&confirmados.get(msg.codigo)!==marca)triagem.set(msg.codigo,marca);
    }
    for(const codigo of triagem.keys())if(!presentes.has(codigo))triagem.delete(codigo);
    // Reconhecimento fica apenas nesta sessao de tela: nao armazena texto de clientes.
    last={o,m:messages,previous:{...seen}};if(summary.nextSeen)seen={...seen,...summary.nextSeen};}
   else{last={o:null,m:null}}}
  else{last={o:null,m:null}}
 }finally{clearTimeout(timer);busy=false;render()}
}
const link=elem('link');link.rel='stylesheet';link.href=css;doc.head.append(link);
const observer=new MutationObserver(()=>{if(!doc.getElementById(id)&&doc.querySelector('#superficie'))render()});
const root=doc.querySelector('#superficie')||doc.body;observer.observe(root,{childList:true,subtree:true});
window.addEventListener('online',()=>{render();void update()});
window.addEventListener('hashchange',()=>setTimeout(render,80));
doc.addEventListener('visibilitychange',()=>{if(!doc.hidden)void update()});
setInterval(()=>{render();if(doc.body.classList.contains('modo-itaim'))void update()},45000);
setTimeout(()=>{render();if(doc.body.classList.contains('modo-itaim'))void update()},1200);
})();