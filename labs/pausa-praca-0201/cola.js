/* Pausa por praça na tela do Itaim. Vai no fim do /operacao-real.js e usa os nomes daquele módulo: data, params, relogioReal, exiting, sessionUnavailable.
   Só lê o que a tela já recebeu. Grava no servidor apenas o episódio terminado (praça, minutos e contagens; nenhum pedido, cliente ou pessoa). */
const CH = 'tata-pausa-praca-v1', FILA = 'tata-pausa-praca-fila-v1', ROTA = '/api/pausas-praca';
const le = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, grava = (k, x) => { try { localStorage.setItem(k, JSON.stringify(x)); } catch {} };
const sL = T.novaSessao(), sP = P.novaSessao(), L = P.LIMITES, guardado = le(CH), s = guardado?.v === 1 ? guardado.s : novo(); let vista = 0, q = null, lido = 0, res = {}, buscou = 0, enviando = false, escrito = '', nomear = null;
// o termômetro da tela já guarda a noite no aparelho: começar dele evita esquecer o ritmo ao recarregar
try { const m = JSON.parse(localStorage.getItem('tata-termometro-v1')); if (m.versao === T.PARAMETROS.versao) { Object.assign(sL, m.loja, { pedidos: new Map(m.loja.pedidos) }); Object.assign(sP, m.pracas); } } catch {}
import('/surfaces/nomes-referencia-v73.js').then(m => { nomear = m.referenceProductName; }).catch(() => {});

async function buscar(agora) { buscou = agora; try { const r = await fetch(ROTA, { cache: 'no-store' }); if (r.ok) res = resumo((await r.json()).episodios ?? []); } catch {} }
async function enviar() {
  const f = le(FILA) ?? []; if (!f.length || enviando) return; enviando = true;
  try { const r = await fetch(ROTA, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ episodios: f.slice(0, 20) }) }); if (r.ok || r.status === 400) { grava(FILA, (le(FILA) ?? []).slice(20)); buscou = 0; } } catch {} enviando = false;
}
function ler() {
  const agora = relogioReal(), fonte = data?.production_tv; if (exiting || sessionUnavailable) { q = null; return; }
  if (fonte?.status === 'OBSERVED_PARTIAL' && fonte.source_at > vista && agora - fonte.source_at <= 180000) {
    vista = lido = fonte.source_at; const l = T.doDeliveryOS(data, vista); for (const x of l.em_preparo) x.id = x.id.slice(0, 16);
    const c = P.doDeliveryOS(data), r = T.observar(sL, l), a = P.observar(sP, { dia: l.dia, t: l.t, ...c }, r), al = P.alvo(c), fim = passo(s, { now: vista, dia: l.dia, prod: fonte.orders, r, a, al, L });
    if (fim.length) { grava(FILA, [...(le(FILA) ?? []), ...fim].slice(-60)); void enviar(); }
    grava(CH, { v: 1, s }); q = quadro({ now: vista, r, a, al, L, s, prod: fonte.orders, res });
  } else if (agora - lido > 180000) q = null;
  // a conversa da Tatá e o balão do copiloto leem a mesma conta (surfaces/tata-conversa.js e inteligencia-medias.js, no servidor)
  globalThis.__tataPausa = q && { ...q, resposta: () => resposta(q) };
}

