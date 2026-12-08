'use strict';
// Central de acompanhamento na 5195 (D120). Leitura pura: nenhum comando de viagem, nenhuma tabela, nenhum motor novo.
//   node instalar-central-5195.cjs conferir | testar | instalar | reverter
// testar: roda o módulo da central contra o MAPA REAL de ruas e o LocalRoadNetwork INSTALADO (paridade de custo), sem banco.
// instalar (loja parada, 23h10–05h40 e 5397 sem pedido): release íntegra (18) → teste APROVADO → backup → copia módulo,
//   página e Leaflet verificado → patch do servidor (JS executado e TS fonte) por âncora única → node --check → release
//   (só as 2 entradas do servidor mudam; os arquivos novos ficam registrados em central_registro) → reabre pelo lançador
//   oficial → provas por HTTP (sem sessão 401, motoboy 403, operador/gerência 200, ruas, página, Leaflet, link no console,
//   snapshot) → qualquer falha: devolve tudo e reabre. Tokens são lidos aqui dentro e nunca impressos.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process');
const A = __dirname, ST = path.join(A, 'staging');
const ROOT = 'C:\\Users\\Tata\\DeliveryOS-Ensaio', CAND = path.join(ROOT, 'dispatch-intake-candidate-20261203');
const SVC = path.join(ROOT, 'itaim-dispatch-service-20261204'), LANC = path.join(SVC, 'abrir-entregas-itaim.cjs');
const REL = path.join(CAND, 'RELEASE_COMBINED_RETENTION_20261204.json');
const JS = path.join(CAND, 'dist', 'tools', 'entregas_pilot_server.js'), TS = path.join(CAND, 'tools', 'entregas_pilot_server.ts');
const NOVOS = {
  'dist/src/entregas/pilot/central-mapa.js': path.join(ST, 'central-mapa.js'),
  'src/entregas/pilot/central-mapa.ts': path.join(ST, 'central-mapa.ts'),
  'src/entregas/ui/central/index.html': path.join(ST, 'ui', 'index.html'),
  'src/entregas/ui/central/central.js': path.join(ST, 'ui', 'central.js'),
  'src/entregas/ui/central/central.css': path.join(ST, 'ui', 'central.css'),
  'src/entregas/ui/central/vendor/leaflet.js': path.join(ST, 'vendor', 'leaflet.js'),
  'src/entregas/ui/central/vendor/leaflet.css': path.join(ST, 'vendor', 'leaflet.css'),
  'src/entregas/ui/central/vendor/LEAFLET-LICENSE.txt': path.join(ST, 'vendor', 'LEAFLET-LICENSE.txt'),
};
const LEAFLET = { 'leaflet.js': 'db49d009c841f5ca34a888c96511ae936fd9f5533e90d8b2c4d57596f4e5641a', 'leaflet.css': 'a7837102824184820dfa198d1ebcd109ff6d0ff9a2672a074b9a1b4d147d04c6' };
const BK = path.join(A, 'rollback-central'), LOG = path.join(A, 'instalar-central-5195.log'), RES = path.join(A, 'RESULTADO_CENTRAL_5195.json');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const log = (x) => { const l = new Date().toISOString() + ' ' + (typeof x === 'string' ? x : JSON.stringify(x)); fs.appendFileSync(LOG, l + '\n'); console.log(l); };
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); return Number(f.find(x => x.type === 'hour').value + f.find(x => x.type === 'minute').value); };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
// --autorizado-agora: César, 07/12 ~21h ("execução imediata... sem comprometer viagens"): só o relógio sai; o núcleo parado
// fica, e quem lança confere antes que não há viagem aberta na 5195.
const lojaParada = async () => { const h = sp(); if (!process.argv.includes('--autorizado-agora') && !(h >= 2310 || h < 540)) return false; try { const x = await fetch('http://127.0.0.1:5397/nucleo/estado', { signal: AbortSignal.timeout(5000) }); const e = await x.json(); return x.status === 200 && !e.pedido && Array.isArray(e.aConferir) && e.aConferir.length === 0; } catch { return false; } };
const ps = (c) => spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', c], { windowsHide: true, encoding: 'utf8' }).stdout || '';
const saude = async () => { try { const r = await fetch('http://127.0.0.1:5195/api/health', { signal: AbortSignal.timeout(3000) }); const j = await r.json(); return { status: r.status, source_mode: j.source_mode, storage: j.storage_backend, gps_production: j.gps_production }; } catch { return { status: 0 }; } };
const reabrir = async () => {
  const p = ps("(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'entregas_pilot_server' } | Select-Object -ExpandProperty ProcessId) -join ','").trim();
  if (p) ps('Stop-Process -Id ' + p + ' -Force');
  await dorme(2000);
  const ab = spawnSync(process.execPath, [LANC, '--verificar'], { cwd: SVC, windowsHide: true, encoding: 'utf8', timeout: 40000 });
  let s = { status: 0 }; for (let i = 0; i < 15 && s.status !== 200; i++) { await dorme(2000); s = await saude(); }
  let erro = null; if (ab.status !== 0) try { erro = fs.readFileSync(path.join(SVC, 'abrir-entregas-ultimo-erro.txt'), 'utf8').slice(0, 160); } catch {}
  return { parados: p, lancador: ab.status, erro, saude: s };
};

