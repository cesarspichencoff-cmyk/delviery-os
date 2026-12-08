// Gerência · Estações e Telas (08/12; antes "TVs da produção", missão final 06/12). Um lugar só para configurar os sete
// equipamentos do Itaim, em dois grupos:
//   · ESTAÇÕES INTERATIVAS (Touch Salão, Touch Delivery): o link abre a operação real no menu do setor e liga o modo
//     estação touch NO APARELHO. Não leva código, token nem sessão: quem entra é a conta coletiva do setor, pelo login de
//     sempre, aprovada pelo César. O QR não dá acesso a nada que o login não dê.
//   · PAINÉIS DE ACOMPANHAMENTO (Sushi 1, 2, 3, Cozinha, Motoboys): os cinco links das TVs informativas, que levam o código
//     de cada TV. Só saem de /api/gerencia/tvs, que passa pela porta do dono do canal de ações; nada é buscado sozinho:
//     só ao tocar em "Mostrar", e some da tela depois de 10 min ou ao tocar em "Esconder".
// Cada equipamento: nome, QR Code, link direto, Copiar link (o monitor pode não ter câmera) e instrução curta.
import {qrMatriz} from '../qr-local.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const VISIVEL_MS=10*60_000,COPIADO_MS=5000;
let estado={lista:null,erro:null,ate:0,carregando:false},copia={chave:null,ok:false,ate:0};
export function qrSvg(texto){const m=qrMatriz(texto),q=4,n=m.size+2*q;let d='';for(let r=0;r<m.size;r++)for(let c=0;c<m.size;c++)if(m.dark(r,c))d+='M'+(c+q)+' '+(r+q)+'h1v1h-1z';
 return '<svg class="gerencia-tv__qr" viewBox="0 0 '+n+' '+n+'" width="168" height="168" role="img" aria-label="QR Code do link" shape-rendering="crispEdges"><rect width="'+n+'" height="'+n+'" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>'}
// Estações interativas: o link é o da própria operação real; "estacao" só liga o modo touch neste aparelho (estacao-touch.js).
export const ESTACOES=Object.freeze([
 {id:'touch-salao',nome:'Touch Salão',menu:'salao',conta:'Salão',abre:'Operação do Salão, com Agora, Operação e Etiquetas'},
 {id:'touch-delivery',nome:'Touch Delivery',menu:'delivery',conta:'Delivery',abre:'Pedidos do delivery, com Agora, Operação e Etiquetas'}
]);
export const linkEstacao=(origem,e)=>origem+'/operacao-real#/copiloto?unidade=ITAIM&menu='+e.menu+'&estacao='+e.id;
// Painéis: nome curto pedido pela gerência + o que a tela mostra. Ordem fixa; o título do servidor vale se a tela for outra.
export const PAINEIS=Object.freeze([
 {tela:'sushi-1',nome:'Sushi 1',mostra:'Combinados + Duplas'},{tela:'sushi-2',nome:'Sushi 2',mostra:'Enrolados'},
 {tela:'sushi-3',nome:'Sushi 3',mostra:'Sushi Quentes'},{tela:'cozinha-1',nome:'Cozinha',mostra:'Cozinha 1'},
 {tela:'motoboys',nome:'Motoboys',mostra:'Painel dos motoboys'}
]);
const origemAtual=()=>typeof location!=='undefined'&&/^https?:/.test(location.origin)?location.origin:'https://tata-delivery-os.tata-selecao.workers.dev';
function copiar(chave,url,rotulo){const ok=copia.chave===chave&&Date.now()<copia.ate;
 return '<div class="estacao-tela__acoes"><button type="button" class="estacao-tela__copiar" data-copiar="'+esc(url)+'" data-copiar-chave="'+esc(chave)+'" aria-label="Copiar link de '+esc(rotulo)+'">Copiar link</button><span class="estacao-tela__copiado" role="status">'+(ok?(copia.ok?'Link copiado':'Não copiou: toque e segure o link para copiar'):'')+'</span></div>'}
