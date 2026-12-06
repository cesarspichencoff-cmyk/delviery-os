'use strict';
// JANELA AUTORIZADA (César, 06/12): instalar o leitor v3 em 09/12 entre 05h20 e 05h35 SP, SÓ se todos os portões passarem.
// Este vigia não decide nada: espera até 09/12 05h21 e chama `instalar-leitor-v3.cjs instalar`, que confere de novo
// (prova V3_PROVADO_EM_LABORATORIO com os 5 critérios verdadeiros, SHA da v2/config/v3/manifesto, serviço rodando, leitor
// sem falha seguida, 5298 fechada, janela 05h20–05h35), faz backup por SHA e REVERTE sozinho se o 1º lote do v3 não vier
// OK em 4 min. Fora da janela, depois dela, ou se o caixa reiniciar antes, nada é feito. Uma tentativa, nunca repete.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const A = __dirname, LOG = path.join(A, 'janela-leitor-0912.log');
const log = x => fs.appendFileSync(LOG, new Date().toISOString() + ' ' + x + '\n');
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour') + g('minute')) }; };
const DIA = process.env.JANELA_DIA || '2026-12-09', INI = 521, FIM = 528;

(async () => {
  log('inicio pid ' + process.pid + ' ' + JSON.stringify(sp()));
  while (!(sp().dia === DIA && sp().hm >= INI) && sp().dia <= DIA) await new Promise(r => setTimeout(r, 30000));
  const s = sp(); if (s.dia !== DIA || s.hm > FIM) return log('fora da janela: nada feito ' + JSON.stringify(s));
  const r = spawnSync(process.execPath, [path.join(A, 'instalar-leitor-v3.cjs'), 'instalar'], { windowsHide: true, encoding: 'utf8', timeout: 12 * 60000 });
  log('instalar codigo=' + r.status + ' (0 instalado · 2 portões recusaram · 3 revertido · 1 erro) ' + (r.stdout || '').split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 900));
})().catch(e => log('ERRO ' + e.message));
