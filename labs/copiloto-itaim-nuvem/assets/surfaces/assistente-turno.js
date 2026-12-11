import {agora as __agoraLeitura} from './relogio-leitura.js';
// Assistente do turno (Tatá), revisão 05/12-d.
// Fala só do que as fontes observaram nesta leitura, cruzado por pedido em `modeloExpedicao` (motoboy na loja,
// preparo, prazo, praças) e nos sinais do turno (sacolas, só quentes). Não afirma causa.
//  - Nível explícito: CRÍTICO (alguém esperando agora), ATENÇÃO (vai virar problema), INFORMATIVO.
//  - Um aviso por pedido e tipo. Dispensado ("Ok"), só volta se piorar (degrau de minutos ou de pedidos).
//  - Aprende com a equipe sem calar risco: 3 dispensas seguidas silenciam um tipo INFORMATIVO até o fim do dia e
//    seguram um tipo de ATENÇÃO por 20 min; CRÍTICO nunca é silenciado. A assistente diz quando faz isso.
//  - Contadores de uso (aberto × dispensado) ficam no aparelho, por dia, para revisão — não para esconder crítico.
import {turnoSignals} from './turno-alertas.js';
import {modeloExpedicao} from './expedicao-agora.js';
import {inteligenciaMedias,sugestoes} from './inteligencia-medias.js';
import {criarMemoriaCiclo,limparLeitura,avisoEncerrado} from './ciclo-pedido.js';
// 08/12: ciclo de vida (ciclo-pedido.js). Os motores recebem a leitura sem o que já passou de fase; no fim, nenhum aviso
// de pedido encerrado sai (pronto apaga preparo; despachado apaga expedição; concluído/cancelado apaga tudo), e a memória
// do dia impede que leitura antiga ressuscite. Avisos parecidos se juntam; avisos de expedição informativos só no setor
// que expede (Delivery, Gerência).
const DAY=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(t);
const KEY='tata-assistente-turno-v2';
const NIVEL={critico:0,atencao:1,info:2};
const ROTULO={critico:'Crítico',atencao:'Atenção',info:'Informativo'};
const SEGURAR_ATENCAO_MS=20*60_000;
function load(now){try{const s=JSON.parse(localStorage.getItem(KEY)??'null');if(s&&s.day===DAY(now))return s}catch{}return {day:DAY(now),seen:{},seguidas:{},mudo:{},segura:{},uso:{}}}
const save=s=>{try{localStorage.setItem(KEY,JSON.stringify(s))}catch{}};

const codigoDe=c=>c.alvo?.code&&c.alvo.menu==='rua'&&/^[0-9A-Za-z]{1,12}$/.test(c.alvo.code)?c.alvo.code:/^(esperando|entregar|pronto|preparo|sacolas|risco-atraso):/.test(c.key)?c.key.split(':')[1]:null;
const SO_EXPEDICAO=new Set(['conferir-saida','sacolas']);
export const LOTE_PREPARO=3;
/** Candidatos a aviso, já com nível, chave estável e degrau de piora. Exportado para teste.
 *  estados: Map do ciclo de vida (ciclo-pedido.js); setor: 'delivery' | 'producao' | 'salao' | 'gerencia' | null. */
