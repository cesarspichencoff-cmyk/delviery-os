// Reservas do Get In na inteligência compartilhada (09/12-ab). node qa/reservas-dia-r1.test.mjs [assets]
// Prova, com SQLite real no lugar do D1 e assinatura Ed25519 real: o agregado só entra assinado pela chave da ponte, na
// janela de 30 s, para hoje ou amanhã, com as somas fechando e sem nenhum campo além das contagens; é imutável por
// (dia, coleta); sai na leitura da previsão sem mudar o que ela já devolvia; tabela ausente ou linha corrompida viram
// "não lido" (null), nunca 503 nem zero. A previsão diária continua entrando byte a byte como antes. Na Kai: a pergunta
// sobre reservas cai na resposta certa, mesmo sem leitura do Gestor; ausência diz que não leu; nunca nome; o limite
// "não é comparecimento nem capacidade" sempre vem; o antecipar cita as reservas de hoje só quando existem.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 400) : "")); };
const S = await import(pathToFileURL(path.join(raiz, "servidor", "reservas-dia-r1.mjs")).href);
const F = await import(pathToFileURL(path.join(raiz, "servidor", "forecast-app-r92b.candidate.mjs")).href);
const G = await import(pathToFileURL(path.join(raiz, "servidor", "forecast-guide-r92.candidate.mjs")).href);

// D1 de mentira sobre SQLite de verdade (mesmo SQL, mesma semântica de INSERT OR IGNORE e ORDER BY).
function d1(tabelas = true) {
  const db = new DatabaseSync(":memory:");
  if (tabelas) for (const s of [F.schema, G.guideSchema, S.schemaReservas]) db.exec(s);
  const prep = sql => { const st = db.prepare(sql); let args = []; const o = { bind: (...a) => { args = a; return o; }, first: async () => st.get(...args) ?? null, run: async () => st.run(...args), all: async () => ({ results: st.all(...args) }) }; return o; };
  return { prepare: prep, db };
}
const canonical = F.canonical;
const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519"), outra = crypto.generateKeyPairSync("ed25519");
const pubHex = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
const assinar = (e, k = privateKey) => ({ envelope: e, signature: crypto.sign(null, Buffer.from(canonical(e)), k).toString("hex") });
const T = Date.parse("2026-12-09T15:30:00Z"), HOJE = "2026-12-09", AMANHA = "2026-12-10";
const bl = (r, p, rc, pc) => ({ reservas: r, pessoas: p, reservas_confirmadas: rc, pessoas_confirmadas: pc, reservas_pendentes: r - rc, pessoas_pendentes: p - pc });
const agregado = (x = {}) => ({ schema: "tata.reservas.dia.v1", unit: "ITAIM", day: HOJE, captured: Date.parse("2026-12-08T23:50:45Z"), scope: "VISIBLE_RESERVATIONS_NOT_ATTENDANCE", authority: false,
  source_sha256: "a".repeat(64), duplicidades: 0, total: bl(4, 12, 2, 8), turnos: { almoco: bl(1, 2, 0, 0), jantar: bl(3, 10, 2, 8), outros: bl(0, 0, 0, 0) }, ...x });
const env = (db = d1()) => ({ ACCESS_DB: db, READER_BRIDGE_PUBLIC_KEY: pubHex });
const rota = F.routeForecast({ authorize: async () => true, clock: () => T });
const post = (e, corpo) => rota(new Request("https://x.test/api/previsao-diaria/ingest", { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof corpo === "string" ? corpo : canonical(corpo) }), e);
const get = (e, q = "") => rota(new Request("https://x.test/api/previsao-diaria" + q, { headers: { "Sec-Fetch-Site": "same-origin" } }), e);
const envelope = (r = agregado(), x = {}) => ({ schema: "tata.reservas.signed.v1", issued: T - 2000, reservas: r, ...x });

