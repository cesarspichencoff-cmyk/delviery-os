// Resultados do salão (19/12). node qa/salao-resultados-dia-1912.test.mjs [assets]
// Prova, com SQLite real no lugar do D1: (1) o dia acumula cada lançamento visto uma vez só, revisão de quantidade
// atualiza, dia anterior fica fora, linha sem identificação conta pela ordem estável, pessoas só somam quando
// informadas, lacuna de leitura no serviço vira aviso e a madrugada não; (2) o último fechamento vem do mesmo D1 que a
// ponte grava (reader_daily_history_r76) e diz exatamente quais dias faltam; (3) a camada do worker só acrescenta a
// respostas 200 e nunca mexe em 401/503 nem na ingestão; (4) o histórico por período junta o acervo fixo com os dias
// novos; (5) a tela mostra "Hoje até agora" e o aviso do fechamento atrasado, e some o "Histórico conciliado
// indisponível" que aparecia sempre.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { DatabaseSync } from "node:sqlite"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 500) : "")); };
const imp = f => import(pathToFileURL(path.join(raiz, "servidor", f)).href);
const D = await imp("salao-dia-r1.mjs"), W = await imp("salao-resultados-dia-1912.mjs"), H = await imp("history-store-r76.candidate.mjs");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "salao-dia-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const UI = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "salao-resultados-dia-r1.js")).href);
const R = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "salao-reader-v120.js")).href);

function d1() { const db = new DatabaseSync(":memory:"); let escritas = 0;
  return { raw: db, escritas: () => escritas, prepare(sql) { let args = []; const st = () => db.prepare(sql); return { bind(...a) { args = a; return this; }, async first() { return st().get(...args) ?? null; }, async all() { return { results: st().all(...args) }; }, async run() { if (/^\s*(INSERT|UPDATE|DELETE)/i.test(sql)) escritas++; const r = sql.includes(";") ? (db.exec(sql), { changes: 0 }) : st().run(...args); return { meta: { changes: Number(r.changes ?? 0) } }; } }; } }; }
const SP = s => Date.parse(s + "-03:00");
const agora = SP("2026-12-19T13:00:00");
const linha = (o) => ({ mesa: 12, comanda_ref: "c1", sku: "9500006000", quantidade: 1, lancado: SP("2026-12-19T12:10:00"), turno: "almoco", ...o });
const salao = (t, linhas, mesas = [{ mesa: 12, ref: "s12", pessoas: 2, abertura: SP("2026-12-19T12:00:00") }]) => ({ status: "OBSERVED_SHADOW", observed_at: t, linhas, mesas });

