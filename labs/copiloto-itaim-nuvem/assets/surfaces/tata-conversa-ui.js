// Assistente Tatá (08/12, revisão t): a Kai, tartaruga da TATÁ Academia, no topo da tela e num painel de copiloto.
// No topo, a Kai fica presente e calada: respira, pisca de vez em quando e muda de expressão só quando o estado da operação
// muda (nada de notificação nova: os balões aprovados não mudam). Tocada, abre o painel: a leitura do turno numa frase,
// os indicadores do setor, a resposta, perguntas que mudam com a operação, campo para escrever e as fontes desta leitura.
// Tudo vem de tata-conversa.js (determinístico, local, sem IA paga). Estabilidade: um panorama por leitura, calculado
// quando o navegador está ocioso; cada parte só é reescrita se o texto mudou; as sugestões só mudam quando a pessoa
// abre o painel ou pergunta; foco, texto digitado e rolagem ficam onde estavam. A previsão do dia é lida do motor
// preditivo já publicado (/api/previsao-diaria) quando o painel abre, no máximo a cada 10 min, sempre marcada.
// 09/12 (reformulação da Kai, César): uma atenção soberana e uma ação no topo; logo abaixo, no máximo três outros pontos,
// quietos, cada um tocável (abre o próprio ponto, com a ação dele); números da resposta em fonte mono, tabular; fontes e
// legenda recolhidas em "Como a Tatá sabe" (nada some: só não ocupa a tela). Movimento só quando o estado muda: a
// frase que mudou se acende uma vez; a Kai não tem mais laço de transform (ambiente só de opacidade). O motor é o mesmo.
import {PERGUNTAS,panorama,responder,previsaoDoDia,reservasDoDia,sintese,sinais,sugestoes,criarMemoriaTurno} from './tata-conversa.js';
import {kaiHTML,controlarKai,kaiDaOperacao} from './tata-kai.js';
import {real as relogioReal} from './relogio-leitura.js';