function linkVisivel(url){return '<p class="gerencia-tv__link"><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(url)+'</a></p>'}
function estacaoCard(e,origem){const url=linkEstacao(origem,e);
 return '<article class="gerencia-tv estacao-tela" data-estacao="'+esc(e.id)+'"><h4>'+esc(e.nome)+'</h4><p class="estacao-tela__abre">'+esc(e.abre)+'</p>'+qrSvg(url)+linkVisivel(url)+copiar(e.id,url,e.nome)
  +'<ol class="estacao-tela__passos"><li>No monitor, abra o link no Chrome (QR no celular ou link copiado).</li><li>Entre com a conta coletiva <b>'+esc(e.conta)+'</b>. Nunca uma conta pessoal'+(e.id==='touch-delivery'?' nem a Atendimento':'')+'.</li><li>Se não aparecer “Estação touch ligada”, toque <b>Conta → Ligar modo estação touch</b>.</li><li>No Chrome: ⋮ → Transmitir, salvar e compartilhar → <b>Criar atalho</b> → Abrir como janela.</li></ol></article>'}
function painelCard(p,url){
 return '<article class="gerencia-tv estacao-tela" data-tela="'+esc(p.tela)+'"><h4>'+esc(p.nome)+'</h4><p class="estacao-tela__abre">'+esc(p.mostra)+' · só mostra</p>'+(url?qrSvg(url)+linkVisivel(url)+copiar(p.tela,url,p.nome):'<p class="estacao-tela__oculto">QR Code e link aparecem ao tocar “Mostrar”.</p>')
  +'<ol class="estacao-tela__passos"><li>Na TV, abra o navegador e digite ou cole o link (ou leia o QR no celular e envie à TV).</li><li>Deixe em tela cheia. Sem login: o código fica guardado na TV.</li></ol></article>'}
export function cartaoTVs(agora=Date.now()){
 if(estado.lista&&agora>estado.ate)estado={lista:null,erro:null,ate:0,carregando:false};
 const origem=origemAtual();
 const estacoes='<section class="estacoes-telas__grupo" data-grupo="interativas"><h3>Estações interativas</h3><p>Monitores touch com a estação completa do setor. Cada um entra com a conta coletiva do setor, aprovada por você; o link não dá acesso sozinho.</p><div class="gerencia-tvs__grade">'+ESTACOES.map(e=>estacaoCard(e,origem)).join('')+'</div></section>';
 let lista=null;if(estado.lista){const por=new Map(estado.lista.map(t=>[t.tela,t]));lista=PAINEIS.map(p=>({p,url:por.get(p.tela)?.url??null}));for(const t of estado.lista)if(!PAINEIS.some(p=>p.tela===t.tela))lista.push({p:{tela:t.tela,nome:t.titulo,mostra:t.titulo},url:t.url})}
 const pe='<section class="estacoes-telas__grupo" data-grupo="paineis"><h3>Painéis de acompanhamento</h3><p>Smart TVs só de leitura: ninguém toca nelas no turno. O link leva o código de cada TV; por isso aparece só ao tocar e some sozinho em 10 min.</p>';
 const topo='<section class="real-card gerencia-tvs estacoes-telas" data-gerencia-tvs><h2>Estações e Telas</h2>'+estacoes+pe;
 if(estado.carregando)return topo+'<p role="status">Buscando os links…</p></section></section>';
 if(!lista)return topo+(estado.erro?'<p role="status">'+esc(estado.erro)+'</p>':'')+'<button type="button" class="gerencia-tvs__abrir" data-gerencia-tvs-abrir>Mostrar links e QR Codes das TVs</button><div class="gerencia-tvs__grade">'+PAINEIS.map(p=>painelCard(p,null)).join('')+'</div><small>Área da gerência. Não mostre esta tela para quem não deve configurar TVs.</small></section></section>';
 return topo+'<div class="gerencia-tvs__grade">'+lista.map(({p,url})=>painelCard(p,url)).join('')+'</div><button type="button" class="gerencia-tvs__fechar" data-gerencia-tvs-fechar>Esconder</button><small>Some sozinho em 10 min. TV trocada ou link exposto: avise para trocar os códigos.</small></section></section>';
}
async function escrever(texto,nav,doc){
 try{if(nav?.clipboard?.writeText){await nav.clipboard.writeText(texto);return true}}catch{}
 try{const t=doc.createElement('textarea');t.value=texto;t.setAttribute('readonly','');t.style.position='fixed';t.style.opacity='0';doc.body.appendChild(t);t.select();const ok=doc.execCommand?.('copy')===true;t.remove();return ok}catch{return false}
}
export function ligarTVs(render,doc=document,fetcher=(...a)=>fetch(...a),nav=typeof navigator!=='undefined'?navigator:null){
 doc.addEventListener('click',async e=>{
  const c=e.target.closest?.('[data-copiar]');
  if(c){e.preventDefault();const chave=c.getAttribute('data-copiar-chave'),ok=await escrever(c.getAttribute('data-copiar'),nav,doc);copia={chave,ok,ate:Date.now()+COPIADO_MS};render();setTimeout(()=>{if(copia.chave===chave&&Date.now()>=copia.ate){copia={chave:null,ok:false,ate:0};render()}},COPIADO_MS+50);return}
  if(e.target.closest?.('[data-gerencia-tvs-fechar]')){e.preventDefault();estado={lista:null,erro:null,ate:0,carregando:false};render();return}
  if(!e.target.closest?.('[data-gerencia-tvs-abrir]')||estado.carregando)return;e.preventDefault();
  estado={lista:null,erro:null,ate:0,carregando:true};render();
  try{const r=await fetcher('/api/gerencia/tvs',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});const b=await r.json().catch(()=>null);
   if(r.status===200&&Array.isArray(b?.telas)&&b.telas.length)estado={lista:b.telas,erro:null,ate:Date.now()+VISIVEL_MS,carregando:false};
   else estado={lista:null,erro:r.status===401?'Só a conta da gerência vê os links das TVs.':'Links indisponíveis agora. Tente de novo em instantes.',ate:0,carregando:false};
  }catch{estado={lista:null,erro:'Sem conexão para buscar os links.',ate:0,carregando:false}}
  render();
 });
}
