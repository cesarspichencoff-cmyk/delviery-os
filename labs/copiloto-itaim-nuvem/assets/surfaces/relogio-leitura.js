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
let lente = null;
export function agora() { return lente ?? Date.now(); }
export function avaliadoEm() { return lente; }
export function comLente(t, fn) {
  const anterior = lente;
  lente = Number.isSafeInteger(t) ? t : null;
  try { return fn(); } finally { lente = anterior; }
}
