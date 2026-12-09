// 09/12-ad: reservas do Get In na Gestão (tela Previsões) e cartão Reservas da Central. node qa/reservas-gestao-ad.test.mjs [assets]
// Prova, com o código real: o bloco aparece AO LADO da previsão e nunca entra nela (nenhuma soma/ajuste no motor);
// mostra hoje e amanhã só com contagens e a hora da coleta; ausência vira "sem leitura" (nunca zero); dado de outro dia,
// de outra unidade, com autoridade, de coleta futura ou com campo pessoal não aparece; e o cartão aponta para o Get In.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), A = path.resolve(process.argv[2] ?? path.join(raiz, "assets"));
let ok = 0, n = 0; const t = (nome, c, x) => { n++; if (c) ok++; else console.log("FALHA " + nome + (x !== undefined ? " · " + JSON.stringify(x).slice(0, 300) : "")); };
const src = fs.readFileSync(path.join(A, "operacao-real.js"), "utf8");
const m = /function reservasView\(z,chosen,today\)\{[\s\S]*?<\/p><\/section>'\}/.exec(src);
t("reservasView existe na tela de Previsões", !!m);
if (!m) { console.log("FALHOU " + ok + "/" + n + " (tela sem o bloco de reservas)"); process.exit(1); }
t("forecastView a coloca entre a previsão e as emissões", /return daily\+reservasView\(z,chosen,today\)\+versions\+/.test(src));
t("a tela importa as funções da Kai (uma regra só)", src.includes("import {setorDoMenu,reservasDoDia,linhaReservas} from './surfaces/tata-conversa.js';"));
t("reservasView não mexe na previsão (sem soma, razão ou ajuste)", !/actual|forecast|\.qty|total\s*[*+\/-]/.test(m?.[0].replace(/rv\.|x\.total/g, "") ?? "x"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reservas-ad-")); fs.cpSync(A, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const K = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "tata-conversa.js")).href);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const NOW = Date.parse("2026-12-09T15:00:00Z");
const view = new Function("reservasDoDia", "linhaReservas", "esc", "__agoraLeitura", m[0] + ";return reservasView;")(K.reservasDoDia, K.linhaReservas, esc, () => NOW);
const b = (r, p, rc, pc) => ({ reservas: r, pessoas: p, reservas_confirmadas: rc, pessoas_confirmadas: pc, reservas_pendentes: r - rc, pessoas_pendentes: p - pc });
const dia = (day, captured, extra = {}) => ({ schema: "tata.reservas.dia.v1", unit: "ITAIM", day, captured, scope: "VISIBLE_RESERVATIONS_NOT_ATTENDANCE", authority: false, source_sha256: "a".repeat(64), duplicidades: 0, total: b(4, 12, 2, 8), turnos: { almoco: b(1, 2, 1, 2), jantar: b(3, 10, 1, 6), outros: b(0, 0, 0, 0) }, ...extra });
const z = { reservas: { dia: dia("2026-12-09", Date.parse("2026-12-08T23:50:45Z")), seguinte: dia("2026-12-10", Date.parse("2026-12-09T03:00:20Z"), { total: b(3, 19, 3, 19), turnos: { almoco: b(2, 15, 2, 15), jantar: b(1, 4, 1, 4), outros: b(0, 0, 0, 0) } }) } };
const h = view(z, "2026-12-09", "2026-12-09");
t("hoje com contagens e a hora da coleta", h.includes("Hoje: 4 reservas, 12 pessoas") && h.includes("coletado em 08/12 às 20:50"), h);
t("amanhã também", h.includes("Amanhã: 3 reservas, 19 pessoas"), h);
t("limites ditos: véspera, não é comparecimento nem capacidade, motor não usa", h.includes("coleta da véspera") && h.includes("não é comparecimento nem capacidade") && h.includes("A previsão acima não usa reservas"));
const vazio = view({}, "2026-12-09", "2026-12-09");
t("sem leitura: nunca zero", vazio.includes("Sem leitura de reservas do Get In para hoje: não significa que não há reservas.") && !/0 reservas/.test(vazio), vazio);
t("dia passado escolhido: não mostra contagem", view(z, "2026-12-08", "2026-12-09").includes("só para hoje e amanhã"));
const mal = x => view({ reservas: { dia: x } }, "2026-12-09", "2026-12-09").includes("Sem leitura");
t("outra unidade recusada", mal(dia("2026-12-09", NOW - 1, { unit: "MOOCA" })));
t("com autoridade recusada", mal(dia("2026-12-09", NOW - 1, { authority: true })));
t("coleta no futuro recusada", mal(dia("2026-12-09", NOW + 60000)));
t("outro dia no lugar de hoje recusado", mal(dia("2026-12-08", NOW - 1)));
t("contagem negativa recusada", mal(dia("2026-12-09", NOW - 1, { total: b(-1, 2, 0, 0) })));
const pessoal = view({ reservas: { dia: dia("2026-12-09", NOW - 1, { nomes: ["<script>x</script>"] }) } }, "2026-12-09", "2026-12-09");
t("campo pessoal nunca chega à tela", !pessoal.includes("script") && !pessoal.includes("nomes"));
t("duplicidade dita como fato", view({ reservas: { dia: dia("2026-12-09", NOW - 1, { duplicidades: 2 }) } }, "2026-12-09", "2026-12-09").includes("2 possíveis duplicidades apontadas."));
// Cartão e acessos.
const C = await import(pathToFileURL(path.join(raiz, "servidor", "central-cartoes-v.mjs")).href);
const card = C.CARTOES.find(x => x[0] === "reservas");
t("cartão Reservas abre o Get In", C.RESERVAS === "https://operacional.getin.app/" && card[4] === C.RESERVAS);
t("nada aponta mais para o app antigo", !JSON.stringify(C.CARTOES).includes("tatasushireservas"));
t("mesmo corte de perfis (dono e gerência) e origem externa", JSON.stringify(card[5]) === '["dono","gerencia"]' && card[7] === true);
t("descrição sem promessa de dado pessoal", /só números/.test(card[3]) && /ficam no Get In/.test(card[3]));
const ev = fs.readFileSync(path.join(raiz, "servidor", "worker-atendimento-gerencia-teste-20261204.candidate.mjs"), "utf8");
const evLinha = ev.split(String.fromCharCode(10)).find(l => l.includes("p==='/eventos'")) ?? "";
t("/eventos abre o Get In e não o app antigo", evLinha.includes("https://operacional.getin.app/") && !ev.includes("tatasushireservas") && !evLinha.includes("Namorados"), evLinha.slice(0, 80));
t("/eventos segue depois do corte da gerência", ev.indexOf("p==='/eventos'") > ev.indexOf("Acesso restrito ao seto"));
const I = await import(pathToFileURL(path.join(tmp, "assets", "inteligencia-tata.js")).href);
const sf = Object.fromEntries(I.SEM_FONTE.map(x => [x[0], x[2]]));
t("Inteligência: reservas × capacidade continua sem cruzamento, com o motivo atual", /motor não as usa/.test(sf["reservas-capacidade"]) && /Q-009/.test(sf["reservas-capacidade"]));
console.log((ok === n ? "OK " : "FALHOU ") + ok + "/" + n); process.exit(ok === n ? 0 : 1);