// 1. Contrato do agregado.
t("agregado real (forma do v106) é válido", S.validReservas(agregado(), T));
t("amanhã com coleta de hoje é válido", S.validReservas(agregado({ day: AMANHA, captured: T - 3600_000, total: bl(3, 19, 0, 0), turnos: { almoco: bl(2, 15, 0, 0), jantar: bl(1, 4, 0, 0), outros: bl(0, 0, 0, 0) } }), T));
const recusas = {
  "campo a mais (nome)": agregado({ nomes: ["x"] }), "sem scope": (() => { const a = agregado(); delete a.scope; return a; })(), "scope de comparecimento": agregado({ scope: "ATTENDANCE" }),
  "com autoridade": agregado({ authority: true }), "outra unidade": agregado({ unit: "MOOCA" }), "coleta no futuro": agregado({ captured: T + 60_000 }),
  "coleta velha demais": agregado({ captured: Date.parse("2026-12-06T12:00:00Z") }), "coleta depois do dia": agregado({ day: "2026-12-07" }),
  "turnos não somam": agregado({ total: bl(5, 12, 2, 8) }), "confirmadas+pendentes ≠ total": agregado({ total: { ...bl(4, 12, 2, 8), reservas_pendentes: 1 } }),
  "contagem negativa": agregado({ turnos: { almoco: bl(1, 2, 0, 0), jantar: bl(3, 10, 2, 8), outros: { ...bl(0, 0, 0, 0), pessoas: -1 } } }), "não inteiro": agregado({ duplicidades: 0.5 }),
  "hash fora do formato": agregado({ source_sha256: "x" }), "turno a mais": agregado({ turnos: { almoco: bl(1, 2, 0, 0), jantar: bl(3, 10, 2, 8), outros: bl(0, 0, 0, 0), madrugada: bl(0, 0, 0, 0) } }),
  "schema errado": agregado({ schema: "tata-itaim-reservas-v106" }), "dia inválido": agregado({ day: "2026-02-30" }) };
for (const [k, v] of Object.entries(recusas)) t("recusa: " + k, !S.validReservas(v, T));

// 2. Ingestão assinada.
let e = env(), r = await post(e, assinar(envelope())), b = await r.json();
t("ingestão aceita assinada pela chave da ponte", r.status === 200 && b.accepted === true && b.day === HOJE && b.reservas === 4 && b.pessoas === 12, b);
r = await post(e, assinar(envelope())); t("reenvio idêntico é idempotente", r.status === 200);
const mesmaColeta = agregado({ total: bl(4, 13, 2, 8), turnos: { almoco: bl(1, 3, 0, 0), jantar: bl(3, 10, 2, 8), outros: bl(0, 0, 0, 0) } });
r = await post(e, assinar(envelope(mesmaColeta))); t("mesma coleta com outro conteúdo: conflito imutável", r.status === 409);
r = await post(e, assinar(envelope(), outra.privateKey)); t("outra chave: 403", r.status === 403);
const env2 = envelope(); const pk = assinar(env2); pk.envelope = { ...env2, reservas: agregado({ duplicidades: 1 }) }; r = await post(e, pk); t("conteúdo trocado depois de assinar: 403", r.status === 403);
r = await post(e, assinar(envelope(agregado(), { issued: T - 31_000 }))); t("fora da janela de 30 s: 400", r.status === 400);
r = await post(e, assinar(envelope(agregado({ day: "2026-12-11", captured: T - 1000 })))); t("depois de amanhã: 400", r.status === 400);
r = await post(e, assinar(envelope(agregado({ nomes: ["x"] })))); t("campo pessoal: 400", r.status === 400);
r = await post(e, assinar({ ...envelope(), extra: 1 })); t("envelope com chave a mais: 400", r.status === 400);
r = await post({ ACCESS_DB: d1() }, assinar(envelope())); t("sem chave pública configurada: 503", r.status === 503);
r = await post(e, "{"); t("JSON inválido: 400", r.status === 400);
r = await rota(new Request("https://x.test/api/previsao-diaria/ingest", { method: "POST", headers: { "Content-Type": "text/plain" }, body: canonical(assinar(envelope())) }), e); t("tipo errado: 415", r.status === 415);
const linhas = e.ACCESS_DB.db.prepare("SELECT day,captured,payload FROM reservas_dia_r1").all();
t("D1 guarda uma linha, só o agregado", linhas.length === 1 && !/nome|telefone|mesa|name|phone/i.test(linhas[0].payload), linhas.length);

