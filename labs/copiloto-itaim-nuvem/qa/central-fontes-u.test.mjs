// Revisão 08/12-u. node qa/central-fontes-u.test.mjs [assets] [corpo-real]
// Q-042: o contrato dispatch_overview aceita o formato de antes e o novo (hora prevista de volta + base por viagem e
// motoboys da casa cadastrados), nunca coordenada; a ponte do caixa lê a Central no máximo 1×/min, só com viagem aberta,
// e para quando o GPS de viagem liga (auditoria de pessoas); o Assistente diz volta como estimativa, cadastrados como fato
// e o limite do turno, e sem os campos novos mantém o limite de antes.
// Q-043: só a página /operacao-real, e só com a CSP exata de antes, ganha font-src 'self' data:.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { createRequire } from "node:module";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 600) : "")); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "u-central-"));
for (const f of ["dispatch-overview-itaim.mjs", "fontes-organismo-u.mjs"]) fs.copyFileSync(path.join(raiz, "servidor", f), path.join(tmp, f));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
const D = await import(pathToFileURL(path.join(tmp, "dispatch-overview-itaim.mjs")).href);
const now = Date.parse("2026-12-08T22:00:00Z"), cap = now - 5000;
const velha = { observed_at: cap, trips: [{ delivered: 1, rider: "Filho", state: "em_rota", stops: 2 }] };
const nova = { observed_at: cap, riders_registered: 4, trips: [{ delivered: 1, rider: "Filho", state: "em_rota", stops: 2, return_at: cap + 25 * 60_000, return_basis: "plano" },
  { delivered: 0, rider: "Zé", state: "retornando", stops: 1, return_at: null, return_basis: "plano_vencido" }, { delivered: 0, rider: "Ana", state: "preparando_saida", stops: 1, return_at: null, return_basis: null }] };
const V = v => D.validDispatchOverview(v, cap, now);
t("contrato: formato de antes continua válido", V(velha));
t("contrato: formato novo válido (plano, plano vencido, sem base)", V(nova));
t("contrato: base gps com hora válida", V({ ...nova, trips: [{ ...nova.trips[0], return_basis: "gps" }] }));
t("contrato: misturar viagem antiga no formato novo é recusado", !V({ ...nova, trips: [velha.trips[0]] }));
t("contrato: campo novo de viagem sem o cadastrados é recusado", !V({ observed_at: cap, trips: [nova.trips[0]] }));
t("contrato: coordenada em viagem é recusada (formato novo)", !V({ ...nova, trips: [{ ...nova.trips[0], lat: -23.58 }] }));
t("contrato: coordenada em viagem é recusada (formato antigo)", !V({ ...velha, trips: [{ ...velha.trips[0], lng: -46.67 }] }));
t("contrato: campo extra no topo é recusado", !V({ ...nova, position: [-23.5, -46.6] }));
t("contrato: plano vencido com hora é recusado", !V({ ...nova, trips: [{ ...nova.trips[1], return_at: cap }] }));
t("contrato: base desconhecida é recusada", !V({ ...nova, trips: [{ ...nova.trips[0], return_basis: "chute" }] }));
t("contrato: hora fora de ±6 h é recusada", !V({ ...nova, trips: [{ ...nova.trips[0], return_at: cap + 7 * 3600_000 }] }));
t("contrato: hora não inteira é recusada", !V({ ...nova, trips: [{ ...nova.trips[0], return_at: cap + 0.5 }] }));
t("contrato: base com hora nula é recusada", !V({ ...nova, trips: [{ ...nova.trips[0], return_at: null }] }));
t("contrato: cadastrados acima de 60 ou negativo é recusado", !V({ ...nova, riders_registered: 61 }) && !V({ ...nova, riders_registered: -1 }) && !V({ ...nova, riders_registered: 2.5 }));
t("contrato: leitura com mais de 2 min continua recusada", !D.validDispatchOverview(nova, cap, cap + 120001));

