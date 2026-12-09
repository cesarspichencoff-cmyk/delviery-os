// Perguntar à Tatá (08/12). node qa/tata-conversa.test.mjs [assets]
// Prova, com a fixture sintética de qa-tata.cjs: as sete perguntas do César caem na resposta certa; sem leitura nunca diz
// "tudo bem"; previsão nunca sai como fato; o ciclo de vida vale também aqui (pronto não aparece como preparo); a resposta
// é determinística; comparação por dia da semana e retorno de motoboy declaram o limite; a previsão do dia só entra se o
// contrato do motor preditivo bater (unidade, dia, emitida antes, sem autoridade).
// Revisão t: síntese (inclusive o silêncio), entrada × saída, preparo × expedição, o que mudou, setor, sugestões, privacidade, Kai.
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

// 9. Revisão t (08/12): síntese, entrada × saída, preparo × expedição, o que mudou, setor, sugestões, privacidade.
const { fluxoDelivery, problemas, sintese, sinais, sugestoes, criarMemoriaTurno, mudancas } = C;
for (const [q, id] of [["Qual é o maior problema da operação?", "problema"], ["Onde estamos perdendo tempo?", "tempo"], ["Temos motoboys suficientes?", "motoboys"], ["O que devo antecipar?", "antecipar"],
  ["Como estamos em relação ao nosso desempenho habitual?", "comparar"], ["O que mudou nos últimos minutos?", "mudou"], ["A cozinha está dando conta?", "demanda"], ["o que tá travando a operação?", "problema"],
  ["tá tudo bem?", "atencao"], ["quantos pedidos entraram na última meia hora?", "demanda"], ["a expedição está lenta?", "tempo"], ["Qual praça precisa de ajuda?", "praca"], ["Quais pedidos devo priorizar?", "priorizar"]])
  t("intenção (t): " + q, intencao(q) === id, intencao(q));
t("doze perguntas, cada uma com atalho curto", PERGUNTAS.length === 12 && PERGUNTAS.every(p => p.curto && p.curto.length <= 26 && p.texto.endsWith("?")), PERGUNTAS);
// Pedidos do iFood sintéticos: horários relativos a 'agora'.
const ped = (code, o) => ({ codigo_curto: code, turno: "JANTAR", retido: false, observado_em: now - 1000, itens: [], gestor: { classe: null, em: null, estado: "UNKNOWN", evento: o.cancel ? "CANCELLED" : null },
  prazo: { claim: o.claim ?? "CONFIRMED", kind: "PROVIDER_RECORDED_TIMING", inicio: now - o.ini * 60_000, ready: o.pronto === undefined ? null : now - o.pronto * 60_000, latest: o.saiu === undefined ? null : now - o.saiu * 60_000, deadline: null, physical: null } });
const fluxoV = (extra = []) => { const x = fixture(now); x.delivery = { status: "OBSERVED_PARTIAL", actions: false, orders: [
  ped("1001", { ini: 10 }), ped("1002", { ini: 20 }), ped("1003", { ini: 25, cancel: true }), ped("1004", { ini: 50, pronto: 12, claim: "READY_TO_PICKUP" }),
  ped("1005", { ini: 70, pronto: 40, saiu: 30, claim: "DISPATCHED" }), ped("1006", { ini: 59, pronto: 28, saiu: 26, claim: "DISPATCHED" }), ped("1007", { ini: 55, pronto: 20, saiu: 18, claim: "DISPATCHED" }),
  ped("1008", { ini: 200, pronto: 150, claim: "CONFIRMED" }), ...extra] }; return x; };
