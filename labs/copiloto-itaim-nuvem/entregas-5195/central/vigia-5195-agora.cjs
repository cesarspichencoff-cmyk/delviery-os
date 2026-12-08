'use strict';
// Execução imediata autorizada pelo César (07/12 ~21h). A 5195 só é mexida com: nenhuma viagem aberta (nem pending_sync)
// pelos dois perfis da leitura do instalador da ficha, e o núcleo 5397 parado. Ordem: compilar (SHA testado) → central →
// re-conferir viagens → trocar os 4 códigos (envelope selado). Nunca encerra viagem. Saída sem segredo em vigia-5195.log.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const A = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612', C = path.join(A, 'central');
const LOG = path.join(C, 'vigia-5195.log'), TRAVA = path.join(C, 'vigia-5195.lock');
const log = (x) => fs.appendFileSync(LOG, new Date().toISOString() + ' ' + (typeof x === 'string' ? x : JSON.stringify(x)) + '\n');
try { const p = Number(fs.readFileSync(TRAVA, 'utf8')); if (p) { process.kill(p, 0); log('JA_RODANDO ' + p); process.exit(0); } } catch {}
fs.writeFileSync(TRAVA, String(process.pid));
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const roda = (args, ms) => { const r = cp.spawnSync(process.execPath, args, { cwd: C, encoding: 'utf8', windowsHide: true, timeout: ms }); return { code: r.status, out: ((r.stdout || '') + (r.stderr || '')).replace(/[A-Za-z0-9+/=_-]{40,}/g, '<x>').trim().split('\n').slice(-6).join(' | ').slice(0, 1500) }; };
const viagens = () => { const r = cp.spawnSync(process.execPath, [path.join(A, 'ficha-ativa.cjs')], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  try { const j = JSON.parse(r.stdout); const u = [j.usuario0, j.lider_ou_gerente]; const ok = u.every(x => x && x.status === 200 && x.ativas_regra_instalador === 0 && x.pending_sync === 0);
    return { ok, abertas: u.map(x => x ? x.ativas_regra_instalador : null), pendentes: u.map(x => x ? x.pending_sync : null), por_estado: j.usuario0 && j.usuario0.trips_por_estado }; } catch (e) { return { ok: false, erro: 'leitura' }; } };
const nucleo = async () => { try { const x = await fetch('http://127.0.0.1:5397/nucleo/estado', { signal: AbortSignal.timeout(5000) }); const e = await x.json(); return x.status === 200 && !e.pedido && Array.isArray(e.aConferir) && e.aConferir.length === 0; } catch { return false; } };
(async () => {
  try {
    log('inicio pid ' + process.pid);
    const comp = roda([path.join(C, 'noite-central.cjs'), 'compilar'], 180000); log({ passo: 'compilar', ...comp });
    if (comp.code !== 0) { log('PARADO: compilação diferente da testada'); return; }
    const fim = Date.now() + 8 * 3600e3; let ult = '';
    for (;;) {
      if (Date.now() > fim) { log('PARADO: 8 h sem a 5195 ociosa'); return; }
      const v = viagens(), n = await nucleo(), s = JSON.stringify({ v, n });
      if (s !== ult) { log({ passo: 'portao', viagens: v, nucleo_parado: n }); ult = s; }
      if (v.ok && n) break;
      await dorme(60000);
    }
    const ins = roda([path.join(C, 'instalar-central-5195.cjs'), 'instalar', '--autorizado-agora'], 10 * 60000); log({ passo: 'central', ...ins });
    let res = null; try { res = JSON.parse(fs.readFileSync(path.join(C, 'RESULTADO_CENTRAL_5195.json'), 'utf8')); } catch {}
    log({ passo: 'central_resultado', estado: res && (res.estado || res.veredito), em: res && res.em });
    const v2 = viagens(), n2 = await nucleo(); log({ passo: 'portao_troca', viagens: v2, nucleo_parado: n2 });
    if (!(v2.ok && n2)) { log('TROCA_ADIADA: viagem ou pedido apareceu; a vigia volta a esperar'); for (;;) { await dorme(60000); const v3 = viagens(), n3 = await nucleo(); if (v3.ok && n3) break; if (Date.now() > fim) { log('PARADO: troca sem janela ociosa em 8 h'); return; } } }
    const tr = roda([path.join(C, 'noite-central.cjs'), 'trocar', '--autorizado-agora'], 5 * 60000); log({ passo: 'trocar', ...tr });
    log('FIM');
  } catch (e) { log('ERRO ' + e.message); }
  finally { try { fs.rmSync(TRAVA); } catch {} }
})();