export function candidatos(v0,now,estados=null,{setor=null}={}){
 const v=estados?limparLeitura(v0,estados):v0;
 const x=modeloExpedicao(v,now),out=[];
 const add=(kind,nivel,key,degrau,text,alvo)=>out.push({kind,nivel,key,degrau,text,alvo});
 if(x){
  for(const a of x.agir)add(a.tipo,a.nivel==='critico'?'critico':'atencao',a.tipo+':'+a.code,Math.floor(a.minutos/5),a.id+': '+a.fato+'. '+a.acao+'.',{menu:'rua',code:a.code});
  for(const a of x.prontos)if(a.nivel==='atencao')add('pronto','atencao','pronto:'+a.code,Math.floor(a.minutos/10),a.id+': '+a.fato+'. '+a.acao+'.',{menu:'rua',code:a.code});
  for(const a of x.atrasados)add('preparo','atencao','preparo:'+a.code,Math.floor(a.minutos/10),a.id+': '+a.fato+'. '+a.acao+'.',{menu:'rua',code:a.code});
  for(const a of x.gargalos)add('gargalo','atencao','gargalo:'+a.praca,a.pedidos,a.fato+'. '+a.acao+'.',{menu:'rua',code:a.praca});
  if(x.conferir.length)add('conferir-saida','info','conferir-saida',x.conferir.length,x.conferir.length===1?x.conferir[0].id+' consta pronto há '+x.conferir[0].minutos+' min sem saída registrada. Confira no Gestor se já saiu.':x.conferir.length+' pedidos constam prontos há '+45+' min ou mais sem saída registrada. Confira no Gestor se já saíram.',{menu:'rua',code:null});
 }
 let s=null;try{s=turnoSignals(v,now)}catch{}
 const by=Object.fromEntries((s??[]).map(y=>[y.id,y]));
 for(const y of by['sacolas']?.list??[])add('sacolas','info','sacolas:'+y.code,0,y.id+' vai em '+y.detail.replace(' de referência','')+' pela regra de montagem. Confira na bancada antes de chamar o motoboy.',{menu:'agora',sinal:'sacolas'});
 const q=by['so-quentes']?.list?.length??0;if(q>=5)add('so-quentes','info','so-quentes',Math.floor(q/5),q+' pedidos só de quentes em preparo agora. Sushi Quentes e Cozinha tendem a apertar.',{menu:'agora',sinal:'so-quentes'});
 // Médias do turno (missão final 06/12): desvio e melhora por praça e por produto, risco de atraso e gargalo.
 let m=[];try{m=sugestoes(inteligenciaMedias(v,now))}catch{}
 const jaTem=new Set(out.map(c=>c.key.split(':')[1]));
 for(const c of m){if(c.kind==='risco-atraso'&&jaTem.has(c.key.split(':')[1]))continue;add(c.kind,c.nivel,c.key,Math.max(0,c.degrau),c.text,c.alvo)}
 let vivos=out.filter(c=>!(estados&&avisoEncerrado(c.kind,codigoDe(c),estados)));
 if(setor&&setor!=='delivery'&&setor!=='gerencia')vivos=vivos.filter(c=>!(c.nivel==='info'&&SO_EXPEDICAO.has(c.kind)));
 // Consolidar: 3 ou mais pedidos além do prazo viram um aviso só, com o mais atrasado à frente.
 const lote=vivos.filter(c=>c.kind==='preparo');
 if(lote.length>=LOTE_PREPARO){const pior=[...lote].sort((a,b)=>b.degrau-a.degrau)[0];
  vivos=vivos.filter(c=>c.kind!=='preparo');vivos.push({kind:'preparo-lote',nivel:'atencao',key:'preparo-lote',degrau:lote.length,text:lote.length+' pedidos em preparo além do prazo. O mais atrasado: '+pior.text,alvo:{menu:'rua',code:null},codigos:lote.map(codigoDe)})}
 return vivos.sort((a,b)=>NIVEL[a.nivel]-NIVEL[b.nivel]||b.degrau-a.degrau);
}

