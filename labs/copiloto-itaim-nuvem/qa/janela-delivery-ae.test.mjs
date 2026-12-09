// 09/12-ae: horários do Delivery na tela e na Kai. node qa/janela-delivery-ae.test.mjs [assets]
// Prova com o código real: (1) as janelas são EXATAMENTE as que a tela já usava (minuto a minuto, uma semana inteira);
// (2) pausa programada, retomada, falha de leitura, leitor em dia, sem pedidos e com pedidos saem das condições certas;
// (3) a Kai, sem a lista de preparo, diz qual é o caso em vez de "leitura parcial"; (4) a tela usa a mesma regra.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), A = path.resolve(process.argv[2] ?? path.join(raiz, "assets"));
let ok = 0, n = 0; const t = (nome, c, x) => { n++; if (c) ok++; else console.log("FALHA " + nome + (x !== undefined ? " · " + JSON.stringify(x).slice(0, 300) : "")); };
if (!fs.existsSync(path.join(A, "surfaces", "janela-delivery.js"))) { console.log("FALHOU 0/1 (sem surfaces/janela-delivery.js)"); process.exit(1); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "janela-ae-")); fs.cpSync(A, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const J = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "janela-delivery.js")).href);
const K = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "tata-conversa.js")).href);
const at = (dia, h) => Date.parse(dia + "T" + h + ":00-03:00");
const QUA = "2026-12-09", SAB = "2026-12-12";
// (1) Mesmas janelas da tela de antes (fórmula copiada de operacao-real.js até a ad), minuto a minuto, de domingo a sábado.
function antiga(now) { const a = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now), get = t => a.find(x => x.type === t)?.value, m = Number(get('hour')) * 60 + Number(get('minute')), weekend = ['Sat', 'Sun'].includes(get('weekday')); return m >= 660 && m < (weekend ? 990 : 900) || m >= 1080 && m < 1400 }
let dif = 0; for (let x = at("2026-12-06", "00:00"); x < at("2026-12-13", "00:00"); x += 60000) if (antiga(x) !== J.janelaDelivery(x).aberta) dif++;
t("janelas idênticas às da tela (10.080 minutos)", dif === 0, dif);
const e = (dia, h, v = {}) => J.estadoDelivery(v, at(dia, h));
t("10h59 qua: pausa, volta 11h00", e(QUA, "10:59").estado === "PAUSA_PROGRAMADA" && /volta às 11h00/.test(e(QUA, "10:59").texto));
t("15h00 qua: pausa entre almoço e jantar, volta 18h00", e(QUA, "15:00").estado === "PAUSA_PROGRAMADA" && /entre o almoço e o jantar; volta às 18h00/.test(e(QUA, "15:00").texto), e(QUA, "15:00"));
t("pausa diz que não é falha e não afirma ausência de pedidos", /Não é falha e não diz se há pedidos/.test(e(QUA, "16:00").texto));
t("15h00 sáb: ainda aberta (até 16h30)", e(SAB, "15:00").estado !== "PAUSA_PROGRAMADA");
t("16h30 sáb: pausa", e(SAB, "16:30").estado === "PAUSA_PROGRAMADA");
t("23h20: pausa, volta amanhã às 11h00", /amanhã às 11h00/.test(e(QUA, "23:20").texto));
// (2) Estados dentro da janela.
const lista = (dia, h, orders) => ({ delivery: { status: "OBSERVED_PARTIAL", latest_observed_at: at(dia, h) - 30000, orders } });
t("com pedidos", e(QUA, "19:00", lista(QUA, "19:00", [{}, {}])).estado === "COM_PEDIDOS" && /2 pedidos no Gestor/.test(e(QUA, "19:00", lista(QUA, "19:00", [{}, {}])).texto));
t("lista vazia lida há pouco: ausência real de pedidos", e(QUA, "19:00", lista(QUA, "19:00", [])).estado === "SEM_PEDIDOS");
const velha = { delivery: { status: "OBSERVED_PARTIAL", latest_observed_at: at(QUA, "18:50"), orders: [] } };
t("lista vazia de 10 min atrás não vira 'sem pedidos'", e(QUA, "19:00", velha).estado === "FALHA_DE_LEITURA");
const saude = (dia, h) => ({ delivery_health: { verdict: "HEALTHY", recent_progress: true, checked_at: at(dia, h) - 5000, heartbeat_s: 3, last_success_s: 20, checkpoint_s: 20 } });
t("sem lista, leitor provadamente em dia: não é falha nem ausência", e(QUA, "19:00", saude(QUA, "19:00")).estado === "LEITOR_EM_DIA");
t("18h05 sem nada: retomando (carência de 10 min)", e(QUA, "18:05").estado === "RETOMANDO" && /reabriu às 18h00/.test(e(QUA, "18:05").texto));
const f = e(QUA, "18:15", { delivery: { status: "UNKNOWN", latest_observed_at: at(QUA, "14:58"), orders: [] } });
t("18h15 sem nada: falha de leitura desde a abertura", f.estado === "FALHA_DE_LEITURA" && /desde as 18:00/.test(f.texto) && /Não é pausa programada/.test(f.texto), f);
t("12h00 sem nada: falha de leitura", e(QUA, "12:00").estado === "FALHA_DE_LEITURA");
t("16h00 qua com lista velha: continua pausa (nada vira falha fora da janela)", e(QUA, "16:00", velha).estado === "PAUSA_PROGRAMADA");
// (3) Kai.
const vm = (dia, h, extra = {}) => ({ schema: "deliveryos-real-viewmodels@1", unit: "ITAIM", observed_at: at(dia, h) - 2000, ...extra });
const kai = (dia, h, extra) => { const now = at(dia, h), pan = K.panorama(vm(dia, h, extra), now); return { pan, s: K.sintese(pan), r: K.responder("atencao", pan) }; };
const p1 = kai(QUA, "16:00");
t("Kai na pausa: título e texto da pausa, não 'leitura parcial'", p1.s.titulo === "Delivery em pausa programada" && /volta às 18h00/.test(p1.s.detalhe), p1.s);
t("Kai na pausa: resposta começa pelo limite da pausa", p1.r.itens[0]?.tipo === "limite" && /Pausa programada/.test(p1.r.itens[0].texto), p1.r.itens[0]);
const p2 = kai(QUA, "19:30");
t("Kai em falha: diz falha de leitura", p2.s.titulo === "Sem leitura do Delivery" && /Não é pausa programada/.test(p2.s.detalhe), p2.s);
const p3 = kai(QUA, "19:30", saude(QUA, "19:30"));
t("Kai com leitor em dia e sem lista: mantém a leitura parcial de antes", p3.s.titulo === "Leitura parcial", p3.s);
t("Kai: reservas não recebem o aviso do delivery", !K.responder("reservas", p1.pan).itens.some(x => /Pausa programada/.test(x.texto ?? "")));
// (4) A tela usa a mesma regra.
const tela = fs.readFileSync(path.join(A, "operacao-real.js"), "utf8");
t("tela importa a regra", tela.includes("import {janelaDelivery,estadoDelivery} from './surfaces/janela-delivery.js';"));
t("janela da tela vem da regra", tela.includes("function collectionWindow(now=__agoraLeitura()){return janelaDelivery(now).aberta}"));
t("texto da tela sem lista vem da regra", tela.includes("const ed=estadoDelivery(v,__agoraLeitura()),msg=ed.texto;") && !tela.includes("'Fora do horário de coleta.'"));
t("lista vazia mostra o estado explícito", tela.includes("!d.orders.length?(e=>'<p role=\"status\" data-estado-delivery=\"'"));
console.log((ok === n ? "OK " : "FALHOU ") + ok + "/" + n); process.exit(ok === n ? 0 : 1);