// Produtor (caixa): snapshot da 5195 + resposta da Central.
const snap = { unit_id: "ITAIM", rider_self_dispatch: true, internal_riders: [{ rider_id: "r1", label: "Filho" }, { rider_id: "r2", label: "Zé" }, { rider_id: "r3", label: "Ana" }, { rider_id: "r1", label: "Filho" }],
  trips: [{ trip_id: "t1", state: "em_rota", courier_actor_id: "r1", deliveries: [{ active: true, state: "entregue_confirmado" }, { active: true, state: "em_rota" }] },
    { trip_id: "t2", state: "retornando", courier_actor_id: "r2", deliveries: [{ active: true, state: "entregue_confirmado" }] },
    { trip_id: "t3", state: "encerrada", courier_actor_id: "r3", deliveries: [] }] };
const P = { lat: -23.5826, lng: -46.6784 };
const central = { ok: true, now: new Date(cap - 20_000).toISOString(), gps_active: false, store: [-23.5826319, -46.6784965], trips: [
  { trip_id: "t1", state: "em_rota", rider: { id: "r1", label: "Filho" }, position: { at: [P.lat, P.lng] }, trail: [[[P.lat, P.lng]]], next: [{ order_ref: "x", label: "Rua Tal, 10", point: [P.lat, P.lng] }],
    predicted_path: [[P.lat, P.lng]], return_at: new Date(cap + 30 * 60_000).toISOString(), return_basis: "gps", remaining_m: 3200 },
  { trip_id: "t2", state: "retornando", return_at: null, return_basis: "plano_vencido" }] };
const o1 = D.dispatchOverview(snap, cap, central);
t("produtor: com a Central, sai o formato novo e válido", V(o1) && o1.riders_registered === 3 && o1.trips.length === 2, o1);
t("produtor: volta e base vêm da Central por viagem", o1.trips[0].return_at === cap + 30 * 60_000 && o1.trips[0].return_basis === "gps" && o1.trips[1].return_at === null && o1.trips[1].return_basis === "plano_vencido", o1);
t("produtor: nenhuma coordenada, trilha, endereço ou distância sai do caixa", !/-23\.5|-46\.6|Rua Tal|path|trail|position|remaining|store/.test(JSON.stringify(o1)), o1);
t("produtor: sem a Central, sai o formato de antes, igual ao de hoje", JSON.stringify(D.dispatchOverview(snap, cap, null)) === JSON.stringify({ observed_at: cap, trips: [{ rider: "Filho", state: "em_rota", stops: 2, delivered: 1 }, { rider: "Zé", state: "retornando", stops: 1, delivered: 1 }] }));
t("produtor: Central velha (mais de 2 min) é ignorada", !Object.hasOwn(D.dispatchOverview(snap, cap, { ...central, now: new Date(cap - 121_000).toISOString() }), "riders_registered"));
t("produtor: Central com ok falso ou sem lista é ignorada", !Object.hasOwn(D.dispatchOverview(snap, cap, { ...central, ok: false }), "riders_registered") && !Object.hasOwn(D.dispatchOverview(snap, cap, { ok: true, now: central.now }), "riders_registered"));
const estranha = D.dispatchOverview(snap, cap, { ...central, trips: [{ trip_id: "t1", return_at: new Date(cap + 9 * 3600_000).toISOString(), return_basis: "gps" }, { trip_id: "t2", return_at: "ontem", return_basis: "plano" }] });
t("produtor: hora absurda ou ilegível vira sem previsão, sem derrubar o resumo", V(estranha) && estranha.trips.every(x => x.return_at === null && x.return_basis === null), estranha);
const muitos = { ...snap, internal_riders: Array.from({ length: 61 }, (_, i) => ({ rider_id: "m" + i, label: "M" + i })) };
const om = D.dispatchOverview(muitos, cap, central);
t("produtor: se a parte nova sair do contrato, vai o resumo de antes", om && V(om) && !Object.hasOwn(om, "riders_registered"), om);

