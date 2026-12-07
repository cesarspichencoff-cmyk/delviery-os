'use strict';
// Gera janela-salao-auto.cjs a partir de janela-salao-0812.cjs: mesmos portões, sem data fixa; o supervisor lança.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const A = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612';
const src = fs.readFileSync(path.join(A, 'janela-salao-0812.cjs'), 'utf8');
const trocas = [
  ["// Vigia da noite 06→07/12 no caixa", "// AUTO (07/12): lançada pelo supervisor entre 05h00 e 05h30 de qualquer dia até um resultado final; instala só\n// 05h20–05h35 com os mesmos portões abaixo. Gerada de janela-salao-0812.cjs por supervisor\\gerar-janela-auto.cjs.\n// Vigia da noite 06→07/12 no caixa"],
  ["'janela-salao-0812.lock'", "'janela-salao-auto.lock'"],
  ["await ate(s => s.dia >= '2026-12-08' && s.hm >= 520);", "await ate(s => s.hm >= 520 && s.hm < 1200);"],
  ["ok: s.dia === '2026-12-08' && s.hm >= 520 && s.hm <= 535 }", "ok: s.hm >= 520 && s.hm <= 535 }"],
  [": janela de 08/12', portoes", " e 07/12 (\"Conclua as instalações nas janelas programadas\"): primeira janela com todos os portões, pelo supervisor', portoes"],
  ["'inicio 0812 pid '", "'inicio auto pid '"],
];
let out = src;
for (const [de, para] of trocas) {
  const n = out.split(de).length - 1;
  if (n !== 1) throw Error('ancora ' + n + 'x: ' + de);
  out = out.replace(de, () => para);
}
const dest = path.join(A, 'janela-salao-auto.cjs');
fs.writeFileSync(dest, out);
console.log(JSON.stringify({ bytes: Buffer.byteLength(out), sha: crypto.createHash('sha256').update(out).digest('hex'), restam_0812: (out.match(/0812|2026-12-08/g) || []).length }));