/* —— patch do servidor: âncoras únicas, idempotente —— */
const MARCA = '/* central-mapa D120 */';
const JS_REQ_DE = 'const dispatch_routing_1 = require("../src/entregas/pilot/dispatch-routing");';
const JS_REQ_PARA = JS_REQ_DE + '\nconst central_mapa_1 = require("../src/entregas/pilot/central-mapa"); ' + MARCA;
const JS_LET_DE = 'async function snapshotFor(actor) {';
const JS_LET_PARA = 'let centralMapa = null; ' + MARCA + '\n' + JS_LET_DE;
const ROTA = '(url.pathname === "/api/snapshot" && req.method === "GET") {';
const jsRota = (ind) => [
  `${ind}if (url.pathname.startsWith("/api/central/") && req.method === "GET") { ${MARCA}`,
  `${ind}    centralMapa ??= (0, central_mapa_1.createCentralMapa)({`,
  `${ind}        dataDir,`,
  `${ind}        gpsActive: (CANONICAL_GPS_ACTIVE || LEGACY_GPS_LAB) && gpsFlags.gps_capture_enabled === true,`,
  `${ind}        snapshot: (a) => snapshotFor(a),`,
  `${ind}        listTripEvents: (id) => facade.listTripEvents(id),`,
  `${ind}        routeSummary: (ev, refs) => (0, dispatch_routing_1.tripRouteSummary)(ev, refs),`,
  `${ind}        destinationsFor: (id) => dispatchRouting.destinationsFor(id),`,
  `${ind}        openMap: () => dispatchRouting.openMap(),`,
  `${ind}        canSeeRoute: (role) => (0, device_api_1.authorizeRouteAccess)(role).allowed,`,
  `${ind}        freshnessOf: (last, n, now) => (0, dispatch_projection_1.freshnessOf)(last, n, now),`,
  `${ind}        readGps: async (a, tripId) => {`,
  `${ind}            if (!CANONICAL_GPS_ACTIVE) return { ok: true, points: pointsByTrip.get(tripId) ?? [] };`,
  `${ind}            const c = await (0, platform_location_client_1.fetchCanonicalTripGps)({ platformBaseUrl: PLATFORM_URL, unitId: cfg.unit_id, actor: a, tripId, secret: PLATFORM_READ_SECRET, scope: "route" });`,
  `${ind}            return c.ok ? { ok: true, points: canonicalRoutePoints(c.body.points, tripId) } : { ok: false, status: c.status, human: c.human };`,
  `${ind}        },`,
  `${ind}        audit: (a, tripId, n) => (0, node_fs_1.appendFileSync)(routeAuditFile, JSON.stringify((0, device_api_1.buildRouteAudit)({ actor_id: a.actor_id, role: a.role, trip_id: tripId, granted: true, point_count: n, now: new Date() })) + "\\n", "utf8"),`,
  `${ind}    });`,
  `${ind}    const r = await centralMapa.handle(url, actor ?? null);`,
  `${ind}    return reply(r.status, r.body);`,
  `${ind}}`,
].join('\n') + '\n';
const tsRota = (ind) => jsRota(ind)
  .replace('(0, central_mapa_1.createCentralMapa)', 'createCentralMapa')
  .replace('(0, dispatch_routing_1.tripRouteSummary)(ev, refs)', 'tripRouteSummary(ev as never, refs) as never')
  .replace('snapshotFor(a)', 'snapshotFor(a as ActorContext) as never')
  .replace('facade.listTripEvents(id)', 'facade.listTripEvents(id) as never')
  .replace('dispatchRouting.openMap()', '(dispatchRouting as unknown as { openMap(): unknown }).openMap()')
  .replace('(0, device_api_1.authorizeRouteAccess)(role)', 'authorizeRouteAccess(role as never)')
  .replace('(0, dispatch_projection_1.freshnessOf)(last, n, now)', 'freshnessOf(last as never, n, now) as never')
  .replace('pointsByTrip.get(tripId) ?? []', '(pointsByTrip.get(tripId) ?? []) as never')
  .replace('(0, platform_location_client_1.fetchCanonicalTripGps)', 'fetchCanonicalTripGps').replace('actor: a,', 'actor: a as ActorContext,')
  .replace('canonicalRoutePoints(c.body.points, tripId)', 'canonicalRoutePoints(c.body.points, tripId) as never')
  .replace('(0, node_fs_1.appendFileSync)', 'appendFileSync').replace('(0, device_api_1.buildRouteAudit)', 'buildRouteAudit').replace('role: a.role,', 'role: a.role as never,');