// Ponte do caixa: Central 1×/min, só com viagem aberta, e nunca com o GPS de viagem ligado.
const fonte = process.env.U_FONTE_CAIXA || path.join(raiz, "caixa-central-0812", "dispatch-overview-source-itaim.mjs");
t("ponte: o arquivo da ponte do caixa existe", fs.existsSync(fonte), fonte);
if (fs.existsSync(fonte)) {
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "u-fonte-"));
  fs.copyFileSync(path.join(raiz, "servidor", "dispatch-overview-itaim.mjs"), path.join(dir2, "dispatch-overview-itaim.mjs")); fs.copyFileSync(fonte, path.join(dir2, "fonte.mjs")); fs.writeFileSync(path.join(dir2, "package.json"), '{"type":"module"}');
  const req = createRequire(import.meta.url), nfs = req("node:fs"), ler = nfs.readFileSync, chamadas = [], auths = [];
  let snapAtual = snap, centralAtual = central, falha = false, saude = { ok: true, gps_production: false }, saudeFalha = false;
  const cfgBase = { unit_id: "ITAIM", bind: "127.0.0.1", port: 5195, source_mode: "real" };
  let cfgAtual = { ...cfgBase, users: [{ role: "operador_expedicao", token: "x".repeat(8) }] };
  nfs.readFileSync = (p, ...r) => String(p).endsWith("console-operacional.json") ? JSON.stringify(cfgAtual) : ler(p, ...r);
  globalThis.fetch = async (url, opt) => { chamadas.push(new URL(url).pathname); auths.push(new URL(url).pathname + " " + (opt?.headers?.Authorization ?? "-"));
    if (falha && url.endsWith("/api/central/mapa")) throw new Error("rede");
    if (url.endsWith("/api/health") && saudeFalha) throw new Error("rede");
    const b = url.endsWith("/api/snapshot") ? snapAtual : url.endsWith("/api/health") ? saude : centralAtual; return { ok: true, json: async () => JSON.parse(JSON.stringify(b)) }; };
  const F = await import(pathToFileURL(path.join(dir2, "fonte.mjs")).href);
  const c0 = new Date(cap - 1000).toISOString(); centralAtual = { ...central, now: c0 };
  const a = await F.readDispatchOverview(cap);
  t("ponte: com viagem aberta lê a Central e manda o formato novo", Object.hasOwn(a, "riders_registered") && chamadas.join() === "/api/snapshot,/api/health,/api/central/mapa", { a, chamadas });
  chamadas.length = 0; const b = await F.readDispatchOverview(cap + 23_000);
  t("ponte: dentro de 1 min não relê a Central (usa a última)", chamadas.join() === "/api/snapshot" && Object.hasOwn(b, "riders_registered"), chamadas);
  chamadas.length = 0; snapAtual = { ...snap, trips: [snap.trips[2]] }; const c = await F.readDispatchOverview(cap + 70_000);
  t("ponte: sem viagem aberta não lê a Central", chamadas.join() === "/api/snapshot" && !Object.hasOwn(c, "riders_registered"), { c, chamadas });
  chamadas.length = 0; snapAtual = snap; falha = true; const d = await F.readDispatchOverview(cap + 140_000);
  t("ponte: Central fora do ar → resumo de antes, sem erro", chamadas.join() === "/api/snapshot,/api/health,/api/central/mapa" && d && !Object.hasOwn(d, "riders_registered"), { d, chamadas });
  chamadas.length = 0; falha = false; centralAtual = { ...central, now: new Date(cap + 209_000).toISOString(), gps_active: true }; const e = await F.readDispatchOverview(cap + 210_000);
  chamadas.length = 0; centralAtual = { ...central, now: new Date(cap + 289_000).toISOString() }; const f2 = await F.readDispatchOverview(cap + 290_000);
  t("ponte: GPS de viagem ligado → para de ler a Central (auditoria de pessoas) e volta ao formato antigo", !Object.hasOwn(e, "riders_registered") && chamadas.join() === "/api/snapshot" && !Object.hasOwn(f2, "riders_registered"), { chamadas });
  // D131: cada janela é um processo novo. Com o GPS ligado na saúde da 5195 (ou saúde fora do ar), a ponte não chama a
  // Central nenhuma vez, porque a Central registra a leitura de rota na auditoria em nome da conta usada.
  for (const [nome, s2, sf] of [["GPS ligado na saúde", { ok: true, gps_production: true }, false], ["saúde fora do ar", null, true], ["saúde sem o campo", { ok: true }, false]]) {
    const G = await import(pathToFileURL(path.join(dir2, "fonte.mjs")).href + "?" + encodeURIComponent(nome));
    chamadas.length = 0; saude = s2; saudeFalha = sf; centralAtual = { ...central, now: new Date(cap - 1000).toISOString() };
    const g = await G.readDispatchOverview(cap);
    t("ponte (processo novo): " + nome + " → nunca chama a Central e manda o formato de antes", !!g && !Object.hasOwn(g, "riders_registered") && chamadas.join() === "/api/snapshot,/api/health", { chamadas });
  }
  // D132 (Q-044): com a conta própria da ponte na config, a Central é lida com ELA, com o GPS de viagem ligado ou não (a
  // auditoria de rota registra a máquina); o resumo das viagens segue com o operador humano. Sem a conta, ou com código
  // curto, o comportamento da D131.
  const HUM = "h".repeat(43), MAQ = "m".repeat(43), hum = { actor_id: "atendimento", role: "operador_expedicao", token: HUM };
  const maq = { actor_id: "ponte-nuvem", role: "operador_expedicao", token: MAQ }, ligado = { ok: true, gps_production: true }, desligado = { ok: true, gps_production: false };
  const esperado = () => ["/api/snapshot Bearer " + HUM, "/api/central/mapa Bearer " + MAQ].join();
  for (const [nome, users, s2, gpsOn, chamadasEsperadas] of [
    ["GPS ligado, conta da ponte no fim", [hum, maq], ligado, true, esperado()],
    ["GPS desligado, conta da ponte no fim", [hum, maq], desligado, false, esperado()],
    ["GPS ligado, conta da ponte listada antes do atendimento", [maq, hum], ligado, true, esperado()],
    ["GPS ligado, conta da ponte com código curto (ignorada)", [hum, { ...maq, token: "m".repeat(31) }], ligado, true, ["/api/snapshot Bearer " + HUM, "/api/health -"].join()],
    ["GPS ligado, sem a conta da ponte (D131)", [hum], ligado, true, ["/api/snapshot Bearer " + HUM, "/api/health -"].join()],
    ["ponte-nuvem com outro papel (ignorada)", [hum, { ...maq, role: "gerente" }], ligado, true, ["/api/snapshot Bearer " + HUM, "/api/health -"].join()],
  ]) {
    const G = await import(pathToFileURL(path.join(dir2, "fonte.mjs")).href + "?q044-" + encodeURIComponent(nome));
    cfgAtual = { ...cfgBase, users }; saude = s2; saudeFalha = false; chamadas.length = 0; auths.length = 0;
    centralAtual = { ...central, now: new Date(cap - 1000).toISOString(), gps_active: gpsOn };
    const g = await G.readDispatchOverview(cap);
    const comConta = chamadasEsperadas.includes(MAQ);
    t("ponte Q-044: " + nome + (comConta ? " → lê a Central com a conta da máquina e manda o formato novo" : " → comportamento da D131"),
      auths.join() === chamadasEsperadas && !!g && Object.hasOwn(g, "riders_registered") === comConta && (!comConta || V(g) && g.trips[0].return_basis === "gps"), { auths: auths.map(a => a.slice(0, 40)), g });
    if (nome.startsWith("GPS ligado, conta da ponte no fim")) {
      auths.length = 0; const g2 = await G.readDispatchOverview(cap + 23_000);
      t("ponte Q-044: dentro de 1 min não relê a Central, mesmo com o GPS ligado", auths.join() === "/api/snapshot Bearer " + HUM && Object.hasOwn(g2, "riders_registered"), auths);
      auths.length = 0; snapAtual = { ...snap, trips: [snap.trips[2]] }; const g3 = await G.readDispatchOverview(cap + 70_000); snapAtual = snap;
      t("ponte Q-044: sem viagem aberta não lê a Central", auths.join() === "/api/snapshot Bearer " + HUM && !Object.hasOwn(g3, "riders_registered"), auths);
      auths.length = 0; falha = true; const g4 = await G.readDispatchOverview(cap + 140_000); falha = false;
      t("ponte Q-044: Central fora do ar → resumo de antes, sem erro", !!g4 && !Object.hasOwn(g4, "riders_registered") && auths.length === 2, auths);
      t("ponte Q-044: nenhuma coordenada sai, com o GPS ligado", !/-23\.5|-46\.6|Rua Tal|path|trail|position|remaining|store/.test(JSON.stringify(g)), g);
    }
  }
  cfgAtual = { ...cfgBase, users: [{ role: "operador_expedicao", token: "x".repeat(8) }] };
  saude = { ok: true, gps_production: false }; saudeFalha = false;
  nfs.readFileSync = ler;
}

