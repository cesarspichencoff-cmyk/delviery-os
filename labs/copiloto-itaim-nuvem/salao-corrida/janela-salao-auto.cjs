// AUTO (07/12): lançada pelo supervisor entre 05h00 e 05h30 de qualquer dia até um resultado final; instala só
// 05h20–05h35 com os mesmos portões abaixo. Gerada de janela-salao-0812.cjs por supervisor\gerar-janela-auto.cjs.
// Vigia da noite 06→07/12 no caixa (oculto, trava por pid, log em janela-salao.log). Autorização do César (06/12):
// instalar a correção do Salão em 07/12, 05h20–05h35, EXCLUSIVAMENTE se todas as condições abaixo valerem.
//   1) 23h40 SP de 06/12: laboratório com o módulo final (loja fechada, sonda já encerrada às 23h20).
//   2) 05h20–05h35 SP de 07/12, portões, todos obrigatórios:
//      a. veredito do laboratório = PASSOU;
//      b. loja fechada: dentro da janela e a 5298 sem escutar (ela fecha às 23h05 por desenho);
//      c. base compatível: SHA dos três originais e dos três gerados iguais aos fixados abaixo (--ensaio);
//      d. Delivery e Salão saudáveis: heartbeat do leitor RUNNING, 0 falhas, último lote OK, fresco; latest.json do
//         Salão fresco e não ERROR/adiado; últimos 10 ciclos da ponte aceitos e sem erro;
//      e. backup e rollback: o instalador grava e confere o backup; aqui se confere de novo, por SHA.
//   3) Depois: espera a ponte relançar com o código novo e mede ciclos novos contra os 2 h anteriores (ingestão
//      aceita na nuvem, Delivery e Salão, duração). Se a ponte tiver SOURCE_TIMEOUT/SOURCE_READ_FAILED/LOCAL_FAILURE,
//      ou se a aceitação ou o Delivery caírem, desfaz sozinho (--desfazer). O Salão nunca vale mais que o Delivery.
// --so-laboratorio: só o passo 1.
// --retomar (D118, lançado pelo supervisor quando acha JANELA_SALAO_EM_CURSO.json de uma janela que morreu num desligamento):
//   confere pelo --ensaio. INSTALADO com os SHA fixados e backup íntegro → retoma a medição (2 h de ciclos, mesma regra de
//   desfazer). ORIGINAL → nada mudou, NAO_INSTALADO (a próxima janela tenta). Qualquer outro estado → --desfazer e confere
//   que voltou ao ORIGINAL com os SHA fixados; se não voltar, ERRO (vira aviso à Gerência pelo supervisor).
// Desde 07/12 (D118) este arquivo é editado direto; gerar-janela-auto.cjs só reproduz a versão anterior.
'use strict'; const fs = require('fs'), path = require('path'), net = require('net'), { spawnSync, execFileSync } = require('child_process'), { createHash } = require('crypto');
const A = __dirname, LAB = path.join(A, 'salao-lab'), V = process.env.JANELA_SALAO_V || 'C:\\Users\\Tata\\DeliveryOS-V124-Integracao-Lab', MOD = path.join(LAB, 'ler-salao-estavel.mjs');
const LOG = path.join(A, 'janela-salao.log'), TRAVA = path.join(A, 'janela-salao-auto.lock'), RES = path.join(LAB, 'RESULTADO_LAB_ESTAVEL.json'), FIM = path.join(A, 'RESULTADO_JANELA_SALAO.json');
const CURSO = path.join(A, 'JANELA_SALAO_EM_CURSO.json'), RETOMAR = process.argv.includes('--retomar'), BK = path.join(V, 'backup-salao-estavel-20261207');
const fase = o => { fs.writeFileSync(CURSO + '.tmp', JSON.stringify({ ...o, pid: process.pid, em: new Date().toISOString() }, null, 1)); fs.renameSync(CURSO + '.tmp', CURSO); };
const FIXO = { originais: { 'capture-salao-only-r76.candidate.mjs': '24f8e5c76051077838526bb5a722fa9419b25875bc91b3a529b51b48db1315b9', 'capture-gestor-integrado-r77c.lab.mjs': '2aba9867971544d092075d7d632e1e502a1b7db8390bc856367a7488f87ad325', 'bridge-consolidado-window-v124.mjs': '0f2a3265bd0776f03e84538184fd669809e5ab58f38aa63276cb419102242722' },
  novos: { 'capture-salao-only-r76e.candidate.mjs': 'f1384be348ef382f2e220b609ef27b4b99a770f5660eaf28eec6c6b8f942bc97', 'capture-gestor-integrado-r77d.lab.mjs': 'b6babe9b3e5027fac4c8064a078f3070d17b74361bab3a8fcd40360d4dd28ff9', 'ler-salao-estavel.mjs': '6b3ae6e0dc62690e2f14006a97c28a36cf099d3b3a464be0d4cad6539b5bd9db' } };
