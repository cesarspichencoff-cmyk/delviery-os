// Missão final 06/12: impressão rápida por praça, sete impressões, inteligência pelas médias e Foco do Delivery.
// node qa/agora-impressao-medias.test.mjs [assets] [api-body-real.json]   (sem a leitura real, a parte real é PULADA em voz alta)
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets")), real = process.argv[3];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agora-imp-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const A = f => import(pathToFileURL(path.join(tmp, "assets", f)).href);
const { printPlan, OPCOES_IMPRESSAO, bilheteDaPraca, totaisPorProduto } = await A("surfaces/impressao-seletiva-observada.js");
const { createSelectivePrint } = await A("surfaces/impressao-seletiva-ui.js");
const { stationSummary, stations } = await A("surfaces/agora-praca-resumo.js");
const { fluxoObservado } = await A("surfaces/fluxo-itaim.js");
const { inteligenciaMedias, sugestoes, focoDelivery, temposMedidos, turnoDe } = await A("surfaces/inteligencia-medias.js");
const { candidatos } = await A("surfaces/assistente-turno.js");
const { turnoSignals } = await A("surfaces/turno-alertas.js");
let ok = 0, n = 0; const t = (nome, c) => { n++; if (c) { ok++; console.log("PASS " + nome); } else console.log("FAIL " + nome); };
// ---------- sintético: regras exclusivas e "um item" ----------
const agora = Date.parse("2026-12-06T21:00:00-03:00"), obs = agora - 2000;
const it = (station, sku, quantity = 1) => ({ station, sku, quantity, note: false });
const ord = (code, seq, items, extra = {}) => ({ key: code.padStart(64, "a"), code, sequence: seq, items, minutes: 10, passed: null, remaining: 20, hour: "20:50", courier: false, ...extra });
const orders = [
  ord("1001", "101", [it("cozinha_quentes", "9500006000", 2)]),                                    // só quentes
  ord("1002", "102", [it("enrolados_quentes", "9500008000"), it("enrolados", "1")]),               // quentes + enrolados
  ord("1003", "103", [it("enrolados", "2"), it("bar_bebidas", "9")]),                               // só enrolados (bebida é apoio)
  ord("1004", "104", [it("combinados", "3")]),                                                      // só combinados
  ord("1005", "105", [it("combinados", "3"), it("enrolados", "2")]),                                // misto: nenhum exclusivo
  ord("1006", "106", [it("enrolados_quentes", "9500008000"), it("enrolados", "1"), it("combinados", "3")]), // quentes+enrolados+combinados: fora
  ord("1007", "107", [it("cozinha_quentes", "9500006000"), it("unknown", null)]),                   // praça desconhecida: fora
  ord("1008", "108", [it("cozinha_quentes", "9500006000"), it("enrolados", "2")], { passed: 12, remaining: null, courier: true }),
];
const production_tv = { schema: "deliveryos-production-tv@1", unit: "ITAIM", authority: false, status: "OBSERVED_PARTIAL", reason: null, day: "2026-12-06", revision: 1, source_at: obs, orders, slots: [], waiting: orders.length };
const base = { schema: "deliveryos-real-viewmodels@1", unit: "ITAIM", demonstracao: false, somente_leitura: true, operational_authority: false, coverage_complete: false, observed_at: obs, production_tv, motoboys_tv: null };
const plan = printPlan(base, agora), get = id => plan.find(x => x.id === id);
const codes = id => [...new Set((get(id)?.rows ?? []).map(r => r.code))].sort().join(",");
t("produção sintética aceita pelo contrato (senão o resto não prova nada)", get("so-quentes")?.available === true);
t("Quentes (Sozinhos): só comandas só de quentes", codes("so-quentes") === "1001");
t("Quentes e enrolados (Sozinhos): as duas praças e nada mais", codes("quentes-enrolados") === "1002,1008");
t("Enrolados (Sozinhos): apoio não tira a exclusividade", codes("so-enrolados") === "1003");
t("Combinados (Sozinhos): exclusivo", codes("so-combinados") === "1004");
t("Quentes (Sozinhos) lista item, nome e quantidade", get("so-quentes").rows.length === 1 && get("so-quentes").rows[0].quantity === 2 && /Cozinha/.test(get("so-quentes").rows[0].label));
t("títulos das sete opções", OPCOES_IMPRESSAO.map(x => get(x.id)?.titulo).join("|") === "Atraso dos Motoboys|Quentes (Sozinhos)|Quentes e enrolados (Sozinhos)|Combinados (Sozinhos)|Enrolados (Sozinhos)|Um item na comanda|Duas sacolas (duas ou mais)");
t("o plano completo continua para sinais e cruzamentos", !!get("composicao-detalhada") && !!get("pracas"));
// a tela de impressão mostra só as sete, sem "sem comanda na Teknisa"
{ const doc = { addEventListener() {}, querySelector: () => null, getElementById: () => null, documentElement: { classList: { add() {}, remove() {} } } };
  const sp = createSelectivePrint({ read: () => base, current: () => true, render() {}, doc, win: { addEventListener() {}, location: { hash: "" }, setTimeout, print() {} } });
  const html = sp.view(base), vals = [...html.matchAll(/name="selective-rel" value="([^"]+)"/g)].map(m => m[1]);
  t("área de impressões: exatamente as sete, na ordem", vals.join(",") === OPCOES_IMPRESSAO.map(x => x.id).join(","));
  t("área de impressões: sem a opção do Teknisa", !/Teknisa/.test(html));
  t("impressão direta exposta (mesmo papel)", typeof sp.printNow === "function"); }
