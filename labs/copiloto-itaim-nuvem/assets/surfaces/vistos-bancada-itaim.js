/**
 * Vistos da Boqueta como FATOS do catálogo canônico (Q-036, laboratório, 21/11/2026). Funções puras.
 *
 * Um visto ("a parte da Cozinha do 007 chegou à boqueta") é o registro explícito que o D81 já previu: a bancada
 * declarando trabalho de praça. Por isso o visto NÃO tem contrato próprio — ele é um `trabalho_praca_observado@1`
 * (`src/product/eventos/catalogo-operacional.ts`), montado byte a byte como o produtor existente
 * (`produtor-trabalho-praca.ts`: mesma chave idempotente, mesmo `event_id`, mesmo `trabalho_id`), e o transporte de
 * laboratório é o ledger SOMBRA existente (`ledger-shadow.ts`, D82: desligado por padrão, arquivo próprio). Nenhuma
 * família de evento nova, nenhum estado guardado fora do log (L8): a tela é projeção.
 *
 * Mapeamento:
 *   - pedido_id = chave do pedido em hash (chave_gestor); praca_id = praça da prévia; quantidade = unidades da parte;
 *   - referencia (grupo) = "boqueta:" + assinatura do conteúdo da parte. Mudou item, quantidade, observação ou revisão
 *     → é OUTRO trabalho, ainda sem visto (o visto antigo não vale para o conteúdo novo);
 *   - "Recebi esta parte" = estado `concluido`; "desfazer" = estado `aguardando`, numa revisão nova;
 *   - revisão = última revisão conhecida daquele trabalho + 1 (controle otimista). Com o botão que alterna, a revisão
 *     ímpar é sempre "recebida" e a par "desfeita": dois aparelhos na mesma revisão fizeram a MESMA transição, e a chave
 *     colide (o ledger responde `conflito`, que sozinho é concordância). A divergência real aparece quando um aparelho
 *     seguiu mexendo a partir de uma base que não era a do log: o provedor tira esses passos da fila e a parte pede
 *     conferência naquele aparelho (vistos-navegador.js), em vez de um lado vencer em silêncio. Duas revisões iguais
 *     com estados diferentes (cliente fora do contrato) também viram conflito aqui.
 *
 * Divergências com o catálogo v1, declaradas (decisão do César, Q-036): (a) a projeção da plataforma recusa regressão,
 * então "desfazer" lá continua `concluido` com conflito; (b) o envelope v1 não carrega autoria — aqui vai
 * `terminal_opaco`, campo PROPOSTO, fora da impressão do fato; (c) `concluido` sem `iniciado` vira conflito
 * `conclusao_antes_de_inicio` na projeção da plataforma, porque nenhuma praça registra início hoje.
 *
 * Fontes: o navegador nunca declara fato real. "aba:registro-operacao" = memória desta aba (não sai dela);
 * "fixture:registro-operacao" = laboratório (o mesmo carimbo do gesto de bancada em prévia). O real
 * ("registro-operacao") só pode nascer no servidor, pelo portão confiável do gesto de bancada — BLOQUEADO (Q-036).
 */

export const TIPO_TRABALHO = "trabalho_praca_observado";
export const VERSAO_TRABALHO = 1;
export const FONTE_LABORATORIO = "fixture:registro-operacao";
export const FONTE_DA_ABA = "aba:registro-operacao";
export const ESTADO_RECEBIDA = "concluido";
export const ESTADO_DESFEITA = "aguardando";
/** A mesma janela do portão do gesto de bancada em modo sombra (família de revisão de praça): ação mais velha que isso é recusada. */
export const JANELA_DO_SERVIDOR_MS = 90_000;

const PROIBIDAS = ["nome", "nome_cliente", "customer_name", "cliente", "telefone", "phone", "endereco", "address", "email", "cpf", "documento"];
const CAMPOS_DO_PAYLOAD = ["trabalho_id", "pedido_id", "praca_id", "referencia", "quantidade", "estado", "source_revision"];
const HEX64 = /^[a-f0-9]{64}$/;
const opaco = v => typeof v === "string" && /^[a-z0-9_.:-]{4,64}$/i.test(v) && !v.includes("@") && !/[0-9]{11,}/.test(v);

