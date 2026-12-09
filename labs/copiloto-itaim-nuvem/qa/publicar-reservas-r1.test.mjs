// Publicador das reservas no caixa (09/12-ab). node qa/publicar-reservas-r1.test.mjs
// Prova, com arquivos na forma exata do agregado v106 (contagens sintéticas): o que o publicador monta passa no contrato
// da nuvem; só hoje e amanhã; a coleta mais recente do dia vence; arquivo de outro schema (ex.: o detail do Get In, que
// tem nomes) é ignorado; nenhum campo além das contagens atravessa; e o publicador não importa o assinante ao validar.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 400) : "")); };
const P = await import(pathToFileURL(path.join(raiz, "caixa-reservas-0912", "publicar-reservas-r1.mjs")).href);
const S = await import(pathToFileURL(path.join(raiz, "servidor", "reservas-dia-r1.mjs")).href);
const bl = (r, p, rc, pc) => ({ reservas: r, pessoas: p, reservas_confirmadas: rc, pessoas_confirmadas: pc, reservas_pendentes: r - rc, pessoas_pendentes: p - pc });
const v106 = (dia, coleta, total, turnos, x = {}) => ({ schema: "tata-itaim-reservas-v106", estado: "LEITURA_OPERACIONAL_NAO_HOMOLOGADA", unidade: "ITAIM", dia, coleta_utc: coleta, total, turnos,
  alertas_duplicidade: 0, limites: "texto", fonte_sha256: { relatorio: "c".repeat(64), status: "d".repeat(40), mensagem: "e".repeat(64) }, arquivado_utc: coleta, ...x });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reservas-pub-"));
const w = (nome, o) => fs.writeFileSync(path.join(dir, nome), JSON.stringify(o));
w("2026-12-09-aaa-bbb.json", v106("2026-12-09", "2026-12-08T03:00:20.000Z", bl(3, 9, 1, 2), { almoco: bl(1, 2, 0, 0), jantar: bl(2, 7, 1, 2), outros: bl(0, 0, 0, 0) }));
w("2026-12-09-ccc-ddd.json", v106("2026-12-09", "2026-12-08T23:50:45.216Z", bl(4, 12, 2, 8), { almoco: bl(1, 2, 0, 0), jantar: bl(3, 10, 2, 8), outros: bl(0, 0, 0, 0) }));
w("2026-12-10-eee-fff.json", v106("2026-12-10", "2026-12-09T03:00:20.255Z", bl(3, 19, 0, 0), { almoco: bl(2, 15, 0, 0), jantar: bl(1, 4, 0, 0), outros: bl(0, 0, 0, 0) }));
w("2026-12-08-ggg-hhh.json", v106("2026-12-08", "2026-12-07T23:50:00.000Z", bl(1, 2, 0, 0), { almoco: bl(1, 2, 0, 0), jantar: bl(0, 0, 0, 0), outros: bl(0, 0, 0, 0) }));
w("2026-12-09-detail.json", { unit: "TATÁ Sushi Itaim", date: "2026-12-09", totals: { reservations: 4, people: 12 }, entries: [{ name: "Fulano", people: 4 }] });
w("2026-12-10-futuro-xxx.json", v106("2026-12-10", "2026-12-09T20:00:00.000Z", bl(9, 30, 0, 0), { almoco: bl(9, 30, 0, 0), jantar: bl(0, 0, 0, 0), outros: bl(0, 0, 0, 0) }));
const T = Date.parse("2026-12-09T15:30:00Z");
const lista = P.escolher(dir, T);
t("hoje e amanhã, nada mais", lista.map(v => v.day).join() === "2026-12-09,2026-12-10", lista.map(v => v.day));
t("coleta mais recente do dia vence", lista[0].captured === Date.parse("2026-12-08T23:50:45.216Z") && lista[0].total.reservas === 4);
t("coleta no futuro ignorada", lista[1].captured === Date.parse("2026-12-09T03:00:20.255Z") && lista[1].total.pessoas === 19);
t("tudo o que sai passa no contrato da nuvem", lista.every(v => S.validReservas(v, T)), lista.map(v => S.validReservas(v, T)));
const chaves = JSON.stringify(lista); t("nada além das contagens atravessa", !/Fulano|name|nome|entries|limites|estado|mensagem|status/i.test(chaves), chaves.slice(0, 200));
t("arquivo de outro schema (detail com nomes) não vira agregado", P.doArquivo({ unit: "x", entries: [{ name: "Fulano" }] }) === null);
t("canonical igual ao da nuvem", P.canonical({ b: 1, a: { d: 2, c: 3 } }) === '{"a":{"c":3,"d":2},"b":1}');
const src = fs.readFileSync(path.join(raiz, "caixa-reservas-0912", "publicar-reservas-r1.mjs"), "utf8");
t("lê só reservas-agregadas, nunca o detail do Get In", /reservas-agregadas/.test(src) && !/TataGetinD1|detail-latest/.test(src.replace(/^\/\/.*$/gm, "")));
t("assinante só é importado ao enviar (validar não toca a chave)", src.indexOf("if(VALIDAR){d.estado='MONTADO';continue}") < src.indexOf("await import(signer)"));
console.log((ok === n ? "OK " : "FALHOU ") + ok + "/" + n); process.exit(ok === n ? 0 : 1);
