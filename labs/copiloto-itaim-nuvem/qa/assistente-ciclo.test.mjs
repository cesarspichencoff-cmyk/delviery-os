// Ciclo de vida dos avisos da Tatá (08/12). node qa/assistente-ciclo.test.mjs [assets]
// Reproduz: a lista de preparo e a TV de motoboys do Gestor podem chegar atrasadas em relação ao Pronto; o estado do
// pedido no iFood (prazo.claim/ready, evento terminal) vem na mesma leitura. Exige: pronto apaga preparo no MESMO ciclo,
// cancelado/concluído apaga tudo, despachado nunca mais avisa preparo nem expedição, leitura antiga não ressuscita,
// código curto repetido mais tarde é outro pedido, e a leitura limpa continua válida pelos contratos.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { createRequire } from "node:module";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "assist-ciclo-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const mem = new Map(); globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const A = f => import(pathToFileURL(path.join(tmp, "assets", f)).href);
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 400) : "")); };
// fixture sintética de qa-tata.cjs (lida do próprio arquivo)
const src = fs.readFileSync(path.join(raiz, "qa", "qa-tata.cjs"), "utf8"), ini = src.indexOf("const T0="), fim = src.indexOf("(async()=>");
const { T0, fixture } = new Function("require", "path", "fs", src.slice(ini, fim).replace("let mode='ok',writes=0;const errors=[];", "") + ";return {T0,fixture}")(createRequire(import.meta.url), path, fs);
const { candidatos } = await A("surfaces/assistente-turno.js");
const temCiclo = fs.existsSync(path.join(ativos, "surfaces", "ciclo-pedido.js"));
const C = temCiclo ? await A("surfaces/ciclo-pedido.js") : null;
const { validProduction } = await A("surfaces/production-tv-contract.js"), { validMotoboys } = await A("surfaces/motoboys-tv-contract.js");
const pedido = (code, prazo, gestor = { classe: null, em: null, estado: "UNKNOWN", evento: null }) => ({ codigo_curto: code, prazo, gestor, observado_em: null, turno: "JANTAR", retido: false, itens: [] });
const leitura = (now, pedidos = []) => { const v = fixture(now); v.delivery = { status: "OBSERVED_PARTIAL", orders: pedidos.map(p => ({ ...p, observado_em: now - 2000 })), actions: false }; return v; };
const chaves = cs => cs.map(c => c.key);
// o assistente como a tela usa: memória do dia + candidatos daquela leitura
const memoria = C ? C.criarMemoriaCiclo({ store: globalThis.localStorage }) : null;
const avisos = (v, now) => candidatos(v, now, memoria ? memoria.observar(v, now) : undefined);

