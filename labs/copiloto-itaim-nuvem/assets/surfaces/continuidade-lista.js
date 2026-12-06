// Continuidade da lista de pedidos do delivery (revisão 05/12-d).
//
// Causa medida (D1 real, 05/12 21:13): a ponte do leitor projeta a lista como UNKNOWN sempre que o último pedido
// MUDOU há mais de 180 s, mesmo com o leitor saudável lendo a fonte a cada ~25 s. Em horário calmo, Prazos,
// Expedição, Sacolas, Composição, Praças e Delivery sumiam a cada poucos minutos; na tela, ~25 portões repetiam a
// mesma regra contra o carimbo da última MUDANÇA.
//
// Regra desta camada (só na tela, nada é escrito em lugar nenhum):
//  1. A lista vale até o último lote do leitor lido com sucesso (`reobservado_em`), não só até a última mudança.
//     `latest_observed_at` passa a ser max(mudou_em, reobservado_em); o carimbo original fica em `ultima_mudanca_em`.
//  2. Pacote novo com a lista UNKNOWN, leitor HEALTHY com progresso recente, mesmo dia: a tela segue com a última
//     lista válida, marcada `vigencia.carregada=true` e com o horário dela à vista. No máximo 15 min desde a captura
//     daquela lista; depois disso, ou com o leitor fora de HEALTHY, a lista cai como antes.
//  2b. Lista que o servidor já carregou (`vigencia_servidor`, 06/12-e): a tela mostra o aviso com a hora da captura
//     dela e não reinicia a janela de 15 min.
//  2c. 06/12-f: a lista carregada pelo servidor diz a base: 'cadeia' (releitura contínua comprovada) ou
//      'contingencia' (até 15 min). O aviso nomeia a contingência.
//  3. Nunca rejuvenesce pedido: `observado_em` de cada pedido, prazos e eventos do Gestor ficam como a fonte mandou.
const MAX_CARREGAR_MS = 15 * 60_000;
const CHAVE = 'tata.itaim.lista-delivery.v1';
const dia = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

/** Último lote lido com sucesso pelo leitor, provado pela própria saúde assinada; null se não houver prova. */
export function reobservadoEm(v) {
  const h = v?.delivery_health, cap = v?.observed_at;
  if (!h || !Number.isSafeInteger(cap) || h.verdict !== 'HEALTHY' || h.recent_progress !== true) return null;
  if (!Number.isSafeInteger(h.checked_at) || !Number.isSafeInteger(h.last_success_s) || h.last_success_s < 0) return null;
  if (h.checked_at > cap + 5_000 || cap - h.checked_at > 180_000 || h.last_success_s > 180) return null;
  const t = h.checked_at - h.last_success_s * 1000;
  return Math.min(t, cap);
}

// Não troca uma lista guardada mais nova por uma carregada mais velha.
const g0 = (g, capt) => !!g && Number.isSafeInteger(g.capturado_em) && g.capturado_em > capt;
const valida = d => d?.status === 'OBSERVED_PARTIAL' && Number.isSafeInteger(d.latest_observed_at) && Array.isArray(d.orders);

function lerGuardada() { try { const s = sessionStorage.getItem(CHAVE); return s ? JSON.parse(s) : null; } catch { return null; } }
function gravarGuardada(g) { try { g ? sessionStorage.setItem(CHAVE, JSON.stringify(g)) : sessionStorage.removeItem(CHAVE); } catch {} }

export function criarContinuidade({ memoria = true } = {}) {
  let guardada = memoria ? lerGuardada() : null;
  return {
    /** Recebe o pacote da API e devolve o pacote que a tela usa. Nunca altera `v`. */
    aplicar(v) {
      if (!v || !Number.isSafeInteger(v.observed_at)) return v;
      const reob = reobservadoEm(v), d = v.delivery;
      if (valida(d)) {
        // Lista que o servidor já carregou (06/12-e): vale a hora da captura DELA, nunca a do pacote; não estende a janela.
        const srv = d.vigencia_servidor?.carregada === true && Number.isSafeInteger(d.vigencia_servidor.lista_capturada_em) && d.vigencia_servidor.lista_capturada_em <= v.observed_at ? d.vigencia_servidor.lista_capturada_em : null;
        const mudou = d.latest_observed_at, vig = Math.max(mudou, reob ?? mudou), capt = srv ?? v.observed_at;
        if (!g0(guardada, capt)) { guardada = { delivery: d, capturado_em: capt, dia: dia(capt) }; if (memoria) gravarGuardada(guardada); }
        return { ...v, delivery: { ...d, latest_observed_at: vig, ultima_mudanca_em: mudou, vigencia: { mudou_em: mudou, reobservado_em: reob, lista_capturada_em: capt, carregada: srv !== null, base: srv !== null ? (d.vigencia_servidor.base ?? null) : null } } };
      }
      const g = guardada;
      if (g && reob !== null && (!d || d.status === 'UNKNOWN') && g.dia === dia(v.observed_at)
        && v.observed_at >= g.capturado_em && v.observed_at - g.capturado_em <= MAX_CARREGAR_MS) {
        const mudou = g.delivery.latest_observed_at;
        return { ...v, delivery: { ...g.delivery, latest_observed_at: Math.max(mudou, reob), ultima_mudanca_em: mudou, vigencia: { mudou_em: mudou, reobservado_em: reob, lista_capturada_em: g.capturado_em, carregada: true } } };
      }
      if (g && (g.dia !== dia(v.observed_at) || v.observed_at - g.capturado_em > MAX_CARREGAR_MS)) { guardada = null; if (memoria) gravarGuardada(null); }
      return v;
    },
    limpar() { guardada = null; if (memoria) gravarGuardada(null); },
  };
}

/** Linha para a tela: diz de quando é a lista e por que ela ainda vale. Vazio quando a lista é a do próprio pacote. */
export function avisoVigencia(d, relogio) {
  const x = d?.vigencia;
  if (!x?.carregada) return '';
  const r = relogio, e = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return '<p class="real-notice" data-lista-carregada>Lista de pedidos das ' + e(r(x.lista_capturada_em)) + ' · nenhum pedido mudou desde ' + e(r(x.mudou_em)) + ' · leitor saudável (último lote às ' + e(r(x.reobservado_em)) + ')' + (x.base === 'contingencia' ? ' · leitura contínua não comprovada: contingência de até 15 min' : '') + '.</p>';
}