const LINK = (ind, q) => `${ind}if (pathname === "/console/" || pathname === "/console/index.html") { ${MARCA}\n${ind}    out = out.replace('<a href="#focus-title">Ver viagem em foco</a></nav>', '<a href="#focus-title">Ver viagem em foco</a><a href="/central/">Central no mapa</a></nav>')\n${ind}        .replace("O mapa da rota ainda não está ligado.", 'O mapa ao vivo está na <a href="/central/">central de acompanhamento</a>.');\n${ind}}\n`;

function umaVez(txt, ancora) { return txt.split(ancora).length === 2; }
function patchJs(t) {
  if (t.includes(MARCA)) return { ok: true, txt: t, ja: true };
  for (const a of [JS_REQ_DE, JS_LET_DE]) if (!umaVez(t, a)) return { ok: false, motivo: 'âncora JS não única: ' + a.slice(0, 40) };
  for (const id of ['CANONICAL_GPS_ACTIVE', 'LEGACY_GPS_LAB', 'gpsFlags', 'pointsByTrip', 'PLATFORM_URL', 'PLATFORM_READ_SECRET', 'routeAuditFile', 'function canonicalRoutePoints', 'const dataDir', 'const dispatchRouting', 'node_fs_1', 'device_api_1', 'dispatch_projection_1', 'platform_location_client_1'])
    if (!t.includes(id)) return { ok: false, motivo: 'identificador ausente no JS: ' + id };
  if (!/\b(?:const|let|function)\s+reply\b/.test(t) || !/\bconst actor = /.test(t)) return { ok: false, motivo: 'reply/actor ausentes no JS' };
  const linhas = t.split('\n'), i = linhas.findIndex((l) => l.includes('if ' + ROTA));
  if (i < 0 || linhas.filter((l) => l.includes('if ' + ROTA)).length !== 1) return { ok: false, motivo: 'rota /api/snapshot não única' };
  const ind = linhas[i].match(/^\s*/)[0];
  linhas.splice(i, 0, jsRota(ind).replace(/\n$/, ''));
  let out = linhas.join('\n').replace(JS_REQ_DE, JS_REQ_PARA).replace(JS_LET_DE, JS_LET_PARA);
  const f = out.indexOf('function transformHtml(html, pathname) {'), b = f >= 0 ? out.indexOf('banner);', f) : -1;
  if (f < 0 || b < 0 || b - f > 300) return { ok: false, motivo: 'âncora transformHtml (JS)' };
  const fim = b + 'banner);'.length;
  out = out.slice(0, fim) + '\n' + LINK('    ') .replace(/\n$/, '') + out.slice(fim);
  return { ok: true, txt: out };
}
function patchTs(t) {
  if (t.includes(MARCA)) return { ok: true, txt: t, ja: true };
  const REQ = 'import { DispatchRouting, tripRouteSummary } from "../src/entregas/pilot/dispatch-routing";';
  const LET = 'async function snapshotFor(';
  if (!umaVez(t, REQ) || !umaVez(t, LET)) return { ok: false, motivo: 'âncora TS' };
  const linhas = t.split('\n'), i = linhas.findIndex((l) => l.includes('if ' + ROTA));
  if (i < 0) return { ok: false, motivo: 'rota TS' };
  const ind = linhas[i].match(/^\s*/)[0];
  linhas.splice(i, 0, tsRota(ind).replace(/\n$/, ''));
  let out = linhas.join('\n').replace(REQ, REQ + '\nimport { createCentralMapa } from "../src/entregas/pilot/central-mapa"; ' + MARCA)
    .replace(LET, 'let centralMapa: ReturnType<typeof createCentralMapa> | null = null; ' + MARCA + '\n' + LET);
  const f = out.indexOf('function transformHtml(html: string, pathname: string): string {');
  const m = f >= 0 ? /banner,\r?\n\s*\);/.exec(out.slice(f, f + 300)) : null;
  if (f < 0 || !m) return { ok: false, motivo: 'âncora transformHtml (TS)' };
  const fim = f + m.index + m[0].length;
  return { ok: true, txt: out.slice(0, fim) + '\n' + LINK('  ').replace(/\n$/, '') + out.slice(fim) };
}

