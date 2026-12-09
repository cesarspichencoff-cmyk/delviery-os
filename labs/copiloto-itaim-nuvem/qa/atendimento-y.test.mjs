// Q-046 (09/12-y): o bloco `atendimento` do pacote assinado do leitor. Executa contrato, receptor (D1 em memória,
// assinatura Ed25519 de verdade, pacote real do leitor), modelo de visão e corte por módulo. Sem rede, sem segredo.
// Uso: node qa/atendimento-y.test.mjs [pasta-servidor] [pasta-pacotes-reais]
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { DatabaseSync } from "node:sqlite";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), srv = path.resolve(process.argv[2] || path.join(raiz, "servidor")), reais = process.argv[3];
const S = f => import(pathToFileURL(path.join(srv, f)).href);
const Y = await S("contrato-atendimento-0912-y.mjs"), R77 = await S("contrato-gestor-dispatch-overview-r77.candidate.mjs");
const { detailReceiver, schemaDetail } = await S("receiver-lente-20261205.mjs"), { cortarOperacao, DELIVERY } = await S("acessos-w.mjs");
let ok = 0, n = 0; const t = (nome, c) => { n++; if (c) { ok++; console.log("PASS " + nome); } else console.log("FAIL " + nome); };
const T0 = Date.parse("2026-12-10T20:00:00-03:00");
const bloco = (o = {}) => ({ lido_em: T0 - 30000, parcial: true, aguardando: 3, nao_lidas: 1, mais_antiga_min: 12, antigas: 9,
  comandas: [{ codigo: "4821", espera_min: 12, nao_lida: true, em_andamento: true }, { codigo: "0377", espera_min: 4, nao_lida: false, em_andamento: false }], ...o });

// ---------- 1. contrato: o bloco é fechado, sem dado pessoal, coerente consigo e com o relógio ----------
t("contrato: bloco completo aceito", Y.validAtendimento(bloco(), T0, T0));
t("contrato: sem conversas, sem espera e sem comandas aceito", Y.validAtendimento(bloco({ aguardando: 0, nao_lidas: 0, mais_antiga_min: null, comandas: [] }), T0, T0));
t("contrato: espera desconhecida (hora não veio) aceita como null", Y.validAtendimento(bloco({ mais_antiga_min: null, comandas: [{ codigo: "4821", espera_min: null, nao_lida: true, em_andamento: true }] }), T0, T0));
const ruins = {
  "chave a mais (nome do cliente)": bloco({ nome: "x" }),
  "telefone dentro da comanda": bloco({ comandas: [{ codigo: "4821", espera_min: 1, nao_lida: true, em_andamento: true, telefone: "1" }] }),
  "trecho da conversa": bloco({ comandas: [{ codigo: "4821", espera_min: 1, nao_lida: true, em_andamento: true, trecho: "oi" }] }),
  "chave faltando": (() => { const b = bloco(); delete b.antigas; return b; })(),
  "código que não é de 4 dígitos": bloco({ comandas: [{ codigo: "48210", espera_min: 1, nao_lida: true, em_andamento: true }] }),
  "código repetido": bloco({ comandas: [{ codigo: "4821", espera_min: 1, nao_lida: true, em_andamento: true }, { codigo: "4821", espera_min: 1, nao_lida: false, em_andamento: true }] }),
  "não lidas acima das aguardando": bloco({ nao_lidas: 4 }),
  "espera sem ninguém aguardando": bloco({ aguardando: 0, nao_lidas: 0, comandas: [] }),
  "comanda esperando mais que a mais antiga": bloco({ comandas: [{ codigo: "4821", espera_min: 13, nao_lida: true, em_andamento: true }] }),
  "mais comandas que conversas aguardando": bloco({ aguardando: 1, nao_lidas: 1 }),
  "mais comandas não lidas que não lidas": bloco({ nao_lidas: 0 }),
  "espera negativa": bloco({ mais_antiga_min: -1 }),
  "espera acima de um dia": bloco({ mais_antiga_min: 1441 }),
  "contagem fracionária": bloco({ antigas: 1.5 }),
  "parcial não booleano": bloco({ parcial: "sim" }),
  "em_andamento não booleano": bloco({ comandas: [{ codigo: "4821", espera_min: 1, nao_lida: true, em_andamento: 1 }] }),
  "leitura do chat depois da captura": bloco({ lido_em: T0 + 1 }),
  "leitura do chat 121 s antes da captura": bloco({ lido_em: T0 - 121000 }),
  "comandas não é lista": bloco({ comandas: {} }),
};
for (const [k, b] of Object.entries(ruins)) t("contrato recusa: " + k, !Y.validAtendimento(b, T0, T0));
t("contrato recusa: objeto com protótipo estranho", !Y.validAtendimento(Object.assign(Object.create({ x: 1 }), bloco()), T0, T0));
t("contrato: na leitura, velho de mais de 180 s some", Y.validAtendimento(bloco(), T0, T0 + 150000) && !Y.validAtendimento(bloco(), T0, T0 + 150001));
t("contrato: chave fechada declarada", Y.ATENDIMENTO_CHAVES === "aguardando,antigas,comandas,lido_em,mais_antiga_min,nao_lidas,parcial");

