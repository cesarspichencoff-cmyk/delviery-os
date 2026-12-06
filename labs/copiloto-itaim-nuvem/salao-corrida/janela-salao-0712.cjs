// Vigia da noite 06→07/12 no caixa (oculto, trava por pid, log em janela-salao.log):
//   1) 23h40 SP de 06/12 (loja fechada; depois do fim da sonda às 23h20): laboratório da corrida com o módulo final.
//      Nunca durante o expediente: a 1ª rodada, 12h07–12h15, coincidiu com o adiamento de proteção do Salão no almoço.
//   2) Só se o veredito for PASSOU: 05h20–05h35 SP de 07/12, instalar-salao-estavel.cjs --instalar (confere, troca uma
//      linha da ponte, roda as capturas novas e desfaz sozinho se falharem). Fora disso, não instala nada.
'use strict'; const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const A = __dirname, LAB = path.join(A, 'salao-lab'), V = 'C:\\Users\\Tata\\DeliveryOS-V124-Integracao-Lab';
const LOG = path.join(A, 'janela-salao.log'), TRAVA = path.join(A, 'janela-salao.lock'), RES = path.join(LAB, 'RESULTADO_LAB_ESTAVEL.json');
const log = x => fs.appendFileSync(LOG, new Date().toISOString() + ' ' + x + '\n');
try { const p = Number(fs.readFileSync(TRAVA, 'utf8')); if (p) { process.kill(p, 0); log('JA_RODANDO ' + p); process.exit(0); } } catch {}
fs.writeFileSync(TRAVA, String(process.pid));
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour') + g('minute')) }; };
const ate = async ok => { while (!ok(sp())) await new Promise(r => setTimeout(r, 30000)); };
const roda = (cmd, args, ms) => { const r = spawnSync(cmd, args, { cwd: A, windowsHide: true, encoding: 'utf8', timeout: ms }); return { code: r.status, out: ((r.stdout || '') + (r.stderr || '')).trim().split('\n').pop()?.slice(0, 600) }; };
(async () => {
  try {
    log('inicio pid ' + process.pid + ' ' + JSON.stringify(sp()));
    await ate(s => (s.dia === '2026-12-06' && s.hm >= 2340) || s.dia >= '2026-12-07');
    if (sp().dia !== '2026-12-06') { log('passou da hora do laboratório: nada feito'); return; }
    const l = roda('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(LAB, 'rodar-lab.ps1')], 15 * 60000); log('lab ' + JSON.stringify(l));
    const v = roda(process.execPath, [path.join(LAB, 'lab-avaliar.mjs'), path.join(LAB, 'raiz'), RES], 30000); log('veredito ' + v.out);
    let r = null; try { r = JSON.parse(fs.readFileSync(RES, 'utf8')); } catch {}
    if (r?.veredito !== 'PASSOU') { log('sem instalação: veredito ' + (r?.veredito ?? 'ausente')); return; }
    if (process.argv.includes('--so-laboratorio')) { log('só laboratório: instalação fica para decisão humana'); return; }
    await ate(s => s.dia === '2026-12-07' && s.hm >= 520);
    const s = sp(); if (s.dia !== '2026-12-07' || s.hm > 535) { log('janela perdida ' + JSON.stringify(s) + ': nada feito'); return; }
    const e = roda(process.execPath, [path.join(A, 'instalar-salao-estavel.cjs'), V, path.join(LAB, 'ler-salao-estavel.mjs'), '--ensaio'], 30000); log('ensaio ' + e.code + ' ' + e.out);
    if (e.code !== 0) { log('ensaio falhou: nada feito'); return; }
    const i = roda(process.execPath, [path.join(A, 'instalar-salao-estavel.cjs'), V, path.join(LAB, 'ler-salao-estavel.mjs'), '--instalar'], 120000); log('INSTALACAO ' + i.code + ' ' + i.out);
  } catch (x) { log('ERRO ' + x.message); }
  finally { log('fim'); try { fs.rmSync(TRAVA); } catch {} }
})();