const fl = fluxoDelivery(fluxoV(), now);
t("fluxo: entradas por janela, cancelado fora", fl.entradas[15] === 1 && fl.entradas[30] === 2 && fl.entradas[60] === 5, fl.entradas);
t("fluxo: prontos por janela", fl.saidas[15] === 1 && fl.saidas[30] === 3 && fl.saidas[60] === 4, fl.saidas);
t("fluxo: preparo = mediana do pedido ao pronto na última hora", fl.producao?.n === 4 && fl.producao.mediana === 33, fl.producao);
t("fluxo: expedição = mediana do pronto à saída", fl.expedicao?.n === 3 && fl.expedicao.mediana === 2, fl.expedicao);
t("fluxo: só READY_TO_PICKUP recente conta como esperando retirada (registro parado de 150 min não)", fl.esperandoRetirada.length === 1 && fl.esperandoRetirada[0].code === "1004" && fl.esperandoRetirada[0].min === 12, fl.esperandoRetirada);
t("fluxo: sem lista do iFood, null (não inventa zero)", fluxoDelivery(fixture(now), now) === null && fluxoDelivery({ delivery: { orders: null } }, now) === null);
// Preparo × expedição.
const tp = responder("tempo", panorama(fluxoV(), now, { setor: "delivery" }));
t("tempo: separa preparo e expedição com números medidos", tp.itens.some(x => x.tipo === "fato" && /Preparo: mediana de 33 min/.test(x.texto)) && tp.itens.some(x => x.tipo === "fato" && /Expedição: mediana de 2 min/.test(x.texto)), tp);
t("tempo: nunca afirma causa", tp.itens.some(x => x.tipo === "limite" && /não o motivo/.test(x.texto)) && !tp.itens.some(x => /porque|a causa é|causado/i.test(x.texto)), tp);
const lentaSaida = fluxoV(["2001", "2002", "2003"].map((c, i) => ped(c, { ini: 50, pronto: 30 + i, saiu: 15 + i, claim: "DISPATCHED" })));
const tp2 = responder("tempo", panorama(lentaSaida, now, { setor: "delivery" }));
t("tempo: saída lenta depois do pronto aponta a retirada", tp2.itens.some(x => x.tipo === "acao" && /depois do pronto/.test(x.texto)) || tp2.itens.some(x => x.tipo === "acao" && /dois lados/.test(x.texto)), tp2);
t("problema: saída lenta medida entra como ponto de atenção da expedição", problemas(panorama(lentaSaida, now, { setor: "delivery" })).some(p => p.id === "saida-lenta"), problemas(panorama(lentaSaida, now, { setor: "delivery" })));
// Entrada × saída.
const muitas = fluxoV(Array.from({ length: 14 }, (_, i) => ped("3" + String(100 + i), { ini: 3 + i })));
const dm = responder("demanda", panorama(muitas, now, { setor: "gerencia", previsaoDia: pd }));
t("demanda: entrada maior que a saída vira ação proporcional", dm.itens.some(x => x.tipo === "acao" && /fila de preparo cresce/.test(x.texto)) && dm.itens.some(x => x.tipo === "fato" && /entraram 16 pedidos e 3 ficaram prontos/.test(x.texto)), dm);
t("demanda: previsão do dia fica marcada e não vira meta por hora", dm.itens.some(x => x.tipo === "previsao" && /dia inteiro: não vira meta por hora/.test(x.texto)) && !dm.itens.some(x => x.tipo !== "previsao" && /R85/.test(x.texto)), dm);
t("problema: entrada maior que a saída aparece para a gerência", problemas(panorama(muitas, now, { setor: "gerencia" })).some(p => p.id === "entrada-maior"));
// Síntese e silêncio.
const calma = (agora = now) => { const x = fixture(agora); x.production_tv.orders = x.production_tv.orders.filter(o => o.code === "5678").map(o => ({ ...o, passed: null, courier: false })); x.production_tv.waiting = x.production_tv.orders.length;
  x.motoboys_tv.rows = []; x.motoboys_tv.signals = []; x.gestor_status = { ...x.gestor_status, prontos: 0, chegada: 0 }; return x; };