// ---------- 1. acumulação ----------
{ const db = d1(); D._reiniciarTabelasParaTeste();
  t("leitura ausente não grava", await D.acumularSalao(db, { status: "UNKNOWN" }, agora) === "sem_leitura");
  t("leitura de mais de 3 min não grava", await D.acumularSalao(db, salao(agora - 200_000, [linha({ item_ref: "a" })]), agora) === "leitura_antiga");
  t("sem leitura: SEM_OBSERVACAO, nunca zero", (await D.resumoDoDia(db, agora)).status === "SEM_OBSERVACAO");
  const t1 = SP("2026-12-19T12:20:00");
  t("primeira leitura grava", await D.acumularSalao(db, salao(t1, [linha({ item_ref: "a", quantidade: 2 }), linha({ item_ref: "b", sku: "9500008000" }), linha({ item_ref: "ontem", lancado: SP("2026-12-18T23:50:00") })]), t1 + 1000) === "gravado");
  t("mesma hora de leitura é repetida", await D.acumularSalao(db, salao(t1, [linha({ item_ref: "a" })]), t1 + 1000) === "repetida");
  const t2 = SP("2026-12-19T12:21:00");
  await D.acumularSalao(db, salao(t2, [linha({ item_ref: "a", quantidade: 3 }), linha({ item_ref: "b", sku: "9500008000" }), linha({ item_ref: "c", mesa: 7, turno: "jantar", lancado: SP("2026-12-19T12:20:30") })], [{ mesa: 12, ref: "s12", pessoas: 4, abertura: SP("2026-12-19T12:00:00") }, { mesa: 7, ref: "s7", pessoas: null, abertura: SP("2026-12-19T12:20:00") }]), t2 + 1000);
  const r = await D.resumoDoDia(db, agora);
  t("cada lançamento conta uma vez; revisão usa a última quantidade (3+1+1)", r.itens === 5 && r.lancamentos === 3, r);
  t("lançamento de ontem fica fora", !(await db.prepare("SELECT 1 AS x FROM salao_dia_item_r1 WHERE item='r:ontem'").bind().first()));
  t("turnos somam por item (almoço 4, jantar 1)", r.turnos.almoco === 4 && r.turnos.jantar === 1 && r.turnos.outros === 0, r.turnos);
  t("mesas por atendimento; pessoas = maior informado; mesa sem pessoas contada à parte", r.mesas === 2 && r.pessoas === 4 && r.mesas_sem_pessoas === 1, r);
  t("mais pedidos ordenado", r.mais_pedidos[0].sku === "9500006000" && r.mais_pedidos[0].quantidade === 4 && r.mais_pedidos[1].quantidade === 1, r.mais_pedidos);
  t("rótulo parcial sempre", r.parcial === true && r.status === "OBSERVED_PARTIAL");
  t("lacuna de 1 min não avisa", r.cobertura.lacuna_relevante === false && r.cobertura.observacoes === 2, r.cobertura);
  const t3 = SP("2026-12-19T12:40:00");
  await D.acumularSalao(db, salao(t3, [linha({ item_ref: "a", quantidade: 3 })]), t3 + 1000);
  const r3 = await D.resumoDoDia(db, agora);
  t("lacuna de 19 min no serviço avisa", r3.cobertura.lacuna_relevante === true && r3.cobertura.maior_lacuna_min === 19, r3.cobertura);
  t("item que sumiu da leitura continua contado (fonte não avisa cancelamento)", r3.itens === 5); }
{ const db = d1(); D._reiniciarTabelasParaTeste();
  const iguais = [linha({}), linha({}), linha({ sku: "9600004000" })];
  const k = D.chavesDosLancamentos(iguais);
  t("sem item_ref: dois iguais viram duas chaves e são marcados", k[0].item !== k[1].item && k.every(x => x.identificado === 0), k);
  await D.acumularSalao(db, salao(SP("2026-12-19T12:30:00"), iguais), SP("2026-12-19T12:30:05"));
  await D.acumularSalao(db, salao(SP("2026-12-19T12:31:00"), iguais), SP("2026-12-19T12:31:05"));
  const r = await D.resumoDoDia(db, agora);
  t("sem item_ref: estável entre leituras (3, não 6)", r.itens === 3 && r.sem_identificacao === 3, r);
  t("pessoas null quando nenhuma mesa informa", (await (async () => { const b = d1(); D._reiniciarTabelasParaTeste(); await D.acumularSalao(b, salao(SP("2026-12-19T12:30:00"), [linha({ item_ref: "x" })], [{ mesa: 3, ref: "s3", pessoas: null }]), SP("2026-12-19T12:30:05")); return (await D.resumoDoDia(b, agora)).pessoas; })()) === null); }
{ const db = d1(); D._reiniciarTabelasParaTeste();
  await D.acumularSalao(db, salao(SP("2026-12-18T23:30:00"), [linha({ item_ref: "z", lancado: SP("2026-12-18T23:00:00") })]), SP("2026-12-18T23:30:30"));
  await D.acumularSalao(db, salao(SP("2026-12-19T11:00:00"), [linha({ item_ref: "a", lancado: SP("2026-12-19T10:59:00") })]), SP("2026-12-19T11:00:30"));
  const r = await D.resumoDoDia(db, agora);
  t("virada do dia: hoje começa do zero e a madrugada não vira lacuna", r.itens === 1 && r.cobertura.maior_lacuna_min === 0 && r.cobertura.observacoes === 1, r);
  t("ontem continua consultável", (await D.resumoDoDia(db, agora, "2026-12-18")).itens === 1);
  await D.acumularSalao(db, salao(SP("2027-02-10T12:00:00"), [linha({ item_ref: "f", lancado: SP("2027-02-10T11:59:00") })]), SP("2027-02-10T12:00:30"));
  const c = d1(); D._reiniciarTabelasParaTeste();
  await D.acumularSalao(c, salao(SP("2026-12-19T00:10:00"), [linha({ item_ref: "m", lancado: SP("2026-12-19T00:05:00") })]), SP("2026-12-19T00:10:05"));
  await D.acumularSalao(c, salao(SP("2026-12-19T10:00:30"), [linha({ item_ref: "m", lancado: SP("2026-12-19T00:05:00") })], [{ mesa: 12, ref: "s12", pessoas: 6 }]), SP("2026-12-19T10:00:35"));
  await D.acumularSalao(c, salao(SP("2026-12-19T10:40:30"), [linha({ item_ref: "m", lancado: SP("2026-12-19T00:05:00") })], [{ mesa: 12, ref: "s12", pessoas: 2 }]), SP("2026-12-19T10:40:35"));
  const rc = await D.resumoDoDia(c, agora);
  t("madrugada→abertura não é lacuna; lacuna no serviço é (40 min)", rc.cobertura.maior_lacuna_min === 40, rc.cobertura);
  t("pessoas não diminuem quando a fonte informa menos depois (6, não 2)", rc.pessoas === 6, rc);
  D._reiniciarTabelasParaTeste();
  t("retenção: dias com mais de 45 dias saem", (await db.prepare("SELECT COUNT(*) AS c FROM salao_dia_item_r1 WHERE dia<'2027-01-01'").bind().first()).c === 0); }

