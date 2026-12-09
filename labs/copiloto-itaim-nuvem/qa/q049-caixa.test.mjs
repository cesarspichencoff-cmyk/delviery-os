// Q-049 no caixa (pacote noturno). node qa/q049-caixa.test.mjs
// Prova, com o produtor real (original reconstruído byte a byte do caixa e a versão nova) e os dois contratos:
//  · o produtor novo dá sequência à classe complemento_nao_lido_pela_teknisa e a nenhuma outra classe nova;
//  · produtor novo + contrato novo: o order_context passa; produtor novo + contrato antigo: o capture descartaria o
//    order_context inteiro — por isso os dois trocam juntos, à noite;
//  · produtor original + contrato novo: tudo como antes (a troca do contrato sozinha não muda nada);
//  · a memória local guarda só vínculos com sequência, sem repetir, um arquivo por dia, sem campo pessoal.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import crypto from "node:crypto"; import { execFileSync } from "node:child_process"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), P = path.join(raiz, "caixa-q049-0912");
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 300) : "")); };
const sha = f => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
t("original = cópia viva do caixa (sha medido 09/12)", sha(path.join(P, "contexto-comanda-sem-api.original.mjs")) === "110b917bdb3109c41ef448bbe27fb41d25785ab6ac27db947098018d2e6d3ea7");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "q049-caixa-"));
fs.writeFileSync(path.join(tmp, "bancada-review-local.candidate.mjs"), "export function bancadaReview(){return 'UNAVAILABLE'}");
fs.copyFileSync(path.join(P, "contexto-comanda-sem-api.original.mjs"), path.join(tmp, "orig.mjs")); fs.copyFileSync(path.join(P, "contexto-comanda-sem-api.candidate.mjs"), path.join(tmp, "novo.mjs"));
const old = execFileSync("git", ["show", "8401628a:labs/copiloto-itaim-nuvem/servidor/contrato-detalhado-embalagens-r2.candidate.mjs"], { cwd: raiz, encoding: "utf8", maxBuffer: 1e7 });
t("contrato antigo = cópia viva do caixa (sha16 medido 09/12)", crypto.createHash("sha256").update(old).digest("hex").startsWith("eae6f4a24962c146"));
fs.cpSync(path.join(raiz, "servidor"), path.join(tmp, "srv"), { recursive: true }); fs.writeFileSync(path.join(tmp, "srv", "contrato-antigo.mjs"), old);
const Orig = await import(pathToFileURL(path.join(tmp, "orig.mjs")).href), Novo = await import(pathToFileURL(path.join(tmp, "novo.mjs")).href);
const CA = await import(pathToFileURL(path.join(tmp, "srv", "contrato-antigo.mjs")).href), CN = await import(pathToFileURL(path.join(raiz, "servidor", "contrato-detalhado-embalagens-r2.candidate.mjs")).href);
const V = await import(pathToFileURL(path.join(P, "vinculos-comprovados-r1.mjs")).href);
const day = "2026-12-09", rev = k => k.repeat(64), ref = x => crypto.createHash("sha256").update("deliveryos-observation|" + x).digest("hex").slice(0, 24);
const tk = (seq, cod, k) => ({ dia: day, origem: "DLV_IFO", chave: "0001|01|ABC|000" + seq, codigo_curto: cod, revisao: rev(k), retido: false });
const teknisa = [tk("101", "1111", "1"), tk("102", "2222", "2"), tk("103", "3333", "3"), tk("104", "4444", "4")];
const par = (t0, classe, id) => ({ classe, teknisa: t0, gestor: { id_interno: id, codigo_curto: t0.codigo_curto, itens: [{ opcoes: ["x"] }] } });
const pairs = [par(teknisa[0], "correspondencia_comprovada", "g1"), par(teknisa[1], "complemento_nao_lido_pela_teknisa", "g2"), par(teknisa[2], "observacao_nao_lida_pela_teknisa", "g3"), par(teknisa[3], "relacoes_nao_confirmadas", "g4")];
const lista = m => [...m.values()];
const a = lista(Orig.orderContext(pairs, teknisa, day)), b = lista(Novo.orderContext(pairs, teknisa, day));
const suf = xs => Object.fromEntries(xs.map(x => [x.match, x.native_suffix]));
t("original: só a comprovada tem sequência", JSON.stringify(suf(a)) === JSON.stringify({ correspondencia_comprovada: "101", complemento_nao_lido_pela_teknisa: null, observacao_nao_lida_pela_teknisa: null, relacoes_nao_confirmadas: null }), suf(a));
t("novo: comprovada e complemento não lido têm sequência; as outras não", JSON.stringify(suf(b)) === JSON.stringify({ correspondencia_comprovada: "101", complemento_nao_lido_pela_teknisa: "102", observacao_nao_lida_pela_teknisa: null, relacoes_nao_confirmadas: null }), suf(b));
t("novo: nada além do sufixo muda", JSON.stringify(a.map(x => ({ ...x, native_suffix: null }))) === JSON.stringify(b.map(x => ({ ...x, native_suffix: null }))));
const delivery = { status: "OBSERVED_PARTIAL", orders: teknisa.map(x => ({ ref: ref(x.chave), revisao: x.revisao, retido: false, codigo_curto: x.codigo_curto })) };
t("produtor novo + contrato novo: passa", CN.validOrderContext(b, delivery) === true);
t("produtor novo + contrato antigo: seria descartado (trocar juntos)", CA.validOrderContext(b, delivery) === false);
t("produtor original + contrato novo: igual a antes", CN.validOrderContext(a, delivery) === true && CA.validOrderContext(a, delivery) === true);
const repetido = [tk("101", "1111", "1"), { ...tk("101", "2222", "2"), chave: "0001|01|XYZ|000101" }];
t("sufixo repetido no dia: nenhum dos dois ganha sequência", lista(Novo.orderContext([par(repetido[0], "correspondencia_comprovada", "g1"), par(repetido[1], "complemento_nao_lido_pela_teknisa", "g2")], repetido, day)).every(x => x.native_suffix === null));
// Memória local.
const dir = path.join(tmp, "vinculos"), T = Date.parse("2026-12-09T15:00:00Z");
t("guarda os dois vínculos com sequência", V.guardarVinculos(b, delivery, T, dir) === 2);
t("não repete na mesma leitura", V.guardarVinculos(b, delivery, T + 1000, dir) === 0);
const linhas = fs.readFileSync(path.join(dir, "2026-12-09.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
t("arquivo do dia com 2 linhas e só campos operacionais", linhas.length === 2 && linhas.every(x => Object.keys(x).sort().join() === "codigo_curto,dia,match,primeiro_visto,ref,revision,sequence"), linhas);
t("a classe vai junto (o aviso continua possível depois)", linhas.find(x => x.sequence === "102")?.match === "complemento_nao_lido_pela_teknisa");
t("o vínculo sobrevive ao pedido sair da leitura", V.guardarVinculos([], { orders: [] }, T + 2000, dir) === 0 && fs.readFileSync(path.join(dir, "2026-12-09.jsonl"), "utf8").trim().split("\n").length === 2);
t("outro dia: arquivo novo", V.guardarVinculos(b, delivery, Date.parse("2026-12-10T15:00:00Z"), dir) === 2 && fs.existsSync(path.join(dir, "2026-12-10.jsonl")));
t("entrada ruim nunca lança", V.guardarVinculos(null, null, T, dir) === 0 && V.guardarVinculos([{ match: "correspondencia_comprovada", native_suffix: "1" }], delivery, T, dir) === 0);
console.log((ok === n ? "OK " : "FALHOU ") + ok + "/" + n); process.exit(ok === n ? 0 : 1);
