// Lista do delivery no servidor (revisão 06/12-e).
//
// Medido ao vivo em 05/12 (40 leituras, 40 min): a lista sumiu 2 vezes com o leitor HEALTHY. Duas travas somadas:
//  1. Caixa: a ponte do leitor manda a lista como UNKNOWN, sem pedidos, quando nenhum pedido MUDA há mais de 180 s.
//  2. Nuvem: `deliveryObserved(v)` rodava no relógio real contra `latest_observed_at` (= última MUDANÇA). Uma lista
//     que chegava com 150 s sem mudança saía da API como UNKNOWN poucos segundos depois.
// A continuidade da tela (05/12-d) cobria isso só no aparelho que já tinha a lista: TV recém-aberta, aba nova ou
// aparelho trocado ficavam sem nada.
//
// Regra (a mesma da tela, agora na fonte):
//  - A validade da lista vai até o último lote que o leitor PROVOU ter lido com sucesso: `delivery_health` assinado,
//    HEALTHY, com progresso recente. Avaliada na lente da captura, não no relógio de quem pergunta.
//  - Se o pacote chegar sem lista e o leitor provar que releu depois, a API devolve a última lista válida guardada:
//    mesmo dia de São Paulo, no máximo 15 min desde a captura dela, marcada `vigencia_servidor.carregada`, com a
//    hora da captura. Nenhum pedido é rejuvenescido: `observado_em`, prazos e eventos ficam como a fonte mandou.
//  - Sem prova do leitor, sem lista guardada ou fora da janela: UNKNOWN, como antes.
// Guardar a lista nunca altera a resposta da ingestão; qualquer falha aqui só desliga a continuidade.
import {deliveryObserved} from './adaptadores-salao-atores-r9.mjs';
import {lensAt} from './receiver-lente-20261205.mjs';
export const MAX_CARREGAR_MS = 15 * 60_000;
export const schemaVigente = "CREATE TABLE IF NOT EXISTS reader_delivery_vigente (source TEXT PRIMARY KEY CHECK(source='itaim-reader-detail'), sequence INTEGER NOT NULL CHECK(sequence>0), captured_at INTEGER NOT NULL, delivery TEXT NOT NULL)";
const dia = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
const listaValida = d => d?.status === 'OBSERVED_PARTIAL' && Number.isSafeInteger(d.latest_observed_at) && Array.isArray(d.orders);

/** Último lote lido com sucesso pelo leitor, provado pela saúde assinada do próprio pacote; null sem prova. */
export function reobservadoEm(v) {
  const h = v?.delivery_health, cap = v?.captured_at;
  if (!h || !Number.isSafeInteger(cap) || h.verdict !== 'HEALTHY' || h.recent_progress !== true) return null;
  if (!Number.isSafeInteger(h.checked_at) || !Number.isSafeInteger(h.last_success_s) || h.last_success_s < 0) return null;
  if (h.checked_at > cap + 5_000 || cap - h.checked_at > 180_000 || h.last_success_s > 180) return null;
  return Math.min(h.checked_at - h.last_success_s * 1000, cap);
}

/** `delivery` da API. `ultima` = {sequence, captured_at, delivery} guardada na ingestão, ou null. */
export function deliveryVigente(v, ultima, now = Date.now()) {
  if (!v || !Number.isSafeInteger(v.captured_at)) return deliveryObserved(v, now);
  const t = lensAt(v, now), reob = reobservadoEm(v), d = v.delivery;
  if (listaValida(d)) {
    const o = deliveryObserved({ ...v, delivery: { ...d, latest_observed_at: Math.max(d.latest_observed_at, reob ?? d.latest_observed_at) } }, t);
    return o.status === 'OBSERVED_PARTIAL' ? { ...o, latest_observed_at: d.latest_observed_at } : o;
  }
  const g = ultima?.delivery;
  if (reob !== null && (!d || d.status === 'UNKNOWN') && listaValida(g) && Number.isSafeInteger(ultima.captured_at)
    && ultima.captured_at <= v.captured_at && v.captured_at - ultima.captured_at <= MAX_CARREGAR_MS
    && dia(ultima.captured_at) === dia(v.captured_at) && g.latest_observed_at <= ultima.captured_at) {
    const o = deliveryObserved({ ...v, delivery: { ...g, latest_observed_at: Math.max(g.latest_observed_at, reob) } }, t);
    if (o.status === 'OBSERVED_PARTIAL') return { ...o, latest_observed_at: g.latest_observed_at, vigencia_servidor: { carregada: true, lista_capturada_em: ultima.captured_at } };
  }
  return deliveryObserved(v, t);
}

/** Depois de uma ingestão aceita (200), guarda a lista do pacote se ela for válida. Nunca lança. */
export async function guardarUltimaLista(db, copiaDoPedido) {
  try {
    const p = JSON.parse(await copiaDoPedido.text()), e = p?.envelope, o = e?.observation;
    if (e?.source !== 'itaim-reader-detail' || !Number.isSafeInteger(e.sequence) || !Number.isSafeInteger(o?.captured_at) || !listaValida(o.delivery)) return false;
    const w = await db.prepare("INSERT INTO reader_delivery_vigente(source,sequence,captured_at,delivery) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET sequence=excluded.sequence,captured_at=excluded.captured_at,delivery=excluded.delivery WHERE excluded.sequence>reader_delivery_vigente.sequence")
      .bind(e.source, e.sequence, o.captured_at, JSON.stringify(o.delivery)).run();
    return w.meta?.changes === 1;
  } catch { return false; }
}

/** Lista guardada, ou null (tabela ausente, vazia ou ilegível: continuidade desligada, nunca erro). */
export async function lerUltimaLista(db) {
  try {
    const r = await db.prepare("SELECT sequence,captured_at,delivery FROM reader_delivery_vigente WHERE source='itaim-reader-detail'").first();
    return r ? { sequence: r.sequence, captured_at: r.captured_at, delivery: JSON.parse(r.delivery) } : null;
  } catch { return null; }
}
