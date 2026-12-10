// TATÁ Central (revisão 08/12-v): menu principal do ecossistema. Os cartões vêm do servidor já cortados pelo perfil; aqui só:
//   · o aparelho em modo estação touch, ao chegar pelo login (?inicio=1), segue direto para a estação dele;
//   · a Inteligência TATÁ com a Kai lê a operação pelos MESMOS endereços que o perfil já lê, sem escrever nada.
// Se qualquer leitura falhar, os cartões seguem funcionando e a Kai diz que está sem leitura (nunca "tudo certo").
import {kaiHTML,controlarKai} from './surfaces/tata-kai.js';
import {leituraCentral,aceitar} from './inteligencia-tata.js';
import {estadoDelivery} from './surfaces/janela-delivery.js';
import {real as relogioReal,acertarPeloServidor} from './surfaces/relogio-leitura.js';

const CHAVE_ESTACAO='tata.itaim.estacao-touch';
const ESTACAO={'touch-salao':['salao','/operacao-real#/copiloto?unidade=ITAIM&menu=salao'],'touch-delivery':['delivery-os','/operacao-real#/copiloto?unidade=ITAIM&menu=delivery']};
const ROTULO={observado:'Observado',derivado:'Derivado',estimativa:'Estimativa',previsao:'Previsão',hipotese:'Hipótese',recomendacao:'Sugestão'};
// Agenda pela validade da leitura (homologação 08/12): antes, 30 s fixos sem olhar a leitura deixavam uma leitura vencida
// (mais de 46 s) na tela como atual até a consulta seguinte e atrasavam a volta da Kai em até 30 s. Agora: a próxima
// consulta sai logo antes de a leitura vencer (no máximo 30 s); ao vencer, a Kai passa a "sem leitura" na hora; sem
// leitura, tenta de novo a cada 8 s. Nunca duas consultas a menos de 4 s. A validade é a MESMA da Kai (tata-conversa.js).
const LEITURA_MS=30000,PREVISAO_MS=600000,VALIDADE_MS=46000,FOLGA_MS=1500,RETOMADA_MS=8000,INTERVALO_MIN_MS=4000;
const perfil=document.body.dataset.perfil||null,gestao=perfil==='dono'||perfil==='gerencia';
// Revisão w: a lista de módulos efetivos da pessoa (a mesma que o servidor impõe). Sem ela, o corte fixo por perfil.
const modulos=typeof document.body.dataset.modulos==='string'?new Set(document.body.dataset.modulos.split(' ').filter(Boolean)):null;
const comPrevisao=modulos?modulos.has('previsoes'):gestao;
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const interno=u=>typeof u==='string'&&u.startsWith('/')&&!u.startsWith('//');

// 1. Estação touch: só quem chegou pelo login e só para uma estação cujo cartão este perfil tem.
const q=new URLSearchParams(location.search);
if(q.has('inicio')){
 let e=null;try{e=localStorage.getItem(CHAVE_ESTACAO)}catch{e=null}
 const alvo=ESTACAO[e];
 if(alvo&&document.querySelector('[data-cartao="'+alvo[0]+'"]'))location.replace(alvo[1]);
 else history.replaceState(null,'','/central');
}

// 2. Inteligência TATÁ.
const voz=$('central-kai-voz');voz.innerHTML=kaiHTML('retrato','ausente');
const kai=controlarKai(voz.querySelector('.tata-kai'));
let ultima=null,previsao=null,previsaoEm=0,timer=null,expira=null,lendo=false,tentativaEm=-Infinity;

