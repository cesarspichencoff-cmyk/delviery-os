'use strict';
// D123 — ficha de pedido (P5) integrada ao Entregas atual da 5195. Incremental: nada é reconstruído.
//   node integrar-p5.cjs montar     → confere o pacote P5 verificado (qa.json) e a base; compõe o servidor:
//                                     servidor P5 + o MESMO patch da Central (instalar-central-5195.cjs) + condição /console/
//                                     dos dois avisos do console (Leitura de comandas, Ensaio·Copiloto); node --check
//   node integrar-p5.cjs candidato  → cópia isolada do app atual com o montado por cima; tsc --noEmit e sintaxe do rider
//   node integrar-p5.cjs e2e        → roda o E2E r2 da P5 (PostgreSQL descartável + navegador) contra o candidato
//   node integrar-p5.cjs conferir   → só leitura: estado da base, do montado e da loja
//   node integrar-p5.cjs instalar   → portões reais (0 viagem, 0 pendente, núcleo parado) → backup → troca → manifesto
//                                     reconciliado → reabre → provas (Central + P5 + console) → qualquer falha: devolve tudo
//   node integrar-p5.cjs reverter   → devolve os arquivos e o manifesto do backup e reabre
// Tokens são lidos dentro dos módulos e nunca impressos.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process');
const P = __dirname, ROOT = 'C:\\Users\\Tata\\DeliveryOS-Ensaio';
const CAND = path.join(ROOT, 'dispatch-intake-candidate-20261203'), SVC = path.join(ROOT, 'itaim-dispatch-service-20261204');
const STAGE = path.join(SVC, 'order-brief-stage-20261205'), MONT = path.join(P, 'montado'), CANDI = path.join(P, 'candidato');
const BK = path.join(P, 'rollback-p5'), LOG = path.join(P, 'integrar-p5.log'), RES = path.join(P, 'RESULTADO_P5.json');
const E2E = path.join(P, 'E2E_P5_INTEGRADO.json'), MJ = path.join(MONT, 'montado.json');
const CEN = require(path.join(ROOT, 'claude-0612', 'central', 'instalar-central-5195.cjs'));
const BKCEN = path.join(ROOT, 'claude-0612', 'central', 'rollback-central');
const REL = 'RELEASE_COMBINED_RETENTION_20261204.json';
const S_JS = 'dist/tools/entregas_pilot_server.js', S_TS = 'tools/entregas_pilot_server.ts';
const qa = JSON.parse(fs.readFileSync(path.join(STAGE, 'qa.json'), 'utf8'));
const PATHS = Object.keys(qa.files), OUTROS = PATHS.filter((f) => f !== S_JS && f !== S_TS);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const shaF = (f) => sha(fs.readFileSync(f));
const log = (x) => { const l = new Date().toISOString() + ' ' + (typeof x === 'string' ? x : JSON.stringify(x)); fs.appendFileSync(LOG, l + '\n'); console.log(l); };
const ok = (c, m) => { if (!c) throw Error(m); };

/* —— condição /console/ dos dois avisos do console (mesma classe do link da Central, D122) —— */
const AVISOS = ['tataSourceStatus', 'operatorRuntime'].map((v) => [
  `if (${v}.enabled && pathname === "/console/index.html") {`,
  `if (${v}.enabled && (pathname === "/console/" || pathname === "/console/index.html")) {`]);
function avisos(t) { for (const [de, para] of AVISOS) { ok(t.split(de).length === 2, 'âncora do aviso não única: ' + de.slice(0, 40)); t = t.replace(de, para); } return t; }
function compor(stageTxt, patch) { const p = patch(stageTxt); ok(p.ok && !p.ja, 'patch da Central: ' + (p.motivo || 'já aplicado')); return avisos(p.txt); }