/* —— teste contra o mapa real e o motor instalado —— */
async function testar() {
  const provas = [];
  const p = (nome, ok, extra) => provas.push({ nome, ok: !!ok, ...(extra ? { extra } : {}) });
  const roads = require(path.join(CAND, 'dist', 'src', 'entregas', 'foundation', 'dispatch-local-roads.js'));
  const central = require(path.join(ST, 'central-mapa.js'));
  const net = roads.readLocalRoadNetwork(path.join(SVC, 'console-data', 'routing-road-network.json'));
  const S = central.STORE;
  // pontos de teste: nós reais do próprio mapa a ~0,6–2,5 km da casa (não são clientes)
  const nos = [...net.points.values()].filter((q) => { const d = central.meters(S, q); return d > 600 && d < 2500; });
  const pick = (k) => nos[Math.floor((k * 7919) % nos.length)];
  let iguais = 0, total = 0;
  for (const set of [[S, pick(1)], [S, pick(2), pick(3)], [pick(4), pick(5), S, pick(6)]]) {
    const a = net.matrix(set), b = central.legMatrix(net, set);
    if (!a || !b) continue;
    for (let i = 0; i < set.length; i++) for (let j = 0; j < set.length; j++) { total++; if (a[i][j] && b[i][j] && Math.abs(a[i][j].seconds - b[i][j].seconds) < 1e-6 && Math.abs(a[i][j].meters - b[i][j].meters) < 1e-6) iguais++; else if (!a[i][j] && !b[i][j]) iguais++; }
  }
  p('paridade de custo com o motor instalado (mapa real)', total > 0 && iguais === total, { iguais, total });
  const leg = central.legMatrix(net, [S, pick(1)]);
  p('caminho pelas ruas começa na casa e termina no destino', leg && leg[0][1] && central.meters(leg[0][1].path[0], S) < 2 && leg[0][1].path.length > 3, { pontos: leg?.[0]?.[1]?.path.length });
  const t0 = process.hrtime.bigint(); const ruas = central.streetLayer(net); const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  p('camada de ruas do mapa local', ruas.lines.length > 500, { linhas: ruas.lines.length, bytes: JSON.stringify(ruas).length, ms: Math.round(ms) });
  const t1 = process.hrtime.bigint(); central.legMatrix(net, [S, pick(7), pick(8), pick(9), pick(10), S]); const ms2 = Number(process.hrtime.bigint() - t1) / 1e6;
  p('previsão de uma viagem de 4 paradas em < 1,5 s', ms2 < 1500, { ms: Math.round(ms2) });
  for (const [n, s] of Object.entries(LEAFLET)) p('Leaflet verificado ' + n, sha(path.join(ST, 'vendor', n)) === s);
  for (const f of Object.values(NOVOS)) p('staging presente ' + path.basename(f), fs.existsSync(f));
  const js = patchJs(fs.readFileSync(JS, 'utf8')), ts = patchTs(fs.readFileSync(TS, 'utf8'));
  p('patch JS aplicável', js.ok, js.motivo); p('patch TS aplicável', ts.ok, ts.motivo);
  // D122: o servidor passa a transformHtml o caminho pedido (a equipe abre /console/), não o arquivo resolvido.
  const navTeste = '<nav><a href="#focus-title">Ver viagem em foco</a></nav>';
  const temLink = (pn) => new Function('out', 'pathname', LINK('') + 'return out;')(navTeste, pn).includes('href="/central/"');
  p('link da central no caminho real /console/', temLink('/console/') && temLink('/console/index.html') && !temLink('/outra/'), { console: temLink('/console/'), index: temLink('/console/index.html'), outra: temLink('/outra/') });
  if (js.ok) { const tmp = path.join(A, 'servidor-teste.tmp.js'); fs.writeFileSync(tmp, js.txt); const c = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8', windowsHide: true }); fs.unlinkSync(tmp); p('JS com patch passa node --check', c.status === 0, (c.stderr || '').slice(0, 200)); }
  const veredito = provas.every((x) => x.ok) ? 'APROVADO' : 'REPROVADO';
  const r = { em: new Date().toISOString(), veredito, provas, arquivos: Object.fromEntries(Object.entries(NOVOS).map(([k, f]) => [k, fs.existsSync(f) ? sha(f) : null])), servidor_js: sha(JS), servidor_ts: sha(TS) };
  fs.writeFileSync(RES, JSON.stringify(r, null, 1));
  console.log(JSON.stringify({ veredito, provas }, null, 1));
  return r;
}

/* —— provas por HTTP depois de reabrir —— */
async function provasHttp() {
  const cfg = JSON.parse(fs.readFileSync(path.join(SVC, 'console-operacional.json'), 'utf8'));
  const tok = (role) => cfg.users.find((u) => u.role === role)?.token;
  const get = async (p, t) => { const r = await fetch('http://127.0.0.1:5195' + p, { headers: t ? { Authorization: 'Bearer ' + t } : {}, signal: AbortSignal.timeout(20000) }); const b = Buffer.from(await r.arrayBuffer()); return { status: r.status, b }; };
  const out = [];
  const p = (nome, ok, extra) => out.push({ nome, ok: !!ok, ...(extra ? { extra } : {}) });
  p('sem sessão → 401', (await get('/api/central/mapa')).status === 401);
  const moto = tok('motoboy_interno'); if (moto) p('motoboy → 403', (await get('/api/central/mapa', moto)).status === 403);
  for (const role of ['operador_expedicao', 'gerente', 'lider_delivery']) {
    const t = tok(role); if (!t) continue;
    const r = await get('/api/central/mapa', t); let j = null; try { j = JSON.parse(r.b.toString('utf8')); } catch {}
    p(role + ' → 200 com viagens', r.status === 200 && j?.ok === true && Array.isArray(j.trips), { status: r.status, viagens: j?.trips?.length, gps_ativo: j?.gps_active, referencias: j?.references?.total });
  }
  const op = tok('operador_expedicao');
  const ruas = await get('/api/central/ruas', op); let rj = null; try { rj = JSON.parse(ruas.b.toString('utf8')); } catch {}
  p('ruas do mapa local', ruas.status === 200 && rj?.lines?.length > 500, { linhas: rj?.lines?.length });
  const pag = await get('/central/'); p('página da central', pag.status === 200 && pag.b.toString('utf8').includes('Central de acompanhamento') && pag.b.toString('utf8').includes('pilot-session-boot'));
  const lf = await get('/central/vendor/leaflet.js'); p('Leaflet servido íntegro', lf.status === 200 && crypto.createHash('sha256').update(lf.b).digest('hex') === LEAFLET['leaflet.js']);
  const con = await get('/console/'); p('console com o link da central', con.status === 200 && con.b.toString('utf8').includes('href="/central/"'));
  const snap = await get('/api/snapshot', op); p('snapshot do console continua 200', snap.status === 200);
  return out;
}

async function reverter(motivo) {
  log('REVERTER ' + motivo);
  for (const [rel, bk] of [['dist/tools/entregas_pilot_server.js', 'entregas_pilot_server.js'], ['tools/entregas_pilot_server.ts', 'entregas_pilot_server.ts'], ['RELEASE_COMBINED_RETENTION_20261204.json', 'RELEASE.json']]) {
    const b = path.join(BK, bk); if (fs.existsSync(b)) fs.copyFileSync(b, path.join(CAND, rel));
  }
  for (const rel of Object.keys(NOVOS)) { const f = path.join(CAND, rel); if (fs.existsSync(f)) fs.unlinkSync(f); }
  const re = await reabrir();
  log({ revertido: true, servidor: sha(JS).slice(0, 12), reabrir: re });
}

// D123: a integração da ficha (P5) reaplica este mesmo patch sobre o servidor dela; importar não executa nada.
module.exports = { patchJs, patchTs, LINK, MARCA, provasHttp, reabrir, saude };
if (require.main === module) (async () => {
  const modo = process.argv[2];
  if (modo === 'testar') { const r = await testar(); process.exitCode = r.veredito === 'APROVADO' ? 0 : 2; return; }
  if (modo === 'reverter') return reverter('pedido humano');
  if (modo === 'conferir') { const rel = JSON.parse(fs.readFileSync(REL, 'utf8')); console.log(JSON.stringify({ hm: sp(), loja_parada: await lojaParada(), release: rel.files.length, dif: rel.files.filter((f) => sha(path.join(CAND, f.name)) !== f.sha256).map((f) => f.name), instalado: fs.readFileSync(JS, 'utf8').includes(MARCA), saude: await saude() }, null, 1)); return; }
  if (modo !== 'instalar') throw Error('uso: conferir | testar | instalar | reverter');
  if (!(await lojaParada())) { log('NAO_INSTALADO: loja não parada (23h10–05h40 e 5397 sem pedido)'); process.exitCode = 2; return; }
  const rel0 = JSON.parse(fs.readFileSync(REL, 'utf8'));
  const dif0 = rel0.files.filter((f) => sha(path.join(CAND, f.name)) !== f.sha256).map((f) => f.name);
  if (rel0.files.length !== 18 || dif0.length) { log({ NAO_INSTALADO: 'release diverge antes', dif0 }); process.exitCode = 2; return; }
  const t = await testar();
  if (t.veredito !== 'APROVADO') { log('NAO_INSTALADO: teste REPROVADO'); process.exitCode = 2; return; }
  fs.mkdirSync(BK, { recursive: true });
  fs.copyFileSync(JS, path.join(BK, 'entregas_pilot_server.js')); fs.copyFileSync(TS, path.join(BK, 'entregas_pilot_server.ts')); fs.copyFileSync(REL, path.join(BK, 'RELEASE.json'));
  log('backup ok');
  try {
    for (const [rel, src] of Object.entries(NOVOS)) { const dst = path.join(CAND, rel); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst + '.novo'); fs.renameSync(dst + '.novo', dst); }
    const js = patchJs(fs.readFileSync(JS, 'utf8')), ts = patchTs(fs.readFileSync(TS, 'utf8'));
    if (!js.ok || !ts.ok) throw Error('patch: ' + (js.motivo || ts.motivo));
    // D122: o temporário termina em .js — o Node 24 recusa `--check` em extensão desconhecida (.novo), reproduzido no caixa.
    const JSN = JS.replace(/\.js$/, '.novo.js');
    fs.writeFileSync(JSN, js.txt);
    const c = spawnSync(process.execPath, ['--check', JSN], { encoding: 'utf8', windowsHide: true });
    if (c.status !== 0) { fs.unlinkSync(JSN); throw Error('node --check'); }
    fs.renameSync(JSN, JS); fs.writeFileSync(TS, ts.txt);
    const rel = JSON.parse(fs.readFileSync(REL, 'utf8')), mud = [];
    for (const f of rel.files) { const atual = sha(path.join(CAND, f.name)); if (atual === f.sha256) continue;
      if (!['dist/tools/entregas_pilot_server.js', 'tools/entregas_pilot_server.ts'].includes(f.name)) throw Error('arquivo fora do patch divergiu: ' + f.name);
      mud.push({ name: f.name, de: f.sha256.slice(0, 12), para: atual.slice(0, 12) }); f.sha256 = atual; }
    rel.central_registro = { em: new Date().toISOString(), decisao: 'D120', motivo: 'Central de acompanhamento (leitura): módulo central-mapa, página /central/ com Leaflet 1.9.4 verificado, rota GET /api/central/*, link no console', mudou: mud,
      novos: Object.fromEntries(Object.keys(NOVOS).map((k) => [k, sha(path.join(CAND, k))])), teste: { veredito: t.veredito, provas: t.provas.length }, backup: BK };
    fs.writeFileSync(REL + '.tmp', JSON.stringify(rel, null, 2) + '\n'); fs.renameSync(REL + '.tmp', REL);
    log({ release: mud });
    const re = await reabrir();
    log({ reaberta: re });
    if (re.lancador !== 0 || re.saude.status !== 200 || re.saude.source_mode !== 'real' || re.saude.storage !== 'postgres') throw Error('5195 não voltou real/postgres');
    const h = await provasHttp();
    log({ provas_http: h });
    const res = JSON.parse(fs.readFileSync(RES, 'utf8')); res.instalado = { em: new Date().toISOString(), provas_http: h, ok: h.every((x) => x.ok) }; fs.writeFileSync(RES, JSON.stringify(res, null, 1));
    if (!h.every((x) => x.ok)) throw Error('provas HTTP');
    log('INSTALADO: central no ar em /central/; nenhuma viagem foi alterada.');
  } catch (e) { await reverter(e.message); process.exitCode = 3; }
})().catch((e) => { log('ERRO ' + e.message); process.exitCode = 1; });
