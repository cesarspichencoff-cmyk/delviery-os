'use strict';
// ORQUESTRADOR DA ATIVAÇÃO (missão final, decisão do César 06/12): instala e ativa, em sequência, assim que a loja
// fecha (5298 sem escutar e depois das 23h10 SP), cada passo com o próprio portão e rollback, sem esperar datas.
//   P1 5397: SAC da loja (instalar-sac-loja instalar) + automações (ativar-automacoes aplicar) → UM reinício (R84 IDLE,
//      feito pelo instalador do SAC) → saúde: /nucleo/estado com vínculo, /robo/estado. Falhou: reverte os dois e reinicia.
//   P2 5195 UI: encerramento seguro, se o teste noturno com controle vermelho saiu APROVADO.
//   P3 5195: reinício do piloto (carrega os perfis gerente/líder já gravados na config) pelo recuperador oficial;
//      falhou a saúde: config de volta do backup e recupera de novo.
//   P4 leitor v3 (V3z ou a variante provada), assim que a prova da noite terminar PROVADA.
//   P5 ficha de Entregas: toda madrugada (00h05) por 7 dias roda o vigia oficial, que só instala com zero viagens ativas.
//   `agora-p1`: só o P1, já (ordem do César 06/12 19h: "pode instalar tudo agora"), com o MESMO portão R84 IDLE e a
//   mesma reversão por parte; `--sem-p1`: a noite segue de P2 em diante (o P1 já entrou).
// Log: ATIVACAO_NOITE.jsonl. Nada encerra viagem, nada toca pedido; o Teknisa não é tocado.
const fs = require('fs'), path = require('path'), net = require('net'), { spawnSync } = require('child_process');
const B = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612', SVC = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-dispatch-service-20261204';
const P = { sac: path.join(B, 'instalar-sac-loja.cjs'), ativ: path.join(B, 'automacoes', 'ativar-automacoes.cjs'), enc: path.join(B, 'entregas', 'instalar-encerramento-5195.cjs'),
  encRes: path.join(B, 'entregas', 'RESULTADO_ENCERRAMENTO_5195.json'), leitor: path.join(B, 'leitor-lab', 'instalar-leitor-v3.cjs'), leitorRes: path.join(B, 'leitor-lab', 'RESULTADO_V3.json'),
  ficha: path.join(B, 'aguardar-ficha.cjs'), recuperar: path.join(SVC, 'recuperar-entregas-itaim.cjs'), cfg5195: path.join(SVC, 'console-operacional.json') };
const LOG = path.join(B, 'ATIVACAO_NOITE.jsonl'), INICIO = Date.now();
const AGORA = process.argv[2] === 'agora-p1', SEM_P1 = process.argv.includes('--sem-p1');
const reg = (passo, r) => fs.appendFileSync(LOG, JSON.stringify({ em: new Date().toISOString(), passo, ...r }) + '\n');
const dorme = ms => new Promise(r => setTimeout(r, ms));
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour') + g('minute')) }; };
const noite = () => { const h = sp().hm; return h >= 2310 || h < 530; };
const escuta = p => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: p }); s.setTimeout(1500); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.on('timeout', () => { s.destroy(); r(false); }); });
const seguro = async () => noite() && !(await escuta(5298));
const run = (f, a, ms = 15 * 60000, cwd) => { const r = spawnSync(process.execPath, [f, ...a], { cwd: cwd || path.dirname(f), encoding: 'utf8', windowsHide: true, timeout: ms }); return { codigo: r.status, saida: ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-3).join(' | ').slice(0, 900) }; };
const get = async (u, ms = 3000) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(ms) }); return { status: r.status, j: await r.json().catch(() => null) }; } catch (e) { return { status: 0, erro: e.message }; } };
const ps = cmd => spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', cmd], { encoding: 'utf8', windowsHide: true, timeout: 60000 }).stdout || '';

