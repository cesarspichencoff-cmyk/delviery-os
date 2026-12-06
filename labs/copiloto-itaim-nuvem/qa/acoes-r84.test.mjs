// Gesto da ficha → canal R84 → caixa (06/12, missão final). node qa/acoes-r84.test.mjs [assets]
// Broker REAL (servidor/actions-app-r84.candidate.mjs) sobre um armazenamento em memória com a mesma regra do D1 (uma ação
// ativa por vez; UNCERTAIN conta como ativa), caixa simulado no lugar da ponte assinada, e o binding/cliente/transporte do
// caixa (r84-0612/caixa) com a contagem de sacolas de 2 a 9.
import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { createRequire } from "node:module";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(import.meta.url);
import fs from "node:fs"; import os from "node:os";
const ativos = path.resolve(process.argv[2] || path.join(raiz, "assets")), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "acoes-r84-"));
fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const imp = f => import(pathToFileURL(f.startsWith("assets/") ? path.join(tmp, f) : path.join(raiz, f)).href);
const { createBroker, requestValid } = await imp("servidor/actions-app-r84.candidate.mjs");
const { criarAdaptadorR84, CONFIG_AVISO_R84 } = await imp("assets/acoes-r84-navegador.js");
const { novoLivro, darVisto, conferirVolumes, enviarAvisos, consultarIncerto } = await imp("assets/surfaces/acoes-itaim.js");
const B = require(path.join(raiz, "r84-0612/caixa/actions-app-r84-binding.cjs"));
const { createClient } = require(path.join(raiz, "r84-0612/caixa/actions-app-r84-client.candidate.cjs"));
const { validRequest } = require(path.join(raiz, "r84-0612/caixa/actions-app-r84-local.candidate.cjs"));
let ok = 0, n = 0; const t = (nome, c) => { n++; if (c) { ok++; console.log("PASS " + nome); } else console.log("FAIL " + nome); };

function memoria() {
  const m = new Map(), ativo = r => ["PREPARING", "PREPARED", "AUTHORIZED", "CLAIMED"].includes(r.state) || r.state === "FINAL" && r.result === "UNCERTAIN";
  return { get: async id => m.has(id) ? structuredClone(m.get(id)) : null,
    async prepare(r) { const p = m.get(r.id); if (p) return p.code === r.code && p.type === r.type && p.n === r.n ? p : { state: "INVALID" };
      for (const x of m.values()) if (["PREPARING", "PREPARED", "AUTHORIZED"].includes(x.state) && x.expires <= r.created) x.state = "EXPIRED";
      if ([...m.values()].some(ativo)) return { state: "BUSY_OR_STORE_UNAVAILABLE" }; m.set(r.id, structuredClone(r)); return r; },
    async transition(id, from, f, now, allowExpired = false) { const p = m.get(id); if (!p || p.state !== from || (!allowExpired && p.expires <= now)) return { state: "BLOCKED" };
      const z = f(structuredClone(p)); m.set(id, z); return z; }, m };
}
// Caixa simulado: a cada "volta", prepara o que está PREPARING e executa o que está AUTHORIZED.
function cenario({ provar = () => true, resultado = () => "CONFIRMED", caixaParado = false, redeCaiDepoisDeConfirmar = false } = {}) {
  let agora = 1_800_000_000_000; const clock = () => agora, store = memoria(), broker = createBroker({ clock, store });
  const chamadas = [], fila = [];
  const volta = async () => { if (caixaParado) return; for (const r of store.m.values()) {
    if (r.state === "PREPARING") { if (provar(r)) await broker.prepared(r.id, { identity: "a".repeat(64), revision: "b".repeat(64), sourceAt: agora - 1000 }); else await broker.preparationFailed(r.id); }
    else if (r.state === "AUTHORIZED") { const c = await broker.claim(r.id); fila.push(c); await broker.finish(r.id, resultado(c)); } } };
  let cap = { status: 200, corpo: { enabled: true, unit: "ITAIM", types: ["PRONTO", "AVISO"], mode: "EXPLICIT_CONFIRMATION" } };
  const request = async (url, o) => { const rota = url.replace("/api/actions/", ""), corpo = o.body ? JSON.parse(o.body) : null; chamadas.push([rota, corpo]);
    const j = (s, b) => ({ ok: s < 400, status: s, json: async () => b });
    if (rota === "capability") return j(cap.status, cap.corpo);
    if (rota === "prepare") return j(200, await broker.prepare(corpo));
    if (rota === "confirm") { const r = await broker.confirm(corpo.id, corpo.confirmation); if (redeCaiDepoisDeConfirmar) { redeCai = true; } return j(200, r); }
    if (rota === "status") { if (redeCai) throw new Error("rede"); return j(200, await broker.status(corpo.id)); } };
  let redeCai = false;
  const esperar = async () => { agora += 2000; await volta(); };
  const ad = criarAdaptadorR84({ request, clock, esperar, aleatorio: (() => { let i = 0; return () => (++i).toString(16).padStart(32, "0"); })() });
  return { ad, chamadas, fila, store, setCap: c => { cap = c; }, clock };
}
const chave = "c".repeat(64), rev = "d".repeat(64);
const leitura = (etapa = "em preparo", modalidade = "entrega iFood") => ({ disponivel: true, leitura_velha: false, pedidos: [{ chave_gestor: chave, codigo: "4321", etapa, modalidade, revisao_gestor: rev, ativo: true, teknisa: { sequencia: "123" } }] });
const pedidoAtual = (o, k) => (o.pedidos ?? []).find(p => p.chave_gestor === k && p.ativo) ?? null;

