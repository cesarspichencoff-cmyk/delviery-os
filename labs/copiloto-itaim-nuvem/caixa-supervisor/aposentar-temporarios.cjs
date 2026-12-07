'use strict';
// Encerra os vigias temporários que o supervisor substitui; só se a linha de comando bater com o esperado.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const A = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612';
const alvos = [['noite-0712.lock', 'noite-0712.cjs'], ['janela-salao-0812.lock', 'janela-salao-0812.cjs'], ['janela-salao.lock', null]];
const cmdDe = pid => { try { return cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { windowsHide: true, encoding: 'utf8', timeout: 20000 }).trim(); } catch { return ''; } };
const out = [];
for (const [trava, script] of alvos) {
  const f = path.join(A, trava); let pid = null; try { pid = Number(fs.readFileSync(f, 'utf8')); } catch { out.push({ trava, estado: 'ausente' }); continue; }
  const cmd = pid ? cmdDe(pid) : '';
  if (cmd && script && cmd.includes(script)) { try { process.kill(pid); out.push({ trava, pid, encerrado: true }); } catch (e) { out.push({ trava, pid, erro: e.code }); continue; } }
  else if (cmd) { out.push({ trava, pid, estado: 'pid reaproveitado por outro processo; não mexo', cmd: cmd.slice(0, 80) }); }
  else out.push({ trava, pid, estado: 'morto' });
  fs.renameSync(f, f + '.aposentada-' + Date.now());
}
fs.appendFileSync(path.join(A, 'supervisor', 'supervisor.log'), new Date().toISOString() + ' APOSENTADOS ' + JSON.stringify(out) + '\n');
console.log(JSON.stringify(out));
