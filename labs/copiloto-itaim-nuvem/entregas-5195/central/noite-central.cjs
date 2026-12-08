'use strict';
// Noite 07→08/12 (D120). Passos explícitos, um por chamada, cada um com seu portão:
//   node noite-central.cjs compilar   → tsc 5.5.3 do candidato compila staging/central-mapa.ts (confere SHA esperado)
//   node noite-central.cjs trocar     → loja parada → troca dos quatro códigos (D118) com envelope selado
//   node noite-central.cjs hex        → imprime o envelope em hex (cifrado; só abre com a chave do cofre do César) e o apaga
//   node noite-central.cjs chave      → confere a pública de transporte
const fs = require('fs'), path = require('path'), c = require('crypto'), { spawnSync } = require('child_process');
const A = __dirname, ST = path.join(A, 'staging');
const CAND = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\dispatch-intake-candidate-20261203';
const SUP = path.join(A, '..', 'supervisor');
const PUB = path.join(A, 'transporte-publica.txt'), ENV = path.join(A, 'envelope-0712n.json');
const ESPERADO_JS = '48fdc134ee6d0adac11ade272f42f5af057a44fd9cde5ade4820e5dd1fe864a2'; // D122 (antes 252fa933…, D120)
const sha = (f) => c.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); return Number(f.find(x => x.type === 'hour').value + f.find(x => x.type === 'minute').value); };
// --autorizado-agora: César, 07/12 ~21h ("execução imediata... sem comprometer viagens"): só o relógio sai; o núcleo parado
// fica, e quem lança confere antes que não há viagem aberta na 5195.
const lojaParada = async () => { const h = sp(); if (!process.argv.includes('--autorizado-agora') && !(h >= 2310 || h < 540)) return false; try { const x = await fetch('http://127.0.0.1:5397/nucleo/estado', { signal: AbortSignal.timeout(5000) }); const e = await x.json(); return x.status === 200 && !e.pedido && Array.isArray(e.aConferir) && e.aConferir.length === 0; } catch { return false; } };
(async () => {
  const modo = process.argv[2];
  if (modo === 'compilar') {
    const tsc = path.join(CAND, 'node_modules', 'typescript', 'bin', 'tsc');
    const r = spawnSync(process.execPath, [tsc, '--target', 'es2022', '--module', 'commonjs', '--strict', '--esModuleInterop', '--skipLibCheck', '--types', 'node', '--outDir', ST, path.join(ST, 'central-mapa.ts')], { cwd: ST, encoding: 'utf8', windowsHide: true, timeout: 120000 });
    const out = path.join(ST, 'central-mapa.js');
    const s = fs.existsSync(out) ? sha(out) : null;
    console.log(JSON.stringify({ tsc_saida: r.status, msgs: (r.stdout || '').split('\n').filter(Boolean).slice(0, 6), js: s, igual_ao_testado: s === ESPERADO_JS }));
    process.exitCode = s === ESPERADO_JS ? 0 : 2; return;
  }
  if (modo === 'chave') { console.log(JSON.stringify({ publica: fs.existsSync(PUB), sha16: fs.existsSync(PUB) ? sha(PUB).slice(0, 16) : null })); return; }
  if (modo === 'trocar') {
    if (!(await lojaParada())) { console.log(JSON.stringify({ estado: 'NAO_INICIADO', motivo: 'loja não parada' })); process.exitCode = 2; return; }
    if (fs.existsSync(ENV)) { console.log(JSON.stringify({ estado: 'NAO_INICIADO', motivo: 'envelope anterior ainda existe' })); process.exitCode = 2; return; }
    const r = spawnSync(process.execPath, [path.join(SUP, 'trocar-codigos-5195.cjs'), PUB, ENV], { cwd: SUP, encoding: 'utf8', windowsHide: true, timeout: 180000 });
    process.stdout.write(r.stdout || ''); process.exitCode = r.status; return;
  }
  if (modo === 'hex') {
    const b = fs.readFileSync(ENV); console.log(b.toString('hex')); console.log('bytes', b.length, 'sha16', c.createHash('sha256').update(b).digest('hex').slice(0, 16));
    fs.rmSync(ENV); fs.rmSync(PUB, { force: true }); return;
  }
  console.log('uso: compilar | chave | trocar | hex'); process.exitCode = 64;
})();
