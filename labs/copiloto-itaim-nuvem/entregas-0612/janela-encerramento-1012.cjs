'use strict';
// JANELA: instalar o console portado (encerramento administrativo seguro) em 10/12 entre 05h20 e 05h35 SP, uma tentativa,
// SÓ se instalar-encerramento-5195.cjs aprovar todos os portões (teste noturno APROVADO com os mesmos SHA, loja fechada,
// 5195 servindo o original). Uma mudança por janela: 07/12 Salão, 08/12 SAC, 09/12 leitor v3, 10/12 esta.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const A = __dirname, LOG = path.join(A, 'janela-encerramento-1012.log');
const log = x => fs.appendFileSync(LOG, new Date().toISOString() + ' ' + x + '\n');
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour') + g('minute')) }; };
const DIA = '2026-12-10', INI = 522, FIM = 530;
(async () => {
  log('inicio pid ' + process.pid + ' ' + JSON.stringify(sp()));
  while (!(sp().dia === DIA && sp().hm >= INI) && sp().dia <= DIA) await new Promise(r => setTimeout(r, 30000));
  const s = sp(); if (s.dia !== DIA || s.hm > FIM) return log('fora da janela: nada feito ' + JSON.stringify(s));
  const r = spawnSync(process.execPath, [path.join(A, 'instalar-encerramento-5195.cjs'), 'instalar'], { cwd: A, windowsHide: true, encoding: 'utf8', timeout: 5 * 60000 });
  log('instalar codigo=' + r.status + ' (0 instalado · 2 portões recusaram · 3 revertido · 1 erro) ' + (r.stdout || '').split('\n').filter(Boolean).slice(-2).join(' | ').slice(0, 900));
})().catch(e => log('ERRO ' + e.message));
