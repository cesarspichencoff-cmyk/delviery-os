// Aviso crítico com minutos congelados (11/12). node qa/assistente-minutos.test.mjs [assets]
// Reproduz: o mesmo aviso crítico continua aberto entre leituras; o texto precisa acompanhar a leitura nova
// (minutos de atraso), sem fechar e reabrir o balão. Usa a fixture sintética de qa-tata.cjs e um DOM mínimo.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { createRequire } from "node:module";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "assist-min-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const mem = new Map(); globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
// DOM mínimo: só o que o balão usa
const no = () => ({ textContent: "", onclick: null, dataset: {}, style: {}, hidden: false, offsetHeight: 80, setAttribute() {}, set innerHTML(h) { this._h = h; this._k = {}; }, get innerHTML() { return this._h || ""; }, querySelector(sel) { const k = sel.replace("#tata-assistente ", ""); return (this._k ??= {})[k] ??= no(); } });
const nos = {}; let aberturas = 0;
globalThis.document = { body: { style: {}, appendChild(el) { nos[el.id] = el; } }, createElement: () => no(), getElementById: id => nos[id] || null, querySelector: sel => sel.startsWith("#tata-assistente") ? (nos["tata-assistente"]?.querySelector(sel) ?? null) : null };
globalThis.location = { hash: "" };
const A = f => import(pathToFileURL(path.join(tmp, "assets", f)).href);
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 400) : "")); };
const src = fs.readFileSync(path.join(raiz, "qa", "qa-tata.cjs"), "utf8"), ini = src.indexOf("const T0="), fim = src.indexOf("(async()=>");
const { T0, fixture } = new Function("require", "path", "fs", src.slice(ini, fim).replace("let mode='ok',writes=0;const errors=[];", "") + ";return {T0,fixture}")(createRequire(import.meta.url), path, fs);
const { createAssistant, candidatos } = await A("surfaces/assistente-turno.js");
const ast = createAssistant();
const el = () => nos["tata-assistente"], texto = () => el()?.querySelector("p").textContent;
const t1 = T0 + 60_000, t2 = t1 + 5 * 60_000;
const c1 = candidatos(fixture(t1), t1), c2 = candidatos(fixture(t2), t2);
const k1 = c1.find(c => c.nivel === "critico"), k2 = k1 && c2.find(c => c.key === k1.key);
t("controle: a fixture gera o mesmo aviso crítico nas duas leituras, com textos diferentes", k1 && k2 && k1.text !== k2.text, { k1: k1?.text, k2: k2?.text });
ast.update(fixture(t1), t1, true); const h1 = el()?.innerHTML, primeiro = texto();
t("o balão abre com o texto da primeira leitura", primeiro === k1?.text, primeiro);
ast.update(fixture(t2), t2, true);
t("a leitura nova atualiza o texto do mesmo aviso", texto() === k2?.text, { antes: primeiro, agora: texto() });
t("o balão não foi refeito (mesmo aviso continua aberto)", el()?.innerHTML === h1);
t("o rótulo continua crítico", /Crítico/i.test(el()?.querySelector("[data-nivel-rotulo]").textContent || ""), el()?.querySelector("[data-nivel-rotulo]").textContent);
console.log(`assistente-minutos: ${ok}/${n}`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(ok === n ? 0 : 1);
