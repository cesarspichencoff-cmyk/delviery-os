'use strict';
// TESTE NOTURNO do encerramento administrativo PORTADO para a console da 5195, no Chrome, contra o MESMO build de
// servidor que atende a loja (dispatch-intake-candidate-20261203/dist/tools/entregas_pilot_server.js), mas noutro
// processo, noutra porta, noutro diretório de dados, com config e tokens SINTÉTICOS e source_mode "simulated".
// Nada da 5195 de produção é tocado: nem config, nem dados, nem arquivo de UI (a UI testada é uma CÓPIA num temporário).
// Adaptação de src/entregas/ui/run-console-close-tests.ts (E1–E12, repo 0c8bb518) à linhagem da 5195.
// CONTROLE: o mesmo E1 roda antes contra o console.js ORIGINAL e TEM de reprovar (lá o 1º toque já encerra) — se o
// controle passar, o teste está cego e o resultado é INVALIDO.
// Só roda com a 5298 fechada e entre 23h30 e 05h00 SP (regra: sem laboratório no caixa no expediente).
//   node teste-encerramento-5195-noite.cjs            → RESULTADO_ENCERRAMENTO_5195.json ao lado
const fs = require('fs'), path = require('path'), os = require('os'), net = require('net'), crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const A = __dirname;
const CAND = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\dispatch-intake-candidate-20261203';
const UI = path.join(CAND, 'src', 'entregas', 'ui');
const SERVIDOR = path.join(CAND, 'dist', 'tools', 'entregas_pilot_server.js');
const CHROME = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f));
const SAIDA = path.join(A, 'RESULTADO_ENCERRAMENTO_5195.json');
const { portar, portarCss } = require('./portar-encerramento-5195.cjs');
const sha = b => crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
const TOKEN = { tablet: 'tok-tablet-sintetico-0612', caixa: 'tok-caixa-sintetico-0612', rid1: 'tok-motoboy-1-sintetico-0612',
  rid2: 'tok-motoboy-2-sintetico-0612', gerente: 'tok-gerente-sintetico-0612' };