function desenhar(r){
 const sec=$('central-kai');sec.dataset.estado=r.estado;
 kai.estado(r.kai,{reagir:false});
 $('central-kai-titulo').textContent=r.titulo;
 $('central-kai-detalhe').textContent=r.detalhe??'';
 const linhas=[...r.cruzamentos,...r.itens].slice(0,7);
 $('central-kai-itens').innerHTML=linhas.map(i=>'<div class="central-leitura" data-classe="'+esc(i.classe)+'"><span class="central-classe" data-classe="'+esc(i.classe)+'">'+esc(ROTULO[i.classe]??i.classe)+'</span><p>'+
  (interno(i.destino)?'<a href="'+esc(i.destino)+'">'+esc(i.texto)+'</a>':esc(i.texto))+'</p></div>').join('');
 const fontes=[...new Map([...r.cruzamentos,...r.itens].map(i=>[i.origem,i])).values()];
 const limites=[...new Set([...r.cruzamentos,...r.itens].flatMap(i=>i.limites??[]))];
 const partes=[];
 if(fontes.length)partes.push('<p>Fontes</p><ul>'+fontes.map(i=>'<li>'+esc(i.origem)+'</li>').join('')+'</ul>');
 if(limites.length)partes.push('<p>Limites</p><ul>'+limites.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>');
 if(r.sem_fonte.length)partes.push('<p>Cruzamentos ainda sem fonte conectada</p><ul>'+r.sem_fonte.map(x=>'<li><strong>'+esc(x.cruzamento)+':</strong> '+esc(x.motivo)+'</li>').join('')+'</ul>');
 $('central-kai-fontes-corpo').innerHTML=partes.join('');$('central-kai-fontes').hidden=!partes.length;
 estadoApps();
}

// 3. (09/12-af) Estado vivo sob o disco do Delivery OS: o MESMO estado da tela do Delivery e da Kai (janela-delivery.js).
const CURTO={PAUSA_PROGRAMADA:'Pausa programada',RETOMANDO:'Retomando',FALHA_DE_LEITURA:'Sem leitura',LEITOR_EM_DIA:'Lendo',SEM_PEDIDOS:'Sem pedidos',COM_PEDIDOS:'Com pedidos'};
function estadoApps(){
 const el=document.querySelector('[data-estado-app="delivery-os"]');if(!el)return;
 let e=null;try{e=ultima&&viva(ultima,relogioReal())?estadoDelivery(ultima,relogioReal()):null}catch{e=null}
 el.textContent=e?CURTO[e.estado]??'':'';el.title=e?.texto??'';
}

// 4. (09/12-af) Hoje na casa e frases vivas da Gestão: uma leitura própria (/api/central/casa), a cada 10 min. Sem leitura,
//    cada célula diz que não leu; nada fica na tela como se fosse de agora.
const CASA_MS=600000,hm=ms=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);
const dm=d=>typeof d==='string'?d.slice(8,10)+'/'+d.slice(5,7):'';
function celula(id,valor,fonte,estado){const v=document.querySelector('[data-casa-valor="'+id+'"]'),f=document.querySelector('[data-casa-fonte="'+id+'"]');if(!v)return;v.textContent=valor;if(estado)v.dataset.estado=estado;else delete v.dataset.estado;if(f)f.textContent=fonte??''}
export function desenharCasa(j){
 const c=j?.cardapio;
 if(!j||!c||c.estado==='indisponivel')celula('cardapio','Sem leitura do TATÁ House agora','Confira no próprio House','falha');
 else if(c.estado==='sem_cardapio')celula('cardapio','Sem cardápio no House para esta semana','TATÁ House','vazio');
 else celula('cardapio',[c.hoje.principal,c.hoje.guarnicao,c.hoje.guarnicaoFixa].filter(Boolean).join(', '),'TATÁ House · '+(c.etapa_rotulo??'etapa não informada')+(c.sincronizado_em?' · sincronizado '+hm(c.sincronizado_em):'')+(c.mudancas?.length?' · mudou':''));
 const av=j?.avisos;
 if(!Array.isArray(av))celula('avisos','Sem leitura dos avisos agora',null,'falha');
 else if(!av.length)celula('avisos','Nenhum aviso em vigor','Avisos da gerência','vazio');
 else celula('avisos',av[0].titulo+(av.length>1?' · e mais '+(av.length-1):''),(av.some(a=>a.prioridade==='alta')?'Prioridade · ':'')+'Avisos da gerência');
 const es=j?.escalas;
 if(!es||es.estado==='indisponivel')celula('escalas','Sem leitura da escala agora',null,'falha');
 else if(es.estado!=='ok')celula('escalas','Nenhuma escala importada para hoje','Planejada ≠ presença','vazio');
 else celula('escalas',es.total+(es.total===1?' pessoa':' pessoas')+' na escala de hoje',es.areas.map(a=>a.rotulo+' '+a.escalados).join(' · ')+' · planejada ≠ presença');
 const al=document.querySelector('[data-vivo="avaliacoes"]'),a=j?.avaliacao;
 if(al&&a){if(a.estado==='ok'){al.textContent='Última semana publicada: '+dm(a.inicio)+'–'+dm(a.fim)+' · '+a.total+' avaliações'+(a.nota_media?' · nota '+String(a.nota_media).replace('.',','):'')+(a.semanas_sem_publicar>=1?' · '+a.semanas_sem_publicar+(a.semanas_sem_publicar===1?' semana':' semanas')+' sem publicar':'');al.dataset.vivoEstado=a.semanas_sem_publicar>=2?'atencao':''}else al.textContent='Sem leitura da TATÁ Avaliação agora.'}
}
let casaEm=0;
async function lerCasa(){
 if(!document.querySelector('[data-cartao="equipe"]')||document.visibilityState!=='visible'||Date.now()-casaEm<CASA_MS-1000)return;casaEm=Date.now();
 let j=null;try{const r=await fetch('/api/central/casa',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(12000)});j=r.ok?await r.json():null}catch{j=null}
 desenharCasa(j);
}
void lerCasa();setInterval(()=>void lerCasa(),CASA_MS);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void lerCasa()});