function conferirBase() {
  ok(qa.state === 'STAGE_VERIFIED' && PATHS.length === 9, 'qa.json da P5 não verificado');
  const stageDif = PATHS.filter((f) => shaF(path.join(STAGE, f)) !== qa.files[f]);
  ok(!stageDif.length, 'pacote P5 mudou: ' + stageDif.join(','));
  const outrosDif = OUTROS.filter((f) => shaF(path.join(CAND, f)) !== qa.base[f]);
  ok(!outrosDif.length, 'arquivo da P5 mudou depois da base: ' + outrosDif.join(','));
  // o servidor no disco tem de ser exatamente a base da P5 + o patch da Central (nada mais)
  ok(shaF(path.join(BKCEN, 'entregas_pilot_server.js')) === qa.base[S_JS] && shaF(path.join(BKCEN, 'entregas_pilot_server.ts')) === qa.base[S_TS], 'backup da Central não é a base da P5');
  const espJs = CEN.patchJs(fs.readFileSync(path.join(BKCEN, 'entregas_pilot_server.js'), 'utf8')).txt;
  const espTs = CEN.patchTs(fs.readFileSync(path.join(BKCEN, 'entregas_pilot_server.ts'), 'utf8')).txt;
  ok(fs.readFileSync(path.join(CAND, S_JS), 'utf8') === espJs, 'servidor JS no disco ≠ base P5 + Central');
  ok(fs.readFileSync(path.join(CAND, S_TS), 'utf8') === espTs, 'servidor TS no disco ≠ base P5 + Central');
  return { servidor_disco: shaF(path.join(CAND, S_JS)), servidor_ts_disco: shaF(path.join(CAND, S_TS)) };
}

function montar() {
  const base = conferirBase();
  fs.rmSync(MONT, { recursive: true, force: true });
  for (const f of OUTROS) { const d = path.join(MONT, f); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(STAGE, f), d); }
  const js = compor(fs.readFileSync(path.join(STAGE, S_JS), 'utf8'), CEN.patchJs);
  const ts = compor(fs.readFileSync(path.join(STAGE, S_TS), 'utf8'), CEN.patchTs);
  for (const [f, t] of [[S_JS, js], [S_TS, ts]]) { const d = path.join(MONT, f); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, t); }
  const c = spawnSync(process.execPath, ['--check', path.join(MONT, S_JS)], { encoding: 'utf8', windowsHide: true });
  ok(c.status === 0, 'node --check: ' + (c.stderr || '').slice(0, 200));
  for (const marca of [CEN.MARCA, 'forma_pagamento:', '(pathname === "/console/" || pathname === "/console/index.html")) {']) ok(js.includes(marca), 'falta no JS composto: ' + marca);
  const m = { em: new Date().toISOString(), base, arquivos: Object.fromEntries(PATHS.map((f) => [f, shaF(path.join(MONT, f))])) };
  fs.writeFileSync(MJ, JSON.stringify(m, null, 1));
  log({ MONTADO: Object.fromEntries(Object.entries(m.arquivos).map(([k, v]) => [k, v.slice(0, 12)])) });
}
const montado = () => { const m = JSON.parse(fs.readFileSync(MJ, 'utf8')); for (const f of PATHS) ok(shaF(path.join(MONT, f)) === m.arquivos[f], 'montado alterado: ' + f); return m; };