if (process.env.JANELA_SALAO_FIXO) Object.assign(FIXO, JSON.parse(fs.readFileSync(process.env.JANELA_SALAO_FIXO, 'utf8'))); // só no ensaio da retomada
const log = x => fs.appendFileSync(LOG, new Date().toISOString() + ' ' + x + '\n');
const DIAG = process.argv.includes('--diagnostico');
if (!DIAG) { try { const p = Number(fs.readFileSync(TRAVA, 'utf8')); if (p) { process.kill(p, 0); log('JA_RODANDO ' + p); process.exit(0); } } catch {}
  fs.writeFileSync(TRAVA, String(process.pid)); }
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour') + g('minute')) }; };
const dorme = ms => new Promise(r => setTimeout(r, ms)), ate = async ok => { while (!ok(sp())) await dorme(30000); };
const roda = (cmd, args, ms) => { const r = spawnSync(cmd, args, { cwd: A, windowsHide: true, encoding: 'utf8', timeout: ms }); return { code: r.status, out: ((r.stdout || '') + (r.stderr || '')).trim().split('\n').pop()?.slice(0, 3000) ?? '' }; };
const h = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const escuta = porta => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: porta }); s.setTimeout(1500); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.on('timeout', () => { s.destroy(); r(false); }); });
const lojaParada = async () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const h = Number(f.find(x => x.type === 'hour').value + f.find(x => x.type === 'minute').value); if (!(h >= 2310 || h < 540)) return false; try { const x = await fetch('http://127.0.0.1:5397/nucleo/estado', { signal: AbortSignal.timeout(5000) }); const e = await x.json(); return x.status === 200 && !e.pedido && Array.isArray(e.aConferir) && e.aConferir.length === 0; } catch { return false; } };
const ciclos = (desde = 0) => { const f = path.join(V, 'health-r90-' + new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) + '.jsonl');
  try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).slice(-3000).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(x => x && x.at >= desde); } catch { return []; } };
const medir = c => { const n = c.length || 1, d = c.map(x => x.durationMs).filter(Number.isFinite).sort((a, b) => a - b);
  return { n: c.length, aceitos: +(c.filter(x => x.accepted).length / n).toFixed(3), delivery_ok: +(c.filter(x => /^OBSERVED/.test(x.delivery)).length / n).toFixed(3), salao_ok: +(c.filter(x => /^OBSERVED/.test(x.salon)).length / n).toFixed(3),
    erros: c.filter(x => x.error).reduce((m, x) => (m[x.error] = (m[x.error] || 0) + 1, m), {}), salao_motivos: c.filter(x => x.sourceSalonReason).reduce((m, x) => (m[x.sourceSalonReason] = (m[x.sourceSalonReason] || 0) + 1, m), {}),
    dur_p95: d.length ? d[Math.floor(d.length * 0.95)] : null, dur_max: d.length ? d[d.length - 1] : null }; };