async function lerPrevisao(now){
 if(!comPrevisao||now-previsaoEm<PREVISAO_MS)return;
 previsaoEm=now;
 try{const r=await fetch('/api/previsao-diaria',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000)});previsao=r.ok?await r.json():null}catch{previsao=null}
}

async function ler(){
 if(lendo||document.visibilityState!=='visible')return;
 lendo=true;
 try{
  const now=Date.now();tentativaEm=now;
  // A previsão (lenta, a cada 10 min) corre junto e nunca atrasa a leitura da operação.
  const operacao=async()=>{try{const t0=Date.now(),r=await fetch('/api/operacao-real?unit_id=ITAIM',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(10000)});acertarPeloServidor(r,t0,Date.now());return r.ok?await r.json():null}catch{return null}};
  const [nova]=await Promise.all([operacao(),lerPrevisao(now)]);
  const a=aceitar(ultima,nova,relogioReal());
  if(a.aceita)ultima=nova;
  // Repetida ou fora de ordem: fica a última aceita (uma leitura velha nunca desfaz um Pronto já lido).
  desenhar(leituraCentral(ultima,relogioReal(),{perfil,z:previsao,modulos}));
 }catch{
  desenhar({estado:'sem_leitura',kai:'ausente',titulo:'Sem leitura atual da operação',detalhe:'Os aplicativos seguem funcionando. Confira no Gestor.',itens:[],cruzamentos:[],sem_fonte:[]});
 }finally{lendo=false;agendar()}
}
const viva=(v,now)=>Number.isSafeInteger(v?.observed_at)&&v.observed_at<=now&&now-v.observed_at<=VALIDADE_MS;
function agendar(){
 clearTimeout(timer);clearTimeout(expira);timer=expira=null;
 if(document.visibilityState!=='visible')return;
 const now=relogioReal(),ok=viva(ultima,now),alvo=ok?Math.min(LEITURA_MS,ultima.observed_at+VALIDADE_MS-FOLGA_MS-now):RETOMADA_MS;
 timer=setTimeout(ler,Math.max(0,alvo,INTERVALO_MIN_MS-(Date.now()-tentativaEm)));
 // No instante em que a leitura vence, a Kai deixa de afirmar a operação, mesmo que a consulta ainda não tenha voltado.
 if(ok)expira=setTimeout(()=>{if(!lendo)desenhar(leituraCentral(ultima,relogioReal(),{perfil,z:previsao,modulos}))},ultima.observed_at+VALIDADE_MS-now+1);
}
// Ao voltar a ficar visível, julga a leitura guardada ANTES de consultar: o que venceu escondido não aparece como atual.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){if(ultima&&!lendo)desenhar(leituraCentral(ultima,relogioReal(),{perfil,z:previsao,modulos}));void ler()}else{clearTimeout(timer);clearTimeout(expira)}});
void ler();
