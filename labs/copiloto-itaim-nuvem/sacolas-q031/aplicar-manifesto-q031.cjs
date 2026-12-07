'use strict';
// Aplica a mesma troca ancorada (cada âncora exatamente 1x) num instalador Q-031 (modelo, gerado ou cópia do caixa).
const fs = require('fs'), crypto = require('crypto');
const TROCAS = [
  ["const sha = t => createHash('sha256').update(t).digest('hex');\n",
   "const sha = t => createHash('sha256').update(t).digest('hex');\n" +
   "// 07/12 (D117): a 5298 confere cada arquivo de copiloto/ contra instalacao.json ao ligar. Trocar o json ou o adaptador\n" +
   "// sem atualizar a linha dele deixou a 5298 sem subir no reinício de 07/12. Por isso os dois vão pelo manifesto de\n" +
   "// partida (grava, atualiza a linha, confere; devolve tudo se a conferência falhar). Sem o módulo no caixa: para.\n" +
   "const PARTIDA = process.env.Q031_TESTE_D ? null : require('C:/Users/Tata/DeliveryOS-Ensaio/claude-0612/supervisor/manifesto-partida.cjs');\n" +
   "const gravar = (destino, buf, origem) => PARTIDA ? PARTIDA.escrever(path.resolve(destino), buf, origem) : fs.writeFileSync(destino, buf);\n"],
  ["fs.copyFileSync(ST.json, VIVO.json); fs.copyFileSync(ST.adaptador, VIVO.adaptador);",
   "gravar(VIVO.json, fs.readFileSync(ST.json), 'q031 instalar'); gravar(VIVO.adaptador, fs.readFileSync(ST.adaptador), 'q031 instalar');"],
  ["fs.writeFileSync(man[k].caminho, t);", "gravar(man[k].caminho, t, 'q031 reverter');"],
];
const [arq, bk] = process.argv.slice(2);
let s = fs.readFileSync(arq, 'utf8');
if (s.includes('const PARTIDA =')) { console.log(JSON.stringify({ arq, ja_aplicado: true })); process.exit(0); }
for (const [de, para] of TROCAS) { const n = s.split(de).length - 1; if (n !== 1) throw Error('ancora ' + n + 'x: ' + de.slice(0, 60)); s = s.replace(de, () => para); }
if (bk) fs.copyFileSync(arq, bk);
fs.writeFileSync(arq, s);
console.log(JSON.stringify({ arq, sha: crypto.createHash('sha256').update(s).digest('hex'), bytes: Buffer.byteLength(s) }));