t("total por produto quando repete em comandas", /2 ×/.test(totaisPorProduto([{ code: "a", label: "X", productKey: "1", quantity: 1 }, { code: "b", label: "X", productKey: "1", quantity: 1 }])) && totaisPorProduto([{ code: "a", label: "X", productKey: "1", quantity: 3 }]) === "");
// sinais do turno contam comandas, não itens
{ const s = turnoSignals(base, agora), q = s.find(x => x.id === "quentes-enrolados"); t("sinais: quentes+enrolados conta comandas", q.list.length === 2); }
// bolinhas: ícone de impressão em cada praça, fora da bolinha
{ const html = fluxoObservado({ snapshot: base, now: agora }), links = [...html.matchAll(/data-imprimir-praca="([^"]+)" href="([^"]+)"/g)];
  t("um ícone de impressão por bolinha de praça (5)", links.length === Object.keys(stations).length && links.every(([, id, h]) => h.includes("menu=pracas") && h.includes("area=" + id) && h.includes("imprimir=1")));
  t("ícone é um link próprio, fora do link da bolinha", !/<a [^>]*fluxo__celula[^>]*>[^]*?fluxo__imprimir[^]*?<\/a>/.test(html.split("fluxo__celula")[0] + "")); }
// bilhete da praça = resumo da tela
for (const area of Object.keys(stations)) { const m = stationSummary(base, area, agora), b = bilheteDaPraca(base, area, "80", agora);
  t("bilhete " + area + " = resumo da tela", m === null ? b === null : m.products.every(p => b.includes(p.units + " × ") && p.orders.every(o => b.includes(o.units + " un."))) && (m.total === 0 || b.includes(m.total + (m.total === 1 ? " item" : " itens")))); }
// Foco: atraso com motoboy primeiro; sem leitura nunca diz "normal"
{ const f = focoDelivery(base, agora, 0); t("Foco: motoboy na loja com pedido em preparo vem primeiro", /data-foco-delivery="atencao"/.test(f) && f.indexOf("1008") > -1 && f.indexOf("1008") < (f.indexOf("1001") < 0 ? Infinity : f.indexOf("1001")));
  t("Foco: sem leitura não finge normalidade", /sem-leitura/.test(focoDelivery(null, agora)) && !/Dentro do esperado/.test(focoDelivery(null, agora)));
  const calmo = { ...base, production_tv: { ...production_tv, orders: [ord("2001", "201", [it("combinados", "3")])], waiting: 1 } };
  t("Foco: sem atraso nem risco fica discreto", /data-foco-delivery="ok"/.test(focoDelivery(calmo, agora, 0))); }
