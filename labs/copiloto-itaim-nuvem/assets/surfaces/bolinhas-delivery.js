// Bolinhas do Delivery OS (09/12, proposta ag aprovada pelo César: "Pode colocar a bolinha").
// Navegação inferior com 5 bolinhas: Produção, Prazos, Kai (centro), Saída, Mais. Só leva às telas que já existem
// (os mesmos endereços #/copiloto?...&menu=...): não troca permissão, não muda pedido, não esconde a navegação de cima.
// A Kai do centro leva à tela Agora, onde ela já fala, e mostra o mesmo estado da Kai do topo. Nesta primeira versão as bolinhas não mostram números: nenhuma
// leitura nova é inventada; "sem leitura" nunca vira "tudo bem".
import { kaiHTML, controlarKai } from './tata-kai.js';
const BASE = '#/copiloto?unidade=ITAIM&menu=';
const I = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const BOLINHAS = Object.freeze([
  { id: 'producao', nome: 'Produção', menu: 'preparo', ic: I('<path d="M4 18h16M6 18V9l6-4 6 4v9"/><path d="M10 18v-4h4v4"/>') },
  { id: 'prazos', nome: 'Prazos', menu: 'atrasos', ic: I('<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 1.5M10 3h4"/>') },
  { id: 'kai', nome: 'Kai', menu: 'agora' },
  { id: 'saida', nome: 'Saída', menu: 'rua', ic: I('<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>') },
  { id: 'mais', nome: 'Mais', menu: 'operacao', ic: I('<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>') }
]);
export const menuAtual = h => { const q = String(h || '').split('?')[1]; return q ? new URLSearchParams(q).get('menu') : null; };
export function bolinhasHTML(menu) {
  return '<nav class="bls" aria-label="Delivery OS">' + BOLINHAS.map(b => {
    const at = b.menu === menu ? ' aria-current="page"' : '';
    const disco = b.id === 'kai' ? '<span class="bl__k">' + kaiHTML('mini', 'idle') + '</span>' : '<span class="bl__d">' + b.ic + '</span>';
    return '<a class="bl' + (b.id === 'kai' ? ' bl--kai' : '') + '" data-bolinha="' + b.id + '" href="' + BASE + b.menu + '"' + at + '>' + disco + '<span class="bl__n">' + b.nome + '</span></a>';
  }).join('') + '</nav>';
}
function montar() {
  if (document.querySelector('.bls')) return;
  const main = document.querySelector('main.org'); if (!main) return;
  main.insertAdjacentHTML('afterend', bolinhasHTML(menuAtual(location.hash)));
  document.body.classList.add('com-bolinhas');
  // A Kai do centro espelha a Kai do topo da tela (mesmo estado e mesmo tom, inclusive "sem leitura"): uma inteligência só.
  try {
    const el = document.querySelector('.bls .tata-kai'), k = controlarKai(el);
    const sync = () => { const h = document.querySelector('.real-header .tata-kai'); const tom = h ? h.dataset.tom : 'sem_leitura'; if (tom) el.dataset.tom = tom; else delete el.dataset.tom; k.estado(h?.dataset.kai || 'ausente'); };
    sync(); new MutationObserver(sync).observe(document.querySelector('.real-header') || document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-kai', 'data-tom'] });
  } catch { /* sem arte: fica o disco, a navegação segue */ }
  addEventListener('hashchange', () => { const m = menuAtual(location.hash); for (const a of document.querySelectorAll('.bls .bl')) { const b = BOLINHAS.find(x => x.id === a.dataset.bolinha); if (b.menu === m) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); } });
}
if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar(); }