export const grupoDaParte = assinatura => "boqueta:" + assinatura;
/** Iguais a `chaveDoRegistro` e `trabalhoId` de produtor-trabalho-praca.ts (o teste compara byte a byte). */
export const chaveDoRegistro = r => [r.unidade, r.praca, r.pedido_id, r.grupo, r.estado, String(r.revisao)].join("|");
export const trabalhoId = r => "w:" + r.unidade + ":" + r.praca + ":" + r.pedido_id + ":" + r.grupo;
/** A impressão do fato, igual a `impressaoDoFato` do catálogo: sem event_id, observed_at, ingested_at nem autoria. */
export const impressaoDoFato = e => JSON.stringify({ tipo: e.event_type, versao: e.event_version, tenant: e.tenant_id, unidade: e.unit_id, ocorrido: e.occurred_at, payload: e.payload });

/** O envelope de um visto. `ocorrido_em` é o relógio do aparelho; o servidor do log carimba `observed_at`. */
export function eventoDeVisto({ acao, tenant = "tata", unidade, chave, praca, assinatura, quantidade = null, revisao, ocorrido_em, observado_em = ocorrido_em, fonte, terminal }) {
  const r = { unidade, praca, pedido_id: chave, grupo: grupoDaParte(assinatura), estado: acao === "desfazer" ? ESTADO_DESFEITA : ESTADO_RECEBIDA, revisao };
  const k = chaveDoRegistro(r);
  const visto = new Date(observado_em).toISOString();
  return {
    event_id: "trab-" + k,
    event_type: TIPO_TRABALHO,
    event_version: VERSAO_TRABALHO,
    tenant_id: tenant,
    unit_id: unidade,
    source: fonte,
    source_event_id: k,
    occurred_at: new Date(ocorrido_em).toISOString(),
    observed_at: visto,
    ingested_at: visto,
    correlation_id: trabalhoId(r),
    terminal_opaco: terminal,
    payload: { trabalho_id: trabalhoId(r), pedido_id: chave, praca_id: praca, referencia: r.grupo, quantidade, estado: r.estado, source_revision: revisao },
  };
}

/**
 * Valida um visto. Devolve null se aceitável, ou o motivo. `fontes` diz de onde este log aceita fatos (o servidor de
 * laboratório aceita só a fixture); `agora` liga a janela do servidor.
 */
export function recusaDoVisto(e, { unidade, fontes = [FONTE_LABORATORIO, FONTE_DA_ABA], agora } = {}) {
  if (!e || typeof e !== "object" || !e.payload || typeof e.payload !== "object") return "formato";
  if (e.event_type !== TIPO_TRABALHO) return "tipo";
  if (e.event_version !== VERSAO_TRABALHO) return "versao";
  if (unidade && e.unit_id !== unidade) return "unidade";
  if (!fontes.includes(e.source)) return "fonte";
  if ([...Object.keys(e), ...Object.keys(e.payload)].some(k => PROIBIDAS.includes(String(k).toLowerCase()))) return "dado_de_cliente";
  const p = e.payload;
  if (Object.keys(p).some(k => !CAMPOS_DO_PAYLOAD.includes(k))) return "payload";
  if (!HEX64.test(p.pedido_id ?? "")) return "pedido";
  if (!/^[a-z0-9_]{2,40}$/.test(p.praca_id ?? "")) return "praca";
  if (!/^boqueta:v[a-z0-9]{1,14}$/.test(p.referencia ?? "")) return "referencia";
  if (p.estado !== ESTADO_RECEBIDA && p.estado !== ESTADO_DESFEITA) return "estado";
  if (!Number.isSafeInteger(p.source_revision) || p.source_revision < 1) return "revisao";
  if (p.quantidade !== null && !(Number.isSafeInteger(p.quantidade) && p.quantidade > 0)) return "quantidade";
  if (!opaco(e.terminal_opaco)) return "terminal";
  const r = { unidade: e.unit_id, praca: p.praca_id, pedido_id: p.pedido_id, grupo: p.referencia, estado: p.estado, revisao: p.source_revision };
  if (e.source_event_id !== chaveDoRegistro(r) || e.event_id !== "trab-" + chaveDoRegistro(r) || p.trabalho_id !== trabalhoId(r) || e.correlation_id !== trabalhoId(r)) return "idempotencia";
  const oc = Date.parse(e.occurred_at ?? ""), ob = Date.parse(e.observed_at ?? "");
  if (!Number.isFinite(oc) || !Number.isFinite(ob) || !Number.isFinite(Date.parse(e.ingested_at ?? ""))) return "carimbo";
  if (oc > ob) return "relogio_adiantado";
  if (agora != null && (oc > agora || agora - oc > JANELA_DO_SERVIDOR_MS)) return oc > agora ? "relogio_adiantado" : "fora_da_janela";
  return null;
}