const MOTIVO = 'Motoboy voltou e a viagem ficou aberta <b>no</b> aparelho';
const dorme = ms => new Promise(r => setTimeout(r, ms));
const hmSP = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); return Number(f.find(x => x.type === 'hour').value + f.find(x => x.type === 'minute').value); };
const escuta = p => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: p }); s.setTimeout(1500); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.on('timeout', () => { s.destroy(); r(false); }); });
const portaLivre = () => new Promise((ok, erro) => { const s = net.createServer(); s.once('error', erro); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const R = { inicio: new Date().toISOString(), controle: null, provas: [], limites: [], veredito: null };
const grava = () => fs.writeFileSync(SAIDA, JSON.stringify(R, null, 1));

function montarUi(raiz, consoleJs, consoleCss) {
  const dst = path.join(raiz, 'src', 'entregas', 'ui');
  fs.cpSync(UI, dst, { recursive: true });
  fs.writeFileSync(path.join(dst, 'console', 'console.js'), consoleJs);
  if (consoleCss) fs.writeFileSync(path.join(dst, 'console', 'console.css'), consoleCss);
}

async function subirPiloto(consoleJs, consoleCss) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'encerramento-5195-'));
  const porta = await portaLivre();
  montarUi(dir, consoleJs, consoleCss);
  fs.writeFileSync(path.join(dir, 'pilot.json'), JSON.stringify({
    mode: 'pilot', unit_id: 'ITAIM', unit_name: 'UNIDADE DE TESTE', timezone: 'America/Sao_Paulo', port: porta, bind: '127.0.0.1',
    source_mode: 'simulated', data_dir: path.join(dir, 'dados'), max_stops: 5, banner: 'TESTE AUTOMATIZADO — SINTÉTICO',
    users: [
      { actor_id: 'ops-tablet-1', role: 'operador_expedicao', label: 'Tablet', token: TOKEN.tablet },
      { actor_id: 'ops-caixa-1', role: 'operador_expedicao', label: 'Caixa', token: TOKEN.caixa },
      { actor_id: 'rid-1', role: 'motoboy_interno', label: 'Motoboy Um', token: TOKEN.rid1 },
      { actor_id: 'rid-2', role: 'motoboy_interno', label: 'Motoboy Dois', token: TOKEN.rid2 },
      { actor_id: 'ger-1', role: 'gerente', label: 'Gerente', token: TOKEN.gerente },
    ],
    features: { demo_seed: false, demo_controls: false, map_poc: false, gps_production: false, auto_assignment: false, copiloto: false, shell: false },
    backup: { auto_interval_minutes: 600, retain_count: 2, dir: path.join(dir, 'backups') },
  }));
  fs.writeFileSync(path.join(dir, 'flags.json'), JSON.stringify({ gps_capture_enabled: false }));
  fs.writeFileSync(path.join(dir, 'termo.json'), JSON.stringify({}));
  // Ambiente limpo: nenhuma variável ENTREGAS_*/DELIVERYOS_* herdada (plataforma, intake, segredos, unidade) — só as do teste.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ENTREGAS_|DELIVERYOS_)/i.test(k)));
  Object.assign(env, { ENTREGAS_UI_PORT: String(porta), ENTREGAS_PILOT_CONFIG: path.join(dir, 'pilot.json'), ENTREGAS_DATA_DIR: path.join(dir, 'dados'),
    ENTREGAS_TERM_CONFIG: path.join(dir, 'termo.json'), ENTREGAS_GPS_FLAGS_CONFIG: path.join(dir, 'flags.json') });
  const processo = spawn(process.execPath, [SERVIDOR], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const log = []; processo.stdout.on('data', d => log.push(String(d))); processo.stderr.on('data', d => log.push(String(d)));
  const base = 'http://127.0.0.1:' + porta;
  for (let i = 0; i < 160; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) return { base, processo, dir, log }; } catch {}
    await dorme(250);
  }
  await derrubar({ processo, dir });
  throw Error('piloto não subiu: ' + log.join('').slice(-600));
}
async function derrubar(p) {
  try { if (p.processo.pid && p.processo.exitCode === null) execFileSync('taskkill', ['/PID', String(p.processo.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch {}
  await dorme(800);
  fs.rmSync(p.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
async function api(p, caminho, token, corpo) {
  const r = await fetch(p.base + caminho, { method: corpo === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const t = await r.text(); let j = {}; try { j = t ? JSON.parse(t) : {}; } catch { j = { bruto: t.slice(0, 300) }; }
  return { status: r.status, json: j };
}
const resultadoOk = r => (r.json.result || r.json).ok === true;
async function semear(p) {
  for (const [ref, rot] of [['P-301', 'Pedido 301 · Rua de Teste G, 7'], ['P-302', 'Pedido 302 · Rua de Teste H, 8']]) {
    const r = await api(p, '/api/ready-order', TOKEN.caixa, { order_ref: ref, label: rot, channel: 'proprio' });
    if (r.status !== 200) throw Error('semente ready-order ' + ref + ' ' + r.status + ' ' + JSON.stringify(r.json).slice(0, 200));
  }
  for (const [trip, rider, ped] of [['T-CLOSE-1', 'rid-1', 'P-301'], ['T-CLOSE-2', 'rid-2', 'P-302']]) {
    const r = await api(p, '/api/command', TOKEN.caixa, { type: 'CreateTrip', command_id: 'ct-' + trip, occurred_at: new Date().toISOString(),
      unit_id: 'ITAIM', trip_id: trip, courier_actor_id: rider, deliveries: [{ delivery_id: 'D-' + ped, order_ref: ped }] });
    if (!resultadoOk(r)) throw Error('semente ' + trip + ' ' + JSON.stringify(r.json).slice(0, 300));
  }
  const s = await api(p, '/api/command', TOKEN.rid1, { type: 'ConfirmTripDeparture', command_id: 'dep-T-CLOSE-1', occurred_at: new Date().toISOString(), unit_id: 'ITAIM', trip_id: 'T-CLOSE-1' });
  if (!resultadoOk(s)) throw Error('semente saída ' + JSON.stringify(s.json).slice(0, 300));
}
async function viagem(p, id) { const s = await api(p, '/api/snapshot', TOKEN.gerente); return (s.json.trips || []).find(t => t.trip_id === id); }

async function pagina(browser, p, token, erros) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  await ctx.addInitScript(t => { try { localStorage.setItem('entregas_pilot_token', t); } catch {} }, token);
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept());
  page.on('pageerror', e => erros.push(e.message));
  await page.goto(p.base + '/console/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-focus="T-CLOSE-1"]', { timeout: 15000 });
  return page;
}
const comandosDe = page => { const c = []; page.on('request', q => { if (q.url().endsWith('/api/command') && q.method() === 'POST') { try { c.push(JSON.parse(q.postData() || '{}')); } catch {} } }); return c; };
const focar = async (pg, trip) => { await pg.click(`[data-focus="${trip}"]`); await pg.waitForTimeout(250); };
const fechamentos = c => c.filter(x => x.type === 'CloseTripManually').length;

async function controle(chromium, original) {
  // O console ORIGINAL: o 1º toque em "Encerrar viagem" já manda CloseTripManually com motivo fixo. O E1 tem de reprovar.
  const p = await subirPiloto(original, null); let browser;
  try {
    await semear(p);
    browser = await chromium.launch({ executablePath: CHROME, headless: true });
    const erros = [], pg = await pagina(browser, p, TOKEN.gerente, erros), cmds = comandosDe(pg);
    await focar(pg, 'T-CLOSE-1');
    await pg.click('#focusActions button[data-act="close"]');
    await pg.waitForTimeout(800);
    const estado = (await viagem(p, 'T-CLOSE-1'))?.state;
    const e1Passaria = fechamentos(cmds) === 0 && estado === 'em_rota' && await pg.isVisible('#closePanel');
    return { e1_passaria_no_original: e1Passaria, comandos_no_primeiro_toque: fechamentos(cmds), estado_depois: estado, controle_vermelho: !e1Passaria };
  } finally { if (browser) await browser.close(); await derrubar(p); }
}

async function principal(chromium, portado, css) {
  const p = await subirPiloto(portado, css); let browser;
  const prova = async (nome, corpo) => {
    try { await corpo(); R.provas.push({ nome, ok: true }); } catch (e) { R.provas.push({ nome, ok: false, erro: String(e.message || e).split('\n')[0].slice(0, 300) }); }
  };
  const exige = (c, m) => { if (!c) throw Error(m); };
  try {
    await semear(p);
    browser = await chromium.launch({ executablePath: CHROME, headless: true });
    const erros = [], g = await pagina(browser, p, TOKEN.gerente, erros), cmds = comandosDe(g);
    await prova('E1 primeiro toque só abre o painel; nada enviado; viagem em rota', async () => {
      await focar(g, 'T-CLOSE-1'); await g.click('#focusActions button[data-act="close"]');
      exige(await g.isVisible('#closePanel'), 'painel não abriu'); await g.waitForTimeout(400);
      exige(fechamentos(cmds) === 0, 'comando no primeiro toque'); exige((await viagem(p, 'T-CLOSE-1'))?.state === 'em_rota', 'estado mudou');
    });
    await prova('E2 painel diz que não confirma entrega, lista o pedido e mostra o responsável da sessão', async () => {
      const t = (await g.textContent('#closePanel')) || '';
      exige(/Não confirma entrega/.test(t), 'sem aviso'); exige(/P-301/.test(t), 'sem pedido');
      exige(/Gerente · ger-1/.test((await g.textContent('#closeWho')) || ''), 'responsável: ' + (await g.textContent('#closeWho')));
    });
    await prova('E3 confirmar bloqueado sem motivo, com motivo curto, só espaços e sem a declaração', async () => {
      exige(await g.isDisabled('#closeConfirm'), 'habilitado vazio');
      await g.fill('#closeReason', 'curto'); await g.check('#closeAck'); exige(await g.isDisabled('#closeConfirm'), 'habilitado curto');
      await g.fill('#closeReason', '          '); exige(await g.isDisabled('#closeConfirm'), 'habilitado espaços');
      await g.fill('#closeReason', MOTIVO); await g.uncheck('#closeAck'); exige(await g.isDisabled('#closeConfirm'), 'habilitado sem declaração');
      await g.check('#closeAck'); exige(!(await g.isDisabled('#closeConfirm')), 'bloqueado com motivo e declaração');
    });
    await prova('E4 Cancelar e Esc fecham sem enviar', async () => {
      await g.click('#closeCancel'); exige(!(await g.isVisible('#closePanel')), 'ficou depois de Cancelar');
      await g.click('#focusActions button[data-act="close"]'); await g.focus('#closeReason'); await g.keyboard.press('Escape');
      exige(!(await g.isVisible('#closePanel')), 'ficou depois de Esc'); exige(fechamentos(cmds) === 0, 'enviou');
      exige((await viagem(p, 'T-CLOSE-1'))?.state === 'em_rota', 'estado mudou');
    });
    await prova('E5 em montagem (preparando_saida) o console não oferece encerrar', async () => {
      await focar(g, 'T-CLOSE-2'); exige((await g.$('#focusActions button[data-act="close"]')) === null, 'botão em preparando_saida');
    });
    await prova('E6 operador comum não vê o encerramento e não encerra pela API', async () => {
      const e2 = [], t = await pagina(browser, p, TOKEN.tablet, e2); await focar(t, 'T-CLOSE-1');
      exige((await t.$('#focusActions button[data-act="close"]')) === null, 'operador vê o botão');
      await t.context().close();
      const r = await api(p, '/api/command', TOKEN.tablet, { type: 'CloseTripManually', command_id: 'cls-op', occurred_at: new Date().toISOString(), unit_id: 'ITAIM', trip_id: 'T-CLOSE-1', reason: MOTIVO });
      exige(!resultadoOk(r), 'servidor aceitou do operador'); exige((await viagem(p, 'T-CLOSE-1'))?.state === 'em_rota', 'operador encerrou');
    });
    await prova('E7 confirmado: UM comando com o motivo digitado (aparado); viagem encerrada', async () => {
      await focar(g, 'T-CLOSE-1'); await g.click('#focusActions button[data-act="close"]');
      await g.fill('#closeReason', '   ' + MOTIVO + '  '); await g.check('#closeAck'); await g.click('#closeConfirm'); await g.waitForTimeout(1200);
      const env = cmds.filter(c => c.type === 'CloseTripManually');
      exige(env.length === 1, 'comandos: ' + env.length); exige(env[0].reason === MOTIVO, 'motivo enviado: ' + env[0].reason);
      exige((await viagem(p, 'T-CLOSE-1'))?.state === 'encerrada', 'estado: ' + (await viagem(p, 'T-CLOSE-1'))?.state);
    });
    await prova('E8 encerrar não confirma entrega', async () => {
      const t = await viagem(p, 'T-CLOSE-1'); exige((t?.deliveries || []).every(d => d.state !== 'entregue_confirmado'), JSON.stringify(t?.deliveries));
    });
    await prova('E10 linha do tempo: trip_closed_manual, motivo escrito e ator ger-1 gravado pelo SERVIDOR (não o ator da página)', async () => {
      const tl = await api(p, '/api/trip/timeline?trip_id=T-CLOSE-1', TOKEN.gerente); exige(tl.status === 200, 'timeline ' + tl.status);
      const b = JSON.stringify(tl.json);
      exige(/trip_closed_manual|encerrad/i.test(b), 'sem o encerramento'); exige(b.includes('ger-1'), 'sem o ator da sessão'); exige(!b.includes('lid-demo'), 'gravou o ator da página');
      if (!b.includes('Motoboy voltou')) R.limites.push('E10: a linha do tempo da 5195 não expõe o motivo (fica no payload do evento trip_closed_manual)');
    });
    const t1 = await viagem(p, 'T-CLOSE-1');
    if (t1 && !t1.close) R.limites.push('E9: o snapshot da 5195 não traz `close`; a lista não distingue encerramento administrativo de entrega — a distinção fica no evento trip_closed_manual (close_mode manual) e na linha do tempo');
    else await prova('E9 a lista distingue encerramento administrativo, motivo escapado', async () => {
      const txt = ((await g.locator('[data-focus="T-CLOSE-1"] .close-admin').textContent()) || '').replace(/\s+/g, ' ');
      exige(/Encerramento administrativo/.test(txt) && /não confirma entrega/.test(txt), txt);
      exige((await g.locator('[data-focus="T-CLOSE-1"] .close-admin b').count()) === 0, 'motivo virou HTML');
    });
    await prova('E11 pela API, motivo vazio recusado pelo domínio', async () => {
      const r = await api(p, '/api/command', TOKEN.gerente, { type: 'CloseTripManually', command_id: 'cls-vazio', occurred_at: new Date().toISOString(), unit_id: 'ITAIM', trip_id: 'T-CLOSE-2', reason: '   ' });
      exige(!resultadoOk(r), 'motivo vazio aceito');
    });
    await prova('E12 nenhum erro de script', async () => { exige(erros.length === 0, erros.join(' | ').slice(0, 300)); });
  } finally { if (browser) await browser.close(); await derrubar(p); }
}

(async () => {
  const hm = hmSP();
  if (!(hm >= 2330 || hm < 500)) { R.veredito = 'NAO_RODOU_FORA_DA_NOITE'; R.hm = hm; grava(); process.exit(2); }
  if (await escuta(5298)) { R.veredito = 'NAO_RODOU_5298_ABERTA'; grava(); process.exit(2); }
  if (!CHROME) { R.veredito = 'NAO_RODOU_SEM_NAVEGADOR'; grava(); process.exit(2); }
  const { chromium } = require(path.join(CAND, 'node_modules', 'playwright-core'));
  const origB = fs.readFileSync(path.join(UI, 'console', 'console.js')), cssB = fs.readFileSync(path.join(UI, 'console', 'console.css'));
  const portado = portar(origB.toString('utf8').replace(/\r\n/g, '\n')), css = portarCss(cssB);
  R.arquivos = { console_original: sha(origB), console_portado: sha(Buffer.from(portado)), css_original: sha(cssB), css_portado: sha(css), servidor: sha(fs.readFileSync(SERVIDOR)), navegador: CHROME };
  try { R.controle = await controle(chromium, origB); } catch (e) { R.controle = { erro: e.message.slice(0, 400) }; }
  try { await principal(chromium, portado, css); } catch (e) { R.erro = e.message.slice(0, 600); }
  const falhas = R.provas.filter(x => !x.ok).length;
  R.veredito = !R.controle?.controle_vermelho ? 'INVALIDO_CONTROLE_NAO_REPROVOU' : R.erro ? 'ERRO' : falhas ? 'REPROVADO' : 'APROVADO';
  R.fim = new Date().toISOString(); grava();
  process.exit(R.veredito === 'APROVADO' ? 0 : 1);
})().catch(e => { R.veredito = 'ERRO'; R.erro = String(e.message || e).slice(0, 600); grava(); process.exit(1); });