function candidato() {
  const m = montado();
  fs.rmSync(CANDI, { recursive: true, force: true }); fs.mkdirSync(CANDI);
  for (const f of ['src', 'tools', 'dist', 'tsconfig.json', 'package.json']) fs.cpSync(path.join(CAND, f), path.join(CANDI, f), { recursive: true });
  fs.mkdirSync(path.join(CANDI, 'data')); fs.copyFileSync(path.join(CAND, 'data', 'cardapio_knowledge_seed.json'), path.join(CANDI, 'data', 'cardapio_knowledge_seed.json'));
  fs.symlinkSync(path.join(CAND, 'node_modules'), path.join(CANDI, 'node_modules'), 'junction');
  for (const f of PATHS) fs.copyFileSync(path.join(MONT, f), path.join(CANDI, f));
  fs.copyFileSync(path.join(STAGE, 'qa.json'), path.join(CANDI, 'qa.json'));
  const tsc = spawnSync(process.execPath, [path.join(CAND, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.json', '--noEmit'], { cwd: CANDI, encoding: 'utf8', windowsHide: true, timeout: 180000 });
  const rider = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(path.join(CANDI, 'src/entregas/ui/rider-mobile/rider.js')), windowsHide: true });
  const r = { tsc: tsc.status, tsc_msgs: (tsc.stdout || '').split('\n').filter(Boolean).slice(0, 8).map((l) => l.slice(0, 220)), rider: rider.status, servidor: m.arquivos[S_JS].slice(0, 12) };
  log({ CANDIDATO: r }); process.exitCode = r.tsc === 0 && r.rider === 0 ? 0 : 2;
}

function e2e() {
  const m = montado();
  for (const f of PATHS) ok(shaF(path.join(CANDI, f)) === m.arquivos[f], 'candidato difere do montado: ' + f);
  let src = fs.readFileSync(path.join(SVC, 'verify-order-brief-e2e-r2-20261205.cjs'), 'utf8');
  const troca = (de, para) => { ok(src.split(de).length === 2, 'âncora E2E: ' + de.slice(0, 50)); src = src.replace(de, () => para); };
  troca('const service = __dirname;', 'const service = ' + JSON.stringify(SVC) + ';');
  troca('const app = path.join(service, "order-brief-stage-20261205");', 'const app = ' + JSON.stringify(CANDI) + ';');
  troca('fs.writeFileSync(path.join(service,', 'fs.writeFileSync(path.join(' + JSON.stringify(P) + ',');
  // o preload da P5 troca a fonte Neemo pelo caminho fixo do stage; contra o candidato, o mesmo preload aponta o módulo do candidato
  const PRE = path.join(SVC, 'qa-order-brief-preload-20261205.cjs'), PRE2 = path.join(P, 'qa-preload-p5-integrado.cjs');
  let pre = fs.readFileSync(PRE, 'utf8'); const modDe = JSON.stringify(path.join(STAGE, 'dist', 'src', 'entregas', 'pilot', 'dispatch-intake.js'));
  ok(pre.split(modDe).length === 2, 'âncora do preload'); fs.writeFileSync(PRE2, pre.replace(modDe, () => JSON.stringify(path.join(CANDI, 'dist', 'src', 'entregas', 'pilot', 'dispatch-intake.js'))));
  troca(JSON.stringify(PRE), JSON.stringify(PRE2));
  const arq = path.join(P, 'e2e-p5-integrado.cjs'); fs.writeFileSync(arq, src);
  const r = spawnSync(process.execPath, [arq], { cwd: P, encoding: 'utf8', windowsHide: true, timeout: 15 * 60000 });
  const fim = (r.stdout || '').trim().split('\n').pop() || ''; let j = null; try { j = JSON.parse(fim); } catch {}
  const res = { em: new Date().toISOString(), saida: r.status, state: j?.state ?? null, checks: Array.isArray(j?.checks) ? j.checks.length : null, servidor_testado: m.arquivos[S_JS], erro: j ? null : ((r.stderr || '') + fim).slice(-600) };
  fs.writeFileSync(E2E, JSON.stringify({ ...res, resultado: j }, null, 1));
  log({ E2E: res }); process.exitCode = res.state === 'NEEMO_SYNC_VERIFIED' ? 0 : 2;
}

/* —— loja: 0 viagem aberta e 0 pendente (perfil de expedição) e núcleo sem pedido —— */
const cfg = () => JSON.parse(fs.readFileSync(path.join(SVC, 'console-operacional.json'), 'utf8'));
async function pedir(url, user) { const t = user === undefined ? null : cfg().users[user].token; const r = await fetch('http://127.0.0.1:5195' + url, { headers: t ? { authorization: 'Bearer ' + t } : {}, redirect: 'error', signal: AbortSignal.timeout(8000) }); const json = (r.headers.get('content-type') || '').includes('json'); return { status: r.status, body: json ? await r.json() : await r.text() }; }
async function loja() {
  const s = await pedir('/api/snapshot', 0); ok(s.status === 200 && s.body.unit_id === 'ITAIM', 'snapshot');
  const ativas = s.body.trips.filter((t) => t.state !== 'encerrada').length, pend = s.body.pending_sync;
  let nucleo = false; try { const x = await fetch('http://127.0.0.1:5397/nucleo/estado', { signal: AbortSignal.timeout(5000) }); const e = await x.json(); nucleo = x.status === 200 && !e.pedido && Array.isArray(e.aConferir) && e.aConferir.length === 0; } catch {}
  return { ativas, pendentes: pend, nucleo_parado: nucleo, ok: ativas === 0 && pend === 0 && nucleo };
}

/* —— manifesto: só reconcilia mudanças registradas (E10 no console, Central e P5 no servidor, P5 nos seus arquivos) —— */
function reconciliar(m, novos) {
  const grupos = [['files', m.files], ...Object.entries(m).filter(([, v]) => Array.isArray(v?.assets)).map(([k, v]) => [k, v.assets])];
  const e10 = new Map((m.e10_registro?.mudou || []).map((x) => [x.name, x.para]));
  const futuro = (name) => novos[name] ?? shaF(path.join(CAND, name));
  const mud = [];
  for (const [g, arr] of grupos) for (const x of arr) {
    const alvo = futuro(x.name); if (x.sha256 === alvo) continue;
    const conta = name => (name in novos) || (e10.has(name) && e10.get(name).startsWith(alvo.slice(0, 12)));
    ok(conta(x.name), 'divergência sem registro no manifesto: ' + g + ' ' + x.name);
    mud.push({ grupo: g, name: x.name, de: x.sha256.slice(0, 12), para: alvo.slice(0, 12) }); x.sha256 = alvo;
  }
  m.order_brief_20261205 = { assets: PATHS.map((name) => ({ name, sha256: novos[name] })), verified: path.basename(E2E), integrado: 'D123' };
  return mud;
}

async function provas(markerHash) {
  const h = await CEN.provasHttp();
  const [sa, q, p, s, con] = await Promise.all([pedir('/api/health'), pedir('/api/rider/ready-orders', 1), pedir('/rider-mobile/rider.js'), pedir('/api/snapshot', 0), pedir('/console/')]);
  const lista = [
    ...h,
    { nome: 'saúde real/postgres/recibos nativos/GPS desligado', ok: sa.status === 200 && sa.body.source_mode === 'real' && sa.body.storage_backend === 'postgres' && sa.body.native_inbound_receipts?.available === true && sa.body.gps_production === false },
    { nome: 'fila de prontos do motoboy 200', ok: q.status === 200 && Array.isArray(q.body.orders) },
    { nome: 'app do motoboy com a ficha (Forma de pagamento, Valor a receber)', ok: p.status === 200 && p.body.includes('Forma de pagamento') && p.body.includes('Valor a receber') },
    { nome: 'snapshot ITAIM 200', ok: s.status === 200 && s.body.unit_id === 'ITAIM' },
    { nome: 'console em /console/ com o link da Central', ok: con.status === 200 && con.body.includes('href="/central/"') },
    { nome: 'marcador do autodespacho intacto', ok: shaF(path.join(cfg().data_dir, 'app-auto-dispatch.json')) === markerHash },
  ];
  return lista;
}

async function reverter(motivo) {
  log('REVERTER ' + motivo);
  for (const f of [...PATHS, REL]) { const b = path.join(BK, f); if (fs.existsSync(b)) { fs.copyFileSync(b, path.join(CAND, f) + '.p5volta'); fs.renameSync(path.join(CAND, f) + '.p5volta', path.join(CAND, f)); } }
  const re = await CEN.reabrir();
  log({ revertido: true, servidor: shaF(path.join(CAND, S_JS)).slice(0, 12), reabrir: re });
}

async function instalar() {
  const l = await loja(); if (!l.ok) { log({ NAO_INSTALADO: 'loja não parada', ...l }); process.exitCode = 2; return; }
  conferirBase(); const m = montado();
  const e = JSON.parse(fs.readFileSync(E2E, 'utf8'));
  ok(e.state === 'NEEMO_SYNC_VERIFIED' && e.servidor_testado === m.arquivos[S_JS], 'E2E não aprovado para este montado');
  ok(!fs.existsSync(BK), 'backup anterior existe');
  const marker = path.join(cfg().data_dir, 'app-auto-dispatch.json'), markerHash = shaF(marker);
  const rel = JSON.parse(fs.readFileSync(path.join(CAND, REL), 'utf8'));
  const mud = reconciliar(rel, m.arquivos);
  rel.p5_registro = { em: new Date().toISOString(), decisao: 'D123', motivo: 'Ficha de pedido (P5) integrada ao Entregas atual: pacote verificado em 05/12 + patch da Central + condição /console/ dos avisos; E2E r2 aprovado no candidato', mudou: PATHS.map((f) => ({ name: f, de: shaF(path.join(CAND, f)).slice(0, 12), para: m.arquivos[f].slice(0, 12) })), reconciliados: mud, backup: BK };
  fs.mkdirSync(BK, { recursive: true });
  for (const f of [...PATHS, REL]) { const d = path.join(BK, f); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(CAND, f), d, fs.constants.COPYFILE_EXCL); }
  log({ backup: BK, reconciliados: mud.length });
  const l2 = await loja(); if (!l2.ok) { fs.rmSync(BK, { recursive: true, force: true }); log({ NAO_INSTALADO: 'loja mudou no preparo', ...l2 }); process.exitCode = 2; return; }
  try {
    for (const f of PATHS) { const d = path.join(CAND, f); fs.copyFileSync(path.join(MONT, f), d + '.p5novo'); fs.renameSync(d + '.p5novo', d); }
    fs.writeFileSync(path.join(CAND, REL) + '.p5novo', JSON.stringify(rel, null, 2) + '\n'); fs.renameSync(path.join(CAND, REL) + '.p5novo', path.join(CAND, REL));
    const grupos = [rel.files, ...Object.values(rel).filter((x) => Array.isArray(x?.assets)).map((x) => x.assets)];
    for (const g of grupos) for (const x of g) ok(shaF(path.join(CAND, x.name)) === x.sha256, 'manifesto não fecha: ' + x.name);
    ok(rel.files.length === 18, 'release perdeu entradas');
    const re = await CEN.reabrir(); log({ reaberta: re });
    const pr = await provas(markerHash); const tudo = pr.every((x) => x.ok);
    fs.writeFileSync(RES, JSON.stringify({ em: new Date().toISOString(), loja: l2, provas: pr, ok: tudo, reconciliados: mud }, null, 1));
    log({ provas: pr.map((x) => (x.ok ? 'ok ' : 'FALHOU ') + x.nome) });
    ok(tudo, 'provas');
    log('INSTALADO: ficha de pedido integrada; Central, códigos e GPS intactos; nenhuma viagem alterada.');
  } catch (err) { await reverter(err.message); process.exitCode = 3; }
}

module.exports = { avisos, compor, reconciliar, AVISOS };
if (require.main === module) (async () => {
  const modo = process.argv[2];
  if (modo === 'montar') return montar();
  if (modo === 'candidato') return candidato();
  if (modo === 'e2e') return e2e();
  if (modo === 'conferir') { let base = null; try { base = conferirBase(); } catch (e) { base = 'DIVERGE: ' + e.message; } console.log(JSON.stringify({ base, montado: fs.existsSync(MJ), e2e: fs.existsSync(E2E) ? JSON.parse(fs.readFileSync(E2E, 'utf8')).state : null, backup: fs.existsSync(BK), loja: await loja() }, null, 1)); return; }
  if (modo === 'instalar') return instalar();
  if (modo === 'reverter') return reverter('pedido humano');
  console.log('uso: montar | candidato | e2e | conferir | instalar | reverter'); process.exitCode = 64;
})().catch((e) => { log('ERRO ' + e.message); process.exitCode = 1; });