// Assistente: estimativa de volta, fato de cadastrados, limite do turno; sem campos novos, o limite de antes.
const tmpA = fs.mkdtempSync(path.join(os.tmpdir(), "u-tata-")); fs.cpSync(ativos, path.join(tmpA, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmpA, "assets", "package.json"), '{"type":"module"}');
const mem = new Map(); globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const { panorama, responder } = await import(pathToFileURL(path.join(tmpA, "assets", "surfaces", "tata-conversa.js")).href);
const qa = fs.readFileSync(path.join(raiz, "qa", "qa-tata.cjs"), "utf8"), i0 = qa.indexOf("const T0="), i1 = qa.indexOf("(async()=>");
const { fixture } = new Function("require", "path", "fs", qa.slice(i0, i1).replace("let mode='ok',writes=0;const errors=[];", "") + ";return {fixture}")(createRequire(import.meta.url), path, fs);
const agora = Date.now(), vA = fixture(agora), capA = vA.dispatch_overview.observed_at;
const mbA = responder("motoboys", panorama(vA, agora, { setor: "delivery" }));
t("Assistente: sem campos novos, mantém o limite de antes", mbA.itens.some(x => x.tipo === "limite" && /não vê quantos motoboys próprios estão livres nem a hora de retorno/.test(x.texto)) && !mbA.itens.some(x => /deve voltar|cadastrad/.test(x.texto)), mbA);
const vB = fixture(agora); vB.dispatch_overview = { observed_at: capA, riders_registered: 4, trips: [{ delivered: 1, rider: "Filho", state: "em_rota", stops: 2, return_at: capA + 25 * 60_000, return_basis: "plano" },
  { delivered: 0, rider: "Zé", state: "retornando", stops: 1, return_at: null, return_basis: "plano_vencido" }, { delivered: 0, rider: "Ana", state: "em_rota", stops: 1, return_at: capA + 12 * 60_000, return_basis: "gps" }] };