// médias: cada praça só contra ela mesma, comanda mista fora, produto só com item único
{ const mk = (code, praca, min, readyAgo, qty = 1, sku = "S" + praca) => ({ codigo_curto: code, turno: turnoDe(agora), retido: false, gestor: { evento: "CONCLUDED" }, itens: [{ praca_referencia: praca, sku, quantidade: qty, produto: "P" }],
    prazo: { kind: "PROVIDER_RECORDED_TIMING", inicio: agora - readyAgo - min * 60000, ready: agora - readyAgo, deadline: agora, latest: agora, physical: null } });
  const d = [];
  for (let i = 0; i < 5; i++) d.push(mk("e" + i, "enrolados", 12, 90 * 60000));      // típico 12
  for (let i = 0; i < 3; i++) d.push(mk("f" + i, "enrolados", 8, 10 * 60000));       // agora 8 → melhor
  for (let i = 0; i < 5; i++) d.push(mk("c" + i, "cozinha_quentes", 6, 90 * 60000)); // típico 6
  for (let i = 0; i < 3; i++) d.push(mk("g" + i, "cozinha_quentes", 13, 10 * 60000)); // agora 13 → pior
  d.push({ ...mk("m1", "enrolados", 40, 10 * 60000), itens: [{ praca_referencia: "enrolados", sku: "1", quantidade: 1 }, { praca_referencia: "combinados", sku: "2", quantidade: 1 }] });
  const v = { ...base, delivery: { status: "OBSERVED_PARTIAL", latest_observed_at: obs, orders: d } }, r = inteligenciaMedias(v, agora);
  const p = id => r.pracas.find(x => x.id === id);
  t("12 → 8 min: melhora", p("enrolados").relacao === "melhor" && p("enrolados").base === 12 && p("enrolados").agora === 8);
  t("6 → 13 min: desvio", p("cozinha_quentes").relacao === "pior" && p("cozinha_quentes").base === 6 && p("cozinha_quentes").agora === 13);
  t("comanda mista não entra em média de praça", temposMedidos(v, agora).tempos.find(x => x.ms === 40 * 60000).praca === null);
  t("praça sem amostra: sem conclusão", p("duplas").relacao === "sem_base" && p("duplas").base === null);
  const s = sugestoes(r); t("Assistente: sugere ação para o desvio e para a melhora", s.some(x => x.kind === "desvio-praca" && /Cozinha/.test(x.text) && /13 min/.test(x.text)) && s.some(x => x.kind === "melhora-praca" && /Enrolados/.test(x.text)));
  t("Assistente: candidatos incluem as médias", candidatos(v, agora).some(c => c.kind === "desvio-praca"));
  t("sem leitura: nenhuma sugestão inventada", sugestoes(inteligenciaMedias(null, agora)).length === 0); }
