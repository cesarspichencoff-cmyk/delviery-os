// TATÁ Central (revisão 08/12-v): menu principal do ecossistema. Os cartões vêm do servidor já cortados pelo perfil; aqui só:
//   · o aparelho em modo estação touch, ao chegar pelo login (?inicio=1), segue direto para a estação dele;
//   · a Inteligência TATÁ com a Kai lê a operação pelos MESMOS endereços que o perfil já lê, sem escrever nada.
// Se qualquer leitura falhar, os cartões seguem funcionando e a Kai diz que está sem leitura (nunca "tudo certo").
import {kaiHTML,controlarKai} from './surfaces/tata-kai.js';
import {leituraCentral,aceitar} from './inteligencia-tata.js';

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
}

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
  const operacao=async()=>{try{const r=await fetch('/api/operacao-real?unit_id=ITAIM',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(10000)});return r.ok?await r.json():null}catch{return null}};
  const [nova]=await Promise.all([operacao(),lerPrevisao(now)]);
  const a=aceitar(ultima,nova,Date.now());
  if(a.aceita)ultima=nova;
  // Repetida ou fora de ordem: fica a última aceita (uma leitura velha nunca desfaz um Pronto já lido).
  desenhar(leituraCentral(ultima,Date.now(),{perfil,z:previsao,modulos}));
 }catch{
  desenhar({estado:'sem_leitura',kai:'ausente',titulo:'Sem leitura atual da operação',detalhe:'Os aplicativos seguem funcionando. Confira no Gestor.',itens:[],cruzamentos:[],sem_fonte:[]});
 }finally{lendo=false;agendar()}
}
const viva=(v,now)=>Number.isSafeInteger(v?.observed_at)&&v.observed_at<=now&&now-v.observed_at<=VALIDADE_MS;
function agendar(){
 clearTimeout(timer);clearTimeout(expira);timer=expira=null;
 if(document.visibilityState!=='visible')return;
 const now=Date.now(),ok=viva(ultima,now),alvo=ok?Math.min(LEITURA_MS,ultima.observed_at+VALIDADE_MS-FOLGA_MS-now):RETOMADA_MS;
 timer=setTimeout(ler,Math.max(0,alvo,INTERVALO_MIN_MS-(now-tentativaEm)));
 // No instante em que a leitura vence, a Kai deixa de afirmar a operação, mesmo que a consulta ainda não tenha voltado.
 if(ok)expira=setTimeout(()=>{if(!lendo)desenhar(leituraCentral(ultima,Date.now(),{perfil,z:previsao,modulos}))},ultima.observed_at+VALIDADE_MS-now+1);
}
// Ao voltar a ficar visível, julga a leitura guardada ANTES de consultar: o que venceu escondido não aparece como atual.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){if(ultima&&!lendo)desenhar(leituraCentral(ultima,Date.now(),{perfil,z:previsao,modulos}));void ler()}else{clearTimeout(timer);clearTimeout(expira)}});
void ler();