// 3. A previsão diária continua entrando como antes (o ramo das reservas não toca nela).
const fc = { schema: "tata.forecast.app.v1", unit: "ITAIM", authority: false, model: "R92", target: AMANHA, issued: T - 5000, sourceHash: "b".repeat(64),
  rows: [{ base: 1, channel: "delivery", family: "Combinados", name: "Combo", qty: 2, sku: "1" }, { base: 1, channel: "salon", family: "Combinados", name: "Combo", qty: 3, sku: "1" }],
  channels: { delivery: { count: 1, cutoff: "2026-12-07", total: 2 }, salon: { count: 1, cutoff: "2026-12-07", total: 3 } } };
r = await post(e, assinar({ schema: "tata.forecast.signed.v1", issued: T - 1000, forecast: fc })); b = await r.json();
t("previsão assinada continua aceita (mesma resposta)", r.status === 200 && b.accepted === true && b.target === AMANHA && b.rows === 2 && Object.keys(b).sort().join() === "accepted,rows,sourceHash,target", b);
r = await post(e, assinar({ schema: "tata.forecast.signed.v1", issued: T - 1000, reservas: agregado() })); t("envelope da previsão com reservas dentro: 400", r.status === 400);

// 4. Leitura.
r = await get(e); b = await r.json();
t("GET devolve o agregado de hoje", r.status === 200 && b.reservas?.dia?.total?.reservas === 4 && b.reservas.seguinte === null, b.reservas);
t("GET mantém as chaves de antes", ["today", "requested", "requestedIssued", "versions", "forecast", "guide", "history"].every(k => Object.hasOwn(b, k)));
await post(e, assinar(envelope(agregado({ day: AMANHA, captured: T - 3600_000, total: bl(3, 19, 0, 0), turnos: { almoco: bl(2, 15, 0, 0), jantar: bl(1, 4, 0, 0), outros: bl(0, 0, 0, 0) } }))));
await post(e, assinar(envelope(agregado({ captured: Date.parse("2026-12-09T03:00:20Z"), total: bl(5, 14, 2, 8), turnos: { almoco: bl(2, 4, 0, 0), jantar: bl(3, 10, 2, 8), outros: bl(0, 0, 0, 0) } }))));
r = await get(e); b = await r.json();
t("GET escolhe a coleta mais recente do dia e traz amanhã", b.reservas.dia.total.reservas === 5 && b.reservas.seguinte?.total?.pessoas === 19, b.reservas);
r = await get(e, "?day=" + AMANHA); b = await r.json(); t("GET de amanhã: dia = amanhã, seguinte vazio", b.reservas.dia?.day === AMANHA && b.reservas.seguinte === null);
const semTabela = d1(false); semTabela.db.exec(F.schema); semTabela.db.exec(G.guideSchema);
r = await get({ ACCESS_DB: semTabela, READER_BRIDGE_PUBLIC_KEY: pubHex }); b = await r.json();
t("tabela ausente: previsão segue 200 e reservas = não lido", r.status === 200 && b.reservas.dia === null && b.reservas.seguinte === null, b);
e.ACCESS_DB.db.prepare("INSERT INTO reservas_dia_r1(day,captured,payload) VALUES(?,?,?)").run(HOJE, T - 1000, '{"schema":"tata.reservas.dia.v1","total":{"reservas":99}}');
r = await get(e); b = await r.json(); t("linha corrompida mais recente: não lido, nunca 99", r.status === 200 && b.reservas.dia === null, b.reservas);

