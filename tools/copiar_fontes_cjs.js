#!/usr/bin/env node
/**
 * Leva para `dist/` o que o piloto carrega em runtime e o `tsc` não copia: os leitores
 * `.cjs` da Neemo e os termos de localização lidos pelas provas. Sem isto o servidor
 * compilado nem sobe (`Cannot find module './neemo-source.cjs'`).
 */
const { readdirSync, mkdirSync, copyFileSync } = require("node:fs");
const { join } = require("node:path");
const raiz = join(__dirname, "..");
let n = 0;
for (const [pasta, serve] of [["src/entregas/pilot", (f) => f.endsWith(".cjs")], ["docs/entregas/pilot", (f) => f.endsWith(".json")]]) {
  const arquivos = readdirSync(join(raiz, pasta)).filter(serve);
  if (!arquivos.length) { console.error(`copiar_fontes_cjs: nada em ${pasta} — build interrompido`); process.exit(1); }
  mkdirSync(join(raiz, "dist", pasta), { recursive: true });
  for (const f of arquivos) { copyFileSync(join(raiz, pasta, f), join(raiz, "dist", pasta, f)); n++; }
}
console.log(`copiar_fontes_cjs: ${n} arquivo(s)`);
