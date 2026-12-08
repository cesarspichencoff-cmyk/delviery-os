// Perguntar à Tatá (08/12). node qa/tata-conversa.test.mjs [assets]
// Prova, com a fixture sintética de qa-tata.cjs: as sete perguntas do César caem na resposta certa; sem leitura nunca diz
// "tudo bem"; previsão nunca sai como fato; o ciclo de vida vale também aqui (pronto não aparece como preparo); a resposta
// é determinística; comparação por dia da semana e retorno de motoboy declaram o limite; a previsão do dia só entra se o
// contrato do motor preditivo bater (unidade, dia, emitida antes, sem autoridade).
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { createRequire } from "node:module";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tata-conversa-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const mem = new Map(); globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const A = f => import(pathToFileURL(path.join(tmp, "assets", f)).href);
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 600) : "")); };
const src = fs.readFileSync(path.join(raiz, "qa", "qa-tata.cjs"), "utf8"), ini = src.indexOf("const T0="), fim = src.indexOf("(async()=>");
const { T0, fixture } = new Function("require", "path", "fs", src.slice(ini, fim).replace("let mode='ok',writes=0;const errors=[];", "") + ";return {T0,fixture}")(createRequire(import.meta.url), path, fs);
const C = await A("surfaces/tata-conversa.js"), U = await A("surfaces/tata-conversa-ui.js"), { criarMemoriaCiclo } = await A("surfaces/ciclo-pedido.js");
const { PERGUNTAS, intencao, panorama, responder, previsaoDoDia, setorDoMenu } = C;
const TIPOS = new Set(["fato", "estimativa", "previsao", "acao", "limite"]);
const textos = r => r.itens.map(x => x.texto).join(" | ");

// 1. As perguntas do César, como ele escreveu.
const casos = [["O que merece minha atenção agora?", "atencao"], ["Por que estamos atrasando?", "atraso"], ["Qual praça precisa de ajuda?", "praca"], ["Quais pedidos devo priorizar?", "priorizar"],
  ["Como estamos comparados com outras terças-feiras?", "comparar"], ["Vamos precisar de mais motoboys?", "motoboys"], ["O que devo antecipar nos próximos 15, 30 e 60 minutos?", "antecipar"],
  ["Quantas sacolas vou precisar?", "montagem"], ["qual praca esta mais lenta", "atraso"], ["previsão pra daqui 30 min", "antecipar"]];
for (const [q, id] of casos) t("intenção: " + q, intencao(q) === id, intencao(q));
t("pergunta fora do repertório não inventa resposta", responder("qual a senha do wi-fi?", panorama(null, T0)).intencao === null);
t("menu → setor", setorDoMenu("delivery") === "delivery" && setorDoMenu("rua") === "delivery" && setorDoMenu("agora") === "producao" && setorDoMenu("salao") === "salao" && setorDoMenu("gestao") === "gerencia");

// 2. Sem leitura: nunca "tudo bem".
const now = T0 + 60_000;
for (const id of PERGUNTAS.map(p => p.id)) {
  const r = responder(id, panorama(null, now));
  t("sem leitura (" + id + "): só limite, nada de normalidade", r.itens.every(x => x.tipo === "limite" || x.tipo === "previsao") && !/tudo bem|nada pedindo|em dia|nenhum pedido/i.test(textos(r).replace("Não dá para dizer que está tudo bem", "")), r);
}
const velha = fixture(now - 120_000);
t("leitura velha (2 min) conta como sem leitura", panorama(velha, now).semLeitura === true && /última às/.test(textos(responder("atencao", panorama(velha, now)))));