async function p1() {
  const sac = run(P.sac, ['instalar']); reg('P1_sac_instalar', sac);
  const at = run(P.ativ, ['aplicar']); reg('P1_automacoes_aplicar', at);
  if (sac.codigo !== 0 && at.codigo !== 0) return reg('P1_fim', { estado: 'nada_aplicado' });
  // O reinício exige a R84 CONNECTED/IDLE (portão do instalador do SAC): tenta de novo a cada 90 s enquanto for noite.
  const reiniciar = async rot => { let rs; for (let i = 0; i < 40; i++) { rs = run(P.sac, ['reiniciar'], 10 * 60000); reg(rot, { tentativa: i + 1, ...rs }); if (rs.codigo === 0 || (!noite() && !AGORA) || (AGORA && i >= 19)) break; await dorme(AGORA ? 30000 : 90000); } return rs; };
  const rs = await reiniciar('P1_reiniciar_5397');
  if (rs.codigo !== 0) return reg('P1_fim', { estado: 'reinicio_nao_feito', nota: 'arquivos novos no disco, 5397 ainda com o código antigo (inerte: o núcleo antigo recusa o automático)' });
  // Saúde: o núcleo NOVO carregou (só ele expõe dispensaSupervisionada) e a rota do SAC responde.
  let nucOk = false, est = null, sacOk = false, sacSt = null;
  for (let i = 0; i < 36 && !(nucOk && sacOk); i++) { await dorme(5000); est = await get('http://127.0.0.1:5397/nucleo/estado');
    nucOk = at.codigo !== 0 || (est.status === 200 && est.j?.vinculo === true && est.j?.evidencia?.dispensaSupervisionada === true);
    if (sac.codigo === 0) { const s = await get('http://127.0.0.1:5397/sac', 5000); sacSt = s.status; sacOk = s.status === 200; } else sacOk = true; }
  const robo = await get('http://127.0.0.1:5397/robo/estado', 8000);
  reg('P1_saude', { nucOk, sacOk, sacStatus: sacSt, nucleo: est?.j ? { vinculo: est.j.vinculo, prontoAutomatico: est.j.prontoAutomatico, avisoAutomatico: est.j.avisoAutomatico, evidencia: est.j.evidencia } : est, robo: robo.j ? { estado: robo.j.estado ?? null, chaves: Object.keys(robo.j).slice(0, 12) } : robo });
  if (!nucOk || !sacOk) {
    const rv = {}; if (!nucOk && at.codigo === 0) rv.automacoes = run(P.ativ, ['reverter']); if (!sacOk && sac.codigo === 0) rv.sac = run(P.sac, ['reverter']);
    reg('P1_reverter', rv); await reiniciar('P1_reiniciar_apos_reverter');
  }
}
async function p2() {
  while (!fs.existsSync(P.encRes) && sp().hm !== 100) await dorme(30000);
  let r = null; try { r = JSON.parse(fs.readFileSync(P.encRes, 'utf8')); } catch {}
  reg('P2_teste', { veredito: r?.veredito ?? 'SEM_RESULTADO', limites: r?.limites, falhas: (r?.provas || []).filter(x => !x.ok) });
  if (r?.veredito === 'APROVADO') reg('P2_instalar_console', run(P.enc, ['instalar', '--fora-da-janela']));
}
async function p3() {
  const pid = ps("(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'entregas_pilot_server' } | Select-Object -ExpandProperty ProcessId) -join ','").trim();
  reg('P3_parar_piloto', { pids: pid });
  if (pid) ps('Stop-Process -Id ' + pid + ' -Force');
  await dorme(3000);
  let rec = run(P.recuperar, [], 3 * 60000, SVC), h = null;
  for (let i = 0; i < 24; i++) { h = await get('http://127.0.0.1:5195/api/health'); if (h.status === 200) break; await dorme(5000); }
  reg('P3_recuperar', { rec, saude: h.status });
  if (h.status !== 200) {
    const bks = fs.readdirSync(path.join(SVC, 'perfis-backup')).map(f => path.join(SVC, 'perfis-backup', f)).sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs);
    if (bks.length) fs.copyFileSync(bks[0], P.cfg5195);
    rec = run(P.recuperar, [], 3 * 60000, SVC); reg('P3_reverter_config', { rec, saude: (await get('http://127.0.0.1:5195/api/health')).status });
  }
}
async function p4() {
  const limite = Date.now() + 4 * 3600e3;
  const fresco = () => { try { return fs.statSync(P.leitorRes).mtimeMs > INICIO; } catch { return false; } };
  while (!fresco() && Date.now() < limite) await dorme(60000);
  let r = null; try { r = JSON.parse(fs.readFileSync(P.leitorRes, 'utf8')); } catch {}
  reg('P4_prova', { veredito: r?.veredito ?? 'SEM_RESULTADO', variante: r?.escolha?.variante, criterios: r?.criterios });
  if (r?.veredito === 'V3_PROVADO_EM_LABORATORIO' && await seguro()) reg('P4_instalar_leitor', run(P.leitor, ['instalar', '--fora-da-janela'], 12 * 60000));
}
(async () => {
  if (AGORA) { reg('agora_p1_inicio', { pid: process.pid, sp: sp() }); try { await p1(); } catch (e) { reg('P1_erro', { erro: e.message }); } return reg('agora_p1_fim', { sp: sp() }); }
  reg('inicio', { pid: process.pid, sp: sp(), semP1: SEM_P1 });
  while (!(await seguro())) await dorme(60000);
  reg('loja_fechada', { sp: sp() });
  for (const [n, f] of [...(SEM_P1 ? [] : [['P1', p1]]), ['P2', p2], ['P3', p3], ['P4', p4]]) { try { await f(); } catch (e) { reg(n + '_erro', { erro: e.message }); } }
  // P5: a ficha, uma vez por madrugada, por 7 dias (o vigia oficial só instala com zero viagens ativas).
  let feitos = new Set();
  while (Date.now() - INICIO < 8 * 24 * 3600e3) {
    const s = sp();
    if (s.hm >= 5 && s.hm < 30 && !feitos.has(s.dia) && !(await escuta(5298))) { feitos.add(s.dia); const r = run(P.ficha, [], 10 * 3600e3); reg('P5_ficha', r); }
    await dorme(60000);
  }
})().catch(e => reg('erro', { erro: e.message }));