const pB = panorama(vB, agora, { setor: "delivery" }), mbB = responder("motoboys", pB), hh = ms => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(ms);
t("Assistente: volta prevista sai como estimativa, com a base", mbB.itens.some(x => x.tipo === "estimativa" && x.texto === "Filho deve voltar por volta das " + hh(capA + 25 * 60_000) + " (Central: plano de saída).") && mbB.itens.some(x => x.tipo === "estimativa" && x.texto === "Ana deve voltar por volta das " + hh(capA + 12 * 60_000) + " (Central: posição real e ruas)."), mbB);
t("Assistente: volta vencida pelo plano vira limite, sem hora inventada", mbB.itens.some(x => x.tipo === "limite" && /^Zé passou da volta prevista/.test(x.texto)) && !mbB.itens.some(x => /Zé deve voltar/.test(x.texto)), mbB);
t("Assistente: cadastrados vira fato, sem chamar de livres", mbB.itens.some(x => x.tipo === "fato" && x.texto === "Motoboys da casa: 4 cadastrados; 3 viagens próprias abertas.") && !mbB.itens.some(x => x.tipo !== "limite" && /livre/.test(x.texto)), mbB);
t("Assistente: limite do turno no lugar do limite de antes", mbB.itens.some(x => x.tipo === "limite" && /não registra quem está no turno/.test(x.texto)) && !mbB.itens.some(x => /não vê quantos motoboys/.test(x.texto)), mbB);
t("Assistente: volta nunca vira fato nem previsão do motor", !mbB.itens.some(x => (x.tipo === "fato" || x.tipo === "previsao") && /voltar/.test(x.texto)));
const vC = fixture(agora); vC.dispatch_overview = { ...vB.dispatch_overview, observed_at: agora - 121_000 };
t("Assistente: leitura velha da Central não mostra volta nem cadastrados", !responder("motoboys", panorama(vC, agora, { setor: "delivery" })).itens.some(x => /deve voltar|cadastrad/.test(x.texto)));
const vD = fixture(agora); vD.dispatch_overview = { ...vB.dispatch_overview, trips: vB.dispatch_overview.trips.map(x => ({ ...x, lat: -23.58, lng: -46.68 })) };
const jD = JSON.stringify(panorama(vD, agora, { setor: "gerencia" })) + JSON.stringify(responder("motoboys", panorama(vD, agora, { setor: "gerencia" })));
t("Assistente: coordenada que viesse na fonte nunca chega ao panorama nem à resposta", !/-23\.5|-46\.6|"lat"|"lng"/.test(jD));