// ---------- 2. último fechamento (D1 da ponte) ----------
const hex = c => c.repeat(64);
const fech = (day, units = 10) => ({ kind: "salon", day, unit: "ITAIM", coverage_complete: false, operational_authority: false, provenance: hex("a"), sales: 7, units, lunch_units: 4, dinner_units: units - 6, outside_units: 1, quarantined_units: 1, people: null, products: [{ code: "9500006000", units }], source_hashes: { closure: hex("b"), timing: hex("c"), learning: hex("d") } });
async function storeCom(dias) { const db = d1(); db.raw.exec(H.schemaHistory); const s = H.historyStore(db, { clock: () => agora }); for (const d of dias) { const x = await s.preserve(fech(d)); if (x.state !== "PRESERVED") throw Error("fixture " + d + " " + x.state); } return { db, s }; }
{ const { s } = await storeCom(["2026-12-15", "2026-12-16"]);
  const f = await D.ultimoFechamento(s, agora);
  t("fechamento mais recente = 16/12", f.status === "FECHAMENTO_OBSERVADO" && f.dia === "2026-12-16" && f.itens === 10 && f.vendas === 7, f);
  t("faltando exatamente 17 e 18/12 (reproduz o que César viu)", JSON.stringify(f.faltando) === '["2026-12-17","2026-12-18"]', f.faltando);
  const { s: s2 } = await storeCom(["2026-12-18"]);
  t("em dia: nada faltando", (await D.ultimoFechamento(s2, agora)).faltando.length === 0);
  const { s: s3 } = await storeCom([]);
  t("sem nenhum na janela: SEM_FECHAMENTO", (await D.ultimoFechamento(s3, agora)).status === "SEM_FECHAMENTO");
  t("D1 fora: INDISPONIVEL, nunca zero", (await D.ultimoFechamento({ range: async () => null }, agora)).status === "INDISPONIVEL");
  const novos = await D.diasDepoisDoAcervo(s, "2026-12-15", agora);
  t("dias depois do acervo: só 16/12, no formato do acervo", novos.length === 1 && JSON.stringify(novos[0]) === JSON.stringify(["2026-12-16", 7, 10, null, 9, 4, 4, 1, "fechamento_observado"]), novos);
  t("acervo já em dia: nada a juntar", (await D.diasDepoisDoAcervo(s, "2026-12-18", agora)).length === 0); }

