// Aviso crítico recolhe em faixa fina (11/12). node qa/assistente-recolher.test.mjs [assets]
// Depois de 30 s o aviso crítico vira uma faixa vermelha de uma linha; um toque abre de novo e ele volta a recolher.
// Uma leitura nova do mesmo aviso não reabre a faixa. Usa a fixture sintética de qa-tata.cjs, um DOM mínimo e um relógio falso.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { createRequire } from "node:module";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "assist-rec-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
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
// relógio falso: guarda os temporizadores em vez de esperar
let seq = 0; const pend = new Map();
globalThis.setTimeout = (f, ms) => { const id = ++seq; pend.set(id, { f, ms }); return id; }; globalThis.clearTimeout = id => pend.delete(id);
const vence = ms => { for (const [id, x] of [...pend]) if (x.ms === ms) { pend.delete(id); x.f(); } };
const ast = createAssistant();
const el = () => nos["tata-assistente"], rec = () => el()?.dataset.recolhido !== undefined;
const t1 = T0 + 60_000, t2 = t1 + 5 * 60_000;
const k1 = candidatos(fixture(t1), t1).find(c => c.nivel === "critico");
t("controle: a fixture gera um aviso crítico", !!k1);
ast.update(fixture(t1), t1, true);
t("o aviso crítico abre inteiro", el()?.dataset.nivel === "critico" && !rec());
t("há um temporizador de 30 s para recolher", [...pend.values()].some(x => x.ms === 30000), [...pend.values()].map(x => x.ms));
t("crítico não tem o fechamento automático de 45 s", ![...pend.values()].some(x => x.ms === 45000));
vence(30000);
t("depois de 30 s vira faixa recolhida", rec());
t("a faixa continua na tela (crítico nunca some sozinho)", el()?.hidden === false);
ast.update(fixture(t2), t2, true);
t("leitura nova do mesmo aviso mantém a faixa recolhida", rec());
el().onclick({ target: { closest: s => s === "button" ? { } : null }, preventDefault() {} });
t("toque num botão não muda a faixa", rec());
el().onclick({ target: { closest: () => null }, preventDefault() {} });
t("um toque na faixa abre o aviso", !rec());
vence(30000);
t("aberto pelo toque, volta a recolher depois de 30 s", rec());
el().onkeydown({ key: "Enter", preventDefault() {} });
t("Enter também abre a faixa", !rec());
ast.clear();
t("ao fechar, a marca de recolhido sai junto", el()?.dataset.recolhido === undefined && el()?.hidden === true);
console.log(`assistente-recolher: ${ok}/${n}`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(ok === n ? 0 : 1);