export function createAssistant({ciclo=criarMemoriaCiclo(),setor=()=>null}={}){
 let shown=null,timer=null,pendentes=0,ultimo=null,api=null,estados=null;
 const host=()=>{let el=document.getElementById('tata-assistente');if(!el){el=document.createElement('aside');el.id='tata-assistente';el.setAttribute('role','status');el.setAttribute('aria-live','polite');el.hidden=true;document.body.appendChild(el)}return el};
 // O balão nunca cobre a navegação: a página ganha folga embaixo enquanto ele está aberto.
 const folga=on=>{const el=document.getElementById('tata-assistente');document.body.style.paddingBottom=on&&el&&!el.hidden?(el.offsetHeight+24)+'px':''};
 function hide(){clearTimeout(timer);const el=document.getElementById('tata-assistente');if(el){el.hidden=true;el.innerHTML='';delete el.dataset.nivel;delete el.dataset.recolhido;el.onclick=null;el.onkeydown=null}shown=null;folga(false)}
 // 11/12: o aviso crítico continua na tela, mas depois de 30 s vira uma faixa fina vermelha que não cobre o conteúdo.
 // Um toque na faixa abre o aviso de novo, e ele volta a recolher 30 s depois. Os botões Ver e Ok só aparecem aberto.
 const RECOLHER_CRITICO_MS=30000;
 function recolher(on){const el=document.getElementById('tata-assistente');if(!el||!shown)return;clearTimeout(timer);
  if(on){el.dataset.recolhido='';el.tabIndex=0;el.setAttribute('aria-expanded','false');el.setAttribute('aria-label','Aviso crítico. Toque para abrir.')}
  else{delete el.dataset.recolhido;el.tabIndex=-1;el.setAttribute('aria-expanded','true');el.setAttribute('aria-label','Aviso crítico');const c=shown;timer=setTimeout(()=>{if(shown===c)recolher(true)},RECOLHER_CRITICO_MS)}
  folga(true)}
 function nota(text){const el=host();el.dataset.nivel='info';el.innerHTML='<img src="icons/tata-simbolo.svg" alt="" width="28" height="28"><p></p>';el.querySelector('p').textContent=text;el.hidden=false;folga(true);clearTimeout(timer);timer=setTimeout(hide,6000)}
 function dismiss(opened,now){if(!shown)return;const c=shown,s=load(now),u=s.uso[c.kind]??={abertos:0,dispensados:0};
  s.seen[c.key]=Math.max(s.seen[c.key]??-1,c.degrau);
  let msg=null;
  if(opened){u.abertos++;s.seguidas[c.kind]=0}
  else{u.dispensados++;s.seguidas[c.kind]=(s.seguidas[c.kind]??0)+1;
   if(s.seguidas[c.kind]>=3&&c.nivel==='info'){s.mudo[c.kind]=1;msg='Entendi: não aviso mais «'+c.kind.replace(/-/g,' ')+'» hoje. Continua na tela.'}
   else if(s.seguidas[c.kind]>=3&&c.nivel==='atencao'){s.segura[c.kind]=now+SEGURAR_ATENCAO_MS;s.seguidas[c.kind]=0;msg='Seguro avisos de «'+c.kind.replace(/-/g,' ')+'» por 20 min. Se piorar, volto antes; crítico eu nunca seguro.'}}
  save(s);hide();if(msg)nota(msg)}
 function irPara(alvo){
  if(alvo.menu==='rua'){location.hash='#/copiloto?unidade=ITAIM&menu=rua';setTimeout(()=>{const el=alvo.code&&document.querySelector('[data-exp-code="'+CSS.escape(alvo.code)+'"]');if(el){el.closest('details')?.setAttribute('open','');el.scrollIntoView({behavior:'smooth',block:'center'})}},400);return}
  if(alvo.menu==='pracas'){location.hash='#/copiloto?unidade=ITAIM&menu=pracas&area='+encodeURIComponent(alvo.area);return}
  const d=alvo.sinal&&document.getElementById('turno-sinal-'+alvo.sinal);if(d){d.open=true;d.scrollIntoView({behavior:'smooth',block:'center'})}else location.hash='#/copiloto?unidade=ITAIM&menu=agora'}
 function show(c,now){const el=host();shown=c;el.dataset.nivel=c.nivel;delete el.dataset.recolhido;el.onclick=null;el.onkeydown=null;
  el.innerHTML='<img src="icons/tata-simbolo.svg" alt="" width="28" height="28"><div class="tata-assistente__texto"><small data-nivel-rotulo></small><p></p></div><div><button type="button" data-a="ver">Ver</button><button type="button" data-a="ok" aria-label="Dispensar aviso">Ok</button></div>';
  el.querySelector('[data-nivel-rotulo]').textContent=ROTULO[c.nivel]+(pendentes>1?' · mais '+(pendentes-1)+' na fila':'');
  el.querySelector('p').textContent=c.text;el.hidden=false;folga(true);
  el.querySelector('[data-a=ver]').onclick=()=>{const alvo=c.alvo;dismiss(true,__agoraLeitura());irPara(alvo)};
  el.querySelector('[data-a=ok]').onclick=()=>{dismiss(false,__agoraLeitura());if(!shown&&ultimo&&document.getElementById('tata-assistente')?.hidden!==false)api.update(...ultimo)};
  clearTimeout(timer);if(c.nivel!=='critico')timer=setTimeout(()=>{if(shown===c)hide()},45000);
  else{el.setAttribute('aria-expanded','true');timer=setTimeout(()=>{if(shown===c)recolher(true)},RECOLHER_CRITICO_MS);
   el.onclick=e=>{if(el.dataset.recolhido===undefined||e?.target?.closest?.('button'))return;e.preventDefault?.();recolher(false)};
   el.onkeydown=e=>{if(el.dataset.recolhido!==undefined&&(e.key==='Enter'||e.key===' ')){e.preventDefault?.();recolher(false)}}}}
 return api={
  update(v,now,fresh){
   ultimo=fresh?[v,now,fresh]:null;
   if(!fresh){if(shown)hide();return}
   const s=load(now);estados=ciclo.observar(v,now);
   const vivos=candidatos(v,now,estados,{setor:setor()}).filter(c=>{const visto=s.seen[c.key];
    if(visto!==undefined&&c.degrau<=visto)return false;          // já dispensado e não piorou
    if(c.nivel==='critico')return true;                            // crítico nunca é silenciado
    if(s.mudo[c.kind])return false;                                 // informativo silenciado hoje
    if((s.segura[c.kind]??0)>now)return visto!==undefined&&c.degrau>=visto+2; // atenção segurada: só se piorou 2 degraus
    return true});
   pendentes=vivos.length;
   // 11/12: o mesmo aviso continua aberto, mas o texto (minutos, degrau, alvo) acompanha a leitura nova.
   if(shown){const ainda=vivos.find(c=>c.key===shown.key);if(!ainda){hide()}else if(NIVEL[vivos[0].nivel]<NIVEL[shown.nivel]){hide()}else{const r=document.querySelector('#tata-assistente [data-nivel-rotulo]');if(r)r.textContent=ROTULO[shown.nivel]+(pendentes>1?' · mais '+(pendentes-1)+' na fila':'');Object.assign(shown,ainda);const t=document.querySelector('#tata-assistente p');if(t&&t.textContent!==shown.text)t.textContent=shown.text;return}}
   if(vivos[0])show(vivos[0],now);
  },
  clear(){hide()},
  estados:()=>estados,
  ciclo
 };
}