// ---------- 3. camada do worker ----------
const raw = (t, linhas, mesas) => ({ unit: "ITAIM", operational_authority: false, captured_at: t, salao: { status: "OBSERVED_SHADOW", observed_at: t, mesas, linhas: linhas.map(l => ({ praca_referencia: null, ...l })), pending: 0, conflicts: 0, source_sha256: hex("e"), feed_sha256: hex("f") } });
{ const { db } = await storeCom(["2026-12-16"]); D._reiniciarTabelasParaTeste();
  const tl = SP("2026-12-19T12:59:00"); let leituras = 0;
  const ler = async () => { leituras++; return raw(tl, [{ mesa: 4, comanda_ref: "k", item_ref: "i1", sku: "9500006000", quantidade: 2, lancado: SP("2026-12-19T12:30:00") }], [{ mesa: 4, ref: "m4", pessoas: 3, abertura: SP("2026-12-19T12:25:00") }]); };
  const corpo = { schema: "deliveryos-real-viewmodels@1", unit: "ITAIM", salao: { status: "OBSERVED_SHADOW", history: null }, delivery: { status: "UNKNOWN" } };
  let status = 200; const base = { fetch: async req => { const p = new URL(req.url).pathname; if (p === "/api/operacao-real") return Response.json(status === 200 ? corpo : { error: "AUTH_REQUIRED" }, { status }); if (p === "/historico") return new Response("<p>antigo</p>", { status, headers: { "Content-Type": "text/html" } }); return new Response(null, { status }); } };
  const pendentes = [], ctx = { waitUntil: p => pendentes.push(p) };
  const hist = { ultimoDiaDoAcervo: () => "2026-12-15", acervo: () => [["2026-12-15", 1, 1, 1, 1, 1, 0, 0]], pagina: (u, dias) => new Response("dias=" + dias.map(d => d[0]).join(","), { status: 200 }) };
  const w = W.salaoResultadosDia(base, { clock: () => agora, ler, historico: hist }), env = { ACCESS_DB: db };
  status = 503; await w.fetch(new Request("https://x/api/reader-detail/ingest", { method: "POST" }), env, ctx); await Promise.all(pendentes);
  t("ingestão recusada não acumula", leituras === 0);
  status = 200; const ri = await w.fetch(new Request("https://x/api/reader-detail/ingest", { method: "POST" }), env, ctx); await Promise.all(pendentes);
  t("ingestão aceita: resposta intacta e acumulação depois (waitUntil)", ri.status === 200 && leituras === 1 && pendentes.length === 1);
  const r = await (await w.fetch(new Request("https://x/api/operacao-real?unit_id=ITAIM"), env, ctx)).json();
  t("operacao-real 200: salao.dia com o que a leitura viu", r.salao.dia?.itens === 2 && r.salao.dia?.mesas === 1 && r.salao.dia?.pessoas === 3, r.salao.dia);
  t("operacao-real 200: nome do produto pela referência V73", typeof r.salao.dia?.mais_pedidos?.[0]?.nome === "string" && r.salao.dia.mais_pedidos[0].nome.length > 0, r.salao.dia?.mais_pedidos);
  t("operacao-real 200: fechamento de 16/12 com 17 e 18 faltando", r.salao.fechamento?.dia === "2026-12-16" && r.salao.fechamento.faltando.length === 2, r.salao.fechamento);
  t("operacao-real 200: resto do pacote igual", r.delivery.status === "UNKNOWN" && r.salao.status === "OBSERVED_SHADOW" && r.schema === corpo.schema);
  status = 401; const r401 = await w.fetch(new Request("https://x/api/operacao-real?unit_id=ITAIM"), env, ctx);
  t("operacao-real 401 passa intacto", r401.status === 401 && (await r401.json()).error === "AUTH_REQUIRED");
  status = 503; const pacote503 = { ...corpo }; const base503 = { fetch: async () => Response.json(pacote503, { status: 503 }) };
  const r503 = await W.salaoResultadosDia(base503, { clock: () => agora, ler }).fetch(new Request("https://x/api/operacao-real?unit_id=ITAIM"), env, ctx);
  t("operacao-real 503 com pacote (leitor fora) passa intacto", r503.status === 503 && (await r503.json()).salao.dia === undefined);
  status = 200; const hp = await (await w.fetch(new Request("https://x/historico?refino=periodo"), env, ctx)).text();
  t("histórico por período: acervo + 16/12 do D1", hp === "dias=2026-12-15,2026-12-16", hp);
  status = 401; const h401 = await w.fetch(new Request("https://x/historico?refino=periodo"), env, ctx);
  t("histórico 401 passa intacto", h401.status === 401 && (await h401.text()) === "<p>antigo</p>");
  status = 200; t("outras páginas do histórico intactas", (await (await w.fetch(new Request("https://x/historico?refino=fechamentos"), env, ctx)).text()) === "<p>antigo</p>");
  const semDb = await W.salaoResultadosDia(base, { clock: () => agora, ler }).fetch(new Request("https://x/api/operacao-real?unit_id=ITAIM"), {}, ctx);
  t("sem D1: resposta da base intacta", (await semDb.json()).salao.dia === undefined); }

