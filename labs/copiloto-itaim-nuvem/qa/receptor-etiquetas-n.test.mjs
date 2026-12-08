// Revisão 07/12-n: (1) o histórico de desempenho é gravado pelo RECEPTOR da ponte, sem tela aberta; (2) as Etiquetas
// do TATÁ OS entram nas estações do Salão e do Delivery só como passagem para as funcionalidades oficiais que estão no ar.
// node qa/receptor-etiquetas-n.test.mjs [assets] [pasta-com-antes-1.json]   (sem os pacotes reais, a parte real é PULADA em voz alta)
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { DatabaseSync } from "node:sqlite";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets")), reais = process.argv[3];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "receptor-n-")); process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
fs.cpSync(path.join(raiz, "servidor"), path.join(tmp, "servidor"), { recursive: true });
// Como no ar (publicadores l/m: adaptadores-reais-v124.mjs do lab = v125 com nomes, sha 38f47b7a…).
fs.copyFileSync(path.join(raiz, "servidor", "adaptadores-reais-v125-nomes.candidate.mjs"), path.join(tmp, "servidor", "adaptadores-reais-v124.mjs"));
fs.copyFileSync(path.join(tmp, "assets", "surfaces", "historico-desempenho.js"), path.join(tmp, "servidor", "historico-desempenho.js")); fs.writeFileSync(path.join(tmp, "servidor", "package.json"), '{"type":"module"}');
const { historicoNoReceptor, gravarDoReceptor, leituraDoReceptor, GRAVAR_MS } = await import(pathToFileURL(path.join(tmp, "servidor", "historico-receptor-n.mjs")).href);
const { amostrasDoDia, diaDe } = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "historico-desempenho.js")).href);
const { managementHub, ETIQUETAS_TATA_OS, CASA_TATA } = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "management-hub-r19.js")).href);
let ok = 0, n = 0; const t = (nome, c) => { n++; if (c) { ok++; console.log("PASS " + nome); } else console.log("FAIL " + nome); };

// ---------- D1 em memória (mesma forma da API do D1) ----------
function d1() { const db = new DatabaseSync(":memory:"); let escritas = 0;
  return { escritas: () => escritas, raw: db, prepare(sql) { let args = []; const st = db.prepare(sql); return { bind(...a) { args = a; return this; }, async first() { return st.get(...args) ?? null; }, async all() { return { results: st.all(...args) }; }, async run() { if (/^\s*(INSERT|UPDATE)/i.test(sql)) escritas++; const r = st.run(...args); return { meta: { changes: Number(r.changes) } }; } }; } }; }
const hoje = Date.parse("2026-12-10T21:00:00-03:00");
const ped = (praca, minut, readyAgo, dia) => ({ codigo_curto: "1000", turno: "JANTAR", retido: false, gestor: { evento: "CONCLUDED" }, itens: [{ praca_referencia: praca, sku: "S1", quantidade: 1, produto: "P" }],
  prazo: { kind: "PROVIDER_RECORDED_TIMING", inicio: dia - readyAgo - minut * 60000, ready: dia - readyAgo, deadline: dia, latest: dia, physical: null } });
const vm = (orders, at) => ({ schema: "deliveryos-real-viewmodels@1", unit: "ITAIM", demonstracao: false, delivery: { status: "OBSERVED_PARTIAL", latest_observed_at: at - 2000, orders } });

