// Lista do delivery por CADEIA DE RELEITURA (revisão 06/12-f).
//
// A revisão e (delivery-vigente-20261206.mjs) já separava "última leitura" de "última mudança" no pacote que traz a
// lista. Mas quando a ponte do caixa corta a lista (nenhum pedido mudou há mais de 180 s), a e só devolvia a última
// lista por uma janela fixa de 15 min. Isso tratava como regra o que deveria ser exceção.
//
// Regra desta revisão: um pedido não precisa mudar para continuar observado.
//  - Cada pacote aceito na ingestão avança um estado por fonte (`reader_delivery_cadeia`):
//      lista válida          → nova lista; a cadeia começa (reobservado_ate = max(última mudança, última leitura)).
//      lista cortada + prova → a cadeia avança, se a nova leitura provada vier a no máximo LACUNA_MS da anterior e no
//                              mesmo dia. A prova é a `delivery_health` assinada (HEALTHY, com progresso recente).
//      qualquer outra coisa  → a cadeia QUEBRA (leitor sem prova, lacuna, troca de dia, lista malformada).
//    Pacote duplicado ou fora de ordem (sequence <= última) não muda nada.
//  - Na API, com a cadeia inteira e referente EXATAMENTE ao pacote em mãos, a lista vale sem teto de tempo além do
//    dia: `vigencia_servidor.base='cadeia'`.
//  - Os 15 min da revisão e ficam só como CONTINGÊNCIA, quando a cadeia não está comprovada (falha de gravação,
//    corrida entre ingestão e leitura, primeira publicação): `vigencia_servidor.base='contingencia'`.
//  - A prova da comanda (`order_context`) e o conselho de sacolas (`packaging_advice`) do MESMO pacote da lista
//    voltam junto com ela. Os dois são presos ao pedido por ref + revisão; nada é inferido nem rejuvenescido.
//  - Lista carregada nunca autoriza ação: `autoriza_acao:false`.
// Qualquer falha aqui só desliga a continuidade; a resposta da ingestão nunca muda.
import {deliveryObserved} from './adaptadores-salao-atores-r9.mjs';
import {lensAt} from './receiver-lente-20261205.mjs';
import {deliveryVigente, reobservadoEm} from './delivery-vigente-20261206.mjs';

export const LACUNA_MS = 180_000;
const SRC = 'itaim-reader-detail';
export const schemaCadeia = "CREATE TABLE IF NOT EXISTS reader_delivery_cadeia (source TEXT PRIMARY KEY CHECK(source='itaim-reader-detail'), lista_sequence INTEGER NOT NULL CHECK(lista_sequence>0), lista_captured_at INTEGER NOT NULL, delivery TEXT NOT NULL, blocos TEXT NOT NULL, reobservado_ate INTEGER NOT NULL, cadeia_ok INTEGER NOT NULL CHECK(cadeia_ok IN (0,1)), ultima_sequence INTEGER NOT NULL)";
const dia = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
const listaValida = d => d?.status === 'OBSERVED_PARTIAL' && Number.isSafeInteger(d.latest_observed_at) && Array.isArray(d.orders);
const cortada = d => !d || d.status === 'UNKNOWN';

/** Próximo estado da cadeia, puro. `atual` = linha lida (ou null); `seq`, `o` = envelope.sequence e observation. */
export function proximoEstado(atual, seq, o) {
  if (!Number.isSafeInteger(seq) || !Number.isSafeInteger(o?.captured_at)) return null;
  if (atual && seq <= atual.ultima_sequence) return null; // duplicado ou fora de ordem
  const reob = reobservadoEm(o);
  if (listaValida(o.delivery)) {
    return { lista_sequence: seq, lista_captured_at: o.captured_at, delivery: o.delivery,
      blocos: { order_context: o.order_context ?? null, packaging_advice: o.packaging_advice ?? null },
      reobservado_ate: Math.max(o.delivery.latest_observed_at, reob ?? 0), cadeia_ok: 1, ultima_sequence: seq };
  }
  if (!atual) return null;
  const segue = atual.cadeia_ok === 1 && cortada(o.delivery) && reob !== null && reob - atual.reobservado_ate <= LACUNA_MS
    && dia(reob) === dia(atual.lista_captured_at);
  return { ...atual, reobservado_ate: segue ? Math.max(atual.reobservado_ate, reob) : atual.reobservado_ate, cadeia_ok: segue ? 1 : 0, ultima_sequence: seq };
}