// 3. Com leitura.
const v = fixture(now), pan = panorama(v, now, { setor: "delivery" });
t("controle: leitura fresca é lida", pan.semLeitura === false, Object.keys(pan));
for (const p of PERGUNTAS) {
  const r = responder(p.id, pan);
  t("resposta (" + p.id + ") tem itens tipados", r.itens.length > 0 && r.itens.every(x => TIPOS.has(x.tipo) && typeof x.texto === "string" && x.texto.length > 5), r);
  t("resposta (" + p.id + ") determinística", JSON.stringify(r) === JSON.stringify(responder(p.id, panorama(v, now, { setor: "delivery" }))));
}
const at = responder("atencao", pan);
t("atenção: motoboy esperando pedido em preparo (1234) aparece", /1234/.test(textos(at)), at);
const mb = responder("motoboys", pan);
t("motoboys: declara que a nuvem não vê retorno/disponibilidade", mb.itens.some(x => x.tipo === "limite" && /retorno/.test(x.texto)), mb);
t("motoboys: entregador esperando pedido não vira 'falta de motoboy'", !mb.itens.some(x => /Pode faltar entregador/.test(x.texto) && /1234/.test(x.texto)), mb);
// Três entregadores esperando pedido em preparo e um pronto parado: o aperto é a produção, não falta de motoboy.
const vm = fixture(now); vm.motoboys_tv.rows = [...vm.motoboys_tv.rows, ...["5678", "8888", "9999"].map((codigo, i) => ({ ...vm.motoboys_tv.rows.find(r => r.etapa === "em preparo"), codigo, nome: ["Ana", "Bia", "Caio"][i] }))];
const mb2 = responder("motoboys", panorama(vm, now, { setor: "delivery" }));
t("motoboys: muitos esperando pedido → aperto na produção, não 'chamar mais'", mb2.itens.some(x => x.tipo === "acao" && /aperto está na produção/.test(x.texto)) && !mb2.itens.some(x => /Pode faltar entregador/.test(x.texto)), mb2);
const cp = responder("comparar", pan);
t("comparar: declara que o histórico não separa por dia da semana", cp.itens.some(x => x.tipo === "limite" && /dia da semana/.test(x.texto)), cp);
const an = responder("antecipar", pan);
t("antecipar: sem previsão e sem referência, nenhuma previsão inventada", !an.itens.some(x => x.tipo === "previsao"), an);
t("antecipar: estimativas pelo ritmo marcadas como estimativa", an.itens.filter(x => /Próximos (15|30|60) min/.test(x.texto)).every(x => x.tipo === "estimativa"), an);
t("atraso: não afirma causa", responder("atraso", pan).itens.every(x => !/porque|a causa é|causado/i.test(x.texto)));

// Leitura fresca, mas sem a lista de preparo do Gestor: nenhuma resposta conclui normalidade de produção.
const vs = fixture(now); vs.production_tv = null; const ps = panorama(vs, now);
for (const id of ["atraso", "praca", "priorizar"]) { const r = responder(id, ps); t("sem lista de preparo (" + id + "): só limite, sem 'não há'", r.itens.every(x => x.tipo === "limite") && !/não há|nenhum pedido|nenhuma praça/i.test(textos(r)), r); }
t("sem lista de preparo (atenção): não garante que está em dia", /não dá para garantir/.test(textos(responder("atencao", ps))) || responder("atencao", ps).itens.some(x => x.tipo !== "limite" && /Crítico|Atenção/.test(x.texto)));
// 4. Ciclo de vida: depois do Pronto (iFood READY_TO_PICKUP), 1234 some do preparo também na conversa.
const memo = criarMemoriaCiclo({ store: globalThis.localStorage }), t2 = now + 15_000, v2 = fixture(t2);
v2.delivery = { status: "OBSERVED_PARTIAL", actions: false, orders: [{ codigo_curto: "1234", prazo: { claim: "READY_TO_PICKUP", ready: t2 - 4000, latest: t2 - 4000, inicio: T0 - 38 * 60_000, kind: "PROVIDER_RECORDED_TIMING", deadline: null, physical: null }, gestor: { classe: null, em: null, estado: "UNKNOWN", evento: null }, observado_em: t2 - 2000, turno: "JANTAR", retido: false, itens: [] }] };
const p2 = panorama(v2, t2, { estados: memo.observar(v2, t2), setor: "producao" });
t("pronto: 1234 fora da lista em preparo da Tatá", !p2.emPreparo.some(x => x.code === "1234"), p2.emPreparo);
for (const id of ["atencao", "priorizar", "atraso"]) t("pronto: '" + id + "' não fala do 1234 como preparo", !/1234/.test(textos(responder(id, p2))), responder(id, p2));
const v3 = fixture(t2 + 15_000), p3 = panorama(v3, t2 + 15_000, { estados: memo.observar(v3, t2 + 15_000) });
t("pronto: leitura seguinte sem o iFood não ressuscita na conversa", !p3.emPreparo.some(x => x.code === "1234") && !/1234/.test(textos(responder("priorizar", p3))));