// ---------- 1. histórico pelo receptor ----------
{ const db = d1(), env = { ACCESS_DB: db }; let relogio = hoje, leitura = vm([ped("cozinha_quentes", 12, 600000, hoje)], hoje), leituras = 0, falhar = false, ingestStatus = 200;
  const ler = async () => { leituras++; if (falhar) throw Error("leitura caiu"); return leitura; };
  const base = { fetch: async req => { const p = new URL(req.url).pathname; if (p === "/api/reader-detail/ingest") return Response.json({ accepted: ingestStatus === 200 }, { status: ingestStatus }); return Response.json({ p }, { status: 200 }); } };
  const w = historicoNoReceptor(base, { clock: () => relogio, ler });
  const pend = []; const ctx = { waitUntil: p => pend.push(p) };
  const ingest = async () => { const r = await w.fetch(new Request("https://x.test/api/reader-detail/ingest", { method: "POST", body: "{}" }), env, ctx); await Promise.all(pend.splice(0)); return r; };
  const linha = () => { try { return db.raw.prepare("SELECT body,atualizado FROM desempenho_dia WHERE unit='ITAIM' AND dia=? AND canal='delivery_ifood'").get(diaDe(relogio)) ?? null; } catch { return null; } };
  const r1 = await ingest();
  t("receptor: a ingestão aceita segue 200 com o corpo original", r1.status === 200 && (await r1.json()).accepted === true);
  t("receptor: sem tela nenhuma, a ingestão aceita grava o dia (tabela criada se faltava)", !!linha() && linha().body === JSON.stringify(amostrasDoDia(leitura, hoje)));
  const e1 = db.escritas(); relogio += 60000; leitura = vm([ped("cozinha_quentes", 12, 600000, hoje), ped("enrolados", 20, 300000, hoje)], hoje);
  await ingest(); t("receptor: em menos de 10 min não relê nem regrava (uma leitura do D1 só)", db.escritas() === e1 && leituras === 1);
  relogio = hoje + GRAVAR_MS + 1000; await ingest();
  t("receptor: depois de 10 min, com amostra nova, regrava", db.escritas() === e1 + 1 && JSON.parse(linha().body).turnos.JANTAR.comanda.length === 2);
  const e2 = db.escritas(); relogio += GRAVAR_MS + 1000; await ingest();
  t("receptor: resumo igual não regrava", db.escritas() === e2);
  relogio += GRAVAR_MS + 1000; ingestStatus = 401; const l0 = leituras; await ingest();
  t("receptor: ingestão recusada (401) não grava nem lê", db.escritas() === e2 && leituras === l0); ingestStatus = 200;
  const g = await w.fetch(new Request("https://x.test/api/reader-detail/ingest"), env, ctx); await Promise.all(pend.splice(0));
  t("receptor: GET no caminho da ingestão não grava", db.escritas() === e2 && leituras === l0 && g.status === 200);
  const o = await w.fetch(new Request("https://x.test/api/operacao-real", { method: "POST" }), env, ctx); await Promise.all(pend.splice(0));
  t("receptor: outra rota passa adiante intacta e não grava", (await o.json()).p === "/api/operacao-real" && leituras === l0);
  falhar = true; const rf = await ingest();
  t("receptor: falha na leitura do histórico nunca derruba a ingestão", rf.status === 200 && (await rf.json()).accepted === true && db.escritas() === e2); falhar = false;
  leitura = vm([], hoje); relogio += GRAVAR_MS + 1000;
  t("receptor: dia sem amostra medida não grava", (await gravarDoReceptor(env, { now: relogio, ler })) === "sem_amostra");
  leitura = { ...vm([ped("cozinha_quentes", 12, 600000, hoje)], hoje), demonstracao: true };
  t("receptor: leitura de demonstração nunca vira histórico", (await gravarDoReceptor(env, { now: relogio, ler })) === "sem_amostra");
  const sem = await w.fetch(new Request("https://x.test/api/reader-detail/ingest", { method: "POST", body: "{}" }), {}, ctx);
  t("receptor: sem D1 não tenta gravar", sem.status === 200 && pend.length === 0);
  const sync = historicoNoReceptor(base, { clock: () => relogio + 3 * GRAVAR_MS, ler: async () => vm([ped("duplas", 9, 1000, relogio)], relogio) });
  await sync.fetch(new Request("https://x.test/api/reader-detail/ingest", { method: "POST", body: "{}" }), env, {});
  t("receptor: sem waitUntil, grava antes de responder", JSON.parse(linha().body).turnos.JANTAR.praca.duplas?.length === 1);
  t("receptor: a leitura padrão é a do receptor existente (detailReceiver + cadeia)", typeof leituraDoReceptor === "function" && fs.readFileSync(path.join(raiz, "servidor", "historico-receptor-n.mjs"), "utf8").includes("detailReceiver({db:env.ACCESS_DB,clock:()=>now}).read(true)"));
  t("receptor: nada do corpo da ingestão é gravado (só a amostra medida)", !/codigo|cliente|nome|endere|token/i.test(linha().body)); }