// 06/12: revisão dos contadores de uso, no próprio aparelho. Mostra o que a equipe abriu e dispensou hoje, por tipo,
// e o que a assistente está calando ou segurando por causa disso. "Reativar" desfaz só o silêncio ou a espera do tipo;
// aviso já dispensado continua dispensado até piorar. Crítico nunca aparece como silenciado, porque nunca é.
const escR=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const horaR=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(t);
export function revisaoAvisosView(now=__agoraLeitura()){
 const s=load(now),tipos=[...new Set([...Object.keys(s.uso),...Object.keys(s.mudo),...Object.keys(s.segura)])].sort();
 if(!tipos.length)return '<details class="real-card" id="tata-revisao"><summary>Avisos da Tatá hoje</summary><p>Nenhum aviso aberto ou dispensado hoje neste aparelho.</p></details>';
 return '<details class="real-card" id="tata-revisao"><summary>Avisos da Tatá hoje</summary><p>Contagem deste aparelho, só de hoje. Crítico nunca é silenciado.</p><ul>'
  +tipos.map(k=>{const u=s.uso[k]??{abertos:0,dispensados:0},seg=(s.segura[k]??0)>now,mudo=!!s.mudo[k];
   return '<li data-tata-tipo="'+escR(k)+'"><strong>'+escR(k.replace(/-/g,' '))+'</strong>: aberto '+escR(u.abertos)+' · dispensado '+escR(u.dispensados)
    +(mudo?' · <em>silenciado até o fim do dia</em>':seg?' · <em>seguro até '+escR(horaR(s.segura[k]))+'</em>':'')
    +(mudo||seg?' <button type="button" class="tata-reativar" data-tata-reativar="'+escR(k)+'">Reativar</button>':'')+'</li>'}).join('')
  +'</ul></details>';
}
export function reativarTipo(kind,now=__agoraLeitura()){const s=load(now);if(!(kind in s.mudo)&&!(kind in s.segura))return false;delete s.mudo[kind];delete s.segura[kind];s.seguidas[kind]=0;save(s);return true}
