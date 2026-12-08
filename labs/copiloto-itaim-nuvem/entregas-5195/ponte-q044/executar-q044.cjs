'use strict';
// Q-044 (D132): conta própria da ponte para a nuvem na 5195 + ponte v3, num ato só, com prova e rollback. Roda NO CAIXA.
//
//   node executar-q044.cjs --ensaio
//        só lê: saúde da 5195, quem escuta a porta, viagens abertas, a conta da ponte, a ponte (ensaio numa cópia) e a cópia
//        da troca de códigos. Diz PRONTO ou IMPEDIDO, com os motivos.
//   node executar-q044.cjs --executar --decisao-cesar "<ref>"
//        1. recusa com viagem aberta, 5195 fora do ar ou porta com outro processo;
//        2. ponte v3 (instalar-central-volta.cjs --instalar): sem a conta, ela se comporta como a v2; nada mais muda ainda;
//        3. troca de códigos do caixa (supervisor\trocar-codigos-5195.cjs) para a versão que aceita a 5ª conta, com cópia;
//        4. emite a conta (conta-ponte-5195.cjs), religa SÓ a 5195 pelo caminho da D118 (abrir-entregas-itaim.cjs --verificar)
//           e prova: saúde 200, atendimento humano com a sessão de sempre, conta da ponte = ponte-nuvem/operador_expedicao,
//           Central 200 com ela;
//        5. qualquer falha em 4: revoga (bytes exatos de antes), religa e prova o atendimento → REVERTIDO;
//        6. depois: leitura real da ponte (--conferir), kit-0013 e supervisor, só em resumo.
//   node executar-q044.cjs --desfazer --decisao-cesar "<ref>"
//        revoga a conta, religa a 5195 e prova o atendimento. A ponte v3 sem a conta volta a ser a v2; para a ponte de antes
//        da Q-042, instalar-central-volta.cjs <lab> --desfazer.
// Nenhum código sai na tela ou no recibo: toda saída passa por limpar(), que troca qualquer código da config por [codigo].
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const SVC = process.env.SVC_5195 || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-dispatch-service-20261204';
const CFG = path.join(SVC, 'console-operacional.json');
const URL5195 = process.env.URL_5195 || 'http://127.0.0.1:5195', PORTA = Number(new URL(URL5195).port || 80);
const LAB = process.env.LAB_PONTE || 'C:\\Users\\Tata\\DeliveryOS-V124-Integracao-Lab';
const INSTALADOR = process.env.INSTALADOR_PONTE || path.join(__dirname, 'instalar-central-volta.cjs');
const TROCA = process.env.TROCA_5195 || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612\\supervisor\\trocar-codigos-5195.cjs';
const KIT = process.env.KIT_0013 || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612\\central\\retencao-0013\\kit-0013.cjs';
const SUPERV = process.env.SUPERVISOR_ESTADO || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612\\supervisor\\estado.json';
const CONTA = path.join(__dirname, 'conta-ponte-5195.cjs'), TROCA_NOVA = path.join(__dirname, 'trocar-codigos-5195.cjs');
// trocar-codigos-5195.cjs da D118 (antes da D132): só esta versão é trocada; outra fica e é relatada.
const TROCA_ANTIGA = 'ed45a25bb5b58ee237f086f6d01a57cce8629322f631c4b6da93f916a58a2dc9';
const ID = 'ponte-nuvem', PAPEL = 'operador_expedicao';
const arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; };
const modo = ['--ensaio', '--executar', '--desfazer'].find(m => process.argv.includes(m));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const esperar = ms => new Promise(r => setTimeout(r, ms));
const lerCfg = () => JSON.parse(fs.readFileSync(CFG, 'utf8').replace(/^\uFEFF/, ''));
const vistos = new Set();
const lembrar = () => { try { for (const u of lerCfg().users) if (typeof u.token === 'string' && u.token.length >= 8) vistos.add(u.token); } catch { } };
const limpar = t => { let s = String(t); for (const k of vistos) s = s.split(k).join('[codigo]'); return s; };
const recibo = { modo, em: new Date().toISOString(), decisao_cesar: arg('decisao-cesar') || null, passos: [] };
const passo = (nome, dados) => { recibo.passos.push({ nome, ...dados }); };