// ---------- 1b. caminho real: pacote real assinado → receptor existente → cadeia → leitura padrão → histórico ----------
if (reais && fs.existsSync(path.join(reais, "antes-1.json"))) {
  const S = f => import(pathToFileURL(path.join(tmp, "servidor", f)).href);
  const { detailReceiver, schemaDetail } = await S("receiver-lente-20261205.mjs"), { canonical, bytes } = await S("contrato-gestor-dispatch-overview-r77.candidate.mjs"), { registrarCadeia, schemaCadeia } = await S("delivery-cadeia-20261206.mjs");
  const db = d1(); db.raw.exec(schemaDetail); db.raw.exec(schemaCadeia); const env = { ACCESS_DB: db };
  const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const obs = JSON.parse(fs.readFileSync(path.join(reais, "antes-1.json"), "utf8")), e = { issued_at: obs.captured_at, observation: obs, schema: "deliveryos-signed-detail@1", sequence: obs.captured_at, source: "itaim-reader-detail" };
  const raw = canonical({ envelope: e, signature: Buffer.from(new Uint8Array(await crypto.subtle.sign("Ed25519", privateKey, bytes(e)))).toString("hex") });
  const ingestReal = { fetch: async req => { const copia = req.clone(), r = await detailReceiver({ db, key: publicKey, clock: () => obs.captured_at + 2000 }).ingest(req); if (r.status === 200) await registrarCadeia(db, copia); return r; } };
  const w = historicoNoReceptor(ingestReal, { clock: () => obs.captured_at + 3000 });
  const r = await w.fetch(new Request("https://x.test/api/reader-detail/ingest", { method: "POST", headers: { "Content-Type": "application/json" }, body: raw }), env, {});
  const row = db.raw.prepare("SELECT body FROM desempenho_dia WHERE unit='ITAIM' AND canal='delivery_ifood'").get(), corpo = row ? JSON.parse(row.body) : null, total = corpo ? Object.values(corpo.turnos).reduce((s, x) => s + x.comanda.length, 0) : 0;
  t("real: pacote real assinado aceito pelo receptor existente (" + r.status + ")", r.status === 200);
  t("real: a leitura padrão do receptor gera e grava as comandas medidas do dia (" + total + ")", total > 0 && corpo.dia === diaDe(obs.captured_at + 3000));
  t("real: o gravado é exatamente o que a tela mede da mesma leitura", JSON.stringify(corpo) === JSON.stringify(amostrasDoDia(await leituraDoReceptor(env, obs.captured_at + 3000), obs.captured_at + 3000)));
} else console.log("PULADO real: sem os pacotes reais (passe a pasta com antes-1.json)");

// ---------- 2. etiquetas do TATÁ OS ----------
{ const h = managementHub(null, "etiquetas"), ext = [...h.matchAll(/href="(https:[^"]+)"/g)].map(m => m[1]);
  const OFICIAIS = ["https://tata-os-p10-production.vercel.app/", "https://tata-os-p10-production.vercel.app/training.html", "https://tata-os-p10-production.vercel.app/object-passport.html"];
  t("etiquetas: as três funcionalidades oficiais do TATÁ OS no ar, e só elas", JSON.stringify(ext) === JSON.stringify(OFICIAIS) && Object.isFrozen(ETIQUETAS_TATA_OS));
  t("etiquetas: operação real, treinamento sem efeito e rastreabilidade identificados", ["Etiquetas · operação real", "Treinamento de etiquetas", "Rastreabilidade · Raio-X", "sem efeito operacional"].every(k => h.includes(k)));
  t("etiquetas: abre no sistema de origem, em aba nova, sem referrer nem opener", h.includes("Abre no sistema de origem") && (h.match(/target="_blank" rel="noopener noreferrer"/g) || []).length === 3);
  t("etiquetas: nenhum parâmetro vai junto (nem sessão, nem pedido, nem loja)", ext.every(u => !u.includes("?") && !u.includes("#")));
  t("etiquetas: só passagem — nenhum formulário, botão de imprimir, cadastro ou regra de validade copiada", !/<form|<input|<button|imprimir etiqueta|validade|data-print/i.test(h));
  const op = managementHub(null, "operacao"), opExt = [...op.matchAll(/href="(https:[^"]+)"/g)].map(m => m[1]);
  // 08/12-v: o TATÁ OS (Etiquetas) tem a entrada principal na TATÁ Central; a Estação TATÁ leva à Central e o endereço
  // antigo (menu=etiquetas) continua abrindo este mesmo hub.
  t("Estação TATÁ: passagem para a TATÁ Central (onde ficam as Etiquetas do TATÁ OS)", op.includes('href="/central"') && !op.includes("menu=etiquetas"));
  t("Operação: nenhuma passagem externa (Casa Tatá e TATÁ OS foram para a TATÁ Central)", opExt.length === 0);
  t("TVs e Gestão não recebem as etiquetas", !managementHub(null, "tvs").includes("tata-os-p10") && !managementHub(null, "gestao").includes("tata-os-p10"));
  const html = fs.readFileSync(path.join(ativos, "operacao-real.html"), "utf8"), js = fs.readFileSync(path.join(ativos, "operacao-real.js"), "utf8");
  t("estações do Salão e do Delivery: Central na navegação comum (Etiquetas pela Central)", html.includes('<a href="/central" data-central>Central</a>') && !html.includes('menu=etiquetas">Etiquetas</a>'));
  t("estações: o menu Etiquetas abre o hub de passagem", js.includes("['gestao','operacao','tvs','etiquetas'].includes(menu)")); }
console.log(ok + "/" + n); process.exit(ok === n ? 0 : 1);
