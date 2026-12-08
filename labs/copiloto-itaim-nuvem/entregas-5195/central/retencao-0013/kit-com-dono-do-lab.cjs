'use strict';
// Q-041 (08/12): roda o kit-0013 com a senha do dono que a PREPARAÇÃO DO LABORATÓRIO gerou e guardou no caixa
// (tools/windows-local-lab/prepare-local.cjs → private-local.json, campo `admin`; o mesmo valor do pwfile do cluster
// 55436). É a credencial que o inventário do caixa já declara como meio do dono (`local-control.cjs migrate`,
// `pg-backup-restore.cjs`). O kit não muda: a senha vai do arquivo direto para o stdin dele, que não ecoa.
// Nunca é impressa, gravada em outro lugar nem passada por argumento ou variável de ambiente.
//   node kit-com-dono-do-lab.cjs conferir   → só leitura: a senha do laboratório abre o banco do Itaim?
//   node kit-com-dono-do-lab.cjs aplicar    → o mesmo ato do "Ativar banco do GPS.cmd" (portão, backup, 0013, ...)
// Teste: --raiz DIR --kit ARQ.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const modo = process.argv[2];
const RAIZ = arg('raiz', 'C:\\Users\\Tata\\DeliveryOS-Ensaio');
const KIT = arg('kit', path.join(__dirname, 'kit-0013.cjs'));
const NOME = 'private-local.json';

function achar(dir, prof, out = []) {
  let itens; try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of itens) {
    const p = path.join(dir, e.name);
    if (e.isFile() && e.name === NOME) out.push(p);
    else if (e.isDirectory() && prof > 0 && !/^(node_modules|\.git|data|logs|backup)/i.test(e.name)) achar(p, prof - 1, out);
  }
  return out;
}

function main() {
  if (!['conferir', 'aplicar'].includes(modo)) { console.log('uso: node kit-com-dono-do-lab.cjs conferir|aplicar'); return 2; }
  const achados = achar(RAIZ, 3);
  if (achados.length !== 1) { console.log(`NADA FOI ALTERADO: esperado 1 ${NOME} do laboratório em ${RAIZ}, achados ${achados.length}.`); return 2; }
  let senha;
  try { senha = JSON.parse(fs.readFileSync(achados[0], 'utf8')).admin; } catch { senha = undefined; }
  if (typeof senha !== 'string' || !/^[0-9a-f]{32,128}$/.test(senha)) { console.log('NADA FOI ALTERADO: o arquivo do laboratório não tem o campo do dono no formato gerado pela preparação.'); return 2; }
  console.log(`Dono do banco pela preparação do laboratório: ${path.dirname(achados[0])} (valor não exibido).`);
  const r = cp.spawnSync(process.execPath, [KIT, modo], { cwd: path.dirname(KIT), input: senha + '\n', stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
  senha = null;
  return r.status === null ? 1 : r.status;
}
process.exitCode = main();
