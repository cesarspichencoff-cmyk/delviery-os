'use strict';
// Espera 06/12 23h50 SP e roda UMA vez o teste noturno do encerramento portado (que confere de novo noite e 5298 fechada).
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const LOG = path.join(__dirname, 'vigia-encerramento-noite.log');
const log = x => fs.appendFileSync(LOG, new Date().toISOString() + ' ' + x + '\n');
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour') + g('minute')) }; };
(async () => {
  log('inicio pid ' + process.pid);
  while (!(sp().dia === '2026-12-06' && sp().hm >= 2350) && sp().dia === '2026-12-06') await new Promise(r => setTimeout(r, 30000));
  if (sp().dia !== '2026-12-06' && sp().hm > 300) return log('passou da hora: nada feito');
  const r = spawnSync(process.execPath, [path.join(__dirname, 'teste-encerramento-5195-noite.cjs')], { cwd: __dirname, windowsHide: true, encoding: 'utf8', timeout: 10 * 60000 });
  log('teste codigo=' + r.status + ' ' + String(r.stderr || '').slice(-400));
})().catch(e => log('ERRO ' + e.message));
