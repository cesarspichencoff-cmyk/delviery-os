// Kai, a tartaruga da TATÁ Academia, como identidade do Assistente Tatá (08/12-t). node qa/tata-kai.test.mjs [assets] [raiz-da-academia]
// Prova: cada módulo surfaces/kai/arte-<expressão>.js, decodificado, dá byte a byte a arte da Academia (sha256 e bytes
// fixados aqui; conferidos contra assets/kai/_manifest.json e os arquivos da Academia quando a raiz dela é passada); a cópia
// de origem (kai-origem/) é a mesma; as dimensões batem; o foco do rosto (fx/fy) é o medido pela Academia
// (data/kai-system.json → matrix.busts['tata-core']); cada estado usa a expressão do contrato da Academia (states); a operação
// liga a Kai sem nunca acendê-la sem leitura; a Kai é decorativa para leitor de tela; nada em tempo de execução depende de
// .webp servido, de imagem data: ou de blob: (o Worker não entrega .webp e a CSP da página recusa data:/blob:).
// Sem a raiz da Academia, a conferência ao vivo é declarada PULADA (os valores fixados continuam valendo).
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import crypto from "node:crypto"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets")), academia = process.argv[3] ? path.resolve(process.argv[3]) : null;
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 400) : "")); };
const sha = b => crypto.createHash("sha256").update(b).digest("hex");
// Fixado na cópia (08/12): w×h, bytes, sha256, foco medido.
const FIX = {
  neutro: [288, 230, 13714, "1ae2861a086b74fe8051e58fe7908eebb6eeba9aee63d636613f12c3562f3cc1", 32.9, 51.5],
  piscando: [274, 220, 13088, "36a4ceaffa5816674fc60755fd990dbd2fa8a09a25286b99cc817c41d1684e24", 28.2, 52.6],
  concentrado: [270, 215, 15310, "4ec8b4636a7ec619069c2dfb7fe2341bc8f1a81167d0a4f8b86e4b3c486df81f", 28.5, 53],
  pensativo: [260, 207, 11666, "c08668f583152ae3f3239f1e1cfe61de16f2cd2def99c4f82e9c1afaea11d043", 29.7, 58.1],
  confiante: [262, 210, 13098, "2ceb2c491a235d8471df9797926bf96d23bf591f030f4e50a2481e596fd83e91", 30.5, 54.3],
  feliz: [280, 225, 13012, "4fd0de2cbe34affdefbee8ecb7ea0cb9d4b81d7038a2baf434204a7258d2dca9", 32.7, 51.7]
};
function dimWebp(b) {
  if (b.length < 30 || b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP") return null;
  const tipo = b.toString("ascii", 12, 16);
  if (tipo === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (tipo === "VP8L") { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  if (tipo === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  return null;
}
const modulo = e => { const f = path.join(ativos, "surfaces", "kai", "arte-" + e + ".js"); if (!fs.existsSync(f)) return null; const m = fs.readFileSync(f, "utf8").match(/^export default '([A-Za-z0-9+/=]+)';$/m); return m ? Buffer.from(m[1], "base64") : null; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tata-kai-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const K = await import(pathToFileURL(path.join(tmp, "assets", "surfaces", "tata-kai.js")).href);

// 1. Artes: o módulo decodificado é a arte da Academia, byte a byte.
const mods = fs.existsSync(path.join(ativos, "surfaces", "kai")) ? fs.readdirSync(path.join(ativos, "surfaces", "kai")).sort() : [];
t("surfaces/kai tem só os seis módulos TATÁ Core", JSON.stringify(mods) === JSON.stringify(Object.keys(FIX).map(e => "arte-" + e + ".js").sort()), mods);
const origem = path.join(raiz, "kai-origem");
for (const [e, [w, h, bytes, hash, fx, fy]] of Object.entries(FIX)) {
  const b = modulo(e) ?? Buffer.alloc(0);
  t(e + ": módulo decodificado = bytes e sha256 da Academia", b.length === bytes && sha(b) === hash, [b.length, sha(b).slice(0, 12)]);
  t(e + ": dimensão " + w + "×" + h, JSON.stringify(dimWebp(b)) === JSON.stringify([w, h]), dimWebp(b));
  t(e + ": cópia de origem (kai-origem) igual", !fs.existsSync(origem) || (fs.existsSync(path.join(origem, "bust-tata-core--" + e + ".webp")) && sha(fs.readFileSync(path.join(origem, "bust-tata-core--" + e + ".webp"))) === hash));
  const k = K.KAI[e];
  t(e + ": ficha (módulo, origem, tamanho, foco medido)", k?.arte === "kai/arte-" + e + ".js" && k.origem === "bust-tata-core--" + e + ".webp" && k.w === w && k.h === h && k.fx === fx && k.fy === fy, k);
}
// 2. Estados: a expressão é a do contrato da Academia; a operação nunca acende "disponível" sem leitura.
const CONTRATO = { idle: "neutro", observe: "concentrado", conference: "pensativo", point: "confiante", confirm_success: "feliz" };
for (const [s, e] of Object.entries(CONTRATO)) t("estado " + s + " usa " + e, K.ESTADOS[s] === e);
t("toda expressão usada tem arte", Object.values(K.ESTADOS).every(e => K.KAI[e]));
t("operação → Kai", K.kaiDaOperacao("sem_leitura") === "ausente" && K.kaiDaOperacao("parcial") === "idle" && K.kaiDaOperacao("calmo") === "idle" && K.kaiDaOperacao("atencao") === "observe" && K.kaiDaOperacao("critico") === "observe" && K.kaiDaOperacao("x") === "idle");
const h = K.kaiHTML("retrato", "observe");
t("HTML: decorativa para leitor de tela, dois canvas quadrados no tamanho de exibição", /aria-hidden="true"/.test(h) && (h.match(/<canvas /g) || []).length === 2 && /data-kai="observe"/.test(h) && /class="tata-kai__arte" width="89" height="89"/.test(h) && /class="tata-kai__pisca" width="89" height="89"/.test(h), h);
t("HTML: estado desconhecido cai no disponível (neutro)", /data-kai="idle"/.test(K.kaiHTML("mini", "inexistente")) && /class="tata-kai__arte" width="60"/.test(K.kaiHTML("mini", "inexistente")));
globalThis.devicePixelRatio = 3; const l3 = K.lado("retrato", K.KAI.pensativo), l3m = K.lado("mini", K.KAI.neutro); globalThis.devicePixelRatio = 1;
t("quadro: em tela densa nunca passa da arte nativa (sem pixel inventado)", l3 === 207 && l3m === 180 && K.lado("retrato", K.KAI.neutro) === 89, [l3, l3m]);
t("sem DOM, o controle não quebra", typeof K.controlarKai(null).estado === "function" && K.controlarKai(null).atual() === null);
t("sem createImageBitmap (Node), a arte some sem erro: a moldura fica", (await K.arte("neutro")) === null);
// 3. Entrega: nada depende de .webp servido, data: ou blob: (Worker e CSP de produção).
const kaiJs = fs.readFileSync(path.join(ativos, "surfaces", "tata-kai.js"), "utf8").replace(/^\s*\/\/.*$/gm, ""), uiJs = fs.readFileSync(path.join(ativos, "surfaces", "tata-conversa-ui.js"), "utf8").replace(/^\s*\/\/.*$/gm, "");
const css = fs.readFileSync(path.join(ativos, "operacao-real.css"), "utf8");
t("entrega: nenhuma <img>, createObjectURL, data: ou url() de arte da Kai", !/<img|createObjectURL|data:image|blob:/.test(kaiJs + uiJs) && !/webp|url\(\s*['"]?data:/.test(css.slice(css.indexOf(".tata-kai"))));
t("entrega: nenhum .webp na pasta servida", ![...fs.readdirSync(ativos, { recursive: true })].some(f => String(f).endsWith(".webp")));
// 4. CSS: movimento só em transform/opacity e desligado com movimento reduzido.
const quadros = [...css.matchAll(/@keyframes (tataKai\w+)\{((?:[^{}]*\{[^{}]*\})*)\}/g)];
t("CSS: keyframes da Kai existem", quadros.length >= 6, quadros.map(q => q[1]));
t("CSS: keyframes da Kai só mexem em transform/opacity", quadros.every(q => [...q[2].matchAll(/([a-z-]+)\s*:/g)].every(m => ["transform", "opacity"].includes(m[1]))), quadros.map(q => q[1] + ":" + [...q[2].matchAll(/([a-z-]+)\s*:/g)].map(m => m[1]).join(",")));
const reduz = css.split("@media(prefers-reduced-motion:reduce)").slice(1).join(" ");
t("CSS: movimento reduzido desliga a Kai", /\.tata-kai[^{]*\{[^}]*animation:none/.test(reduz));

// 5. Academia ao vivo (opcional).
let viva = "PULADO raiz da Academia não informada";
if (academia && fs.existsSync(path.join(academia, "assets", "kai", "_manifest.json"))) {
  const man = JSON.parse(fs.readFileSync(path.join(academia, "assets", "kai", "_manifest.json"), "utf8")), sis = JSON.parse(fs.readFileSync(path.join(academia, "data", "kai-system.json"), "utf8"));
  for (const [e, [w, h2, bytes, hash, fx, fy]] of Object.entries(FIX)) {
    const m = man["bust-tata-core--" + e], foco = sis.matrix?.busts?.["tata-core"]?.[e], arq = path.join(academia, "assets", "kai", "bust-tata-core--" + e + ".webp");
    t("Academia: " + e + " igual ao _manifest.json", m && m.sha256 === hash && m.bytes === bytes && m.w === w && m.h === h2, m);
    t("Academia: " + e + " igual ao arquivo da Academia", fs.existsSync(arq) && sha(fs.readFileSync(arq)) === hash);
    t("Academia: " + e + " foco fx/fy", foco && foco.fx === fx && foco.fy === fy, foco);
  }
  for (const [s, e] of Object.entries(CONTRATO)) t("Academia: estado " + s + " → " + e, sis.states?.[s]?.expression === e, sis.states?.[s]);
  viva = "Academia conferida em " + academia;
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(viva); console.log((ok === n ? "APROVADO " : "REPROVADO ") + ok + "/" + n); process.exit(ok === n ? 0 : 1);
