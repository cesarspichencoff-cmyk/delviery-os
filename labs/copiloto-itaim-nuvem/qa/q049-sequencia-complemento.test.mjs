// Q-049 (César, 09/12): "apresentar a sequência Teknisa quando a identidade da comanda estiver comprovada, sinalizando
// separadamente que os complementos não foram conferidos". node qa/q049-sequencia-complemento.test.mjs [assets]
// Prova: o contrato aceita a sequência com a classe complemento_nao_lido_pela_teknisa e continua recusando qualquer outra
// classe (observação não lida, divergente, relações não confirmadas) e sufixo repetido; a identidade exibida mostra a
// sequência com o aviso separado; confirmedSequence (impressão, embalagens, SAC, ações) continua exigindo a
// correspondência comprovada; a correspondência comprovada sai exatamente como antes, sem aviso.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 300) : "")); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "q049-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const I = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "order-identity-r60.js")).href);
const C = await import(pathToFileURL(path.join(raiz, "servidor", "contrato-detalhado-embalagens-r2.candidate.mjs")).href);
const now = Date.parse("2026-12-09T15:00:00Z"), rev = k => k.repeat(64), ref = k => k.repeat(24);
const pedido = (r, cod, k) => ({ ref: ref(r), codigo_curto: cod, revisao: rev(k), retido: false, observado_em: now - 5000, itens: [] });
const ctx = (r, k, match, suffix) => ({ ref: ref(r), revision: rev(k), native_suffix: suffix, notes: "NONE_RECORDED_IN_GESTOR_ITEMS", options: "PRESENT_IN_GESTOR", match, printed_sequence: null, action_authorized: false });
const orders = [pedido("a", "1111", "1"), pedido("b", "2222", "2"), pedido("c", "3333", "3"), pedido("d", "4444", "4")];
const delivery = { status: "OBSERVED_PARTIAL", latest_observed_at: now - 5000, orders };
const vm = oc => ({ schema: "deliveryos-real-viewmodels@1", unit: "ITAIM", demonstracao: false, somente_leitura: true, operational_authority: false, observed_at: now - 5000, delivery, order_context: oc });
const base = [ctx("a", "1", "correspondencia_comprovada", "101"), ctx("b", "2", "complemento_nao_lido_pela_teknisa", "102"), ctx("c", "3", "observacao_nao_lida_pela_teknisa", null), ctx("d", "4", "relacoes_nao_confirmadas", null)];

// 1. Contrato.
t("contrato aceita sequência com complemento não lido", C.validOrderContext(base, delivery) === true);
t("contrato continua aceitando a correspondência comprovada", C.validOrderContext([base[0]], delivery) === true);
for (const m of ["observacao_nao_lida_pela_teknisa", "observacao_divergente", "relacoes_nao_confirmadas"]) t("contrato recusa sequência com " + m, C.validOrderContext([ctx("c", "3", m, "103")], delivery) === false);
t("contrato recusa sufixo repetido entre as duas classes", C.validOrderContext([ctx("a", "1", "correspondencia_comprovada", "101"), ctx("b", "2", "complemento_nao_lido_pela_teknisa", "101")], delivery) === false);
t("contrato recusa sufixo fora de 3 dígitos", C.validOrderContext([ctx("b", "2", "complemento_nao_lido_pela_teknisa", "12")], delivery) === false);
t("contrato recusa action_authorized verdadeiro", C.validOrderContext([{ ...ctx("b", "2", "complemento_nao_lido_pela_teknisa", "102"), action_authorized: true }], delivery) === false);

// 2. Tela.
const v = vm(base);
t("comprovada: sequência sem aviso, exatamente como antes", I.orderIdentityFor(v, orders[0], now) === "Comanda 101 · iFood 1111", I.orderIdentityFor(v, orders[0], now));
t("complemento não lido: sequência com o aviso separado", I.orderIdentityFor(v, orders[1], now) === "Comanda 102 · iFood 2222 · complementos não conferidos", I.orderIdentityFor(v, orders[1], now));
t("observação não lida: sem sequência", I.orderIdentityFor(v, orders[2], now) === "Comanda — · iFood 3333");
t("confirmedSequence segue estrita (ações, impressão, embalagens, SAC)", I.confirmedSequence(v, orders[0], now) === "101" && I.confirmedSequence(v, orders[1], now) === null);
t("sequenceComplementsUnchecked só para a classe do complemento", I.sequenceComplementsUnchecked(v, orders[1], now) === "102" && I.sequenceComplementsUnchecked(v, orders[0], now) === null && I.sequenceComplementsUnchecked(v, orders[2], now) === null);
const dup = vm([ctx("a", "1", "correspondencia_comprovada", "101"), ctx("b", "2", "complemento_nao_lido_pela_teknisa", "101")]);
t("sufixo repetido na leitura: nenhuma das duas mostra a sequência", I.orderIdentityFor(dup, orders[1], now) === "Comanda — · iFood 2222" && I.confirmedSequence(dup, orders[0], now) === null);
const outraRev = vm([ctx("a", "1", "correspondencia_comprovada", "101"), { ...ctx("b", "2", "complemento_nao_lido_pela_teknisa", "102"), revision: rev("9") }]);
t("revisão diferente da do pedido: sem sequência", I.orderIdentityFor(outraRev, orders[1], now) === "Comanda — · iFood 2222");
const velha = { ...v, observed_at: now - 60_000 };
t("leitura velha: sem sequência em nenhuma classe", I.orderIdentityFor(velha, orders[1], now) === "Comanda — · iFood 2222" && I.orderIdentityFor(velha, orders[0], now) === "Comanda — · iFood 1111");
t("aviso é constante exportada", I.COMPLEMENTOS_NAO_CONFERIDOS === "complementos não conferidos");

console.log((ok === n ? "OK " : "FALHOU ") + ok + "/" + n); process.exit(ok === n ? 0 : 1);