// 5. Kai.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reservas-kai-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const mem = new Map(); globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const C = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "tata-conversa.js")).href);
const resposta = { reservas: { dia: agregado({ duplicidades: 1 }), seguinte: agregado({ day: AMANHA, captured: T - 3600_000, total: bl(3, 19, 0, 0), turnos: { almoco: bl(2, 15, 0, 0), jantar: bl(1, 4, 0, 0), outros: bl(0, 0, 0, 0) } }) } };
const rv = C.reservasDoDia(resposta, T);
t("Kai lê hoje e amanhã", rv?.hoje?.total.reservas === 4 && rv.amanha?.total.pessoas === 19, rv);
t("Kai recusa dia trocado", C.reservasDoDia({ reservas: { dia: agregado({ day: AMANHA }), seguinte: null } }, T) === null);
t("Kai recusa coleta no futuro", C.reservasDoDia({ reservas: { dia: agregado({ captured: T + 1 }), seguinte: null } }, T) === null);
t("Kai recusa autoridade", C.reservasDoDia({ reservas: { dia: agregado({ authority: true }), seguinte: null } }, T) === null);
t("Kai sem campo reservas (nuvem antiga) = null", C.reservasDoDia({ forecast: null }, T) === null);
for (const q of ["Quantas reservas temos hoje?", "tem reserva pro jantar?", "o que tem no get in", "reservas de amanhã"]) t("intenção reservas: " + q, C.intencao(q) === "reservas", C.intencao(q));
t("perguntas antigas não mudam de intenção", C.intencao("O que devo antecipar nos próximos 15, 30 e 60 minutos?") === "antecipar" && C.intencao("Quantas sacolas vou precisar?") === "montagem");
const sem = C.panorama(null, T, { reservasDia: rv }), resp = C.responder("Quantas reservas temos hoje?", sem), tx = resp.itens.map(x => x.texto).join(" | ");
t("responde reservas mesmo sem leitura do Gestor", resp.intencao === "reservas" && resp.titulo === "Quantas reservas temos?" && /Hoje: 4 reservas, 12 pessoas/.test(tx) && /jantar 3 reservas \(10 pessoas\)/.test(tx) && /Amanhã: 3 reservas, 19 pessoas/.test(tx), tx);
t("cita a hora da coleta", /coletado em 08\/12 às 20:50/.test(tx), tx);
t("duplicidade marcada pelo Get In aparece", /1 possível duplicidade/.test(tx));
t("limite sempre presente: não é comparecimento nem capacidade", resp.itens.some(x => x.tipo === "limite" && /não é comparecimento nem capacidade/.test(x.texto)));
t("reserva é fato, nunca previsão nem ação", resp.itens.filter(x => /reserva/.test(x.texto) && x.tipo !== "limite").every(x => x.tipo === "fato"));
const vazio = C.responder("Quantas reservas temos hoje?", C.panorama(null, T, {})), tv = vazio.itens.map(x => x.texto).join(" | ");
t("sem leitura de reservas: diz que não leu, nunca zero", /Sem leitura de reservas/.test(tv) && !/0 reservas/.test(tv), tv);
const zero = C.reservasDoDia({ reservas: { dia: agregado({ total: bl(0, 0, 0, 0), turnos: { almoco: bl(0, 0, 0, 0), jantar: bl(0, 0, 0, 0), outros: bl(0, 0, 0, 0) } }), seguinte: null } }, T);
t("zero lido é dito como zero lido, com a hora", /Hoje: 0 reservas, 0 pessoas\. Confirmadas: 0/.test(C.responder("reservas", C.panorama(null, T, { reservasDia: zero })).itens[0].texto));
const ant = sem.semLeitura ? null : 1; t("panorama sem leitura carrega as reservas", sem.semLeitura === true && sem.reservasDia === rv && ant === null);
t("nenhum texto da resposta traz nome ou telefone", !/\(\d{2}\)|\d{4,}-\d{4}/.test(tx));

// 6. A tela: a mesma consulta da previsão alimenta as duas, e a legenda das fontes diz se as reservas chegaram.
const ui = fs.readFileSync(path.join(ativos, "surfaces", "tata-conversa-ui.js"), "utf8");
t("tela lê reservas da mesma resposta da previsão", /resv=reservasDoDia\(j,Date\.now\(\)\)/.test(ui) && /reservasDia:resv/.test(ui) && (ui.match(/fetcher\('\/api\/previsao-diaria'/g) || []).length === 1);
t("legenda das fontes inclui Reservas · Get In", /'Reservas · Get In'/.test(ui));

console.log((ok === n ? "OK " : "FALHOU ") + ok + "/" + n);
process.exit(ok === n ? 0 : 1);
