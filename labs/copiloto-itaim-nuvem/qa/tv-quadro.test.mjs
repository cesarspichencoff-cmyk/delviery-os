// Telas informativas (revisão 07/12-k): rota com código por tela, projeção sem cliente, cliente da TV.
// node qa/tv-quadro.test.mjs [assets] [api-body-real.json]   (sem a leitura real, a parte real é PULADA em voz alta)
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { createHash } from "node:crypto";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets")), real = process.argv[3];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tv-quadro-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const A = f => import(pathToFileURL(path.join(tmp, "assets", f)).href), S = f => import(pathToFileURL(path.join(raiz, "servidor", f)).href);
const { createTVRoute, quadro, salaoSemPessoas, TELAS, PAGINA, CSP } = await S("tv-quadro-k.mjs");
const { ARQUIVOS_TV } = await S("tv-ativos-k.mjs");
const { codigoDaTela, normalizarCodigo, espera, CHAVE_TOKEN } = await A("tv-quadro.js");
const { createRefinedTV } = await A("surfaces/refino-20261201/adapter.js");
const { extractHistoricalReference } = await A("surfaces/anticipation-r29.js");
const { comLente } = await A("surfaces/relogio-leitura.js");
let ok = 0, n = 0, pulados = 0; const t = (nome, c) => { n++; if (c) { ok++; console.log("PASS " + nome); } else console.log("FAIL " + nome); };
const sha = x => createHash("sha256").update(x).digest("hex");
const COD = { "sushi-1": "AAAABBBBCCCCDDDD", "sushi-2": "EEEEFFFFGGGGHHHH", "sushi-3": "JJJJKKKKLLLLMMMM", "cozinha-1": "NNNNOOOOPPPPQQQQ", motoboys: "RRRRSSSSTTTTUUUU" };
const env = { TV_TOKENS_SHA256: JSON.stringify(Object.fromEntries(Object.entries(COD).map(([k, v]) => [k, sha(v)]))),
  ASSETS: { fetch: async r => { const p = new URL(r.url).pathname.slice(1); const f = path.join(ativos, p); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response("x", { status: 404 }); } } };
const SENTINELA = "CLIENTE_SENTINELA_NAO_PODE_SAIR";
const agora = 1_800_000_000_000;
const rawSint = { captured_at: agora - 3000, order_context: { nome: SENTINELA }, delivery: { endereco: SENTINELA }, commercial_consultation: SENTINELA,
  production_tv: { schema: "x" }, motoboys_tv: { schema: "y" } };
const salaoSint = { schema: "deliveryos-salao-observacao@1", unit: "ITAIM", status: "OBSERVED_SHADOW", observed_at: agora - 4000, complete: false, autoriza_producao: false, garcons: [SENTINELA], pessoas: SENTINELA, atores: [{ nome: SENTINELA }],
  mesas: [{ mesa: 7, pessoas: 4, ref: SENTINELA }], linhas: [{ mesa: 7, sku: "123", produto: "Hot", quantidade: 2, praca: "Não mapeada", lancado: agora - 60000, comanda_ref: SENTINELA, item_ref: SENTINELA }] };
const rota = createTVRoute({ readSnapshot: async () => rawSint, salaoV120: () => salaoSint, referenceForToday: () => null, clock: () => agora });
const pedir = (p, h = {}, m = "GET") => rota(new Request("https://tv.test" + p, { method: m, headers: h }), env);
const corpo = async r => JSON.parse(await r.text());
// rota
t("fora da rota: não responde", await pedir("/operacao-real") === null && await pedir("/tvx") === null);
{ const r = await pedir("/tv"); t("página: 200 com CSP fechada, sem dado", r.status === 200 && r.headers.get("content-security-policy") === CSP && (await r.text()) === PAGINA && !PAGINA.includes("Bearer")); }
t("página com parâmetro: 400 (o código nunca vai na query)", (await pedir("/tv?t=AAAABBBBCCCCDDDD")).status === 400);
t("arquivo fora do fecho: 404", (await pedir("/tv/a/operacao-real.js")).status === 404 && (await pedir("/tv/a/../index.html")) === null && (await pedir("/tv/a/%2e%2e/index.html")) === null && (await pedir("/tv/a/surfaces%2Frelogio-leitura.js")).status === 404 && (await pedir("/tv/a/acoes-navegador.js")).status === 404);
{ const r = await pedir("/tv/a/tv-quadro.js"); t("arquivo do fecho: servido com o tipo certo", r.status === 200 && r.headers.get("content-type").startsWith("text/javascript") && (await r.text()).includes("montarTV")); }
t("fecho: nenhum arquivo de ação, sessão ou SAC", !Object.keys(ARQUIVOS_TV).some(k => /acoes|sessao|login|sac|operacao-real|actions|pronto/.test(k)));
t("escrita: 405", (await pedir("/api/tv/quadro", { Authorization: "Bearer " + COD["sushi-1"] }, "POST")).status === 405);
t("sem código: 401", (await pedir("/api/tv/quadro")).status === 401);
t("código errado: 403", (await pedir("/api/tv/quadro", { Authorization: "Bearer ZZZZZZZZZZZZZZZZ" })).status === 403);
t("código minúsculo ou com traço no cabeçalho: 401 (o cliente normaliza antes)", (await pedir("/api/tv/quadro", { Authorization: "Bearer aaaabbbbccccdddd" })).status === 401);
t("outro site: 403", (await pedir("/api/tv/quadro", { Authorization: "Bearer " + COD["sushi-1"], "Sec-Fetch-Site": "cross-site" })).status === 403);
t("parâmetro na leitura: 400", (await pedir("/api/tv/quadro?tela=cozinha-1", { Authorization: "Bearer " + COD["sushi-1"] })).status === 400);
{ const r = await rota(new Request("https://tv.test/api/tv/quadro", { headers: { Authorization: "Bearer " + COD["sushi-1"] } }), { ...env, TV_TOKENS_SHA256: "" }); t("sem configuração: 503", r.status === 503); }
{ const dup = JSON.stringify({ "sushi-1": sha("A"), "sushi-2": sha("A") }); const r = await rota(new Request("https://tv.test/api/tv/quadro", { headers: { Authorization: "Bearer " + COD["sushi-1"] } }), { ...env, TV_TOKENS_SHA256: dup });
  t("dois códigos iguais na configuração: 503", r.status === 503); }