async function pedir(rota, token) {
  try {
    const r = await fetch(URL5195 + rota, { headers: token ? { Authorization: 'Bearer ' + token } : {}, redirect: 'error', signal: AbortSignal.timeout(5000) });
    return { status: r.status, body: await r.json().catch(() => null) };
  } catch (e) { return { status: 0, erro: e.name }; }
}
const saude = async () => (await pedir('/api/health')).status === 200;
function ps(c) { return cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', c], { windowsHide: true, encoding: 'utf8', timeout: 15000 }).stdout || ''; }
function pidDaPorta() {
  const pid = Number(ps('Get-NetTCPConnection -LocalPort ' + PORTA + ' -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess').trim());
  if (!pid) return null;
  if (!/entregas_pilot_server\.js/.test(ps('(Get-CimInstance Win32_Process -Filter "ProcessId=' + pid + '").CommandLine'))) throw new Error('PORTA_' + PORTA + '_COM_OUTRO_PROCESSO');
  return pid;
}
// O caminho da D118 (trocar-codigos-5195.cjs): para só o processo da 5195 e abre pelo abrir-entregas-itaim.cjs.
async function religar() {
  const pid = pidDaPorta();
  if (pid) process.kill(pid);
  for (let i = 0; i < 40 && await saude(); i++) await esperar(250);
  const r = cp.spawnSync(process.execPath, [path.join(SVC, 'abrir-entregas-itaim.cjs'), '--verificar'], { cwd: SVC, windowsHide: true, stdio: 'ignore', timeout: 30000 });
  for (let i = 0; i < 60; i++) { if (await saude()) return { pid_antes: pid, abrir_saida: r.status }; await esperar(500); }
  throw new Error('5195_NAO_VOLTOU');
}
function node(arq, args, cwd) {
  const r = cp.spawnSync(process.execPath, [arq, ...args], { cwd: cwd || path.dirname(arq), windowsHide: true, encoding: 'utf8', timeout: 120000 });
  let j = null; try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { }
  return { codigo: r.status, j };
}
function humano(cfg) { return cfg.users.find(u => u.role === PAPEL && u.actor_id !== ID); }
async function viagensAbertas() {
  const h = humano(lerCfg()); if (!h) return { erro: 'SEM_OPERADOR' };
  const s = await pedir('/api/snapshot', h.token);
  if (s.status !== 200 || !Array.isArray(s.body?.trips)) return { erro: 'SNAPSHOT_' + s.status };
  return { abertas: s.body.trips.filter(t => t.state !== 'encerrada').length };
}
async function provar(comPonte) {
  const cfg = lerCfg(), h = humano(cfg), m = cfg.users.find(u => u.actor_id === ID), p = {};
  const s = await pedir('/api/health'); p.saude = s.status; p.gps_production = s.body?.gps_production ?? null;
  const sh = h ? await pedir('/api/session', h.token) : { status: 0 };
  p.atendimento = sh.status === 200 && sh.body?.actor?.actor_id === h.actor_id && sh.body?.actor?.role === PAPEL;
  if (comPonte) {
    const sm = m ? await pedir('/api/session', m.token) : { status: 0 };
    p.ponte_sessao = sm.status === 200 && sm.body?.actor?.actor_id === ID && sm.body?.actor?.role === PAPEL;
    const c = m ? await pedir('/api/central/mapa', m.token) : { status: 0 };
    p.central_status = c.status; p.central_gps_active = c.body?.gps_active ?? null; p.central_viagens = Array.isArray(c.body?.trips) ? c.body.trips.length : null;
  } else p.ponte_na_config = Boolean(m);
  p.ok = p.saude === 200 && p.atendimento && (comPonte ? p.ponte_sessao && p.central_status === 200 : !m);
  return p;
}
async function verificacoes() {
  const v = {};
  if (fs.existsSync(KIT)) { const k = node(KIT, ['verificar']); v.kit_0013 = { codigo: k.codigo, ok: k.j?.ok ?? null }; } else v.kit_0013 = 'AUSENTE';
  try {
    const e = JSON.parse(fs.readFileSync(SUPERV, 'utf8')), c = Object.entries(e.componentes || {});
    v.supervisor = { ok: c.filter(([, x]) => x.ok).length, total: c.length, fora: c.filter(([, x]) => !x.ok).map(([k]) => k), alertas: (e.alertas || []).length };
  } catch { v.supervisor = 'SEM_ESTADO'; }
  return v;
}
function fim(estado, codigo = 0) {
  recibo.estado = estado; recibo.terminou = new Date().toISOString();
  const t = limpar(JSON.stringify(recibo, null, 1));
  if (modo !== '--ensaio') fs.writeFileSync(path.join(SVC, 'RECIBO_Q044_PONTE.json'), t);
  console.log(limpar(JSON.stringify(recibo)));
  process.exitCode = codigo;
}

(async () => {
  if (!modo) throw new Error('uso: --ensaio | --executar --decisao-cesar "<ref>" | --desfazer --decisao-cesar "<ref>"');
  if (modo !== '--ensaio' && !arg('decisao-cesar')) throw new Error('--decisao-cesar obrigatório');
  lembrar();
  const pre = { saude: await saude(), pid_piloto: (() => { try { return pidDaPorta() ? true : false; } catch (e) { return e.message; } })(), ...(await viagensAbertas()) };
  pre.conta = node(CONTA, ['conferir', '--config', CFG]).j?.ponte ? 'EXISTE' : 'NAO_EXISTE';
  pre.troca_caixa = !fs.existsSync(TROCA) ? 'AUSENTE' : sha(fs.readFileSync(TROCA)) === TROCA_ANTIGA ? 'D118' : sha(fs.readFileSync(TROCA)) === sha(fs.readFileSync(TROCA_NOVA)) ? 'D132' : 'OUTRA';
  passo('antes', pre);
  const impedimentos = [];
  if (!pre.saude) impedimentos.push('5195 fora do ar');
  if (pre.pid_piloto !== true) impedimentos.push('porta ' + PORTA + ': ' + pre.pid_piloto);
  if (pre.erro) impedimentos.push('resumo das viagens: ' + pre.erro);
  if (pre.abertas > 0 && modo !== '--desfazer') impedimentos.push(pre.abertas + ' viagem(ns) aberta(s): esperar a janela sem viagem');

  if (modo === '--ensaio') {
    const e = node(INSTALADOR, [LAB, '--ensaio']); passo('ponte_v3_ensaio', { codigo: e.codigo, estado: e.j?.estado ?? null, antes: e.j?.antes ?? null });
    if (e.j?.estado !== 'ENSAIO_VERIFICADO') impedimentos.push('ensaio da ponte v3: ' + (e.j?.erro || e.j?.estado || e.codigo));
    recibo.impedimentos = impedimentos; return fim(impedimentos.length ? 'IMPEDIDO' : 'PRONTO', impedimentos.length ? 1 : 0);
  }
  // Desfazer é o rollback: só não age se a porta for de outro processo (a 5195 fora do ar é motivo para religar, não para parar).
  const bloqueia = modo === '--desfazer' ? impedimentos.filter(m => /COM_OUTRO_PROCESSO/.test(m)) : impedimentos;
  if (bloqueia.length) { recibo.impedimentos = bloqueia; return fim('NAO_INICIADO', 1); }

  if (modo === '--desfazer') {
    const r = node(CONTA, ['revogar', '--config', CFG, '--decisao-cesar', arg('decisao-cesar')]); passo('revogar', { estado: r.j?.estado ?? null, exato: r.j?.bytes_de_antes_da_emissao ?? null });
    if (r.j?.estado === 'REVOGADA') passo('religar', await religar());
    const p = await provar(false); passo('prova', p);
    recibo.verificacoes = await verificacoes();
    return fim(p.ok ? 'DESFEITO' : 'DESFAZER_INCOMPLETO', p.ok ? 0 : 1);
  }

  // --executar
  const inst = node(INSTALADOR, [LAB, '--instalar']); passo('ponte_v3', { codigo: inst.codigo, estado: inst.j?.estado ?? null, antes: inst.j?.antes ?? null, depois: inst.j?.depois ?? null });
  if (inst.j?.estado !== 'INSTALADO') return fim('PARADO_NA_PONTE', 1);
  if (pre.troca_caixa === 'D118') {
    const bk = TROCA + '.antes-q044'; if (!fs.existsSync(bk)) fs.copyFileSync(TROCA, bk, fs.constants.COPYFILE_EXCL);
    const tmp = TROCA + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, fs.readFileSync(TROCA_NOVA), { flag: 'wx' }); fs.renameSync(tmp, TROCA);
    passo('troca_de_codigos', { estado: sha(fs.readFileSync(TROCA)) === sha(fs.readFileSync(TROCA_NOVA)) ? 'D132' : 'FALHOU', copia: path.basename(bk) });
  } else passo('troca_de_codigos', { estado: pre.troca_caixa, trocada: false });

  const antesBytes = fs.readFileSync(CFG);
  const em = node(CONTA, ['emitir', '--config', CFG, '--decisao-cesar', arg('decisao-cesar')]); lembrar();
  passo('emitir', { estado: em.j?.estado ?? null, token_sha256_12: em.j?.token_sha256_12 ?? null, motivo: em.j?.motivo ?? null });
  if (!['EMITIDA', 'JA_EMITIDA'].includes(em.j?.estado)) return fim('PARADO_NA_CONTA', 1);
  let prova = null;
  try { passo('religar', await religar()); prova = await provar(true); passo('prova', prova); } catch (e) { passo('falha', { erro: e.message }); }
  if (!prova || !prova.ok) {
    const r = node(CONTA, ['revogar', '--config', CFG, '--decisao-cesar', arg('decisao-cesar') + ' (rollback automático)']);
    passo('rollback_revogar', { estado: r.j?.estado ?? null, exato: r.j?.bytes_de_antes_da_emissao ?? null, config_igual_a_antes: sha(fs.readFileSync(CFG)) === sha(antesBytes) });
    try { passo('rollback_religar', await religar()); } catch (e) { passo('rollback_falha', { erro: e.message }); }
    const p = await provar(false); passo('rollback_prova', p);
    recibo.verificacoes = await verificacoes();
    return fim(p.ok ? 'REVERTIDO' : 'REVERTIDO_COM_FALHA', 1);
  }
  const c = node(INSTALADOR, [LAB, '--conferir']); passo('ponte_leitura_real', { estado: c.j?.estado ?? null, leitura: c.j?.leitura ?? null, ponte: c.j?.ponte ?? null });
  recibo.verificacoes = await verificacoes();
  fim('EXECUTADO');
})().catch(e => { recibo.erro = limpar(e.message); fim('ERRO', 1); });