// 1. Capacidade
{ const c = cenario(); t("antes da primeira consulta: não autorizado (verificando)", c.ad.capacidade().autorizado === false);
  await c.ad.atualizarCapacidade(); const k = c.ad.capacidade();
  t("canal conectado: autorizado para entrega iFood e retirada, nunca entrega própria", k.autorizado && k.loja === "ITAIM" && k.acoes["entrega iFood"] && k.acoes.retirada && !k.acoes["entrega propria"]);
  c.setCap({ status: 401, corpo: { state: "AUTH_REQUIRED" } }); await c.ad.atualizarCapacidade();
  t("sem a sessão do dono: não autorizado, com motivo", c.ad.capacidade().autorizado === false && /sessão/.test(c.ad.capacidade().motivo));
  c.setCap({ status: 200, corpo: { enabled: false, unit: "ITAIM" } }); await c.ad.atualizarCapacidade();
  t("caixa desconectado: não autorizado", c.ad.capacidade().autorizado === false); }
// 2. Visto → Pronto
{ const c = cenario(); await c.ad.atualizarCapacidade(); const livro = novoLivro();
  const e = await darVisto(livro, leitura(), chave, { pedidoAtual, adaptador: c.ad, agora: c.clock() });
  t("visto: PRONTO preparado, confirmado com a frase do pedido inteiro, executado pelo caixa", e.estado === "aceito" && c.fila.length === 1 && c.fila[0].type === "PRONTO" && c.fila[0].code === "4321" && c.fila[0].n === null &&
    c.chamadas.some(([r, b]) => r === "confirm" && b.confirmation === "PEDIDO_INTEGRALMENTE_CONFERIDO"));
  const de2 = await darVisto(livro, leitura(), chave, { pedidoAtual, adaptador: c.ad, agora: c.clock() });
  t("segundo toque no mesmo visto: nada novo no caixa", de2.repetido === true && c.fila.length === 1);
  const fora = await darVisto(novoLivro(), leitura("pronto"), chave, { pedidoAtual, adaptador: c.ad });
  t("pedido já pronto: visto não se aplica, nada enviado", fora.estado === "nao_aplicavel" && c.fila.length === 1);
  const propria = await darVisto(novoLivro(), leitura("em preparo", "entrega propria"), chave, { pedidoAtual, adaptador: c.ad });
  t("entrega própria: bloqueado com operação assistida", propria.estado === "bloqueado" && /Gestor/.test(propria.assistido)); }
{ const c = cenario({ resultado: () => "BLOCKED" }); await c.ad.atualizarCapacidade();
  const e = await darVisto(novoLivro(), leitura(), chave, { pedidoAtual, adaptador: c.ad });
  t("núcleo recusou (BLOCKED): recusado, com motivo de nada feito", e.estado === "recusado" && /nada foi feito/.test(e.detalhe)); }
{ const c = cenario({ resultado: () => "UNCERTAIN" }); await c.ad.atualizarCapacidade(); const livro = novoLivro();
  const e = await darVisto(livro, leitura(), chave, { pedidoAtual, adaptador: c.ad });
  t("resultado incerto: incerto, sem repetir", e.estado === "incerto" && c.fila.length === 1);
  const c2 = cenario({ resultado: () => "UNCERTAIN" }); // canal congelado depois de um incerto: a próxima espera e desiste, sem autorizar nada
  await c2.ad.atualizarCapacidade(); await darVisto(novoLivro(), leitura(), chave, { pedidoAtual, adaptador: c2.ad });
  const chave2 = "e".repeat(64), o2 = { ...leitura(), pedidos: [{ ...leitura().pedidos[0], chave_gestor: chave2, codigo: "9876" }] };
  const e2 = await darVisto(novoLivro(), o2, chave2, { pedidoAtual, adaptador: c2.ad });
  t("depois de um incerto o canal não age em outro pedido até a revisão humana", e2.estado === "recusado" && c2.fila.length === 1); }
{ const c = cenario({ provar: () => false }); await c.ad.atualizarCapacidade();
  const e = await darVisto(novoLivro(), leitura(), chave, { pedidoAtual, adaptador: c.ad });
  t("caixa não prova o pedido: recusado e nenhuma confirmação enviada", e.estado === "recusado" && !c.chamadas.some(([r]) => r === "confirm")); }
{ const c = cenario({ caixaParado: true }); await c.ad.atualizarCapacidade();
  const e = await darVisto(novoLivro(), leitura(), chave, { pedidoAtual, adaptador: c.ad });
  t("caixa parado: expira sem autorizar nada", e.estado === "recusado" && !c.chamadas.some(([r]) => r === "confirm") && c.fila.length === 0); }
{ const c = cenario({ redeCaiDepoisDeConfirmar: true }); await c.ad.atualizarCapacidade();
  const e = await darVisto(novoLivro(), leitura(), chave, { pedidoAtual, adaptador: c.ad });
  t("rede cai depois da confirmação: incerto (pode ter agido), nunca recusado", e.estado === "incerto"); }
{ const c = cenario({ resultado: () => "UNCERTAIN" }); await c.ad.atualizarCapacidade(); const livro = novoLivro();
  const e = await darVisto(livro, leitura(), chave, { pedidoAtual, adaptador: c.ad });
  const ad2 = criarAdaptadorR84({ request: async () => ({ ok: false, status: 500 }), leitura: async () => leitura("pronto") });
  const r = await consultarIncerto(livro, e.chave_idem, { adaptador: ad2 });
  t("consulta do incerto pela leitura do Gestor: pronto confirma", r.estado === "confirmado"); }