// ---------- 4. histórico por período (módulo real com acervo de teste) ----------
{ const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hist-r76-")); fs.copyFileSync(path.join(raiz, "servidor", "historico-r76-nav-view.mjs"), path.join(dir, "historico-r76-nav-view.mjs"));
  fs.writeFileSync(path.join(dir, "previsao-r27-refino-dados.mjs"), "export const archive={days:[['2026-12-14',50,300,0,290,100,180,10],['2026-12-15',60,320,0,300,110,190,0]],delivery_archive:null};export const forecast={day:'2026-12-16',total:0,rows:[]};");
  for (const [f, fn] of [["previsao-r27-qualidade.mjs", "qualityPage"], ["previsao-r27-serie-operacional.mjs", "seriesPage"], ["previsao-r27-cruzamentos.mjs", "crossPage"]]) fs.writeFileSync(path.join(dir, f), "export function " + fn + "(){return {status:200,body:''}}");
  const V = await import(pathToFileURL(path.join(dir, "historico-r76-nav-view.mjs")).href);
  t("último dia do acervo exportado", V.ultimoDiaDoAcervo() === "2026-12-15");
  const antes = await (V.refinedHistoryPage(new URL("https://x/historico?refino=periodo"), () => null)).text();
  t("sem dias novos: página igual à de antes (parava em 15/12)", antes.includes("15/12/2026") && !antes.includes("16/12/2026") && !antes.includes("novo"));
  const dias = [["2026-12-14", 50, 300, 0, 290, 100, 180, 10], ["2026-12-15", 60, 320, 0, 300, 110, 190, 0], ["2026-12-16", 7, 10, null, 9, 4, 4, 1, "fechamento_observado"]];
  const depois = await (V.refinedHistoryPage(new URL("https://x/historico?refino=periodo"), () => null, { dias })).text();
  t("com dias novos: 16/12 aparece marcado e vira o fim padrão", depois.includes("16/12/2026") && depois.includes("novo") && depois.includes('value="2026-12-16"'), depois.slice(0, 300));
  const m = V.period("2026-12-14", "2026-12-16", dias);
  t("soma do período inclui o dia novo (630 produtos, 3 de 3 dias)", m.units === 630 && m.obs === 3 && m.missing === 0 && m.observados === 1, m); }