for (const [tela, cod] of Object.entries(COD)) {
  const r = await pedir("/api/tv/quadro", { Authorization: "Bearer " + cod }), b = await corpo(r), txt = JSON.stringify(b);
  t("código de " + tela + ": a praça vem do código (" + TELAS[tela].mode + "), sem nada de cliente", r.status === 200 && b.tela === tela && b.mode === TELAS[tela].mode && b.server_now === agora && !txt.includes(SENTINELA) &&
    !("order_context" in b.v) && !("delivery" in b.v) && !("commercial_consultation" in b.v) && !("dispatch_overview" in b.v) && !("gestor_status" in b.v));
}
{ const b = await corpo(await pedir("/api/tv/quadro", { Authorization: "Bearer " + COD.motoboys })); t("motoboys: sem produção nem salão", b.v.production_tv === null && b.v.salao === null && b.v.motoboys_tv !== null); }
{ const b = await corpo(await pedir("/api/tv/quadro", { Authorization: "Bearer " + COD["sushi-1"] })); t("sushi 1: sem salão", b.v.salao === null); }
{ const b = await corpo(await pedir("/api/tv/quadro", { Authorization: "Bearer " + COD["cozinha-1"] })); const s = b.v.salao;
  t("cozinha: salão só com mesa/produto/quantidade/praça/lançamento", s && Object.keys(s.mesas[0]).join() === "mesa" && Object.keys(s.linhas[0]).sort().join() === "comanda_ref,lancado,mesa,praca,produto,quantidade,sku" && !JSON.stringify(s).includes(SENTINELA)); }
// cliente da TV
{ const mem = new Map(), arm = { setItem: (k, v) => mem.set(k, v), getItem: k => mem.get(k) ?? null }; let limpo = null; const hist = { replaceState: (a, b, u) => { limpo = u; } };
  const c = codigoDaTela({ hash: "#t=aaaa-bbbb-cccc-dddd", pathname: "/tv" }, arm, hist);
  t("instalação pelo link: código normalizado, guardado e apagado do endereço", c === "AAAABBBBCCCCDDDD" && mem.get(CHAVE_TOKEN) === c && limpo === "/tv");
  t("depois: lê do aparelho", codigoDaTela({ hash: "", pathname: "/tv" }, arm, hist) === c);
  t("sem código: não instala", codigoDaTela({ hash: "#t=curto", pathname: "/tv" }, { setItem() {}, getItem: () => null }, hist) === null); }
t("reconexão: 5 s, 10 s, 20 s, 40 s, 60 s, 60 s", [1, 2, 3, 4, 5, 9].map(espera).join() === "5000,10000,20000,40000,60000,60000" && normalizarCodigo("ab-c1") === "ABC");
// leitura real (fora do Git): a TV com a projeção desenha exatamente o que a operação desenha
if (real && fs.existsSync(real)) {
  const v = JSON.parse(fs.readFileSync(real, "utf8")), lente = v.observed_at + 3000;
  const raw = { captured_at: v.observed_at, production_tv: v.production_tv, motoboys_tv: v.motoboys_tv, order_context: v.order_context, delivery: v.delivery };
  for (const tela of Object.keys(TELAS)) {
    const q = quadro(raw, tela, { salaoV120: () => v.salao, referenceForToday: () => v.setorial, now: v.setorial_reference_at ?? lente });
    const ref = mode => mode === "motoboys" ? null : extractHistoricalReference(v, lente);
    const desenho = (vm, mode) => comLente(lente, () => { const el = { innerHTML: "" }; createRefinedTV().draw(el, mode, vm, extractHistoricalReference(vm, lente), lente); return el.innerHTML; });
    const a = desenho(v, q.mode), b = desenho(q.v, q.mode);
    t("real · " + tela + ": TV com a projeção = TV com a leitura completa (" + a.length + " caracteres)", a === b && a.length > 200 && !/Sem leitura atual/.test(b));
    const sai = JSON.stringify(q);
    t("real · " + tela + ": nenhum campo de cliente na resposta", !["order_context", "delivery", "commercial_consultation", "garcons", "pessoas", "atores", "gerencial"].some(k => sai.includes('"' + k + '"')));
  }
} else { pulados++; console.log("PULADO leitura real ausente: a igualdade com a TV da operação NÃO foi verificada"); }
console.log(ok + "/" + n + (pulados ? " (" + pulados + " bloco PULADO)" : "")); process.exit(ok === n ? 0 : 1);