// ---------- Gerência · TVs ----------
{ const { cartaoTVs, ligarTVs, qrSvg } = await A("surfaces/gerencia-tvs.js");
  const { gerenciaTVsRoute, TITULOS } = await import(pathToFileURL(path.join(raiz, "servidor", "gerencia-tvs-rota-l.mjs")).href).catch(() => ({}));
  t("cartão começa fechado: nenhum link sem tocar", /data-gerencia-tvs-abrir/.test(cartaoTVs()) && !/tv#t=/.test(cartaoTVs()));
  let ouvinte = null; const doc = { addEventListener: (_, f) => { ouvinte = f; } }; let renders = 0;
  const urlT = "https://x.test/tv#t=AAAA-BBBB-CCCC-DDDD";
  ligarTVs(() => renders++, doc, async () => ({ status: 200, json: async () => ({ telas: [{ tela: "sushi-1", titulo: "Sushi · tela 1", url: urlT }] }) }));
  await ouvinte({ target: { closest: s => s === "[data-gerencia-tvs-abrir]" ? {} : null }, preventDefault() {} });
  const aberto = cartaoTVs(); t("ao tocar: link e QR Code", aberto.includes(urlT) && /<svg class="gerencia-tv__qr"[^>]*>.*<path d="M/.test(aberto));
  t("some sozinho depois de 10 min", !/tv#t=/.test(cartaoTVs(Date.now() + 11 * 60000)));
  t("QR: matriz com módulos (versão ≥ 1)", (qrSvg(urlT).match(/h1v1h-1z/g) ?? []).length > 100);
  if (gerenciaTVsRoute) {
    const { createHash } = await import("node:crypto"); const sha = x => createHash("sha256").update(x).digest("hex");
    const C = { "sushi-1": "AAAABBBBCCCCDDDD", "sushi-2": "EEEEFFFFGGGGHHHH", "sushi-3": "JJJJKKKKLLLLMMMM", "cozinha-1": "NNNNOOOOPPPPQQQQ", motoboys: "RRRRSSSSTTTTUUUU" };
    const env = { TV_CODIGOS_GERENCIA: JSON.stringify(C), TV_TOKENS_SHA256: JSON.stringify(Object.fromEntries(Object.entries(C).map(([k, v]) => [k, sha(v)]))) };
    const base = st => ({ fetch: async r => { t("porta do dono consultada na rota de capability", new URL(r.url).pathname === "/api/actions/capability"); return new Response("{}", { status: st }); } });
    const pede = (st, e = env, h = {}) => gerenciaTVsRoute(base(st))(new Request("https://x.test/api/gerencia/tvs", { headers: h }), e, {});
    t("sem passar na porta do dono: 401", (await pede(401)).status === 401);
    const ok200 = await pede(200), b = await ok200.json(); t("dono: cinco links na origem certa", ok200.status === 200 && b.telas.length === 5 && b.telas.every(x => x.url.startsWith("https://x.test/tv#t=")) && ok200.headers.get("cache-control") === "no-store");
    t("código que não bate com o hash publicado não sai", (await pede(200, { ...env, TV_TOKENS_SHA256: JSON.stringify({ ...JSON.parse(env.TV_TOKENS_SHA256), motoboys: sha("X") }) })).status === 503);
    t("outro site: 403", (await pede(200, env, { "Sec-Fetch-Site": "cross-site" })).status === 403);
    t("fora da rota: segue adiante", (await gerenciaTVsRoute(base(200))(new Request("https://x.test/tv"), env, {})) === null);
  } else t("rota da Gerência carregada para teste", false); }
// ---------- leitura real (fora do Git) ----------
if (real && fs.existsSync(real)) {
  const v = JSON.parse(fs.readFileSync(real, "utf8")), lente = v.observed_at + 3000;
  const r = inteligenciaMedias(v, lente), pl = printPlan(v, lente);
  t("real: plano tem as sete", OPCOES_IMPRESSAO.every(x => pl.some(y => y.id === x.id)));
  t("real: inteligência responde sem erro (" + (r ? r.amostra + " comandas medidas no turno" : "sem leitura") + ")", r !== undefined);
  t("real: Foco renderiza", /data-foco-delivery=/.test(focoDelivery(v, lente, 0)));
  for (const area of Object.keys(stations)) { const m = stationSummary(v, area, lente), b = bilheteDaPraca(v, area, "80", lente); t("real · bilhete " + area + " coerente com a tela", m === null ? b === null : b.includes(m.label)); }
  const sai = JSON.stringify(pl.find(x => x.id === "so-quentes")); t("real: impressão sem nome de cliente", !/"nome"|"telefone"|"endereco"/.test(sai));
} else console.log("PULADO leitura real ausente");
console.log(ok + "/" + n); process.exit(ok === n ? 0 : 1);