// 5. Previsão do dia (motor preditivo), só com contrato.
const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
const fc = (o = {}) => ({ forecast: { schema: "tata.forecast.app.v1", unit: "ITAIM", target: dia, authority: false, issued: now - 3_600_000, model: "R85", rows: [{ channel: "delivery", family: "Hot rolls", qty: 40, sku: "1", name: "x", base: 1 }, { channel: "delivery", family: "Temaki", qty: 25, sku: "2", name: "y", base: 1 }, { channel: "salon", family: "Hot rolls", qty: 99, sku: "1", name: "x", base: 1 }], channels: { delivery: { total: 65, count: 2, cutoff: null }, salon: { total: 99, count: 1, cutoff: null } }, ...o } });
const pd = previsaoDoDia(fc(), now);
t("previsão do dia aceita no contrato", pd && pd.delivery.total === 65 && pd.familias[0].nome === "Hot rolls", pd);
t("previsão de outro dia recusada", previsaoDoDia(fc({ target: "2026-01-01" }), now) === null);
t("previsão emitida no futuro recusada", previsaoDoDia(fc({ issued: now + 60_000 }), now) === null);
t("previsão com autoridade recusada", previsaoDoDia(fc({ authority: true }), now) === null);
t("previsão de outra unidade recusada", previsaoDoDia(fc({ unit: "MOOCA" }), now) === null);
const anp = responder("antecipar", panorama(v, now, { previsaoDia: pd }));
const linhaPrev = anp.itens.find(x => /Previsão do dia/.test(x.texto));
t("previsão do dia entra como previsão, nunca como fato", linhaPrev?.tipo === "previsao" && !anp.itens.some(x => x.tipo === "fato" && /R85|previs/i.test(x.texto)), anp);
const semL = responder("antecipar", panorama(null, now, { previsaoDia: pd }));
t("sem leitura atual, a previsão do dia ainda aparece, marcada", semL.itens.some(x => x.tipo === "previsao") && semL.itens.some(x => x.tipo === "limite"), semL);

// 6. Com ritmo medido hoje (comandas com início e pronto do iFood): Enrolados mais lento que o próprio normal e
//    Combinados mais rápido. Pontual no começo; persistente depois de 20 min seguidos pior.
const medida = (code, praca, minDur, readyHa, agora) => ({ codigo_curto: code, turno: "JANTAR", retido: false, observado_em: agora - 2000, gestor: { classe: null, em: null, estado: "UNKNOWN", evento: null },
  prazo: { claim: "CONCLUDED", kind: "PROVIDER_RECORDED_TIMING", inicio: agora - (readyHa + minDur) * 60_000, ready: agora - readyHa * 60_000, latest: agora - readyHa * 60_000, deadline: null, physical: null },
  itens: [{ praca_referencia: praca, quantidade: 2, sku: null, produto: "x" }] });
const rica = agora => { const x = fixture(agora); let i = 0; const c = () => "9" + String(100 + i++);
  x.delivery = { status: "OBSERVED_PARTIAL", actions: false, orders: [
    ...[50, 55, 60, 70].map(h => medida(c(), "enrolados", 15, h, agora)), ...[5, 10, 20].map(h => medida(c(), "enrolados", 25, h, agora)),
    ...[50, 55, 60, 70].map(h => medida(c(), "combinados", 20, h, agora)), ...[5, 10, 20].map(h => medida(c(), "combinados", 12, h, agora))] }; return x; };
