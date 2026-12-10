// Navegação do Delivery OS: o trilho do turno (09/12-ai; substitui as bolinhas da ah, que o César não aprovou no ar).
// Uma navegação só, em vez de duas: as abas de cima (Central · Agora · Operação) e as bolinhas de baixo davam o mesmo
// caminho por dois lados. Agora o trilho é a única navegação: lateral no touch e no computador (onde a altura é curta e a
// largura sobra) e embaixo no celular (onde o polegar alcança). Cinco destinos, na ordem do pedido:
//   Agora (a Kai, a atenção do turno) · Produção · Prazos · Saída · Operação (o painel que já agrupa todo o resto).
// Central fica no próprio trilho no touch/computador e, no celular, dentro de Operação (já estava lá).
// Só leva às telas que já existem, pelos mesmos endereços; não troca permissão, não muda pedido, não mostra número novo.
// A navegação de cima continua no HTML (as guardas antigas e quem a usa por teclado não perdem nada) e só fica escondida
// enquanto o trilho estiver montado; se este arquivo falhar, ela volta sozinha.
import { kaiHTML, controlarKai } from './tata-kai.js';
const BASE = '#/copiloto?unidade=ITAIM&menu=';
const I = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const DESTINOS = Object.freeze([
  { id: 'agora', nome: 'Agora', href: BASE + 'agora', menus: ['agora'] },
  { id: 'producao', nome: 'Produção', href: BASE + 'preparo', menus: ['preparo', 'pracas', 'boqueta', 'composicao'], ic: I('<path d="M4 11h16"/><path d="M5 11v6a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-6"/><path d="M9 7.5c0-1 1-1.5 1-2.5M13 7.5c0-1 1-1.5 1-2.5"/>') },
  { id: 'prazos', nome: 'Prazos', href: BASE + 'atrasos', menus: ['atrasos'], ic: I('<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4.2l2.6 1.6M9.5 2.8h5"/>') },
  { id: 'saida', nome: 'Saída', href: BASE + 'rua', menus: ['rua', 'sacolas', 'volumes', 'motoboys', 'entregas'], ic: I('<path d="M6 8h12l-1 12H7z"/><path d="M9.5 8V6.5a2.5 2.5 0 0 1 5 0V8"/><path d="M12 12.5v4M10.2 14.7 12 16.5l1.8-1.8"/>') },
  { id: 'operacao', nome: 'Operação', href: BASE + 'operacao', menus: ['operacao', 'delivery', 'atendimento', 'gestao', 'previsao', 'relatorios', 'imprimir', 'fontes', 'salao', 'tvs'], ic: I('<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>') }
]);
export const CENTRAL = Object.freeze({ id: 'central', nome: 'Central', href: '/central', ic: I('<path d="M4 10.5 12 4l8 6.5V20H4z"/><path d="M10 20v-5h4v5"/>') });
// Qual destino está aceso para um endereço. Sem menu, a tela abre em Agora (como o Copiloto já faz).
export function menuAtual(h) {
  const s = String(h || '');
  if (s.startsWith('#/entregas')) return 'entregas';
  const q = s.split('?')[1]; return q ? new URLSearchParams(q).get('menu') || 'agora' : 'agora';
}
export const destinoDo = menu => DESTINOS.find(d => d.menus.includes(menu))?.id ?? null;
export function trilhoHTML(menu) {
  const at = destinoDo(menu);
  const item = d => '<a class="nvd__item' + (d.id === 'agora' ? ' nvd__item--kai' : '') + '" data-destino="' + d.id + '" href="' + d.href + '"' + (d.id === at ? ' aria-current="page"' : '') + '>'
    + '<span class="nvd__ic">' + (d.id === 'agora' ? kaiHTML('mini', 'idle') : d.ic) + '</span><span class="nvd__nome">' + d.nome + '</span></a>';
  return '<nav class="nvd" aria-label="Delivery OS">' + DESTINOS.map(item).join('')
    + '<a class="nvd__item nvd__item--central" data-destino="central" href="' + CENTRAL.href + '" data-central><span class="nvd__ic">' + CENTRAL.ic + '</span><span class="nvd__nome">Central</span></a></nav>';
}
function marcar() {
  const at = destinoDo(menuAtual(location.hash));
  for (const a of document.querySelectorAll('.nvd .nvd__item')) { if (a.dataset.destino === at) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
}
function montar() {
  if (document.querySelector('.nvd')) return;
  const main = document.querySelector('main.org'); if (!main) return;
  main.insertAdjacentHTML('beforebegin', trilhoHTML(menuAtual(location.hash)));
  document.body.classList.add('com-trilho');
  addEventListener('hashchange', marcar);
  // A Kai do trilho é a mesma Kai do topo: mesmo estado e mesmo tom, inclusive "sem leitura". Uma inteligência só.
  try {
    const el = document.querySelector('.nvd .tata-kai'), k = controlarKai(el);
    const sync = () => { const h = document.querySelector('.real-header .tata-kai'); const tom = h ? h.dataset.tom : 'sem_leitura'; if (tom) el.dataset.tom = tom; else delete el.dataset.tom; k.estado(h?.dataset.kai || 'ausente'); };
    sync(); new MutationObserver(sync).observe(document.querySelector('.real-header') || document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-kai', 'data-tom'] });
  } catch { /* sem arte: fica o disco verde, a navegação segue */ }
}
if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar(); }