/** Depois de uma ingestão aceita (200). Nunca lança; devolve o que aconteceu, para teste e registro. */
export async function registrarCadeia(db, copiaDoPedido) {
  try {
    const p = JSON.parse(await copiaDoPedido.text()), e = p?.envelope, o = e?.observation;
    if (e?.source !== SRC) return 'IGNORADO';
    const atual = await lerCadeia(db), novo = proximoEstado(atual, e.sequence, o);
    if (!novo) return atual && e.sequence <= atual.ultima_sequence ? 'FORA_DE_ORDEM' : 'SEM_LISTA';
    const args = [novo.lista_sequence, novo.lista_captured_at, JSON.stringify(novo.delivery), JSON.stringify(novo.blocos), novo.reobservado_ate, novo.cadeia_ok, novo.ultima_sequence];
    const w = atual
      ? await db.prepare('UPDATE reader_delivery_cadeia SET lista_sequence=?,lista_captured_at=?,delivery=?,blocos=?,reobservado_ate=?,cadeia_ok=?,ultima_sequence=? WHERE source=? AND ultima_sequence=?').bind(...args, SRC, atual.ultima_sequence).run()
      : await db.prepare('INSERT INTO reader_delivery_cadeia(source,lista_sequence,lista_captured_at,delivery,blocos,reobservado_ate,cadeia_ok,ultima_sequence) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(source) DO NOTHING').bind(SRC, ...args).run();
    if (w.meta?.changes !== 1) return 'CONCORRENTE';
    return listaValida(o.delivery) ? 'LISTA' : novo.cadeia_ok ? 'CADEIA' : 'QUEBRA';
  } catch { return 'FALHA'; }
}

/** Estado guardado, ou null (tabela ausente, vazia ou ilegível: só a contingência deixa de existir). */
export async function lerCadeia(db) {
  try {
    const r = await db.prepare('SELECT lista_sequence,lista_captured_at,delivery,blocos,reobservado_ate,cadeia_ok,ultima_sequence FROM reader_delivery_cadeia WHERE source=?').bind(SRC).first();
    return r ? { ...r, delivery: JSON.parse(r.delivery), blocos: JSON.parse(r.blocos) } : null;
  } catch { return null; }
}

/** `delivery` da API e os blocos da MESMA leitura da lista (só quando ela foi carregada). */
export function vigenteComCadeia(v, cad, now = Date.now()) {
  const d = v?.delivery;
  if (!v || !Number.isSafeInteger(v.captured_at) || listaValida(d) || !cad || !listaValida(cad.delivery)) return { delivery: deliveryVigente(v, null, now), blocos: null };
  const g = cad.delivery, reob = reobservadoEm(v);
  if (cortada(d) && reob !== null && cad.cadeia_ok === 1 && cad.ultima_sequence === v.captured_at && cad.lista_captured_at <= v.captured_at
    && g.latest_observed_at <= cad.lista_captured_at && cad.reobservado_ate <= v.captured_at && dia(cad.lista_captured_at) === dia(v.captured_at)) {
    const o = deliveryObserved({ ...v, delivery: { ...g, latest_observed_at: Math.max(g.latest_observed_at, cad.reobservado_ate) } }, lensAt(v, now));
    if (o.status === 'OBSERVED_PARTIAL') return { delivery: { ...o, latest_observed_at: g.latest_observed_at, vigencia_servidor: { carregada: true, base: 'cadeia', lista_capturada_em: cad.lista_captured_at, reobservado_ate: cad.reobservado_ate, autoriza_acao: false } }, blocos: cad.blocos };
  }
  const x = deliveryVigente(v, { sequence: cad.lista_sequence, captured_at: cad.lista_captured_at, delivery: g }, now);
  if (x?.vigencia_servidor?.carregada) return { delivery: { ...x, vigencia_servidor: { ...x.vigencia_servidor, base: 'contingencia', autoriza_acao: false } }, blocos: cad.blocos };
  return { delivery: x, blocos: null };
}
