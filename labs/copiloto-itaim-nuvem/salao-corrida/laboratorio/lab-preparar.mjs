// Laboratório da corrida do Salão, NO CAIXA e fora da produção: copia os recibos de hoje e os estados que eles citam
// para uma raiz própria, põe o latest.json na geração S-1 e roda o materializador REAL até alcançar o recibo.
// Só lê a produção. node lab-preparar.mjs <raiz-producao> <raiz-lab> <materializador> <N-medidos>
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const [prod, lab, mat, nTxt] = process.argv.slice(2); const N = Number(nTxt);
if (!prod || !lab || !mat || !Number.isSafeInteger(N) || N < 5 || N > 120) throw Error('uso');
if (path.resolve(lab).toLowerCase().startsWith(path.resolve(prod).toLowerCase())) throw Error('LAB_DENTRO_DA_PRODUCAO');
const src = path.join(prod, 'salao-live-v113-shadow'), ls = path.join(lab, 'salao-live-v113-shadow');
if (fs.existsSync(lab)) fs.rmSync(lab, { recursive: true, force: true });
const dia = fs.readdirSync(src).filter(n => /^receipts-\d{4}-\d\d-\d\d$/.test(n)).sort().pop();
const nomes = fs.readdirSync(path.join(src, dia)).filter(n => /^receipt-\d{8}T\d{13}Z-[a-f0-9]{64}\.json$/.test(n)).sort();
if (nomes.length < N + 20) throw Error('POUCOS_RECIBOS ' + nomes.length);
const S = nomes.length - N;
fs.mkdirSync(path.join(ls, dia), { recursive: true });
const estados = new Set();
for (const n of nomes) { const b = fs.readFileSync(path.join(src, dia, n)); fs.writeFileSync(path.join(lab, 'recibos-' + n), b);
  const r = JSON.parse(b.toString('utf8')); if (r.file) estados.add(r.file); }
for (const e of estados) fs.copyFileSync(path.join(src, e), path.join(ls, e));
for (const n of nomes.slice(0, S)) fs.renameSync(path.join(lab, 'recibos-' + n), path.join(ls, dia, n));
const ultimo = fs.readFileSync(path.join(ls, dia, nomes[S - 1]));
fs.writeFileSync(path.join(ls, 'latest.json'), ultimo);
let res = null, rodadas = 0;
for (; rodadas < 80; rodadas++) {
  const p = spawnSync(process.execPath, [mat, '--run', lab], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (p.status !== 0) throw Error('MATERIALIZADOR ' + (p.stderr || '').slice(0, 200));
  res = JSON.parse(p.stdout.trim().split('\n').pop()); if (res.status !== 'CATCHING_UP') break;
}
fs.writeFileSync(path.join(lab, 'plano.json'), JSON.stringify({ dia, medidos: nomes.slice(S), aquecidos: S, estados: estados.size, aquecimento: { rodadas: rodadas + 1, ultimo: res } }, null, 1));
console.log(JSON.stringify({ dia, recibos: nomes.length, aquecidos: S, medidos: N, estados: estados.size, rodadas: rodadas + 1, status: res?.status }));