// 3. Sacolas
{ const c = cenario({ resultado: c => c.type === "AVISO" ? "SENT" : "CONFIRMED" }); await c.ad.atualizarCapacidade(); const livro = novoLivro();
  conferirVolumes(livro, leitura(), chave, 3, { pedidoAtual });
  const e = await enviarAvisos(livro, chave, { adaptador: c.ad, config: CONFIG_AVISO_R84 });
  t("conferi 3 sacolas: AVISO n=3 com a frase de 3, enviado", e.estado === "enviado" && c.fila.length === 1 && c.fila[0].type === "AVISO" && c.fila[0].n === 3 &&
    c.chamadas.some(([r, b]) => r === "confirm" && b.confirmation === "MONTAGEM_3_SACOLAS_CONFIRMADA"));
  conferirVolumes(livro, leitura(), chave, 1, { pedidoAtual });
  const e2 = await enviarAvisos(livro, chave, { adaptador: c.ad, config: CONFIG_AVISO_R84 });
  t("correção depois de enviado: não vai ao caixa (sem texto aprovado)", e2.estado === "falhou" && c.fila.length === 1); }
{ const c = cenario(); await c.ad.atualizarCapacidade(); const livro = novoLivro();
  conferirVolumes(livro, leitura(), chave, 1, { pedidoAtual });
  await enviarAvisos(livro, chave, { adaptador: c.ad, config: CONFIG_AVISO_R84 });
  t("uma sacola: nenhum aviso", c.fila.length === 0 && !c.chamadas.some(([r]) => r === "prepare")); }
{ const livro = novoLivro(); conferirVolumes(livro, leitura(), chave, 2, { pedidoAtual });
  const e = await enviarAvisos(livro, chave, { adaptador: null, config: null });
  t("sem canal: aviso fica em prévia (Copiar texto), como antes", e.estado === "previa"); }
