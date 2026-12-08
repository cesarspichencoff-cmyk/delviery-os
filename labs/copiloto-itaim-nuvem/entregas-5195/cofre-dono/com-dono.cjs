'use strict';
// Manutenção do banco com a senha do dono vinda do cofre DPAPI (D125):
//   node C:\Users\Tata\DeliveryOS-Ensaio\cofre-dono\com-dono.cjs <ferramenta.cjs> [argumentos...]
// Ex.: node ...\com-dono.cjs C:\Users\Tata\DeliveryOS-Ensaio\pg-backup-restore.cjs <argumentos de sempre>
// A ferramenta roda como antes, na pasta de onde foi chamada; só a leitura de private-local.json ganha o campo do dono,
// em memória. Sem o cofre (outro usuário do Windows, perfil perdido), recusa: ver INSTRUCOES-COFRE-DONO.md.
const cp = require('child_process'), path = require('path');
const [alvo, ...resto] = process.argv.slice(2);
if (!alvo) { console.log('uso: node com-dono.cjs <ferramenta.cjs> [argumentos...]'); process.exit(64); }
const r = cp.spawnSync(process.execPath, ['--require', path.join(__dirname, 'injetar-dono.cjs'), path.resolve(alvo), ...resto], { stdio: 'inherit', windowsHide: true });
process.exitCode = r.status === null ? 1 : r.status;
