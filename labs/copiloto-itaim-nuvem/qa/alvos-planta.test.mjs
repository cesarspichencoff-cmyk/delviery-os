// Surface Truth (VÉRTICE): na planta do salão, o alvo de toque de cada mesa precisa cobrir o desenho dela e não pode
// invadir o alvo nem o desenho de outra mesa. Se dois alvos se sobrepõem, o toque vai para quem foi desenhado por
// último, e não para a mesa mais próxima do dedo. Achado em 06/12/2026 (bar 41–45 e banquetas 51–55).
// Uso: node qa/alvos-planta.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const fonte = readFileSync(fileURLToPath(new URL('../assets/surfaces/salao-mapa-v117.js', import.meta.url)), 'utf8');
const M = JSON.parse(fonte.slice(fonte.indexOf('=') + 1).trim().replace(/;$/, ''));
const caixa = (a, [w, h]) => ({ x0: a.x - w / 2, x1: a.x + w / 2, y0: a.y - h / 2, y1: a.y + h / 2 });
const cruza = (p, q) => Math.min(p.x1, q.x1) > Math.max(p.x0, q.x0) && Math.min(p.y1, q.y1) > Math.max(p.y0, q.y0);
const falhas = [];
for (const a of M.mesas) {
  if (!Array.isArray(a.alvo)) { falhas.push('mesa ' + a.n + ' sem alvo'); continue; }
  if (a.alvo[0] < a.w || a.alvo[1] < a.h) falhas.push('mesa ' + a.n + ': alvo menor que o desenho');
  const r = caixa(a, a.alvo);
  if (r.x0 < 0 || r.y0 < 0 || r.x1 > M.planta.w || r.y1 > M.planta.h) falhas.push('mesa ' + a.n + ': alvo fora da planta');
  for (const b of M.mesas) {
    if (b === a) continue;
    if (cruza(r, caixa(b, [b.w, b.h]))) falhas.push('alvo da mesa ' + a.n + ' cobre o desenho da ' + b.n);
    if (b.n > a.n && Array.isArray(b.alvo) && cruza(r, caixa(b, b.alvo))) falhas.push('alvos ' + a.n + ' e ' + b.n + ' se sobrepõem');
  }
}
console.log(JSON.stringify({ mesas: M.mesas.length, falhas }));
process.exit(falhas.length ? 1 : 0);