const casa = document.createElement('section'); casa.id = 'tata-pausa-praca'; casa.hidden = true; casa.setAttribute('aria-labelledby', 'tata-pausa-titulo');
const t = x => String(x ?? '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const linha = p => '<li data-estado="' + p.estado + '"><a href="#/copiloto?unidade=ITAIM&menu=pracas&area=' + p.id + '">' + t(p.nome) + '</a><span class="pp-barra" aria-hidden="true"><i style="width:' + Math.min(100, Math.round(100 * p.itens / p.limite)) + '%"></i></span><b>' + p.itens + '<small> de ' + p.limite + '</small></b>' + (p.texto ? '<p>' + t(p.texto) + '</p>' : '')
  + (['pausar', 'cheia'].includes(p.estado) && p.pesam.length ? '<p class="pp-itens">Pesam mais agora: ' + t(p.pesam.map(x => x.q + ' ' + (nomear?.(x.sku) ?? 'produto ' + x.sku)).join(', ')) + '.</p>' : '') + '</li>';
function pintar() {
  const p = params(), area = p.get('area'), aqui = (p.get('menu') ?? '') === 'pracas' && !p.has('tela') && !p.has('imprimir') && !location.hash.startsWith('#/entregas'); casa.hidden = !aqui; if (!aqui) return;
  const v = q && Object.hasOwn(L, area ?? '') ? q.pracas.filter(x => x.id === area) : area ? [] : q?.pracas ?? [], ditas = [...v.map(x => x.vezes), area ? null : q?.vezesLoja].filter(Boolean);
  if (area && !v.length) { casa.hidden = true; return; }
  const html = '<h2 id="tata-pausa-titulo">Pausar só uma praça</h2>' + (!q ? '<p>Sem leitura da cozinha agora. Confira no Gestor.</p>'
    : '<p>' + (q.loja ? 'A cozinha toda está no limite: pause a loja, não só uma praça.' : q.sugestao.length ? 'Dá para pausar só ' + t(q.pracas.filter(x => q.sugestao.includes(x.id)).map(x => x.nome).join(' e ')) + ', sem fechar a loja.' : q.jantar ? 'Nenhuma praça pede pausa agora.' : 'Só a contagem: os avisos valem no jantar, a partir das 18h15.') + '</p><ul>' + v.map(linha).join('') + '</ul>'
      + (q.sugestao.length || q.loja ? '<a class="pp-gestor" href="https://gestordepedidos.ifood.com.br/" target="_blank" rel="noopener noreferrer">Abrir o Gestor para pausar</a>' : '')
      + '<details><summary>O que aconteceu nas outras vezes</summary>' + (ditas.length ? ditas.map(x => '<p>' + t(x.texto) + '</p>').join('') + '<p><small>É o que aconteceu, não uma prova. “Pausada” é dedução: a praça parou de receber pedido e a loja não.</small></p>' : '<p>Ainda nenhuma vez registrada. O registro é automático, no jantar: ninguém precisa anotar.</p>') + '</details>');
  if (html === escrito) return; const aberto = casa.querySelector('details')?.open; casa.innerHTML = escrito = html; if (aberto) casa.querySelector('details')?.setAttribute('open', '');
}
const estilo = document.createElement('style');
estilo.textContent = '#tata-pausa-praca,#tata-pausa-praca *{all:revert}#tata-pausa-praca[hidden]{display:none}#tata-pausa-praca{margin:0 0 18px;padding:18px 22px;border-radius:14px;background:var(--org-vivo-veu,rgba(140,198,63,.08));font:400 16px/1.45 var(--org-interface,system-ui,sans-serif);color:var(--org-creme-3,#e9e2ce)}'
  + '#tata-pausa-praca h2{margin:0 0 4px;font:600 24px/1.2 var(--org-serifa,Georgia,serif);color:var(--org-creme,#f2ebd9)}#tata-pausa-praca p{margin:0}#tata-pausa-praca ul{list-style:none;margin:12px 0 0;padding:0}'
  + '#tata-pausa-praca li{display:grid;grid-template-columns:minmax(120px,1fr) minmax(80px,2fr) auto;gap:2px 14px;align-items:center;padding:4px 0;border-top:1px solid rgba(128,128,128,.28)}#tata-pausa-praca li:has(p){padding-bottom:12px}#tata-pausa-praca li>a{display:flex;align-items:center;min-height:44px;color:var(--org-creme,#f2ebd9);font-weight:600;text-decoration:none}#tata-pausa-praca li b{font-size:20px;text-align:right}#tata-pausa-praca li small{font-size:14px;font-weight:400;color:var(--org-verde-texto,#bfcbb2)}#tata-pausa-praca li p{grid-column:1/-1;color:var(--org-verde-texto,#bfcbb2)}'
  + '#tata-pausa-praca .pp-barra{height:6px;border-radius:3px;background:rgba(128,128,128,.28);overflow:hidden}#tata-pausa-praca .pp-barra i{display:block;height:100%;border-radius:3px;background:var(--org-vivo,#8cc63f)}#tata-pausa-praca li:is([data-estado=enchendo],[data-estado=cheia],[data-estado=pausar]) .pp-barra i{background:var(--org-ambar,#e0a25a)}#tata-pausa-praca li:is([data-estado=pausar],[data-estado=voltar]) p:first-of-type{color:var(--org-creme,#f2ebd9);font-weight:600}'
  + '#tata-pausa-praca .pp-gestor{display:inline-flex;align-items:center;min-height:48px;margin:12px 0 0;padding:0 22px;border-radius:999px;background:var(--org-creme,#f2ebd9);color:var(--org-fundo,#08130d);font-weight:600;text-decoration:none}#tata-pausa-praca summary{line-height:48px;cursor:pointer}#tata-pausa-praca details p+p{margin-top:6px}@media print{#tata-pausa-praca{display:none!important}}';
const vizinho = document.getElementById('real-search') ?? document.getElementById('real-content');
if (vizinho) {
  document.head.append(estilo); vizinho.before(casa);
  const volta = () => { try { ler(); pintar(); const agora = relogioReal(); if (q && agora - buscou > 30 * 60000) void buscar(agora); } catch (e) { casa.dataset.falha = e.message; globalThis.__tataPausa = null; } };
  setInterval(volta, 5000); addEventListener('hashchange', () => setTimeout(volta, 0)); setInterval(() => void enviar(), 120000); volta();
}
