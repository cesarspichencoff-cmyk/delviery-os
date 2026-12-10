// Relógio explícito da leitura (revisão 05/12-d). Substitui a troca global de Date.now durante a renderização.
//
// Instantes que a tela separa (nunca misturar):
//  - capturado_em   (v.observed_at): quando o leitor do caixa capturou o pacote;
//  - fonte          (<bloco>.source_at / observed_at): quando a fonte daquele bloco foi observada (TV do Gestor, salão…);
//  - mudou_em       (delivery.ultima_mudanca_em): quando o último pedido da lista MUDOU;
//  - reobservado_em (delivery.vigencia.reobservado_em): último lote do leitor lido com sucesso (saúde HEALTHY);
//  - recebido_em    : quando a leitura chegou a este aparelho;
//  - agora          : relógio real do aparelho;
//  - avaliado_em    : instante em que a tela julga a validade dos blocos (a "lente": captura + 5 s, nunca depois do real).
//
// Só o código do produto lê `agora()`; bibliotecas e o navegador seguem vendo o Date.now verdadeiro.
//
// Hora do servidor (revisão 10/12-al). A validade da leitura não pode depender do relógio do aparelho: o touch do delivery
// com o relógio atrasado via "Delivery sem leitura" enquanto o celular, com a mesma leitura, via "Lendo" (César, 09/12).
// Cada leitura da própria origem traz o cabeçalho Date do servidor; a diferença medida (com metade do tempo de ida e volta)
// corrige o relógio do aparelho. Até 2 s de diferença nada muda (o aparelho de relógio certo fica exatamente como antes).
let lente = null, desvio = 0;
export const DESVIO_MIN_MS = 2000;
export function real() { return Date.now() + desvio; }
export function desvioDoAparelho() { return desvio; }
export function acertarPeloServidor(resp, t0, t1) {
  try {
    const d = Date.parse(resp?.headers?.get?.('Date') ?? '');
    if (!Number.isFinite(d) || !Number.isFinite(t0) || !Number.isFinite(t1) || t1 < t0 || t1 - t0 > 15000) return;
    const est = d + 500 - (t0 + t1) / 2; // Date tem resolução de 1 s (truncada): +500 ms centra o erro
    desvio = Math.abs(est) > DESVIO_MIN_MS ? Math.round(est) : 0;
  } catch { /* sem cabeçalho legível: mantém a última medida */ }
}
export function agora() { return lente ?? real(); }
export function avaliadoEm() { return lente; }
export function comLente(t, fn) {
  const anterior = lente;
  lente = Number.isSafeInteger(t) ? t : null;
  try { return fn(); } finally { lente = anterior; }
}
