// Kai, a tartaruga da TATÁ Academia, como identidade do Assistente Tatá (08/12). Nenhum pixel novo: os bustos TATÁ Core
// são cópia byte a byte de tata-academia/assets/kai (sha256 do _manifest.json da Academia), com o foco medido do rosto
// (fx/fy de data/kai-system.json) para o recorte redondo não decapitar nem fazer o rosto pular entre expressões.
// Entrega: cada arte vai num módulo surfaces/kai/arte-<expressão>.js (os mesmos bytes, em base64), decodificada com
// createImageBitmap e desenhada num canvas. Motivo: o Worker publicado só entrega .js/.css/.html pelo caminho de arquivos
// e a CSP da página (default-src 'self', sem img-src) recusa imagem data:/blob:; canvas desenhado a partir de bytes não
// depende de nenhum dos dois. Cada arte só é baixada quando a expressão é usada pela primeira vez.
// Estados = o contrato da Academia (data/kai-system.json → states), ligados ao que a operação pede:
//   idle ............ neutro + piscar raro + respirar (disponível, nada pedindo intervenção)
//   ausente ......... neutro apagado, parado (sem leitura: presença discreta, nada de "tudo bem")
//   observe ......... concentrado + respirar (algo merece atenção); ao entrar, uma reação única e curta
//   conference ...... pensativo + conferir (analisando de verdade: previsão chegando, leitura nova que mudou o quadro)
//   point ........... confiante + indicar (está orientando: a resposta tem ação)
//   confirm_success . feliz + celebrar uma vez (o problema saiu da tela)
// Movimento só por CSS (transform/opacity, no compositor); com movimento reduzido, nada se mexe. A troca de expressão
// espera a arte decodificar e redesenha o mesmo canvas de tamanho fixo: sem piscar, sem empurrar layout.
const A=(e,w,h,fx,fy)=>Object.freeze({nome:e,arte:'kai/arte-'+e+'.js',origem:'bust-tata-core--'+e+'.webp',w,h,fx,fy});
export const KAI=Object.freeze({
 neutro:A('neutro',288,230,32.9,51.5),
 piscando:A('piscando',274,220,28.2,52.6),
 concentrado:A('concentrado',270,215,28.5,53),
 pensativo:A('pensativo',260,207,29.7,58.1),
 confiante:A('confiante',262,210,30.5,54.3),
 feliz:A('feliz',280,225,32.7,51.7)
});
export const ESTADOS=Object.freeze({idle:'neutro',ausente:'neutro',observe:'concentrado',conference:'pensativo',point:'confiante',confirm_success:'feliz'});
/** Estado da Kai para o estado da operação (sintese.estado). */
export const kaiDaOperacao=e=>({sem_leitura:'ausente',parcial:'idle',calmo:'idle',atencao:'observe',critico:'observe'}[e]??'idle');

const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const cache=new Map();
/** Arte decodificada (ImageBitmap) de uma expressão; null se o aparelho não decodifica (a moldura fica, sem a arte). */
export function arte(nome){
 if(!cache.has(nome))cache.set(nome,(async()=>{const k=KAI[nome];if(!k||typeof createImageBitmap!=='function')return null;
  const m=await import('./'+k.arte);return createImageBitmap(new Blob([bytes(m.default)],{type:'image/webp'}))})().catch(()=>null));
 return cache.get(nome);
}
// Lado do quadro em pixels de tela: o maior tamanho em que a Kai aparece (topo touch 40 px × zoom 1,5; retrato 64 × 1,38),
// vezes a densidade da tela, nunca acima da arte nativa. Reduzir aqui, com suavização alta, evita o serrilhado de deixar
// o navegador encolher 2–3× a arte inteira.
const ALVO={mini:60,retrato:89};
export const lado=(tam,k)=>Math.min(k.h,Math.round((ALVO[tam]??ALVO.retrato)*Math.min(3,Math.max(1,globalThis.devicePixelRatio||1))));
// O mesmo recorte de object-fit:cover + object-position(fx%) num quadro quadrado de lado s: arte na altura s, deslocada pelo foco.
function pintar(cv,k,bm,tam){
 if(!cv||!bm)return false;const s=lado(tam,k),e=s/bm.height;if(cv.width!==s)cv.width=s;if(cv.height!==s)cv.height=s;
 const c=cv.getContext('2d');if(!c)return false;c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
 c.clearRect(0,0,s,s);c.drawImage(bm,(s-bm.width*e)*k.fx/100,0,bm.width*e,s);
 cv.style.setProperty('--kai-fx',k.fx);cv.style.setProperty('--kai-fy',k.fy);cv.dataset.arte=k.nome;return true;
}
const tela=(k,cls,tam)=>'<canvas class="'+cls+'" width="'+lado(tam,k)+'" height="'+lado(tam,k)+'" style="--kai-fx:'+k.fx+';--kai-fy:'+k.fy+'"></canvas>';
/** HTML da Kai (moldura redonda). tam: 'mini' (topo) | 'retrato' (painel). A arte entra quando controlarKai a desenha. */
export function kaiHTML(tam='mini',estado='idle'){
 const e=ESTADOS[estado]?estado:'idle';
 return '<span class="tata-kai" data-tam="'+tam+'" data-kai="'+e+'" aria-hidden="true"><span class="tata-kai__moldura"><span class="tata-kai__corpo">'+
  tela(KAI[ESTADOS[e]],'tata-kai__arte',tam)+tela(KAI.piscando,'tata-kai__pisca',tam)+'</span></span></span>';
}
/** Controla uma Kai já no DOM: estado(e, {tom, reagir}) troca expressão e movimento sem reconstruir nada. */
export function controlarKai(el){
 if(!el)return {estado(){},atual:()=>null,pronta:()=>Promise.resolve(false)};
 const cv=el.querySelector('.tata-kai__arte'),pisca=el.querySelector('.tata-kai__pisca'),tam=el.dataset.tam;let atual=el.dataset.kai||'idle',pedido=0,piscaPedida=false,ultima=Promise.resolve(false);
 const pedirPisca=()=>{if(piscaPedida||!pisca)return;piscaPedida=true;arte('piscando').then(bm=>pintar(pisca,KAI.piscando,bm,tam))};
 const desenhar=e=>{const k=KAI[ESTADOS[e]??'neutro'],n=++pedido;
  ultima=(cv?.dataset.arte===k.nome?Promise.resolve(true):arte(k.nome).then(bm=>n===pedido&&pintar(cv,k,bm,tam)));
  return ultima.then(()=>n)};
 desenhar(atual);if(atual==='idle')pedirPisca();
 return {
  estado(e,{tom=null,reagir=false}={}){
   if(tom!==null&&el.dataset.tom!==tom)el.dataset.tom=tom;
   if(e===atual&&!reagir)return;
   atual=e;if(e==='idle')pedirPisca();
   desenhar(e).then(n=>{if(n!==pedido)return;el.dataset.kai=e;
    if(reagir){el.classList.remove('tata-kai--reage');void el.offsetWidth;el.classList.add('tata-kai--reage')}})},
  atual:()=>atual,
  pronta:()=>ultima
 };
}
