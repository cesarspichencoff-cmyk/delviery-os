'use strict';
// Instala no caixa o supervisor 09/12-ae (Delivery no expediente). Só troca supervisor-itaim.cjs; a tarefa, o .vbs, o
// manifesto e o resto ficam como estão. O leitor e a ponte não são tocados.
//   node instalar-supervisor-ae.cjs <pasta-do-pacote>                  confere (nada muda)
//   node instalar-supervisor-ae.cjs <pasta-do-pacote> --aplicar        backup + troca atômica + conferência
//   node instalar-supervisor-ae.cjs <pasta-do-pacote> --desfazer <backup>
// Só depois das 23h05 (regra do César: nada no caixa no expediente).
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const VIVO = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612\\supervisor\\supervisor-itaim.cjs';
const TRAVA = path.join(path.dirname(VIVO), 'supervisor.lock');
const ANTES = 'ecca9f65ad10dde0f19dbff29da25c4622da2b5bffda1a8ea78484bb722fbe00';
const DEPOIS = '419ff403c28da7a40d9da173226d6d53fd0449d9cc0a0be35a7e5581d1825101';
const BK = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0912\\supervisor-rollback';
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const [pasta, modo, arg] = process.argv.slice(2);
const sai = (o, c = 0) => { console.log(JSON.stringify(o)); process.exit(c); };
if (!pasta) sai({ erro: 'USO' }, 2);
const novo = path.join(pasta, 'supervisor-itaim.cjs');
const hm = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(Date.now()).replace(':', ''));
const noite = hm >= 2305 || hm < 600;
const exporta = f => { const r = cp.spawnSync(process.execPath, ['-e', 'const S=require(process.argv[1]);process.stdout.write(String(typeof S.decidirDeliveryExpediente))', f], { encoding: 'utf8', windowsHide: true, timeout: 20000 }); return r.stdout.trim(); };
const ocupado = () => { try { const p = Number(fs.readFileSync(TRAVA, 'utf8')); if (!p) return false; try { process.kill(p, 0); return true; } catch { return false; } } catch { return false; } };
if (modo === '--desfazer') {
  if (!noite) sai({ erro: 'SO_DEPOIS_DAS_23H05' }, 3);
  const b = path.join(arg || '', 'supervisor-itaim.cjs'); if (!fs.existsSync(b) || sha(b) !== ANTES) sai({ erro: 'BACKUP_NAO_CONFERE' }, 4);
  const tmp = VIVO + '.volta'; fs.copyFileSync(b, tmp); fs.renameSync(tmp, VIVO);
  sai({ estado: sha(VIVO) === ANTES ? 'DESFEITO' : 'DESFEITO_NAO_CONFERE', sha: sha(VIVO).slice(0, 12) }, sha(VIVO) === ANTES ? 0 : 5);
}
const vivoSha = fs.existsSync(VIVO) ? sha(VIVO) : null, novoSha = fs.existsSync(novo) ? sha(novo) : null;
const conf = { vivo: vivoSha && vivoSha.slice(0, 12), vivo_e_antes: vivoSha === ANTES, ja_instalado: vivoSha === DEPOIS, pacote_confere: novoSha === DEPOIS, pacote_exporta: novoSha === DEPOIS ? exporta(novo) === 'function' : false, noite, ocupado: ocupado() };
if (modo !== '--aplicar') sai({ estado: 'CONFERENCIA', ...conf });
if (conf.ja_instalado) sai({ estado: 'JA_INSTALADO', ...conf });
if (!noite) sai({ estado: 'RECUSADO', motivo: 'SO_DEPOIS_DAS_23H05', ...conf }, 3);
if (!conf.vivo_e_antes || !conf.pacote_confere || !conf.pacote_exporta) sai({ estado: 'RECUSADO', motivo: 'SHA_OU_PACOTE', ...conf }, 4);
for (let i = 0; i < 40 && ocupado(); i++) cp.spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},3000)'], { windowsHide: true });
if (ocupado()) sai({ estado: 'RECUSADO', motivo: 'PASSADA_EM_CURSO', ...conf }, 6);
const dir = path.join(BK, new Date().toISOString().replace(/[:.]/g, '-')); fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync(VIVO, path.join(dir, 'supervisor-itaim.cjs')); if (sha(path.join(dir, 'supervisor-itaim.cjs')) !== ANTES) sai({ estado: 'RECUSADO', motivo: 'BACKUP_NAO_CONFERE' }, 4);
const tmp = VIVO + '.novo'; fs.copyFileSync(novo, tmp); if (sha(tmp) !== DEPOIS) { fs.unlinkSync(tmp); sai({ estado: 'RECUSADO', motivo: 'COPIA_NAO_CONFERE' }, 4); }
fs.renameSync(tmp, VIVO);
const ok = sha(VIVO) === DEPOIS && exporta(VIVO) === 'function';
if (!ok) { fs.copyFileSync(path.join(dir, 'supervisor-itaim.cjs'), VIVO + '.volta'); fs.renameSync(VIVO + '.volta', VIVO); sai({ estado: 'REVERTIDO', backup: dir, sha: sha(VIVO).slice(0, 12) }, 7); }
sai({ estado: 'INSTALADO', backup: dir, sha: DEPOIS.slice(0, 12), proxima: 'conferir supervisor\\estado.json: componentes.delivery_expediente na próxima passada (5 min)' });
