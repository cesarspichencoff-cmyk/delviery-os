// Captura de telas para evidência visual (laboratório). node qa/capturar-telas.mjs <rótulo> <url> [<url>...]
// Grava PNG em qa/capturas/<rótulo>-<n>-<viewport>.png nos três alvos da missão: celular 390×844, desktop 1366×900 e
// touch 1024×768. A pasta qa/capturas/ nunca vai ao Git.
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), saida = path.join(raiz, 'qa', 'capturas');
const [rotulo, ...urls] = process.argv.slice(2); if (!rotulo || !urls.length) { console.log('uso: <rótulo> <url>...'); process.exit(2); }
fs.mkdirSync(saida, { recursive: true });
const ALVOS = [['celular', 390, 844, true], ['desktop', 1366, 900, false], ['touch', 1024, 768, true]];
const b = await chromium.launch(); const feitos = [];
for (const [i, url] of urls.entries()) for (const [nome, w, h, toque] of ALVOS) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: toque, isMobile: nome === 'celular', reducedMotion: 'reduce' });
  const p = await ctx.newPage(); await p.goto(url, { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(600);
  const f = path.join(saida, rotulo + '-' + (i + 1) + '-' + nome + '.png'); await p.screenshot({ path: f, fullPage: true }); feitos.push(path.relative(raiz, f)); await ctx.close();
}
await b.close(); console.log(feitos.join('\n'));