C._zerarRitmo();
const pr = panorama(rica(now), now);
t("controle: ritmo medido lido", pr.temposLidos && pr.pracas.find(p => p.id === "enrolados")?.relacao === "pior" && pr.pracas.find(p => p.id === "combinados")?.relacao === "melhor", pr.pracas);
const pa = responder("praca", pr);
t("praça: aponta Enrolados abaixo do próprio ritmo, com números", pa.itens.some(x => x.tipo === "acao" && /Enrolados precisa de ajuda/.test(x.texto) && /25 min contra 15/.test(x.texto)), pa);
t("praça: sugere remanejar de quem está mais rápida (Combinados)", pa.itens.some(x => x.tipo === "acao" && /remanejar de: .*Combinados/.test(x.texto)), pa);
const ar = responder("atraso", pr);
t("atraso: Enrolados lento aparece como pontual no começo", ar.itens.some(x => /Enrolados fechando comandas em 25 min contra 15 min/.test(x.texto) && /apareceu nesta leitura/.test(x.texto)), ar);
const meio = now + 8 * 60_000, ar1 = responder("atraso", panorama(rica(meio), meio));
t("atraso: 8 min pior ainda é pontual", ar1.itens.some(x => /Enrolados/.test(x.texto) && /pontual por enquanto: há 8 min/.test(x.texto)), ar1);
const depois = now + 21 * 60_000, ar2 = responder("atraso", panorama(rica(depois), depois));
t("atraso: 21 min seguidos pior vira persistente", ar2.itens.some(x => /Enrolados/.test(x.texto) && /persistente: há 21 min/.test(x.texto)), ar2);
const cpr = responder("comparar", pr);
t("comparar: mostra cada praça contra a própria referência", cpr.itens.some(x => x.tipo === "fato" && /Enrolados: 25 min agora contra 15 min \(mais lenta\)/.test(x.texto)) && cpr.itens.some(x => /Combinados: 12 min agora contra 20 min \(mais rápida\)/.test(x.texto)), cpr);
const anr = responder("antecipar", pr);
t("antecipar: com ritmo, estima e diz quantos ficaram sem estimativa", anr.itens.some(x => x.tipo === "estimativa" && /Próximos 15 min: ~1 pedido pronto .*sem ritmo medido/.test(x.texto)), anr);
C._zerarRitmo();
t("ritmo normalizado zera o 'desde quando'", (C._zerarRitmo(), panorama(rica(now), now).pracas.find(p => p.id === "enrolados").piorHaMin) === 0);

// 7. Interface: escapa texto e não quebra sem DOM.
const html = U.respostaView({ titulo: "<b>x</b>", itens: [{ tipo: "fato", texto: "<img src=x onerror=alert(1)>" }, { tipo: "previsao", texto: "a & b" }] });
t("resposta escapa HTML", !/<img|<b>/.test(html) && /&lt;img/.test(html) && /data-tipo="previsao"/.test(html) && />Previsão</.test(html), html);
t("sem DOM, a interface não faz nada", typeof U.ligarConversa({ doc: null }).atualizar === "function");

// 8. Leitura real gravada (opcional: node qa/tata-conversa.test.mjs <assets> <corpo-api.json>). Sem ela, declara PULADO.
let real = "PULADO leitura real ausente";
if (process.argv[3] && fs.existsSync(process.argv[3])) {
  const vr = JSON.parse(fs.readFileSync(process.argv[3], "utf8")), nr = vr.observed_at + 1000;
  const mr = criarMemoriaCiclo({ store: { getItem: () => null, setItem() {}, removeItem() {} } }), er = mr.observar(vr, nr), pReal = panorama(vr, nr, { estados: er, setor: "gerencia" });
  t("real: leitura lida", pReal.semLeitura === false && pReal.producaoLida === true, Object.keys(pReal));
  for (const p of PERGUNTAS) { let r = null; try { r = responder(p.id, pReal) } catch (e) { r = String(e) }
    t("real: '" + p.id + "' responde com itens tipados", r?.itens?.length > 0 && r.itens.every(x => TIPOS.has(x.tipo) && x.texto.length > 5) && !/undefined|NaN|null/.test(textos(r)), r); }
  t("real: nenhum pedido encerrado aparece em preparo", pReal.emPreparo.every(x => !["pronto", "despachado", "concluido", "cancelado"].includes(er.get(x.code)?.estagio)));
  real = "leitura real de " + new Date(vr.observed_at).toISOString();
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(real); console.log((ok === n ? "APROVADO " : "REPROVADO ") + ok + "/" + n); process.exit(ok === n ? 0 : 1);