// 4. Contrato do canal com 2..9
t("nuvem: AVISO aceita 2..9 e recusa 1, 10 e nulo; PRONTO só com n nulo",
  [2, 3, 9].every(k => requestValid({ id: "f".repeat(32), code: "1234", type: "AVISO", n: k })) && [1, 10, null, 2.5].every(k => !requestValid({ id: "f".repeat(32), code: "1234", type: "AVISO", n: k })) &&
  requestValid({ id: "f".repeat(32), code: "1234", type: "PRONTO", n: null }) && !requestValid({ id: "f".repeat(32), code: "1234", type: "PRONTO", n: 2 }));
const agora = Date.now(), claim = (type, nn) => ({ id: "f".repeat(32), unit: "ITAIM", code: "1234", type, n: nn, confirmedAt: agora - 1000, expires: agora + 20000, proof: { identity: "a".repeat(64), revision: "b".repeat(64), sourceAt: agora - 2000 } });
t("caixa: claim AVISO 3 válido, 10 inválido; frase de 2 igual à antiga", B.validClaim(claim("AVISO", 3)) && !B.validClaim(claim("AVISO", 10)) && B.confirmation(claim("AVISO", 2)) === "MONTAGEM_2_SACOLAS_CONFIRMADA" && B.confirmation(claim("AVISO", 4)) === "MONTAGEM_4_SACOLAS_CONFIRMADA");
t("caixa: núcleo que recusou na revalidação é BLOCKED; pronto_no_gestor é CONFIRMED; sem resposta é UNCERTAIN",
  B.result({ actionAttempted: true, state: "RESULT_RECEIVED", result: { estado: "bloqueado", motivo: "pedido_mudou" } }) === "BLOCKED" &&
  B.result({ actionAttempted: true, state: "RESULT_RECEIVED", result: { estado: "no_gestor", resultado: "pronto_no_gestor" } }) === "CONFIRMED" &&
  B.result({ actionAttempted: true, state: "UNCERTAIN_NO_RETRY" }) === "UNCERTAIN" && B.result({ actionAttempted: false }) === "BLOCKED");
t("caixa: transporte local aceita 2..9", validRequest({ code: "1234", type: "AVISO", n: 5 }) && !validRequest({ code: "1234", type: "AVISO", n: 1 }) && validRequest({ code: "1234", type: "PRONTO", n: null }));
{ const preparados = []; const fake = s => ({ id: "f".repeat(32), state: "PREPARE", code: "1234", type: "AVISO", n: s, expires: Date.now() + 60000, nonce: null });
  let resp; const cli = createClient({ post: async p => ({ ...resp, nonce: p.envelope.nonce }), sign: () => "00", prepare: async r => { preparados.push(r.n); return null; }, execute: async () => "BLOCKED", ledger: { pending: () => [], get: () => null, begin: () => true, finish() {}, ack() {} } });
  resp = fake(3); await cli.tick(); resp = fake(10); const x = await cli.tick();
  t("caixa: cliente prepara AVISO de 3 e recusa 10", preparados.join() === "3" && x.state === "INVALID_PREPARE"); }
console.log(ok + "/" + n); process.exit(ok === n ? 0 : 1);