// Q-043: CSP só da página da operação, só a exata de antes.
const C = await import(pathToFileURL(path.join(tmp, "fontes-organismo-u.mjs")).href);
const base = { fetch: async req => { const p = new URL(req.url).pathname; const csp = p === "/outra-csp" ? "default-src 'none'" : p.startsWith("/operacao-real") || p === "/x.js" ? C.CSP_PAGINA : null;
  const h = new Headers({ "Content-Type": "text/html; charset=utf-8", "X-Frame-Options": "DENY", "Cache-Control": "private, no-store" }); if (csp) h.set("Content-Security-Policy", csp);
  return new Response("corpo:" + p, { status: p === "/operacao-real" ? 200 : 401, headers: h }); } };
const W = C.fontesOrganismo(base), r1 = await W.fetch(new Request("https://x/operacao-real"), {}, {}), r2 = await W.fetch(new Request("https://x/operacao-real.html?a=1"), {}, {});
t("CSP: a página ganha font-src 'self' data: e mantém o resto", r1.headers.get("Content-Security-Policy") === C.CSP_PAGINA + "; font-src 'self' data:" && r1.headers.get("X-Frame-Options") === "DENY" && r1.headers.get("Cache-Control") === "private, no-store" && r1.status === 200 && await r1.text() === "corpo:/operacao-real");
t("CSP: /operacao-real.html também, mesmo status", r2.headers.get("Content-Security-Policy").endsWith("; font-src 'self' data:") && r2.status === 401);
const r3 = await W.fetch(new Request("https://x/x.js"), {}, {}), r4 = await W.fetch(new Request("https://x/operacao-real"), {}, {}).then(() => W.fetch(new Request("https://x/outra-csp"), {}, {}));
t("CSP: outro caminho com a mesma CSP fica igual", r3.headers.get("Content-Security-Policy") === C.CSP_PAGINA);
t("CSP: CSP diferente nunca é tocada", r4.headers.get("Content-Security-Policy") === "default-src 'none'");
t("CSP: o acréscimo é só font-src (script, estilo, conexão, frame, base, formulário iguais)", C.CSP_PAGINA_U.replace("; font-src 'self' data:", "") === C.CSP_PAGINA && !/script-src[^;]*data:|unsafe-eval/.test(C.CSP_PAGINA_U));

console.log((ok === n ? "APROVADO " : "REPROVADO ") + ok + "/" + n);
process.exit(ok === n ? 0 : 1);