const ROTULO={fato:'Agora',estimativa:'Estimativa',previsao:'Previsão',acao:'Fazer',limite:'Limite'};
const SETOR={delivery:'Delivery',producao:'Produção',salao:'Salão',gerencia:'Gerência'};
const ESTADO={sem_leitura:'Sem leitura',parcial:'Leitura parcial',calmo:'Tranquilo',atencao:'Atenção',critico:'Crítico'};
const RANK={sem_leitura:0,parcial:0,calmo:0,atencao:1,critico:2};
const PREVISAO_MS=10*60_000,CONCLUSAO_MS=6000,CONFERIR_MS=1600;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=h=>h.replace(/&#\d+;|(?<![\p{L}\d])(\d+(?:[.,:]\d+)*)/gu,(m,d)=>d?'<span class="tata-num">'+d+'</span>':m);
const hora=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(t);
const ocioso=f=>(globalThis.requestIdleCallback?globalThis.requestIdleCallback(f,{timeout:1500}):setTimeout(f,30));
const SETA='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const XIS='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/** HTML de uma resposta (exportado para teste). */
export function respostaView(r,perguntaLivre=null){
 return (perguntaLivre?'<p class="tata-resposta__voce">Você perguntou: “'+esc(perguntaLivre)+'”</p>':'')+'<h3>'+esc(r.titulo)+'</h3><ul class="tata-conversa__itens">'+r.itens.map((x,i)=>'<li data-tipo="'+esc(x.tipo)+'"><span'+(i&&r.itens[i-1].tipo===x.tipo?' data-rep':'')+'>'+esc(ROTULO[x.tipo]??x.tipo)+'</span><p>'+num(esc(x.texto))+'</p></li>').join('')+'</ul>';
}
/** Os outros pontos de atenção (até três, na ordem do motor): quietos, cada um tocável. */
export function filaView(ps){return (ps??[]).slice(1,4).map((p,i)=>'<li data-nivel="'+esc(p.nivel)+'"><button type="button" data-p="'+(i+1)+'" aria-label="'+esc(p.titulo)+'. '+esc(p.detalhe)+'"><span>'+esc(p.titulo)+'</span></button></li>').join('')}
/** O próprio ponto, como resposta: o que foi visto e o que fazer (sem texto novo: o do motor). */
export function pontoView(p){return respostaView({titulo:p.titulo,itens:[{tipo:'fato',texto:p.detalhe},...(p.acao?[{tipo:'acao',texto:p.acao}]:[])]})}
/** Indicadores do setor, sem caixas: número e rótulo; o tom só aparece quando pede atenção. */
export function sinaisView(xs){return xs.map(x=>'<div data-tom="'+esc(x.tom)+'"><dt>'+esc(x.rotulo)+'</dt><dd>'+esc(x.valor)+'</dd></div>').join('')}
/** De onde veio cada parte desta leitura: o que chegou e o que não chegou (nada some em silêncio). */
export function fontesView(pan,previsao){
 if(pan.semLeitura)return '<span data-ok="0">Sem leitura atual</span>'+(previsao?'<span data-ok="1">Previsão do dia</span>':'');
 const L=pan.logistica,F=[['Gestor · preparo',pan.producaoLida],['TV de motoboys',L.fonteMotoboys!==null],['iFood · horários',!!pan.fluxo],['Central · rotas próprias',L.proprias!==null],
  ['Ritmo das praças',pan.temposLidos],['Montagem · Academia',pan.montagem.sacolas!==null],['Histórico do turno',!!pan.habitual],['Previsão do dia',previsao==='carregando'?null:!!pan.previsaoDia],['Reservas · Get In',previsao==='carregando'?null:!!pan.reservasDia?.hoje]];
 return F.map(([n,ok])=>'<span data-ok="'+(ok===null?'…':ok?'1':'0')+'">'+esc(n)+(ok===null?' (consultando)':'')+'</span>').join('');
}

export function ligarConversa({assistant=null,setor=()=>'producao',fetcher=(...a)=>fetch(...a),doc=globalThis.document,memoria=criarMemoriaTurno()}={}){
 if(!doc?.querySelector)return {atualizar(){},abrir(){},estado:()=>null};
 let leitura=null,agora=null,fresca=false,pergunta='atencao',livre=null,pan=null,sint=null,ultimo={},prev=null,resv=null,prevEm=0,prevBusy=false,dlg=null,btn=null,kTopo=null,kPainel=null;
 let estadoAnt=null,transitorio=null,tTrans=0,tAgenda=false,sug=[];
 const q=s=>dlg.querySelector(s);
 function montar(){
  if(dlg)return true;
  const tools=doc.querySelector('.real-header-tools');if(!tools)return false;
  btn=doc.createElement('button');btn.type='button';btn.id='tata-perguntar';btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-controls','tata-conversa');btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label','Perguntar à Tatá');
  btn.innerHTML=kaiHTML('mini')+'<span class="tata-perguntar__rotulo">Tatá</span>';
  tools.insertBefore(btn,tools.querySelector('.real-session-menu'));
  dlg=doc.createElement('dialog');dlg.id='tata-conversa';dlg.setAttribute('aria-labelledby','tata-conversa-titulo');dlg.dataset.estado='sem_leitura';
  dlg.innerHTML='<header class="tata-painel__topo"><div class="tata-painel__voz">'+kaiHTML('retrato')+'<div class="tata-painel__fala">'+
    '<p class="tata-painel__quem"><span data-c="estado">Sem leitura</span><span data-c="contexto"></span></p>'+
    '<h2 id="tata-conversa-titulo" data-c="titulo">Tatá</h2><p data-c="detalhe"></p><p class="tata-painel__fazer" data-c="fazer" hidden></p>'+
    '<ol class="tata-painel__fila" data-c="fila" aria-label="Também pedem atenção"></ol></div>'+
    '<button type="button" class="tata-painel__fechar" data-c="fechar" aria-label="Fechar">'+XIS+'</button></div>'+
    '<dl class="tata-painel__sinais" data-c="sinais"></dl></header>'+
   '<div class="tata-painel__corpo" data-c="corpo"><section class="tata-painel__resposta" data-c="resposta" aria-live="polite"></section>'+
    '<details class="tata-painel__todas"><summary>Todas as perguntas</summary><nav class="tata-conversa__perguntas" aria-label="Todas as perguntas">'+PERGUNTAS.map(p=>'<button type="button" data-q="'+p.id+'" aria-pressed="false">'+esc(p.texto)+'</button>').join('')+'</nav></details>'+
    '<details class="tata-painel__como"><summary>Como a Tatá sabe</summary><div class="tata-painel__fontes"><p>Fontes desta leitura</p><div data-c="fontes"></div></div>'+
    '<p class="tata-conversa__legenda"><b>Agora</b> visto nesta leitura · <b>Estimativa</b> pelo ritmo medido hoje · <b>Previsão</b> modelo ou histórico, não é fato · <b>Fazer</b> sugestão · <b>Limite</b> o que o sistema não sabe. A decisão é de quem está na operação.</p></details></div>'+
   '<form class="tata-painel__campo" data-c="livre"><div class="tata-painel__sugestoes" data-c="sugestoes" role="group" aria-label="Perguntas para agora"></div><div class="tata-painel__linha"><label for="tata-conversa-texto">Pergunte à Tatá</label><input id="tata-conversa-texto" type="text" maxlength="140" autocomplete="off" enterkeyhint="send" placeholder="Pergunte à Tatá sobre a operação"><button type="submit" aria-label="Enviar pergunta">'+SETA+'</button></div></form>';
  doc.body.appendChild(dlg);
  kTopo=controlarKai(btn.querySelector('.tata-kai'));kPainel=controlarKai(dlg.querySelector('.tata-kai'));
  btn.addEventListener('click',abrir);
  q('[data-c=fechar]').addEventListener('click',()=>dlg.close());
  // Toque fora do painel (no fundo escurecido) fecha; um toque num vão do próprio painel não.
  dlg.addEventListener('click',e=>{if(e.target!==dlg)return;const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dlg.close()});
  dlg.addEventListener('close',()=>{btn.setAttribute('aria-expanded','false');btn.focus?.()});
  const perguntar=(id,texto=null)=>{pergunta=id;livre=texto;desenhar(true);if(!sug.length)sug=sugestoes(pan??{semLeitura:true},pergunta);desenharSugestoes();q('[data-c=corpo]').scrollTop=0};
  dlg.addEventListener('click',e=>{const b=e.target.closest?.('[data-q]');if(b&&dlg.contains(b)){q('#tata-conversa-texto').value='';perguntar(b.dataset.q)}});
  dlg.addEventListener('click',e=>{const b=e.target.closest?.('[data-p]');if(!b||!dlg.contains(b))return;const p=sint?.problemas?.[Number(b.dataset.p)];if(!p)return;q('#tata-conversa-texto').value='';perguntar('ponto:'+p.id)});
  q('[data-c=livre]').addEventListener('submit',e=>{e.preventDefault();const i=q('#tata-conversa-texto'),t=i.value.trim();if(t){perguntar(t,t);i.value=''}});
  return true;
 }
 function calcular(){
  const s=setor(),now=agora??relogioReal();let estados=null;try{estados=assistant?.estados?.()??null}catch{}
  pan=panorama(fresca?leitura:{observed_at:leitura?.observed_at},now,{estados,setor:s,previsaoDia:prev,reservasDia:resv,memoria});sint=sintese(pan);
 }
 // Kai: o estado da operação manda; transitórios (conferir, orientar, concluir) duram pouco e nunca escondem piora.
 function kai(reagir=false){
  if(!sint)return;
  const base=kaiDaOperacao(sint.estado),tom=sint.estado,pior=base==='observe';
  kTopo?.estado(transitorio==='confirm_success'&&!pior?'confirm_success':base,{tom,reagir});
  let p=base;if(!pior||transitorio==='conference')p=transitorio??(dlg?.open&&ultimo.temAcao&&base!=='ausente'?'point':base);
  if(prevBusy&&dlg?.open)p='conference';
  kPainel?.estado(p,{tom,reagir:reagir&&dlg?.open});
 }
 function transitar(e,ms){transitorio=e;clearTimeout(tTrans);tTrans=setTimeout(()=>{transitorio=null;kai()},ms);kai()}
 function por(sel,html,chave){if(ultimo[chave]===html)return false;const el=q(sel);if(el)el.innerHTML=html;ultimo[chave]=html;return true}
 function texto(sel,t,chave){if(ultimo[chave]===t)return;const el=q(sel);if(el){el.textContent=t;el.hidden=!t}ultimo[chave]=t}
 function desenharTopo(){
  const s=sint;dlg.dataset.estado=s.estado;
  texto('[data-c=estado]',ESTADO[s.estado]??s.estado,'estado');
  texto('[data-c=contexto]',(SETOR[pan.setor]??pan.setor)+(pan.semLeitura?(pan.observado?' · última às '+hora(pan.observado):''):' · leitura das '+hora(pan.observado)),'contexto');
  texto('[data-c=titulo]',s.titulo,'titulo');texto('[data-c=detalhe]',s.detalhe,'detalhe');texto('[data-c=fazer]',s.acao?'Fazer · '+s.acao:'','fazer');
  por('[data-c=fila]',filaView(s.problemas),'fila');
  // 08/12 (homologação, item 12 do César): a Kai não é mais um painel de indicadores. A faixa de números repetia o Agora e
  // empurrava a resposta para baixo; fica vazia (o CSS :empty a esconde). sinais()/sinaisView() seguem exportados e testados.
  por('[data-c=sinais]','','sinais');
  por('[data-c=fontes]',fontesView(pan,prevBusy&&!prev?'carregando':prev),'fontes');
 }
 function desenharSugestoes(){
  por('[data-c=sugestoes]',sug.map(id=>(p=>'<button type="button" data-q="'+id+'" title="'+esc(p.texto)+'" aria-label="'+esc(p.texto)+'">'+esc(p.curto)+'</button>')(PERGUNTAS.find(p=>p.id===id))).join(''),'sug');
  // Toque fluido (11/12): as perguntas rápidas não trocam de lugar quando tocadas; a tocada só fica marcada.
  for(const b of dlg.querySelectorAll('nav [data-q],[data-c=sugestoes] [data-q]')){const on=String(b.dataset.q===pergunta);if(b.getAttribute('aria-pressed')!==on)b.setAttribute('aria-pressed',on)}
 }
 function desenhar(forcar){
  if(!dlg)return;if(!pan)calcular();
  desenharTopo();
  const pp=pergunta.startsWith('ponto:')?(sint?.problemas??[]).find(x=>'ponto:'+x.id===pergunta):null;if(pergunta.startsWith('ponto:')&&!pp)pergunta='atencao';
  const r=pp?null:responder(pergunta,pan),html=pp?pontoView(pp):respostaView(r,livre);ultimo.temAcao=pp?!!pp.acao:r.itens.some(x=>x.tipo==='acao');
  if(forcar||html!==ultimo.resposta){const sec=q('[data-c=resposta]'),corpo=q('[data-c=corpo]'),topo=corpo.scrollTop,antes=sec.offsetHeight;
   sec.innerHTML=html;ultimo.resposta=html;
   // Leitura nova com a pessoa rolada mais abaixo: compensa a diferença de altura para nada sair do lugar.
   if(!forcar&&topo>0){const d=sec.offsetHeight-antes;if(d)corpo.scrollTop=topo+d}
   if(forcar){sec.classList.remove('tata-painel__resposta--nova');void sec.offsetWidth;sec.classList.add('tata-painel__resposta--nova')}}
  kai();
 }
 async function buscarPrevisao(){
  if(prevBusy||Date.now()-prevEm<PREVISAO_MS)return;prevBusy=true;if(dlg?.open){desenharTopo();kai()}
  try{const r=await fetcher('/api/previsao-diaria',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(7000)});
   if(r.ok){const j=await r.json();prev=previsaoDoDia(j,Date.now());resv=reservasDoDia(j,Date.now())}else{prev=null;resv=null}prevEm=Date.now()}catch{prev=null;resv=null;prevEm=Date.now()-PREVISAO_MS+60_000}
  finally{prevBusy=false}
  calcular();if(dlg?.open)desenhar(false);else kai();
 }
 function abrir(){if(!montar())return;pergunta='atencao';livre=null;q('#tata-conversa-texto').value='';if(!pan)calcular();
  sug=sugestoes(pan,pergunta);desenharSugestoes();desenhar(true);q('[data-c=corpo]').scrollTop=0;
  // Cada abertura começa pelo que importa: topo da resposta e a lista completa de perguntas recolhida.
  const todas=q('.tata-painel__todas');if(todas.open)todas.open=false;const como=q('.tata-painel__como');if(como?.open)como.open=false;
  if(!dlg.open){try{dlg.showModal()}catch{dlg.setAttribute('open','')}}
  q('[data-c=corpo]').scrollTop=0;
  btn.setAttribute('aria-expanded','true');q('[data-c=sugestoes] [data-q]')?.focus?.({preventScroll:true});kai();buscarPrevisao()}
 function processar(){
  tAgenda=false;calcular();memoria.registrar(pan);
  const e=sint.estado,ant=estadoAnt;estadoAnt=e;
  const subiu=ant!==null&&RANK[e]>RANK[ant],resolveu=ant!==null&&RANK[ant]>0&&RANK[e]===0&&e==='calmo';
  if(resolveu)transitar('confirm_success',CONCLUSAO_MS);
  else if(dlg?.open&&ultimo.titulo!==undefined&&ultimo.titulo!==sint.titulo&&!subiu)transitar('conference',CONFERIR_MS);
  if(dlg?.open&&ultimo.titulo!==undefined&&ultimo.titulo!==sint.titulo){const f=q('.tata-painel__fala');if(f){f.classList.remove('tata-painel__fala--mudou');void f.offsetWidth;f.classList.add('tata-painel__fala--mudou')}}
  if(subiu&&transitorio==='confirm_success'){transitorio=null;clearTimeout(tTrans)}
  if(dlg?.open)desenhar(false);
  kai(subiu);
 }
 montar();
 return {
  atualizar(v,now,fresh){leitura=v??null;agora=now;fresca=!!fresh&&!!v;if(!dlg&&!montar())return;if(!tAgenda){tAgenda=true;ocioso(processar)}},
  abrir,
  estado:()=>({pergunta,aberta:!!dlg?.open,previsao:prev,operacao:sint?.estado??null,kai:{topo:kTopo?.atual()??null,painel:kPainel?.atual()??null}})
 };
}