// A ponte não é processo longo: a tarefa DeliveryOS-Itaim-Bridge a lança a cada 2 min (medido em 06/12). Uma execução
// iniciada depois da instalação já lê a linha nova; a tarefa não sobrepõe instâncias.
const ponteDesde = () => { try { const o = execFileSync('powershell.exe', ['-NoProfile', '-Command', "(Get-ScheduledTaskInfo -TaskName 'DeliveryOS-Itaim-Bridge').LastRunTime.ToUniversalTime().ToString('o')"], { windowsHide: true, encoding: 'utf8', timeout: 20000 }); return o.split('\n').map(s => Date.parse(s.trim())).filter(Number.isFinite); } catch { return []; } };
const saude = () => { const r = {};
  try { const hb = JSON.parse(fs.readFileSync('C:\\ProgramData\\TataComandaReader\\state\\reader-heartbeat-v1.json', 'utf8')); const idade = (Date.now() - Date.parse(hb.written_at)) / 1000;
    r.delivery = { idade_s: Math.round(idade), state: hb.state, falhas: hb.consecutive_failures, lote: hb.last_batch?.outcome, poll_errors: hb.last_batch?.poll_errors };
    r.delivery.ok = idade <= 20 && hb.state === 'RUNNING' && hb.consecutive_failures === 0 && hb.last_batch?.outcome === 'OK' && hb.last_batch?.poll_errors === 0; } catch (e) { r.delivery = { ok: false, erro: e.message }; }
  try { const l = JSON.parse(fs.readFileSync('C:\\Users\\Tata\\TATA-ITAIM-SALAO-ANALISE\\salao-live-v113-shadow\\latest.json', 'utf8')); const idade = (Date.now() - Date.parse(l.observed_at)) / 1000;
    r.salao = { idade_s: Math.round(idade), state: l.state ?? l.status ?? null, reason: l.reason ?? null }; r.salao.ok = idade <= 120 && !/ERROR|DEFERRED/.test(String(r.salao.state)); } catch (e) { r.salao = { ok: false, erro: e.message }; }
  const c = ciclos(Date.now() - 15 * 60000).slice(-10); r.ponte = { ultimos: c.length, aceitos: c.filter(x => x.accepted).length, erros: c.filter(x => x.error).length };
  r.ponte.ok = c.length >= 5 && r.ponte.aceitos === c.length && r.ponte.erros === 0; return r; };