// ---------- 5. tela ----------
{ const dia = { schema: "deliveryos-salao-dia@1", dia: "2026-12-19", status: "OBSERVED_PARTIAL", parcial: true, itens: 143, lancamentos: 120, sem_identificacao: 0, turnos: { almoco: 120, jantar: 0, outros: 23 }, mesas: 31, pessoas: 78, mesas_sem_pessoas: 0, mais_pedidos: [{ sku: "9500006000", quantidade: 18, nome: "Hot Roll" }], cobertura: { observacoes: 300, primeira: SP("2026-12-19T11:02:00"), ultima: SP("2026-12-19T12:59:00"), maior_lacuna_min: 1, lacuna_relevante: false } };
  const h = UI.blocoHoje(dia, agora);
  t("tela: Hoje até agora com itens, mesas e pessoas", h.includes("Hoje até agora") && h.includes(">143<") && h.includes(">31<") && h.includes(">78<"));
  t("tela: diz que não é fechamento do caixa e o horário", h.includes("Não é o fechamento do caixa") && h.includes("12:59"));
  t("tela: sem aviso quando a leitura está contínua", !h.includes("sv-alert"));
  t("tela: lacuna vira aviso", UI.blocoHoje({ ...dia, cobertura: { ...dia.cobertura, lacuna_relevante: true, maior_lacuna_min: 25 } }, agora).includes("25 min sem dados"));
  t("tela: sem observação diz isso, sem zeros", UI.blocoHoje({ dia: "2026-12-19", status: "SEM_OBSERVACAO" }, agora).includes("ainda não registrou nada") );
  t("tela: indisponível nunca estima", UI.blocoHoje(null, agora).includes("Nenhum número foi estimado"));
  const f = UI.blocoFechamento({ status: "FECHAMENTO_OBSERVADO", dia: "2026-12-16", vendas: 71, itens: 485, almoco: 113, jantar: 347, outros: 12, sem_horario: 13, faltando: ["2026-12-17", "2026-12-18"] });
  t("tela: fechamento atrasado avisa os dias que faltam", f.includes("O fechamento de 17/12 e 18/12 ainda não chegou") && f.includes(">485<"));
  t("tela: fechamento em dia sem aviso", !UI.blocoFechamento({ status: "FECHAMENTO_OBSERVADO", dia: "2026-12-18", vendas: 1, itens: 1, almoco: 1, jantar: 0, outros: 0, sem_horario: 0, faltando: [] }).includes("sv-alert"));
  const tela = R.telaReaderV120({ schema: "deliveryos-salao-observacao@1", unit: "ITAIM", status: "UNKNOWN", reason: "SOURCE_UNAVAILABLE", history: null, dia, fechamento: { status: "FECHAMENTO_OBSERVADO", dia: "2026-12-18", vendas: 1, itens: 2, almoco: 1, jantar: 1, outros: 0, sem_horario: 0, faltando: [] } }, { view: "resultados", agora });
  t("Resultados do salão: dia aparece mesmo com o salão fechado (leitura parada)", tela.includes("Hoje até agora") && tela.includes(">143<") && tela.includes("Último fechamento"));
  t("Resultados do salão: some o 'Histórico conciliado indisponível' de sempre", !tela.includes("Histórico conciliado indisponível"));
  t("Resultados do salão: mesas abertas continua, com nome claro", tela.includes("Mesas abertas agora"));
  fs.writeFileSync(path.join(tmp, "resultados.html"), tela); console.log("tela de exemplo: " + path.join(tmp, "resultados.html")); }

console.log(ok + "/" + n);
process.exit(ok === n ? 0 : 1);
