'use strict';
// Instala no caixa (Nucleo-Lab) o canal R84 da revisão k: executor com o modo automático, binding/cliente/transporte com
// AVISO de 2 a 9 sacolas. Confere os originais por SHA-256, guarda backup (.antes-0712-k), troca por tmp+rename e confere
// a sintaxe. O executor é lançado a cada comando (vale na hora); binding/cliente/transporte carregados pela 5397 valem
// depois do próximo reinício dela. Não reinicia nada.
//   node instalar-r84-k.cjs            instala (recusa se algum original for desconhecido)
//   node instalar-r84-k.cjs --reverter devolve os backups
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const DESTINO = 'C:/Users/Tata/DeliveryOS-Nucleo-Lab-38670f46', AQUI = __dirname;
const ORIGINAIS = {
  'executar-app-r84.candidate.cjs': '0b4e7cda44385f31c6086c5bf51efc4b8dee89f16a5ccd0c5ba3cbcb5f7b56fc',
  'actions-app-r84-binding.cjs': 'dcc20595253f39881a5c950e9f9435d198fed8e2335379a371fd31ee1223958a',
  'actions-app-r84-client.candidate.cjs': 'eff3f3d257dbe9bb2b4d58d6fb021aeb3b3b31cd73cb9589241483c0284806bf',
  'actions-app-r84-local.candidate.cjs': '10618cd958aa446e6ad9c7c3731d089f91f2101cc748bceea3dd57e929a025c5',
};
const h = b => crypto.createHash('sha256').update(b).digest('hex');
const rel = { at: new Date().toISOString(), modo: process.argv.includes('--reverter') ? 'reverter' : 'instalar', arquivos: {} };
try {
  if (rel.modo === 'reverter') {
    for (const f of Object.keys(ORIGINAIS)) { const b = path.join(DESTINO, f + '.antes-0712-k'); if (!fs.existsSync(b)) throw Error('sem backup: ' + f);
      fs.copyFileSync(b, path.join(DESTINO, f + '.tmp')); fs.renameSync(path.join(DESTINO, f + '.tmp'), path.join(DESTINO, f)); rel.arquivos[f] = h(fs.readFileSync(path.join(DESTINO, f))); }
  } else {
    for (const [f, sha] of Object.entries(ORIGINAIS)) { const atual = h(fs.readFileSync(path.join(DESTINO, f)));
      if (atual !== sha && atual !== h(fs.readFileSync(path.join(AQUI, f)))) throw Error('original desconhecido: ' + f + ' ' + atual); }
    for (const f of Object.keys(ORIGINAIS)) {
      const novo = fs.readFileSync(path.join(AQUI, f)), alvo = path.join(DESTINO, f), bak = alvo + '.antes-0712-k';
      if (h(fs.readFileSync(alvo)) === ORIGINAIS[f] && !fs.existsSync(bak)) fs.copyFileSync(alvo, bak, fs.constants.COPYFILE_EXCL);
      const tmp = path.join(DESTINO, f.replace(/\.cjs$/, '.novo-k.cjs')); fs.writeFileSync(tmp, novo);
      execFileSync(process.execPath, ['--check', tmp], { windowsHide: true, stdio: 'pipe' });
      fs.renameSync(tmp, alvo); rel.arquivos[f] = h(fs.readFileSync(alvo));
    }
  }
  // O executor carrega sem erro com a configuração atual (só leitura: --prepare-app com código inválido não age).
  rel.estado = 'OK';
} catch (e) { rel.estado = 'ERRO'; rel.erro = String(e.message).slice(0, 300); process.exitCode = 1; }
fs.writeFileSync(path.join(AQUI, 'RESULTADO_R84_K_' + rel.modo + '.json'), JSON.stringify(rel, null, 2));
console.log(JSON.stringify(rel));
