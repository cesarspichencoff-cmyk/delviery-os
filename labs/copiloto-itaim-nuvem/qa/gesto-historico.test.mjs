// Revisão 07/12-m: o gesto da equipe chega ao canal R84 (um toque, janela de cancelar, 2 a 9 sacolas), o "confirmado"
// das sacolas vem do resultado real do canal, e o histórico de desempenho acumula por dia/turno/praça/produto.
// node qa/gesto-historico.test.mjs [assets] [api-body-real.json]   (sem a leitura real, a parte real é PULADA em voz alta)
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { DatabaseSync } from "node:sqlite";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets")), real = process.argv[3];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gesto-hist-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
fs.mkdirSync(path.join(tmp, "servidor")); fs.copyFileSync(path.join(raiz, "servidor", "acoes-historico-rota-m.mjs"), path.join(tmp, "servidor", "acoes-historico-rota-m.mjs"));
fs.copyFileSync(path.join(tmp, "assets", "surfaces", "historico-desempenho.js"), path.join(tmp, "servidor", "historico-desempenho.js")); fs.writeFileSync(path.join(tmp, "servidor", "package.json"), '{"type":"module"}');
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const A = f => import(pathToFileURL(path.join(tmp, "assets", f)).href);
const { mountR84 } = await A("actions-app-r84-ui.js");
const { confirmadasDe, criarAcoesHoje, sacolasPrevistas } = await A("surfaces/acoes-hoje.js");
const { sacolasResumoView } = await A("surfaces/sacolas-resumo.js");
const { amostrasDoDia, referencias, diaDe, MIN_AMOSTRAS } = await A("surfaces/historico-desempenho.js");
const { inteligenciaMedias, sugestoes, focoDelivery, definirHabitual, turnoDe } = await A("surfaces/inteligencia-medias.js");
const { acoesHistoricoRoute } = await import(pathToFileURL(path.join(tmp, "servidor", "acoes-historico-rota-m.mjs")).href);
let ok = 0, n = 0; const t = (nome, c) => { n++; if (c) { ok++; console.log("PASS " + nome); } else console.log("FAIL " + nome); };
const espera = ms => new Promise(r => setTimeout(r, ms));