const resultado = o => { fs.writeFileSync(FIM, JSON.stringify(o, null, 1)); log('RESULTADO ' + JSON.stringify(o).slice(0, 1500)); try { fs.rmSync(CURSO, { force: true }); } catch {} };
const iguais = (a, b) => !!a && Object.entries(b).every(([k, x]) => a[k] === x);
const ensaio = () => { const e = roda(process.execPath, [path.join(A, 'instalar-salao-estavel.cjs'), V, MOD, '--ensaio'], 60000); let j = null; try { j = JSON.parse(e.out); } catch {} return { code: e.code, j }; };
const backupOk = () => Object.entries(FIXO.originais).every(([n, x]) => fs.existsSync(path.join(BK, n)) && h(path.join(BK, n)) === x);
// Mede ciclos desde `efetivo` contra a linha de base; desfaz se piorar. `fim` diz quando basta.
async function medirAte(R, efetivo, fim) {
  for (;;) {
    const c = ciclos(efetivo), m = medir(c), b = R.linha_de_base; R.depois = m;
    const graves = ['SOURCE_TIMEOUT', 'SOURCE_READ_FAILED', 'LOCAL_FAILURE'].reduce((n, k) => n + (m.erros[k] || 0), 0);
    const piorou = c.length >= 10 && (graves > 0 || m.aceitos < b.aceitos - 0.05 || m.delivery_ok < b.delivery_ok - 0.10);
    if (piorou) { R.desfeito = roda(process.execPath, [path.join(A, 'instalar-salao-estavel.cjs'), V, MOD, '--desfazer'], 60000); return resultado({ ...R, estado: 'DESFEITO_POR_REGRESSAO', graves }); }
    if (fim(c)) return resultado({ ...R, estado: 'INSTALADO_E_MEDIDO' });
    await dorme(120000);
  }
}
(async () => {
  const R = { autorizacao: 'César, 06/12 (instalar 05h20–05h35 só com todas as condições) e 07/12 ("Conclua a instalação do Salão") e 07/12 ("Conclua as instalações nas janelas programadas"): primeira janela com todos os portões, pelo supervisor', portoes: {} };
  try {
    if (DIAG) { // só leitura: avalia os portões agora, sem laboratório e sem instalar
      const e = roda(process.execPath, [path.join(A, 'instalar-salao-estavel.cjs'), V, MOD, '--ensaio'], 60000); let ens = null; try { ens = JSON.parse(e.out); } catch {}
      const iguais = (a, b) => !!a && Object.entries(b).every(([k, x]) => a[k] === x);
      console.log(JSON.stringify({ hora: sp(), porta_5298_escutando: await escuta(5298), base_ok: e.code === 0 && iguais(ens?.originais, FIXO.originais) && iguais(ens?.novos, FIXO.novos), saude: saude(), ultimas_2h: medir(ciclos(Date.now() - 2 * 3600000)), ponte_desde: ponteDesde().map(x => new Date(x).toISOString()) }));
      return;
    }
    if (RETOMAR) {
      let cur = null; try { cur = JSON.parse(fs.readFileSync(CURSO, 'utf8')); } catch {}
      if (!cur) { log('retomar: nada em curso'); return; }
      let fimAnt = null; try { fimAnt = JSON.parse(fs.readFileSync(FIM, 'utf8')); } catch {}
      if (fimAnt && Date.parse(fimAnt.em || 0) > Date.parse(cur.em)) { fs.rmSync(CURSO, { force: true }); log('retomar: resultado já gravado'); return; }
      Object.assign(R, cur.R || {}); R.retomada = { em: new Date().toISOString(), fase: cur.fase, de: cur.em };
      log('retomar ' + JSON.stringify(R.retomada));
      const e = ensaio(), integro = e.code === 0 && e.j?.estado_antes === 'INSTALADO' && iguais(e.j?.novos, FIXO.novos) && backupOk();
      R.retomada.estado = e.j?.estado_antes ?? null; R.retomada.integro = integro;
      if (integro && R.linha_de_base) {
        let efetivo = cur.efetivo || null; if (!efetivo) { const t = ponteDesde().filter(x => x > cur.antes); if (t.length) efetivo = Math.min(...t); }
        if (!efetivo) { log('retomar: aguardando a ponte relançar'); const ini = Date.now(); while (!efetivo && Date.now() - ini < 3 * 3600e3) { await dorme(60000); const t = ponteDesde().filter(x => x > cur.antes); if (t.length) efetivo = Math.min(...t); } }
        if (!efetivo) return resultado({ ...R, estado: 'INSTALADO_SEM_EFEITO_MEDIDO', motivo: 'retomada: a ponte não relançou em 3 h' });
        R.efetivo_desde = new Date(efetivo).toISOString(); fase({ fase: 'medindo', antes: cur.antes, efetivo, R });
        return medirAte(R, efetivo, c => c.length >= 60);
      }
      if (e.code === 0 && e.j?.estado_antes === 'ORIGINAL' && iguais(e.j?.originais, FIXO.originais)) return resultado({ ...R, estado: 'NAO_INSTALADO', motivo: 'interrompido por desligamento antes de instalar; base original conferida; a próxima janela tenta' });
      R.desfeito = roda(process.execPath, [path.join(A, 'instalar-salao-estavel.cjs'), V, MOD, '--desfazer'], 60000);
      const e2 = ensaio(), voltou = e2.code === 0 && e2.j?.estado_antes === 'ORIGINAL' && iguais(e2.j?.originais, FIXO.originais);
      return resultado(voltou ? { ...R, estado: 'NAO_INSTALADO', motivo: 'interrompido por desligamento (' + cur.fase + '); desfeito e base original conferida; a próxima janela tenta' } : { ...R, estado: 'ERRO', erro: 'retomada: desfazer não devolveu a base original', depois: e2.j?.estado_antes ?? null });
    }
    log('inicio auto pid ' + process.pid + ' ' + JSON.stringify(sp()));
    // 08/12: sem laboratório novo. Vale o de 06/12 23h45 (PASSOU; módulo com o mesmo SHA, conferido no portão c).
    let v = null; try { v = JSON.parse(fs.readFileSync(RES, 'utf8')); } catch {}
    R.portoes.laboratorio = v?.veredito ?? 'AUSENTE'; R.laboratorio = v;
    if (v?.veredito !== 'PASSOU') return resultado({ ...R, estado: 'NAO_INSTALADO', motivo: 'laboratório não passou' });
    if (process.argv.includes('--so-laboratorio')) return resultado({ ...R, estado: 'SO_LABORATORIO' });
    await ate(s => s.hm >= 520 && s.hm < 1200);
    let s = sp(); R.portoes.janela = { ...s, ok: s.hm >= 520 && s.hm <= 535 };
    R.portoes.loja_fechada = { porta_5298_escutando: await escuta(5298) }; R.portoes.loja_fechada.ok = R.portoes.janela.ok && (await lojaParada());
    const e = roda(process.execPath, [path.join(A, 'instalar-salao-estavel.cjs'), V, MOD, '--ensaio'], 60000); let ens = null; try { ens = JSON.parse(e.out); } catch {}
    R.portoes.base = { ok: e.code === 0 && ens?.estado_antes === 'ORIGINAL' && iguais(ens?.originais, FIXO.originais) && iguais(ens?.novos, FIXO.novos) && Object.values(ens?.sintaxe ?? {}).every(Boolean), estado: ens?.estado_antes ?? null, code: e.code };
    R.portoes.saude = saude(); R.portoes.saude.ok = R.portoes.saude.delivery.ok && R.portoes.saude.salao.ok && R.portoes.saude.ponte.ok;
    const falhou = Object.entries(R.portoes).filter(([k, x]) => k !== 'laboratorio' && !x.ok).map(([k]) => k);
    if (falhou.length) return resultado({ ...R, estado: 'NAO_INSTALADO', motivo: 'portões: ' + falhou.join(', ') });
    s = sp(); if (s.hm > 535) return resultado({ ...R, estado: 'NAO_INSTALADO', motivo: 'janela acabou durante os portões' });
    const antes = Date.now(); R.linha_de_base = medir(ciclos(antes - 2 * 3600000));
    fase({ fase: 'instalando', antes, R });
    const i = roda(process.execPath, [path.join(A, 'instalar-salao-estavel.cjs'), V, MOD, '--instalar'], 120000); let ins = null; try { ins = JSON.parse(i.out); } catch {}
    R.instalacao = { code: i.code, estado: ins?.estado_depois ?? null, antes: ins?.antes ?? null, depois: ins?.depois ?? null, ponte_depois: ins?.ponte_depois ?? null };
    R.backup = { ok: backupOk(), pasta: BK };
    if (i.code !== 0 || ins?.estado_depois !== 'INSTALADO') return resultado({ ...R, estado: 'NAO_INSTALADO_OU_DESFEITO', motivo: 'instalador' });
    if (!R.backup.ok) { R.desfeito = roda(process.execPath, [path.join(A, 'instalar-salao-estavel.cjs'), V, MOD, '--desfazer'], 60000); return resultado({ ...R, estado: 'DESFEITO', motivo: 'backup não confere' }); }
    fase({ fase: 'medindo', antes, R });
    log('instalado; aguardando a ponte relançar');
    let efetivo = null; while (!efetivo && sp().hm < 945) { const t = ponteDesde().filter(x => x > antes); if (t.length) efetivo = Math.min(...t); else await dorme(30000); }
    if (!efetivo) return resultado({ ...R, estado: 'INSTALADO_SEM_EFEITO_MEDIDO', motivo: 'a ponte não relançou até 09h45; a sonda e a próxima sessão medem' });
    R.efetivo_desde = new Date(efetivo).toISOString(); fase({ fase: 'medindo', antes, efetivo, R });
    return medirAte(R, efetivo, c => c.length >= 120 || sp().hm >= 945);
  } catch (x) { log('ERRO ' + x.message); try { resultado({ ...R, estado: 'ERRO', erro: x.message }); } catch {} }
  finally { if (!DIAG) { log('fim'); try { fs.rmSync(TRAVA); } catch {} } }
})();
