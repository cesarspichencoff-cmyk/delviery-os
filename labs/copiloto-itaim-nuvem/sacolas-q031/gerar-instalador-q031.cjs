#!/usr/bin/env node
'use strict';
// Gera sacolas-q031/instalar-q031-caixa.cjs: o instalador do caixa leva só os trechos alterados do motor (hunks do
// git), não o motor inteiro; no caixa ele reconstrói tudo a partir do que está instalado e confere SHA-256 de cada
// resultado contra o que foi gerado e testado aqui. Uso: node gerar-instalador-q031.cjs <checkout-academia> <dist-atual>
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const [academia, dist] = process.argv.slice(2);
const BASE = '6396427220b5eb2e2d1a570ef58437a4d302ff49';
const git = (...a) => execFileSync('git', ['-C', academia, ...a], { maxBuffer: 64 << 20 }).toString('utf8');
const sha = t => createHash('sha256').update(t, 'utf8').digest('hex');
const antes = git('show', BASE + ':lib/packaging-current.js'), depois = git('show', 'HEAD:lib/packaging-current.js');
const diff = git('diff', '-U3', '--no-color', BASE, 'HEAD', '--', 'lib/packaging-current.js').split('\n');
const hunks = []; let h = null;
for (const l of diff) {
  if (l.startsWith('@@')) { h = { de: [], para: [] }; hunks.push(h); continue; }
  if (!h || l.startsWith('\\')) continue;
  if (l.startsWith(' ')) { h.de.push(l.slice(1)); h.para.push(l.slice(1)); }
  else if (l.startsWith('-')) h.de.push(l.slice(1));
  else if (l.startsWith('+')) h.para.push(l.slice(1));
}
const pares = hunks.map(x => [x.de.join('\n'), x.para.join('\n')]);
let teste = antes; for (const [d, p] of pares) { if (teste.split(d).length !== 2) throw Error('hunk ambíguo'); teste = teste.replace(d, () => p); }
if (teste !== depois) throw Error('hunks não reproduzem o motor novo');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'q031-'));
const out = execFileSync(process.execPath, [path.join(__dirname, 'montar-candidato-caixa.cjs'), academia, 'HEAD', dist, tmp]).toString();
const esperado = JSON.parse(out);
const ponte = fs.readFileSync(path.join(__dirname, 'ponte-nomes-academia.mjs'), 'utf8');
const montarBruto = fs.readFileSync(path.join(__dirname, 'montar-candidato-caixa.cjs'), 'utf8');
const montar = montarBruto.startsWith('#!') ? montarBruto.slice(montarBruto.indexOf('\n') + 1) : montarBruto; // sem shebang: vira corpo de função
const corpo = fs.readFileSync(path.join(__dirname, 'instalar-q031-caixa.modelo.cjs'), 'utf8')
  .replace('__PARES__', () => JSON.stringify(pares))
  .replace('__ESPERADO__', () => JSON.stringify({ commit: esperado.commit, blob: git('rev-parse', 'HEAD:lib/packaging-current.js').trim(), motor: sha(depois), json: esperado.json_sha256, adaptador: esperado.adaptador_sha256, ponte: sha(ponte) }))
  .replace('__PONTE__', () => JSON.stringify(ponte))
  .replace('__MONTAR__', () => JSON.stringify(montar));
fs.writeFileSync(path.join(__dirname, 'instalar-q031-caixa.cjs'), corpo);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(JSON.stringify({ hunks: pares.length, bytes: corpo.length, ...esperado }));