// ---------- 2. caminho real: pacote real assinado → receptor → leitura ----------
function d1() { const db = new DatabaseSync(":memory:"); return { raw: db, prepare(sql) { let a = []; const st = db.prepare(sql); return { bind(...x) { a = x; return this; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; }, async run() { const r = st.run(...a); return { meta: { changes: Number(r.changes) } }; } }; } }; }
if (reais && fs.existsSync(path.join(reais, "antes-1.json"))) {
  const { canonical, bytes } = Y, { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const base = JSON.parse(fs.readFileSync(path.join(reais, "antes-1.json"), "utf8")), C = base.captured_at;
  const pacote = async obs => { const e = { issued_at: obs.captured_at, observation: obs, schema: "deliveryos-signed-detail@1", sequence: obs.captured_at, source: "itaim-reader-detail" };
    return canonical({ envelope: e, signature: Buffer.from(new Uint8Array(await crypto.subtle.sign("Ed25519", privateKey, bytes(e)))).toString("hex") }); };
  const ingerir = async (obs, rel = C + 2000) => { const db = d1(); db.raw.exec(schemaDetail); const rc = detailReceiver({ db, key: publicKey, clock: () => rel });
    const r = await rc.ingest(new Request("https://x.test/api/reader-detail/ingest", { method: "POST", headers: { "Content-Type": "application/json" }, body: await pacote(obs) }));
    return { status: r.status, ler: async agora => { const q = await detailReceiver({ db, key: publicKey, clock: () => agora }).read(true); return { status: q.status, corpo: await q.json() }; } }; };
  const a = bloco({ lido_em: C - 40000, comandas: [{ codigo: "4821", espera_min: 12, nao_lida: true, em_andamento: true }] });
  const com = await ingerir({ ...base, atendimento: a }), sem = await ingerir(base);
  t("real: pacote real com atendimento aceito (" + com.status + ")", com.status === 200);
  t("real: pacote real sem atendimento continua aceito (" + sem.status + ")", sem.status === 200);
  const lc = await com.ler(C + 3000), ls = await sem.ler(C + 3000);
  t("real: a leitura devolve o bloco exatamente como foi assinado", lc.status === 200 && canonical(lc.corpo.atendimento) === canonical(a));
  const { atendimento, ...resto } = lc.corpo;
  t("real: o resto da leitura é idêntico ao do pacote sem o bloco", JSON.stringify(resto) === JSON.stringify(ls.corpo) && !("atendimento" in ls.corpo));
  t("real: sem o bloco, a leitura é byte a byte a do contrato anterior (r77)", JSON.stringify(R77.readDetail(base, C + 3000)) === JSON.stringify(Y.readDetail(base, C + 3000)));
  const velho = await com.ler(C + 300000);
  t("real: leitura velha (5 min) não carrega o bloco", !velho.corpo?.atendimento);
  // O pacote ainda é lido até 180 s depois da captura; o chat lido 119 s antes dela vence antes disso.
  const noLimite = await ingerir({ ...base, atendimento: { ...a, lido_em: C - 119000 } }), aos100 = await noLimite.ler(C + 100000), aos50 = await noLimite.ler(C + 50000);
  t("real: pacote ainda lido aos 100 s, mas o chat lido há 219 s sai da leitura", aos100.status === 200 && Number.isSafeInteger(aos100.corpo.captured_at) && !("atendimento" in aos100.corpo));
  t("real: o mesmo chat aos 50 s (lente na captura) ainda entra", aos50.status === 200 && aos50.corpo.atendimento?.lido_em === C - 119000);
  t("real: bloco com chave pessoal derruba o pacote (403) — a ponte só manda o que passa no contrato", (await ingerir({ ...base, atendimento: { ...a, nome: "x" } })).status === 403);
  t("real: chave desconhecida no pacote continua recusada (conjunto fechado preservado)", (await ingerir({ ...base, sac_extra: 1 })).status === 403);
  const limite = { ...a, lido_em: C - 119000 }, atrasos = Array.from({ length: 13 }, (_, i) => i * 5000).filter(d => Y.validateDetail(base, C + d));
  t("real: atraso de rede não derruba o pacote: onde o pacote sem bloco passa, o com bloco no limite também (" + atrasos.length + " atrasos)", atrasos.length >= 2 && atrasos.every(d => Y.validateDetail({ ...base, atendimento: limite }, C + d)) && (await ingerir({ ...base, atendimento: limite }, C + atrasos.at(-1))).status === 200);
} else console.log("PULADO real: sem os pacotes reais (passe a pasta com antes-1.json)");

// ---------- 3. modelo de visão e permissões ----------
const vmSrc = fs.readFileSync(path.join(srv, "worker-session-r101-cadeia.mjs"), "utf8");
t("visão: o modelo de visão repassa o bloco lido (ou null)", vmSrc.split("atendimento:v?.atendimento??null,").length === 2);
const vm = { schema: "deliveryos-real-viewmodels@1", unit: "ITAIM", observed_at: T0, delivery: { orders: [] }, salao: { x: 1 }, dispatch_overview: { trips: [] }, atendimento: bloco() };
t("acesso: atendimento classificado no Delivery OS", DELIVERY.includes("atendimento"));
t("acesso: conta com Delivery OS recebe o bloco", JSON.stringify(cortarOperacao(vm, new Set(["delivery-os"])).atendimento) === JSON.stringify(vm.atendimento));
t("acesso: conta só de Salão não recebe", !("atendimento" in cortarOperacao(vm, new Set(["salao"]))));
t("acesso: conta só de Entregas não recebe", !("atendimento" in cortarOperacao(vm, new Set(["entregas"]))));
t("acesso: conta sem módulo não recebe", !("atendimento" in cortarOperacao(vm, new Set())));
for (const f of ["tv-quadro-k.mjs", "station-operational-r6-20261205.mjs"]) t("TV e estação coletiva: " + f + " não conhece o bloco (lista própria)", !fs.readFileSync(path.join(srv, f), "utf8").includes("atendimento"));
console.log(ok + "/" + n); process.exit(ok === n ? 0 : 1);
