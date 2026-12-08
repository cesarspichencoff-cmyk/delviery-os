// Gera assets/surfaces/kai/arte-<expressão>.js a partir das artes da Kai copiadas byte a byte da TATÁ Academia
// (tata-academia/assets/kai, sha256 do _manifest.json). Por que módulo e não .webp: o Worker publicado só entrega
// .js/.css/.html pelo caminho de arquivos e a página /operacao-real tem CSP default-src 'self' sem img-src — .webp daria
// 404 e imagem data:/blob: seria bloqueada. O módulo leva os mesmos bytes em base64; a tela decodifica com
// createImageBitmap e desenha num canvas. Nenhum pixel novo: qa/tata-kai.test.mjs decodifica e confere o sha256.
//   node kai-origem/gerar-artes.mjs            (escreve)      node kai-origem/gerar-artes.mjs --conferir   (só confere)
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { fileURLToPath } from "node:url";
const aqui = path.dirname(fileURLToPath(import.meta.url)), destino = path.join(aqui, "..", "assets", "surfaces", "kai"), conferir = process.argv.includes("--conferir");
const EXPRESSOES = ["neutro", "piscando", "concentrado", "pensativo", "confiante", "feliz"];
function dim(b) { const t = b.toString("ascii", 12, 16);
  if (t === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (t === "VP8L") { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; }
let difere = 0; if (!conferir) fs.mkdirSync(destino, { recursive: true });
for (const e of EXPRESSOES) {
  const nome = "bust-tata-core--" + e + ".webp", b = fs.readFileSync(path.join(aqui, nome)), [w, h] = dim(b), sha = crypto.createHash("sha256").update(b).digest("hex");
  const js = "// Kai (TATÁ Academia) · " + nome + " · " + w + "×" + h + " · " + b.length + " bytes · sha256 " + sha + "\n// Cópia byte a byte em base64 (gerada por kai-origem/gerar-artes.mjs; não edite à mão).\nexport default '" + b.toString("base64") + "';\n";
  const f = path.join(destino, "arte-" + e + ".js");
  if (conferir) { const igual = fs.existsSync(f) && fs.readFileSync(f, "utf8") === js; if (!igual) difere++; console.log((igual ? "igual  " : "DIFERE ") + "arte-" + e + ".js"); }
  else { fs.writeFileSync(f, js); console.log("arte-" + e + ".js · " + w + "×" + h + " · " + sha.slice(0, 12)); }
}
process.exitCode = difere ? 1 : 0;