const t1 = T0 + 60_000;
const antes = avisos(leitura(t1), t1);
t1 && t("controle: em preparo com motoboy esperando gera aviso crítico", antes.some(c => c.key === "esperando:1234" && c.nivel === "critico"), chaves(antes));
// 1. O Gestor deu Pronto: o iFood já diz READY_TO_PICKUP, mas a lista de preparo e a TV de motoboys ainda mostram preparo.
const t2 = t1 + 15_000, pronto = pedido("1234", { claim: "READY_TO_PICKUP", ready: t2 - 5000, latest: t2 - 5000, inicio: T0 - 38 * 60_000, kind: "PROVIDER_RECORDED_TIMING", deadline: null, physical: null });
const depois = avisos(leitura(t2, [pronto]), t2);
t("pronto recebido: nenhum aviso de preparo do pedido no mesmo ciclo", !depois.some(c => /1234/.test(c.key) && ["esperando", "preparo", "risco-atraso"].includes(c.kind)), chaves(depois));
// 2. Leitura seguinte, ANTIGA no estado do iFood (sem o pedido) e com a lista ainda em preparo: não ressuscita.
const t3 = t2 + 15_000, velha = avisos(leitura(t3), t3);
t("dado antigo não faz o aviso removido reaparecer", !velha.some(c => /1234/.test(c.key) && ["esperando", "preparo", "risco-atraso"].includes(c.kind)), chaves(velha));
// 3. A memória sobrevive a recarregar a página (mesmo aparelho, mesmo dia).
const mem2 = C ? C.criarMemoriaCiclo({ store: globalThis.localStorage }) : null, t4 = t3 + 15_000;
const recarregada = candidatos(leitura(t4), t4, mem2 ? mem2.observar(leitura(t4), t4) : undefined);
t("recarregar a página não ressuscita o aviso", !recarregada.some(c => /1234/.test(c.key) && ["esperando", "preparo"].includes(c.kind)), chaves(recarregada));
// 4. Pronto pelo próprio Gestor (TV de motoboys), sem o iFood: some o preparo; o aviso de pronto parado continua.
const t5 = t4 + 15_000, v5 = leitura(t5); v5.production_tv.orders = v5.production_tv.orders.filter(o => o.code !== "1234");
const a5 = avisos(v5, t5); t("pronto parado (4444) continua avisando enquanto não sai", a5.some(c => c.key === "pronto:4444"), chaves(a5));
// 5. Despachado: some o pronto parado e nunca volta, mesmo com a TV de motoboys atrasada.
const t6 = t5 + 15_000, desp = pedido("4444", { claim: "DISPATCHED", ready: t6 - 20 * 60_000, latest: t6 - 3000, inicio: T0 - 50 * 60_000, kind: "PROVIDER_RECORDED_TIMING", deadline: null, physical: null });
const a6 = avisos(leitura(t6, [desp]), t6), a7 = avisos(leitura(t6 + 15_000), t6 + 15_000);
t("despachado: some o aviso de expedição", !a6.some(c => /4444/.test(c.key)), chaves(a6));
t("despachado: não volta com a TV atrasada", !a7.some(c => /4444/.test(c.key)), chaves(a7));
// 6. Cancelado e concluído: encerram todos os avisos do pedido (inclusive o de preparo do 5678 e o de conferir do 7777).
const t8 = t6 + 30_000, canc = pedido("5678", { claim: null, ready: null, latest: null, inicio: null, kind: null, deadline: null, physical: null }, { classe: "x", em: t8 - 1000, estado: "TERMINAL_RECORDED", evento: "CANCELLED" });
const conc = pedido("7777", { claim: "CONCLUDED", ready: t8 - 99 * 60_000, latest: t8 - 1000, inicio: T0 - 120 * 60_000, kind: "PROVIDER_RECORDED_TIMING", deadline: null, physical: null });
const a8 = avisos(leitura(t8, [canc, conc]), t8);
t("cancelado: nenhum aviso do pedido", !a8.some(c => /5678/.test(c.key)), chaves(a8));
t("concluído: nenhum aviso do pedido (nem conferir saída)", !a8.some(c => c.kind === "conferir-saida") && !a8.some(c => /7777/.test(c.key)), chaves(a8));
if (C) {
  // 7. A leitura limpa continua válida pelos contratos (vaga do removido fica ausente, espera recalculada).
  const v9 = leitura(t8); v9.production_tv.slots = [{ key: "a".repeat(64), code: "1234", sequence: "247", absent: false }, { key: "b".repeat(64), code: "5678", sequence: "251", absent: false }]; v9.production_tv.waiting = 0;
  t("controle: fixture com vagas é válida", validProduction(v9.production_tv, v9.observed_at, t8));
  const l9 = C.limparLeitura(v9, memoria.observar(v9, t8));
  t("leitura limpa: lista de preparo válida e sem os encerrados", validProduction(l9.production_tv, l9.observed_at, t8) && l9.production_tv.orders.length === 0 && l9.production_tv.slots.every(s => s.absent), l9.production_tv);
  t("leitura limpa: TV de motoboys válida", validMotoboys(l9.motoboys_tv, l9.observed_at, t8));
  t("leitura original intacta (a tela continua mostrando a fonte como veio)", v9.production_tv.orders.length === 2);
  // 8. Código curto repetido: novo pedido 1234 que começou depois do pronto é outro pedido e volta a avisar.
  const t10 = t8 + 40 * 60_000, v10 = leitura(t10); v10.production_tv.orders[0].minutes = 20; v10.production_tv.orders[0].passed = 12;
  const a10 = avisos(v10, t10); t("mesmo código, pedido novo depois do pronto: volta a avisar", a10.some(c => /1234/.test(c.key)), chaves(a10));
  // 10. Filtro final (protege avisos cuja fonte a leitura limpa não cobre, como sacolas pela consulta comercial).
  const E = new Map([["P", { estagio: "pronto", em: 1, fonte: "ifood" }], ["D", { estagio: "despachado", em: 1, fonte: "ifood" }], ["F", { estagio: "concluido", em: 1, fonte: "ifood" }], ["X", { estagio: "cancelado", em: 1, fonte: "gestor" }]]);
  const fase = [["preparo", "P", true], ["esperando", "P", true], ["risco-atraso", "P", true], ["entregar", "P", false], ["sacolas", "P", false], ["sacolas", "D", true], ["pronto", "D", true],
    ["conferir-saida", "D", true], ["preparo", "F", true], ["sacolas", "X", true], ["gargalo", "D", false], ["preparo", "Z", false]];
  for (const [k, c, esp] of fase) t("filtro final: " + k + " com pedido " + c + (esp ? " some" : " fica"), C.avisoEncerrado(k, c, E) === esp);
  // 11. Consolidar: 3 ou mais pedidos além do prazo viram um aviso só, com o mais atrasado à frente.
  const t12 = t8 + 60_000, v12 = leitura(t12);
  v12.motoboys_tv.signals = [...v12.motoboys_tv.signals, ...[["1111", 12], ["2222", 31], ["3333", 14]].map(([codigo, passou_min]) => ({ codigo, etapa: "em preparo", minutos: 15, passou_min, pronto_ha_min: null }))];
  const mz = C.criarMemoriaCiclo({ store: { getItem: () => null, setItem() {}, removeItem() {} } }), a12 = candidatos(v12, t12, mz.observar(v12, t12));
  const lote = a12.filter(c => c.kind === "preparo-lote");
  t("consolidação: um aviso só para 3+ pedidos além do prazo", lote.length === 1 && !a12.some(c => c.kind === "preparo") && lote[0].codigos.length >= 3 && /^\d+ pedidos em preparo além do prazo\. O mais atrasado: .*2222/.test(lote[0].text), chaves(a12));
  // 9. Outro dia: memória zera.
  const t11 = T0 + 86_400_000; t("outro dia: memória recomeça", memoria.observar(leitura(t11), t11).size <= 2);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log((ok === n ? "APROVADO " : "REPROVADO ") + ok + "/" + n + (temCiclo ? "" : " (sem ciclo-pedido.js: código anterior)")); process.exit(ok === n ? 0 : 1);