/**
 * Anexa ao log da ABA, com a semântica do ledger sombra: recusado, `duplicata_identica` (aceitação: a mesma chave com o
 * mesmo fato), `conflito` (a mesma chave com outro fato — não grava) ou `gravado` com log_seq.
 */
export function anexar(log, e, opcoes = {}) {
  const recusa = recusaDoVisto(e, opcoes);
  if (recusa) return { tipo: "recusado", motivo: recusa };
  const chave = e.source + "|" + e.source_event_id;
  const ja = log.find(x => x.source + "|" + x.source_event_id === chave);
  if (ja) return impressaoDoFato(ja) === impressaoDoFato(e) ? { tipo: "duplicata_identica", log_seq: ja.log_seq } : { tipo: "conflito", chave };
  const gravado = { ...e, log_seq: (log.at(-1)?.log_seq ?? 0) + 1 };
  log.push(gravado);
  return { tipo: "gravado", log_seq: gravado.log_seq };
}

/**
 * Projeção dos vistos: por trabalho, a MAIOR revisão vale (evento atrasado de revisão menor não volta o estado); duas
 * revisões iguais com estados diferentes = conflito. Reconstruível do log a qualquer momento.
 * Devolve Map(trabalho_id → { parte_id, assinatura, estado: recebida|desfeita|conflito, revisao, terminais, log_seq }).
 */
export function projetarVistos(eventos, { unidade, fontes } = {}) {
  const unicos = new Map();
  for (const e of eventos ?? []) {
    if (recusaDoVisto(e, { unidade, fontes }) || !Number.isSafeInteger(e.log_seq)) continue;
    const k = e.source + "|" + e.source_event_id;
    if (!unicos.has(k) || unicos.get(k).log_seq > e.log_seq) unicos.set(k, e);
  }
  const trabalhos = new Map();
  for (const e of [...unicos.values()].sort((a, b) => a.log_seq - b.log_seq)) {
    const p = e.payload;
    const estado = p.estado === ESTADO_RECEBIDA ? "recebida" : "desfeita";
    const atual = trabalhos.get(p.trabalho_id);
    const novo = { trabalho_id: p.trabalho_id, parte_id: p.pedido_id + "/" + p.praca_id, assinatura: p.referencia.slice("boqueta:".length),
      estado, revisao: p.source_revision, terminais: [e.terminal_opaco], log_seq: e.log_seq };
    if (!atual || p.source_revision > atual.revisao) trabalhos.set(p.trabalho_id, novo);
    else if (p.source_revision === atual.revisao && atual.estado !== "conflito" && atual.estado !== estado)
      trabalhos.set(p.trabalho_id, { ...atual, estado: "conflito", terminais: [...atual.terminais, e.terminal_opaco], log_seq: e.log_seq });
  }
  return trabalhos;
}

const daParte = (projecao, parteId) => [...projecao.values()].filter(t => t.parte_id === parteId);

/**
 * A situação de uma parte para o conteúdo ATUAL. `invalidadas` (Map trabalho_id → revisão) é a memória da tela de que o
 * conteúdo mudou depois do visto: se ele voltar a ser o que era, o visto antigo continua sem valer (a parte pode ter
 * voltado à cozinha), até um visto novo.
 */
export function situacaoDaParte(projecao, parteId, assinaturaAtual, { invalidadas } = {}) {
  const lista = daParte(projecao, parteId);
  const t = lista.find(x => x.assinatura === assinaturaAtual);
  if (t) {
    if (t.estado === "recebida" && (invalidadas?.get(t.trabalho_id) ?? 0) >= t.revisao) return { recebida: false, estado: "mudou_depois_do_visto", revisao: t.revisao };
    return { recebida: t.estado === "recebida", estado: t.estado, revisao: t.revisao, terminais: t.terminais };
  }
  return lista.some(x => x.estado === "recebida") ? { recebida: false, estado: "mudou_depois_do_visto", revisao: 0 } : { recebida: false, estado: "sem_visto", revisao: 0 };
}

/** Os vistos de outro conteúdo da mesma parte, que a tela deve lembrar como superados. */
export const vistosSuperados = (projecao, parteId, assinaturaAtual) =>
  daParte(projecao, parteId).filter(x => x.assinatura !== assinaturaAtual && x.estado === "recebida").map(x => [x.trabalho_id, x.revisao]);

/** A revisão que o próximo visto desta parte deve gravar (controle otimista). */
export const proximaRevisao = (projecao, parteId, assinatura) => (daParte(projecao, parteId).find(x => x.assinatura === assinatura)?.revisao ?? 0) + 1;