const sc = sintese(panorama(calma(), now, { setor: "producao" }));
t("calmo: reconhece que nenhuma intervenção é necessária", sc.estado === "calmo" && /Nenhuma intervenção necessária agora/.test(sc.detalhe) && sc.acao === null, sc);
const pc = responder("problema", panorama(calma(), now));
t("calmo: 'maior problema' diz que não há e não inventa ação", pc.itens.some(x => x.tipo === "fato" && /Nenhum problema relevante/.test(x.texto)) && pc.itens.some(x => x.tipo === "acao" && /Nenhuma intervenção/.test(x.texto)), pc);
const ss = sintese(panorama(null, now));
t("sem leitura: estado próprio, nunca 'tudo bem'", ss.estado === "sem_leitura" && !/tudo bem|fluindo|tranquil/i.test(ss.titulo + ss.detalhe), ss);
const sp0 = sintese(panorama(vs, now));
t("sem lista de preparo: leitura parcial, não calma", sp0.estado === "parcial" || (sp0.estado !== "calmo" && sp0.problemas.length > 0), sp0);
const sa = sintese(panorama(vm, now, { setor: "delivery" }));
t("aperto na produção à frente, com ação proporcional", sa.titulo === "Aperto na produção" && /Puxe primeiro os pedidos com entregador esperando/.test(sa.acao) && ["atencao", "critico"].includes(sa.estado), sa);
const vmult = fixture(now); vmult.motoboys_tv.signals = [...vmult.motoboys_tv.signals, ...["8001", "8002", "8003"].map((codigo, i) => ({ codigo, etapa: "pronto", minutos: null, passou_min: null, pronto_ha_min: 14 + i }))];
const pm = problemas(panorama(vmult, now, { setor: "delivery" }));
t("gargalos simultâneos: vários pontos, do mais grave ao menos grave", pm.length >= 2 && pm.every((p, i) => i === 0 || (pm[i - 1].nivel === "critico") >= (p.nivel === "critico")) && /Mais \d+ ponto/.test(sintese(panorama(vmult, now, { setor: "delivery" })).detalhe), pm);
t("setor: produção não recebe o que é só da expedição", !problemas(panorama(vmult, now, { setor: "producao" })).some(p => ["prontos-parados", "saida-lenta"].includes(p.id)) && pm.some(p => p.id === "prontos-parados"));
const psal = problemas(panorama(vm, now, { setor: "salao" }));
t("setor: salão vê a pressão da cozinha com ação do salão", psal.find(p => p.id === "aperto-producao")?.acao.includes("pedidos do salão") && !psal.some(p => p.id === "prontos-parados"), psal);
// Sinais e sugestões.
const sd = sinais(panorama(vm, now, { setor: "delivery" })), sg = sinais(panorama(muitas, now, { setor: "gerencia" }));
t("sinais: delivery vê prontos parados e motoboy esperando primeiro", sd[0]?.id === "parados" && sd[1]?.id === "esperando" && sd[1].tom === "critico" && sd.every(x => typeof x.valor === "string" && !/NaN|undefined|null/.test(x.valor)), sd);
t("sinais: gerência vê entrada × saída", sg.some(x => x.id === "fluxo" && x.valor === "16 · 3" && x.tom === "atencao"), sg);
t("sinais: sem leitura, nenhum número", sinais(panorama(null, now)).length === 0);
const su = sugestoes(panorama(vm, now, { setor: "delivery" }));
t("sugestões: primeiro o que aprofunda o problema, no máximo 4, sem repetir", su[0] === "priorizar" && su.length === 4 && new Set(su).size === 4, su);
t("sugestões: não repetem a pergunta atual", !sugestoes(panorama(vm, now, { setor: "delivery" }), "priorizar").includes("priorizar"));
t("sugestões: gerência tranquila ganha as análises amplas", (s => s.includes("demanda") && s.includes("comparar"))(sugestoes(panorama(calma(), now, { setor: "gerencia" }))), sugestoes(panorama(calma(), now, { setor: "gerencia" })));
// O que mudou: memória curta desta tela.
const memT = criarMemoriaTurno(), base0 = calma();
memT.registrar(panorama(base0, now, { setor: "producao" }));
const cedo = now + 3 * 60_000, rCedo = responder("mudou", panorama(calma(cedo), cedo, { memoria: memT }));
t("mudou: antes de 5 min de leitura, diz desde quando acompanha", rCedo.itens.length === 1 && rCedo.itens[0].tipo === "limite" && /Acompanho a operação nesta tela desde/.test(rCedo.itens[0].texto), rCedo);
const dez = now + 10 * 60_000, igual = calma(dez);
const rIgual = responder("mudou", panorama(igual, dez, { memoria: memT }));
t("mudou: nada relevante mudou é dito como fato, com o limiar declarado", rIgual.itens[0]?.tipo === "fato" && /Nada relevante mudou nos últimos 10 min/.test(rIgual.itens[0].texto), rIgual);
const cheio = fixture(dez); cheio.production_tv.orders = [...cheio.production_tv.orders, ...Array.from({ length: 6 }, (_, i) => ({ ...cheio.production_tv.orders[1], key: String(i).repeat(64), code: "77" + i + "0", sequence: "3" + i + "0" }))]; cheio.production_tv.waiting = cheio.production_tv.orders.length;
const rCheio = responder("mudou", panorama(cheio, dez, { memoria: memT }));
t("mudou: aponta o que piorou com antes → agora", rCheio.itens.some(x => x.tipo === "fato" && /Em preparo: 1 → 8 pedidos/.test(x.texto)) && rCheio.itens.some(x => /Além do prazo: 0 → 1/.test(x.texto)) && rCheio.itens.some(x => /piorou/.test(x.texto)), rCheio);
t("mudou: sem memória (outra tela), declara o limite", responder("mudou", panorama(v, now)).itens.every(x => x.tipo === "limite"));
// Privacidade: coordenada de motoboy nunca entra na leitura da Tatá, mesmo que viesse na fonte.
const vgps = fixture(now); vgps.dispatch_overview.trips[0] = { ...vgps.dispatch_overview.trips[0], lat: -23.58, lng: -46.68, coordinates: [[-23.5, -46.6]] };
const pgps = panorama(vgps, now, { setor: "gerencia" }), jg = JSON.stringify(pgps) + JSON.stringify(PERGUNTAS.map(p => responder(p.id, pgps)));
t("privacidade: nenhuma coordenada de motoboy chega ao panorama nem às respostas", !/-23\.5|-46\.6|"lat"|"lng"|coordinates/.test(jg) && pgps.logistica.proprias?.[0]?.nome === "Filho");
// Interface: rótulo de tipo repetido some só da vista (continua para leitor de tela), indicadores escapam texto.
const rv = U.respostaView({ titulo: "x", itens: [{ tipo: "fato", texto: "a" }, { tipo: "fato", texto: "b" }, { tipo: "acao", texto: "c" }] });
t("resposta: tipo repetido marcado data-rep, o novo não", (rv.match(/data-rep/g) || []).length === 1 && /<span>Fazer<\/span>/.test(rv), rv);
t("indicadores escapam HTML", !/<b>/.test(U.sinaisView([{ rotulo: "<b>x</b>", valor: "1", tom: "neutro" }])));
// Reformulação da Kai (09/12): números em mono sem quebrar o escape; fila de até três outros pontos; ponto aberto = texto do motor.
const rn = U.respostaView({ titulo: "t", itens: [{ tipo: "fato", texto: "O'Neil: 12 pedidos, 3,5 min às 12:40 <b>9</b>" }] });
t("resposta: números em mono, entidades intactas, HTML escapado", /<span class="tata-num">12<\/span> pedidos/.test(rn) && /<span class="tata-num">3,5<\/span>/.test(rn) && /<span class="tata-num">12:40<\/span>/.test(rn) && /O&#39;Neil/.test(rn) && !/&#<span/.test(rn) && /&lt;b&gt;<span class="tata-num">9<\/span>&lt;\/b&gt;/.test(rn), rn);
if (U.filaView) {
  const ps = [1, 2, 3, 4, 5].map(i => ({ id: "p" + i, nivel: i === 3 ? "critico" : "atencao", titulo: "<i>T" + i + "</i>", detalhe: "D" + i, acao: i === 2 ? null : "A" + i, pergunta: "atencao" }));
  const fv = U.filaView(ps);
  t("fila: só os pontos 2 a 4 (o 1º é o título do painel), na ordem do motor, escapados", (fv.match(/<li /g) || []).length === 3 && /data-p="1"[^>]*>.*T2/.test(fv) && /T4/.test(fv) && !/T1|T5/.test(fv) && !/<i>/.test(fv) && /data-nivel="critico"/.test(fv), fv);
  t("fila: vazia sem outros pontos", U.filaView([ps[0]]) === "" && U.filaView([]) === "" && U.filaView(undefined) === "");
  const pv = U.pontoView(ps[3]), pv2 = U.pontoView(ps[1]);
  t("ponto aberto: o que foi visto e o que fazer, com o texto do motor (dígito colado em letra não vira mono)", /data-tipo="fato"/.test(pv) && /D4/.test(pv) && /data-tipo="acao"/.test(pv) && /A4/.test(pv) && !/tata-num/.test(pv) && !/data-tipo="acao"/.test(pv2), [pv, pv2]);
} else t("fila e ponto exportados pela interface", false);
t("fontes: sem leitura diz isso; com leitura, lista o que chegou e o que não chegou", /Sem leitura atual/.test(U.fontesView(panorama(null, now), null)) && /data-ok="0">Previsão do dia/.test(U.fontesView(pan, null)) && /data-ok="1">Gestor · preparo/.test(U.fontesView(pan, null)));
const K = await A("surfaces/tata-kai.js");
t("Kai: estado da operação → estado da Academia", K.kaiDaOperacao("sem_leitura") === "ausente" && K.kaiDaOperacao("calmo") === "idle" && K.kaiDaOperacao("critico") === "observe" && K.kaiDaOperacao("atencao") === "observe" && K.ESTADOS.observe === "concentrado" && K.ESTADOS.idle === "neutro");
t("Kai: toda expressão usada tem o módulo da arte", Object.values(K.KAI).every(k => fs.existsSync(path.join(tmp, "assets", "surfaces", k.arte))), Object.values(K.KAI).map(k => k.arte));
t("Kai: sem DOM, o controle não quebra", typeof K.controlarKai(null).estado === "function");

// Coerência: a resposta nunca contradiz a síntese do topo (achado da auditoria visual de 08/12: atraso visto só na lista
// de preparo fazia "O que merece minha atenção" dizer "nada pedindo intervenção" embaixo de "4 pedidos além do prazo").
const soLista = fixture(now); soLista.motoboys_tv.rows = []; soLista.motoboys_tv.signals = []; soLista.production_tv.orders = soLista.production_tv.orders.map(o => ({ ...o, courier: false }));
const pSL = panorama(soLista, now, { setor: "producao" }), sSL = sintese(pSL), aSL = responder("atencao", pSL);
t("controle: atraso só na lista de preparo vira problema na síntese", sSL.estado !== "calmo" && /além do prazo/.test(sSL.titulo), sSL);
t("atenção: atraso só na lista de preparo aparece na resposta, sem 'nada pedindo intervenção'", aSL.itens.some(x => x.tipo === "fato" && /além do prazo/.test(x.texto)) && !aSL.itens.some(x => /Nada pedindo intervenção/.test(x.texto)), aSL);
for (const [nome, vv, st] of [["fixture", v, "delivery"], ["aperto", vm, "delivery"], ["simultâneos", vmult, "gerencia"], ["entrada", muitas, "gerencia"], ["saída lenta", lentaSaida, "delivery"], ["só lista", soLista, "salao"]]) {
  const pp = panorama(vv, now, { setor: st }), ss = sintese(pp);
  for (const p of PERGUNTAS) { const r = responder(p.id, pp);
    t("coerência (" + nome + ", " + p.id + "): com problema no topo, nenhuma resposta diz que está tudo em ordem", ss.estado === "calmo" || !r.itens.some(x => /Nada pedindo intervenção|Nenhum problema relevante|Nenhuma intervenção necessária|está acompanhando a demanda/.test(x.texto)), { ss: ss.titulo, r });
    t("texto (" + nome + ", " + p.id + "): sem dois-pontos em sequência", !r.itens.some(x => /: [^:]{1,20}: /.test(x.texto.replace(/\d\d:\d\d/g, "hh"))), r); } }
const aMult = responder("atencao", panorama(vmult, now, { setor: "delivery" })).itens.filter(x => x.tipo === "fato");
t("atenção: crítico antes de atenção, no máximo 6 linhas", aMult.length <= 6 && !aMult.some((x, i) => /^Crítico/.test(x.texto) && aMult.slice(0, i).some(y => /^Atenção/.test(y.texto))), aMult);
// Crítico sem aviso do balão (atraso só na lista) chega depois de um aviso de atenção (pronto parado): a ordem é crítico primeiro.
const vOrd = fixture(now); vOrd.motoboys_tv.rows = []; vOrd.motoboys_tv.signals = vOrd.motoboys_tv.signals.filter(s => s.codigo === "4444");
vOrd.production_tv.orders = [...vOrd.production_tv.orders.map(o => ({ ...o, courier: false, passed: 12 })), { ...vOrd.production_tv.orders[0], key: "c".repeat(64), code: "4321", sequence: "260", courier: false, passed: 20 }]; vOrd.production_tv.waiting = vOrd.production_tv.orders.length;
const aOrd = responder("atencao", panorama(vOrd, now, { setor: "delivery" })).itens.filter(x => x.tipo === "fato");
t("controle: há crítico e atenção na mesma resposta", aOrd.some(x => /^Crítico/.test(x.texto)) && aOrd.some(x => /^Atenção/.test(x.texto)), aOrd);
t("atenção: crítico vem antes, mesmo quando o aviso de atenção chegou primeiro", aOrd.findIndex(x => /^Atenção/.test(x.texto)) > aOrd.findIndex(x => /^Crítico/.test(x.texto)), aOrd);
const dmA = responder("demanda", panorama(lentaSaida, now, { setor: "gerencia" }));
t("demanda: entrada sem disparo com produção atrasada não vira 'acompanhando'", panorama(lentaSaida, now).emPreparo.some(x => x.passou > 0) ? dmA.itens.some(x => /(mesmo ritmo|Entrou mais do que ficou pronto).*, mas a produção está atrasada/.test(x.texto)) : true, dmA);
const mb5 = responder("motoboys", panorama(vm, now, { setor: "delivery" }));
t("motoboys: lista dois e diz quantos ficaram de fora", mb5.itens.some(x => /entregadores esperando pedido em preparo: .* e mais \d+\./.test(x.texto)), mb5);

// 8. Leitura real gravada (opcional: node qa/tata-conversa.test.mjs <assets> <corpo-api.json>). Sem ela, declara PULADO.
let real = "PULADO leitura real ausente";
if (process.argv[3] && fs.existsSync(process.argv[3])) {
  const vr = JSON.parse(fs.readFileSync(process.argv[3], "utf8")), nr = vr.observed_at + 1000;
  const mr = criarMemoriaCiclo({ store: { getItem: () => null, setItem() {}, removeItem() {} } }), er = mr.observar(vr, nr), pReal = panorama(vr, nr, { estados: er, setor: "gerencia" });
  t("real: leitura lida", pReal.semLeitura === false && pReal.producaoLida === true, Object.keys(pReal));
  for (const p of PERGUNTAS) { let r = null; try { r = responder(p.id, pReal) } catch (e) { r = String(e) }
    t("real: '" + p.id + "' responde com itens tipados", r?.itens?.length > 0 && r.itens.every(x => TIPOS.has(x.tipo) && x.texto.length > 5) && !/undefined|NaN|null/.test(textos(r)), r); }
  t("real: nenhum pedido encerrado aparece em preparo", pReal.emPreparo.every(x => !["pronto", "despachado", "concluido", "cancelado"].includes(er.get(x.code)?.estagio)));
  const sReal = sintese(pReal), fReal = pReal.fluxo;
  t("real: síntese com estado, título e ação coerentes", ["calmo", "atencao", "critico", "parcial"].includes(sReal.estado) && sReal.titulo.length > 3 && (sReal.estado === "calmo" ? sReal.acao === null : typeof sReal.acao === "string"), sReal);
  t("real: entrada × saída medidas pela lista do iFood, sem pedido cancelado", fReal && fReal.entradas[60] >= fReal.entradas[30] && fReal.entradas[30] >= fReal.entradas[15] && !/NaN/.test(JSON.stringify(fReal)), fReal);
  t("real: esperando retirada só com READY_TO_PICKUP recente", (fReal?.esperandoRetirada || []).every(x => x.min <= 90), fReal?.esperandoRetirada);
  t("real: sinais sem número quebrado", sinais(pReal).every(x => typeof x.valor === "string" && !/NaN|undefined|null/.test(x.valor)), sinais(pReal));
  for (const s of ["producao", "delivery", "salao", "gerencia"]) { const ps2 = panorama(vr, nr, { estados: er, setor: s });
    t("real: sugestões (" + s + ") são 4 perguntas conhecidas", (x => x.length === 4 && x.every(id => PERGUNTAS.some(p => p.id === id)))(sugestoes(ps2)), sugestoes(ps2)); }
  t("real: nenhuma coordenada na leitura da Tatá", !/"lat"|"lng"|latitude|longitude/.test(JSON.stringify(pReal)));
  console.log("real · " + sReal.estado + " · " + sReal.titulo + " — " + sReal.detalhe);
  real = "leitura real de " + new Date(vr.observed_at).toISOString();
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(real); console.log((ok === n ? "APROVADO " : "REPROVADO ") + ok + "/" + n); process.exit(ok === n ? 0 : 1);
