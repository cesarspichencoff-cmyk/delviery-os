// Gerência · TVs da produção (missão final 06/12). Os cinco links das telas informativas, com QR Code para configurar cada
// Smart TV uma única vez. Os links só saem de /api/gerencia/tvs, que passa pela mesma porta do dono do canal de ações;
// nada é buscado sozinho: só ao tocar em "Mostrar", e some da tela depois de 10 min ou ao tocar em "Esconder".
import {qrMatriz} from '../qr-local.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const VISIVEL_MS=10*60_000;
let estado={lista:null,erro:null,ate:0,carregando:false};
export function qrSvg(texto){const m=qrMatriz(texto),q=4,n=m.size+2*q;let d='';for(let r=0;r<m.size;r++)for(let c=0;c<m.size;c++)if(m.dark(r,c))d+='M'+(c+q)+' '+(r+q)+'h1v1h-1z';
 return '<svg class="gerencia-tv__qr" viewBox="0 0 '+n+' '+n+'" width="168" height="168" role="img" aria-label="QR Code do link" shape-rendering="crispEdges"><rect width="'+n+'" height="'+n+'" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>'}
export function cartaoTVs(agora=Date.now()){
 if(estado.lista&&agora>estado.ate)estado={lista:null,erro:null,ate:0,carregando:false};
 const topo='<section class="real-card gerencia-tvs" data-gerencia-tvs><h2>TVs da produção</h2><p>Configure cada Smart TV uma vez: abra o link no navegador da TV (ou leia o QR Code com o celular e envie para a TV). O código fica guardado no aparelho; durante o expediente a tela não pede nenhum toque.</p>';
 if(estado.carregando)return topo+'<p role="status">Buscando os links…</p></section>';
 if(!estado.lista)return topo+(estado.erro?'<p role="status">'+esc(estado.erro)+'</p>':'')+'<button type="button" class="gerencia-tvs__abrir" data-gerencia-tvs-abrir>Mostrar links e QR Codes</button><small>Área da gerência. Não mostre esta tela para quem não deve configurar TVs.</small></section>';
 return topo+'<div class="gerencia-tvs__grade">'+estado.lista.map(t=>'<article class="gerencia-tv" data-tela="'+esc(t.tela)+'"><h3>'+esc(t.titulo)+'</h3>'+qrSvg(t.url)+'<p class="gerencia-tv__link"><a href="'+esc(t.url)+'" target="_blank" rel="noopener noreferrer">'+esc(t.url)+'</a></p></article>').join('')+'</div><button type="button" class="gerencia-tvs__fechar" data-gerencia-tvs-fechar>Esconder</button><small>Some sozinho em 10 min. TV trocada ou link exposto: avise para trocar os códigos.</small></section>';
}
export function ligarTVs(render,doc=document,fetcher=(...a)=>fetch(...a)){
 doc.addEventListener('click',async e=>{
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