// ---------- micro-DOM só para o painel R84 ----------
function el(tag, attrs = {}) { const e = { tag, id: attrs.id ?? null, attrs, dataset: {}, hidden: "hidden" in attrs, disabled: false, value: attrs.value ?? "", textContent: "", children: [], onclick: null, ouvintes: {},
  addEventListener(k, f) { (this.ouvintes[k] ??= []).push(f); }, append(c) { this.children.push(c); },
  querySelector(sel) { const todos = []; const andar = x => { for (const c of x.children) { todos.push(c); andar(c); } }; andar(this);
    return todos.find(c => sel.startsWith("#") ? c.id === sel.slice(1) : sel.startsWith("[") ? Object.hasOwn(c.attrs, sel.slice(1, -1)) || Object.hasOwn(c.dataset, sel.slice(1, -1)) : c.tag === sel) ?? null; },
  set innerHTML(h) { this.children = []; for (const m of h.matchAll(/<(input|button|p)\b([^>]*)>/g)) { const at = {}; for (const a of m[2].matchAll(/([a-z0-9-]+)(?:="([^"]*)")?/g)) at[a[1]] = a[2] ?? ""; this.children.push(el(m[1], at)); } } };
  return e; }
const eventos = [], doc = { createElement: tag => el(tag), dispatchEvent: e => eventos.push(e) }, raizR84 = () => { const r = el("section"); r.ownerDocument = doc; return r; };
function canal({ cap = 200, final = "CONFIRMED", nunca = false } = {}) { const chamadas = []; let prep = null;
  const request = async (url, o) => { const rota = url.split("/").pop(), corpo = o.body ? JSON.parse(o.body) : null; chamadas.push({ rota, corpo });
    if (rota === "capability") return { ok: cap === 200, status: cap, json: async () => ({ enabled: true, unit: "ITAIM" }) };
    if (rota === "prepare") { prep = corpo; return { ok: true, json: async () => ({ id: corpo.id, state: "PREPARING" }) }; }
    if (rota === "confirm") return { ok: true, json: async () => ({ id: corpo.id, state: "AUTHORIZED" }) };
    const conf = chamadas.some(c => c.rota === "confirm");
    return { ok: true, json: async () => conf ? { id: prep.id, state: "FINAL", result: final } : nunca ? { id: prep.id, state: "PREPARING" } : { id: prep.id, state: "PREPARED", expires: Date.now() + 45000, confirmation: prep.type === "PRONTO" ? "PEDIDO_INTEGRALMENTE_CONFERIDO" : "MONTAGEM_" + prep.n + "_SACOLAS_CONFIRMADA" } }; };
  return { request, chamadas }; }
const opcoes = c => ({ request: c.request, interval: () => Promise.resolve(), janela: 15, random: () => "a".repeat(32) });
{ const c = canal({ cap: 401 }), p = mountR84(raizR84(), opcoes(c)); await p.refresh(); t("R84: sem a porta do dono o painel não aparece", p.box.hidden === true); }
{ const c = canal(), p = mountR84(raizR84(), opcoes(c)); await p.refresh();
  t("R84: com o canal, o painel aparece", p.box.hidden === false);
  t("R84: busca 'pronto 1234' preenche o código e as sacolas previstas", p.prefill("1234", 3) && p.box.querySelector("#r84-code").value === "1234" && p.box.querySelector("[data-r84-n]").value === "3");
  await p.begin("PRONTO"); const armado = p.box.querySelector("[data-r84-cancel]").hidden === false;
  t("R84: pedido provado arma a janela de cancelar (5 s) antes de executar", armado && !c.chamadas.some(x => x.rota === "confirm"));
  await espera(60);
  const conf = c.chamadas.find(x => x.rota === "confirm");
  t("R84: sem cancelar, a confirmação sai sozinha com a frase do servidor", conf?.corpo.confirmation === "PEDIDO_INTEGRALMENTE_CONFERIDO");
  t("R84: resultado final informado e emitido para as telas", /Pronto confirmado/.test(p.box.querySelector("[data-r84-status]").textContent) && eventos.at(-1)?.detail?.result === "CONFIRMED" && eventos.at(-1).detail.code === "1234"); }
{ const c = canal(), p = mountR84(raizR84(), { ...opcoes(c), janela: 200 }); await p.refresh(); p.prefill("4321"); await p.begin("PRONTO"); p.cancelar(); await espera(260);
  t("R84: Cancelar dentro da janela não executa nada", !c.chamadas.some(x => x.rota === "confirm") && /cancelado\. Nada foi executado/.test(p.box.querySelector("[data-r84-status]").textContent)); }
{ const c = canal({ final: "SENT" }), p = mountR84(raizR84(), opcoes(c)); await p.refresh(); p.prefill("5555", 4); await p.begin("AVISO"); await espera(60);
  t("R84: aviso de 4 sacolas vai com n=4 e frase de 4", c.chamadas.find(x => x.rota === "prepare")?.corpo.n === 4 && c.chamadas.find(x => x.rota === "confirm")?.corpo.confirmation === "MONTAGEM_4_SACOLAS_CONFIRMADA");
  const c2 = canal(), p2 = mountR84(raizR84(), opcoes(c2)); await p2.refresh(); p2.prefill("5555"); p2.box.querySelector("[data-r84-n]").value = "10"; await p2.begin("AVISO");
  t("R84: 10 sacolas é recusado antes de qualquer chamada", !c2.chamadas.some(x => x.rota === "prepare")); }
{ const c = canal({ final: "UNCERTAIN" }), p = mountR84(raizR84(), opcoes(c)); await p.refresh(); p.prefill("7777"); await p.begin("PRONTO"); await espera(60);
  t("R84: incerto congela o painel (nunca repete sozinho)", p.box.querySelector("[data-r84-ready]").disabled === true && /incerto/i.test(p.box.querySelector("[data-r84-status]").textContent)); }
{ const c = canal({ nunca: true }), p = mountR84(raizR84(), opcoes(c)); await p.refresh(); p.prefill("8888"); await p.begin("PRONTO");
  t("R84: caixa que não prova o pedido não autoriza nada", !c.chamadas.some(x => x.rota === "confirm")); }

// ---------- confirmado das sacolas ----------
{ const m = confirmadasDe([{ code: "1234", type: "AVISO", n: 3, result: "SENT" }, { code: "2222", type: "AVISO", n: 2, result: "BLOCKED" }, { code: "3333", type: "PRONTO", n: null, result: "CONFIRMED" }, { code: "4444", type: "AVISO", n: 2, result: "ALREADY_SENT" }]);
  t("confirmado = só aviso SENT/ALREADY_SENT", m.size === 2 && m.get("1234") === 3 && m.get("4444") === 2);
  const v = { unit: "ITAIM", delivery: { status: "OBSERVED_PARTIAL", orders: [] } };
  t("Sacolas: com aviso confirmado a tela mostra CONFIRMADO separado da previsão", /Confirmado pela equipe hoje: 2 pedidos/.test(sacolasResumoView(v, Date.now(), m)) && /#1234 · 3 sacolas/.test(sacolasResumoView(v, Date.now(), m)));
  t("Sacolas: sem aviso confirmado continua 'sem registro' (nunca vira previsão)", /sem registro/.test(sacolasResumoView(v, Date.now(), new Map())) && /sem registro/.test(sacolasResumoView(v, Date.now())));
  let chamadas = 0; const h = criarAcoesHoje(() => {}, async () => { chamadas++; return { ok: true, json: async () => ({ acoes: [{ code: "1234", type: "AVISO", n: 3, result: "SENT" }] }) }; });
  t("ações de hoje: primeira leitura busca, sem inventar", h.confirmadas() === null); await h.buscar(); t("ações de hoje: depois da busca, o confirmado aparece", h.confirmadas()?.get("1234") === 3 && chamadas === 1); }

// ---------- histórico: acumula por dia, turno, praça e produto ----------
const hoje = Date.parse("2026-12-10T21:00:00-03:00"), turno = turnoDe(hoje);
const ped = (praca, minut, readyAgo, dia, extra = {}) => ({ codigo_curto: "1000", turno, retido: false, gestor: { evento: "CONCLUDED" }, itens: [{ praca_referencia: praca, sku: "S" + praca.replace(/_/g, ""), quantidade: 1, produto: "P" }],
  prazo: { kind: "PROVIDER_RECORDED_TIMING", inicio: dia - readyAgo - minut * 60000, ready: dia - readyAgo, deadline: dia, latest: dia, physical: null }, ...extra });
const vm = (orders, at) => ({ schema: "deliveryos-real-viewmodels@1", unit: "ITAIM", demonstracao: false, somente_leitura: true, operational_authority: false, observed_at: at - 2000, delivery: { status: "OBSERVED_PARTIAL", latest_observed_at: at - 2000, orders } });
const diaAnt = k => hoje - k * 86400000;
const linhas = [1, 2, 3].map(k => { const at = diaAnt(k), os = []; for (let i = 0; i < 4; i++) os.push(ped("cozinha_quentes", 10 + (i % 2), 3600000, at)); os.push({ ...ped("enrolados", 30, 3600000, at), itens: [{ praca_referencia: "enrolados", sku: "1", quantidade: 1 }, { praca_referencia: "combinados", sku: "2", quantidade: 1 }] });
  return { dia: diaDe(at), body: amostrasDoDia(vm(os, at), at) }; });
t("histórico: o dia registra só tempos de comanda, por turno", linhas[0].body.turnos[turno].comanda.length === 5 && !JSON.stringify(linhas[0].body).includes("1000"));
t("histórico: comanda mista não entra em nenhuma praça", !linhas[0].body.turnos[turno].praca.enrolados && !linhas[0].body.turnos[turno].praca.combinados);
const ref = referencias(linhas, turno, diaDe(hoje));
t("histórico: referência da praça a partir de 3 dias (mediana e faixa)", ref.praca.cozinha_quentes?.dias === 3 && ref.praca.cozinha_quentes.n === 12 && ref.praca.cozinha_quentes.mediana === 10.5);
t("histórico: produto é referência INDIRETA (tempo da comanda de item único)", ref.produto.Scozinhaquentes?.indireta === true);
t("histórico: dia de hoje nunca entra na própria referência", referencias([{ dia: diaDe(hoje), body: linhas[0].body }], turno, diaDe(hoje)).dias === 0);
t("histórico: amostra pequena não vira referência", referencias(linhas.slice(0, 1), turno, diaDe(hoje)).praca.cozinha_quentes === undefined && MIN_AMOSTRAS >= 6);
{ const agoraOs = []; for (let i = 0; i < 3; i++) agoraOs.push(ped("cozinha_quentes", 19, 10 * 60000, hoje));
  const v = vm(agoraOs, hoje);
  definirHabitual({ dia: diaDe(hoje), referencias: { [turno]: ref } });
  const r = inteligenciaMedias(v, hoje), q = r.pracas.find(x => x.id === "cozinha_quentes");
  t("médias: com histórico, a praça compara com os dias anteriores dela", q.fonte === "historico" && q.base === 11 && q.agora === 19 && q.relacao === "pior" && q.dias === 3);
  t("médias: praça sem histórico continua no turno de hoje", r.pracas.find(x => x.id === "duplas").fonte === "turno");
  const s = sugestoes(r).find(x => x.kind === "desvio-praca");
  t("Assistente: frase diz de onde vem o típico (dias anteriores)", /dias anteriores/.test(s?.text ?? ""));
  t("Assistente: produto sozinho na comanda declara referência indireta", sugestoes(r).filter(x => x.kind === "desvio-produto").every(x => /referência indireta/.test(x.text)));
  definirHabitual({ dia: "2026-12-09", referencias: { [turno]: ref } });
  t("médias: histórico de outro dia não é usado como se fosse de hoje", inteligenciaMedias(v, hoje).pracas.find(x => x.id === "cozinha_quentes").fonte === "turno");
  definirHabitual(null); }

// ---------- rota da nuvem: porta do dono, ações de hoje, gravação idempotente ----------
function d1() { const db = new DatabaseSync(":memory:"); db.exec("CREATE TABLE app_action_r84 (id TEXT PRIMARY KEY, state TEXT NOT NULL, expires INTEGER NOT NULL, payload TEXT NOT NULL)");
  let escritas = 0; const api = { escritas: () => escritas, raw: db, prepare(sql) { let args = []; const st = db.prepare(sql); return { bind(...a) { args = a; return this; }, async first() { return st.get(...args) ?? null; }, async all() { return { results: st.all(...args) }; }, async run() { if (/^\s*(INSERT|UPDATE)/i.test(sql)) escritas++; st.run(...args); return {}; } }; } }; return api; }
{ const db = d1(), agoraR = hoje; const pay = (id, o) => db.raw.prepare("INSERT INTO app_action_r84 VALUES(?,?,?,?)").run(id, "FINAL", 1, JSON.stringify(o));
  pay("1".repeat(32), { id: "x", code: "1234", type: "AVISO", n: 3, unit: "ITAIM", created: agoraR - 60000, confirmedAt: agoraR - 50000, result: "SENT", proof: { identity: "f".repeat(64) } });
  pay("2".repeat(32), { id: "y", code: "9999", type: "PRONTO", n: null, unit: "ITAIM", created: diaAnt(1), confirmedAt: diaAnt(1), result: "CONFIRMED" });
  for (const l of linhas) db.raw.prepare("CREATE TABLE IF NOT EXISTS desempenho_dia (unit TEXT NOT NULL, dia TEXT NOT NULL, canal TEXT NOT NULL, body TEXT NOT NULL, atualizado INTEGER NOT NULL, PRIMARY KEY(unit,dia,canal))").run(), db.raw.prepare("INSERT INTO desempenho_dia VALUES('ITAIM',?, 'delivery_ifood', ?, 1)").run(l.dia, JSON.stringify(l.body));
  let dono = true; let relogio = agoraR; const vHoje = vm([ped("cozinha_quentes", 12, 3600000, agoraR)], agoraR);
  const base = { fetch: async req => { const p = new URL(req.url).pathname; if (p === "/api/actions/capability") return new Response("{}", { status: dono ? 200 : 401 }); if (p === "/api/operacao-real") return Response.json(vHoje); return new Response("x", { status: 404 }); } };
  const rota = acoesHistoricoRoute(base, { clock: () => relogio }), env = { ACCESS_DB: db }, R = (p, h = {}) => rota(new Request("https://x.test" + p, { headers: h }), env, {});
  t("rota: caminho alheio passa adiante", await R("/api/outra") === null);
  t("rota: outro site → 403", (await R("/api/acoes/hoje", { "Sec-Fetch-Site": "cross-site" })).status === 403);
  t("rota: com parâmetro → 400", (await R("/api/acoes/hoje?x=1")).status === 400);
  dono = false; t("rota: sem a porta do dono → 401", (await R("/api/historico/desempenho")).status === 401); dono = true;
  const a = await (await R("/api/acoes/hoje")).json();
  t("ações de hoje: só as de hoje, sem prova nem cliente", a.acoes.length === 1 && a.acoes[0].code === "1234" && a.acoes[0].n === 3 && !JSON.stringify(a).includes("ffff"));
  const h1 = await (await R("/api/historico/desempenho")).json();
  t("histórico: primeira leitura grava o dia e devolve 3 dias anteriores", h1.gravado === true && h1.referencias[turno].dias === 3 && h1.referencias[turno].praca.cozinha_quentes?.n === 12);
  const e1 = db.escritas(); relogio += 60000; const h2 = await (await R("/api/historico/desempenho")).json();
  t("histórico: releitura em menos de 10 min não regrava", h2.gravado === false && db.escritas() === e1); }

// ---------- leitura real ----------
if (real && fs.existsSync(real)) { const v = JSON.parse(fs.readFileSync(real, "utf8")), at = v.observed_at + 3000, a = amostrasDoDia(v, at);
  const total = a ? Object.values(a.turnos).reduce((s, x) => s + x.comanda.length, 0) : 0;
  t("real: o dia da leitura gera amostras medidas (" + total + " comandas)", total > 0);
  t("real: o resumo gravado não carrega código de pedido nem texto livre", a && !/"codigo|cliente|nome|endere/i.test(JSON.stringify(a)));
  const code = v.delivery.orders.find(o => o.gestor?.estado !== "CONCLUDED" && /^\d{4}$/.test(o.codigo_curto ?? ""))?.codigo_curto;
  t("real: sacolas previstas para o aviso são 2–9 ou nada", code === undefined || [null, 2, 3, 4, 5, 6, 7, 8, 9].includes(sacolasPrevistas(v, code))); }
else console.log("PULADO real: sem a leitura real (passe o api-body)");
console.log(ok + "/" + n); process.exit(ok === n ? 0 : 1);
