// Ponte do Itaim, 08/12 (Q-042, autorizada pelo César): a Central de Entregas passa a mandar para a nuvem, junto do resumo
// das viagens próprias, SÓ a hora prevista de volta (com a base: gps, plano ou plano vencido) e quantos motoboys da casa
// estão cadastrados. Nenhuma coordenada, trilha, endereço ou cliente sai do caixa.
//
// Troca dois arquivos do lab da ponte, com cópia do original ao lado:
//   - dispatch-overview-itaim.mjs: o contrato, o MESMO do Worker da revisão 08/12-u (aceita o formato de antes e o novo);
//   - dispatch-overview-source-itaim.mjs: lê /api/central/mapa da 5195 no máximo 1×/min, só com viagem própria aberta, e
//     para de ler quando a Central diz gps_active (a Central registra leitura de rota na auditoria em nome da conta usada).
//     D132 (Q-044): com a conta própria da ponte na config da 5195 (`ponte-nuvem`), lê a Central com ela também com o GPS
//     ligado, e a auditoria registra a máquina. Sem a conta, o comportamento de antes.
// ORDEM: o Worker 08/12-u precisa estar no ar ANTES (a 08/12-t recusa o detalhe com os campos novos). Para voltar o Worker
// para a t, desfazer esta ponte primeiro.
// Uso: node instalar-central-volta.cjs <pasta-lab> [--ensaio|--instalar|--desfazer|--conferir]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), {createHash} = require('crypto'), {pathToFileURL} = require('url');
const [dir, modo = '--ensaio'] = process.argv.slice(2);
if (!dir || !['--ensaio', '--instalar', '--desfazer', '--conferir'].includes(modo)) throw Error('uso: <pasta-lab> [--ensaio|--instalar|--desfazer|--conferir]');
const h = b => createHash('sha256').update(b).digest('hex');
const ARQ = ['dispatch-overview-itaim.mjs', 'dispatch-overview-source-itaim.mjs'];
const ORIG = {'dispatch-overview-itaim.mjs': '965ddccfe982ed2c6b75769b54b5c13bcb73d4f1a7b8bc9302a1f704ce8d10ce', 'dispatch-overview-source-itaim.mjs': '0c2c0632b475365f87fc9fcbc0fb64a65a9c54de1bda1a3cd30a0519937be553'};
const NOVO = {'dispatch-overview-itaim.mjs': 'ff0474c72d3f53e88847720ff1a211af0eadbeaba63340a04b69630186c0a3d0', 'dispatch-overview-source-itaim.mjs': 'c0e0786ad353cf32dc8feca13922197a30def202bb0a43474045bc43b3dc2f59'};
// D131: a primeira versão da ponte (instalada às 16h02 de 08/12) lia a Central uma vez por janela mesmo com o GPS ligado.
// D132: a segunda (a43c8de0…, 16h10 de 08/12) só lia com o GPS desligado; a terceira lê com a conta própria da ponte (Q-044)
// quando ela existe na config da 5195, e sem ela se comporta como a segunda.
const ANTERIOR = {'dispatch-overview-source-itaim.mjs': ['fe25dc8b83460c54dd4a0b2f695e550a20679744c11ab94db9c89ce13f4ceef7', 'a43c8de0e2654f3cea015e42ce57eeba0ade6d6a6ac65100fd8abcbdedf8b19b']};
const SUF = '.antes-central-volta-0812', RECIBO = 'RECIBO_CENTRAL_VOLTA_0812.json';
// No caixa os dois arquivos novos vão ao lado do instalador; no repositório o contrato fica em ../servidor (um só arquivo).
const L = n => path.join(dir, n), aqui = n => fs.existsSync(path.join(__dirname, n)) ? path.join(__dirname, n) : path.join(__dirname, '..', 'servidor', n), ler = p => fs.readFileSync(p);
const recibo = {modo, maquina: os.hostname(), em: new Date().toISOString(), checks: []}, ok = c => recibo.checks.push(c);
const salvar = () => { if (modo !== '--ensaio' && modo !== '--conferir') fs.writeFileSync(L(RECIBO), JSON.stringify(recibo, null, 1)); };
function atomico(p, b) { const tmp = p + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, b, {flag: 'wx'}); fs.renameSync(tmp, p); }
function estado() { return Object.fromEntries(ARQ.map(f => { const x = h(ler(L(f))); return [f, x === ORIG[f] ? 'ORIGINAL' : x === NOVO[f] ? 'NOVO' : (ANTERIOR[f] ?? []).includes(x) ? 'ANTERIOR' : 'DESCONHECIDO:' + x.slice(0, 12)]; })); }

async function autoteste(pasta) {
  const C = await import(pathToFileURL(path.join(pasta, 'dispatch-overview-itaim.mjs')).href + '?t=' + Date.now());
  const cap = Date.now() - 5000, now = Date.now();
  const velha = {observed_at: cap, trips: [{delivered: 0, rider: 'Teste', state: 'em_rota', stops: 1}]};
  const snap = {unit_id: 'ITAIM', rider_self_dispatch: true, internal_riders: [{rider_id: 'a', label: 'Teste'}, {rider_id: 'b', label: 'Outro'}],
    trips: [{trip_id: 't1', state: 'em_rota', courier_actor_id: 'a', deliveries: [{active: true, state: 'em_rota'}]}]};
  const central = {ok: true, now: new Date(cap).toISOString(), gps_active: false, trips: [{trip_id: 't1', position: {at: [-23.58, -46.67]}, return_at: new Date(cap + 1200000).toISOString(), return_basis: 'plano'}]};
  const nova = C.dispatchOverview(snap, cap, central), semCentral = C.dispatchOverview(snap, cap, null);
  const r = {
    antigo_valido: C.validDispatchOverview(velha, cap, now),
    novo_valido: C.validDispatchOverview(nova, cap, now) && nova.riders_registered === 2 && nova.trips[0].return_basis === 'plano',
    sem_coordenada: !/-23\.5|-46\.6|position/.test(JSON.stringify(nova)),
    coordenada_recusada: !C.validDispatchOverview({...velha, trips: [{...velha.trips[0], lat: -23.58}]}, cap, now),
    sem_central_igual_antes: JSON.stringify(Object.keys(semCentral).sort()) === '["observed_at","trips"]',
  };
  const F = await import(pathToFileURL(path.join(pasta, 'dispatch-overview-source-itaim.mjs')).href + '?t=' + Date.now());
  r.fonte_exporta = typeof F.readDispatchOverview === 'function';
  if (fs.existsSync(path.join(pasta, 'contrato-gestor-integrado-r77.lab.mjs'))) {
    const G = await import(pathToFileURL(path.join(pasta, 'contrato-gestor-integrado-r77.lab.mjs')).href + '?t=' + Date.now());
    r.contrato_da_ponte_carrega = typeof G.validateDetail === 'function' && typeof G.readDetail === 'function';
  }
  return r;
}

(async () => {
  for (const f of ARQ) { assert(h(ler(aqui(f))) === NOVO[f], 'arquivo novo ao lado do instalador não confere: ' + f); }
  ok('arquivos novos conferidos (SHA-256)');
  recibo.antes = estado();
  if (modo === '--ensaio') {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'central-volta-'));
    for (const n of fs.readdirSync(dir)) if (/\.mjs$/.test(n) && fs.statSync(L(n)).isFile() && !/console-operacional|\.dpapi/i.test(n)) fs.copyFileSync(L(n), path.join(tmp, n));
    for (const f of ARQ) fs.copyFileSync(aqui(f), path.join(tmp, f));
    recibo.autoteste = await autoteste(tmp);
    fs.rmSync(tmp, {recursive: true, force: true});
    assert(Object.values(recibo.autoteste).every(Boolean), 'autoteste reprovado');
    ok('ensaio numa cópia: contrato e fonte novos carregam, formato antigo e novo válidos, coordenada recusada');
    recibo.estado = 'ENSAIO_VERIFICADO';
  } else if (modo === '--instalar') {
    for (const f of ARQ) assert(['ORIGINAL', 'NOVO', 'ANTERIOR'].includes(recibo.antes[f]), 'arquivo do lab desconhecido: ' + f);
    for (const f of ARQ) {
      const b = L(f + SUF);
      if (fs.existsSync(b)) assert(h(ler(b)) === ORIG[f], 'cópia antiga não é o original: ' + f);
      else if (recibo.antes[f] === 'ORIGINAL') fs.copyFileSync(L(f), b, fs.constants.COPYFILE_EXCL);
      assert(fs.existsSync(b), 'sem cópia do original: ' + f);
    }
    ok('cópias dos originais ao lado (' + SUF + ')');
    for (const f of ARQ) if (recibo.antes[f] !== 'NOVO') atomico(L(f), ler(aqui(f)));
    recibo.depois = estado();
    assert(ARQ.every(f => recibo.depois[f] === 'NOVO'), 'instalação não conferiu');
    recibo.autoteste = await autoteste(dir);
    assert(Object.values(recibo.autoteste).every(Boolean), 'autoteste reprovado no lab');
    ok('instalado e conferido no lab; a ponte usa na próxima janela');
    recibo.estado = 'INSTALADO';
  } else if (modo === '--desfazer') {
    for (const f of ARQ) { const b = L(f + SUF); assert(fs.existsSync(b) && h(ler(b)) === ORIG[f], 'cópia do original ausente ou diferente: ' + f); }
    for (const f of ARQ) if (recibo.antes[f] !== 'ORIGINAL') atomico(L(f), ler(L(f + SUF)));
    recibo.depois = estado();
    assert(ARQ.every(f => recibo.depois[f] === 'ORIGINAL'), 'desfazer não conferiu');
    ok('originais de volta');
    recibo.estado = 'DESFEITO';
  } else {
    // Leitura real, sem gravar nada no lab: o que a ponte mandaria agora (só forma e contagens; nenhum nome ou hora).
    const F = await import(pathToFileURL(L('dispatch-overview-source-itaim.mjs')).href + '?t=' + Date.now());
    const C = await import(pathToFileURL(L('dispatch-overview-itaim.mjs')).href + '?t=' + Date.now());
    const cap = Date.now(), v = await F.readDispatchOverview(cap);
    const bases = {}; for (const t of v?.trips ?? []) bases[String(t.return_basis ?? 'sem_campo')] = (bases[String(t.return_basis ?? 'sem_campo')] ?? 0) + 1;
    recibo.leitura = {formato: !v ? null : Object.hasOwn(v, 'riders_registered') ? 'novo' : 'antigo', valida: !!v && C.validDispatchOverview(v, cap, Date.now()),
      viagens: v?.trips.length ?? null, cadastrados: v?.riders_registered ?? null, bases, com_hora: (v?.trips ?? []).filter(t => Number.isSafeInteger(t.return_at)).length,
      sem_coordenada: !v || !/latitude|longitude|"lat"|"lng"|position|trail|path|-23\.\d|-46\.\d/.test(JSON.stringify(v))};
    try { const u = JSON.parse(fs.readFileSync(L('BRIDGE_CONSOLIDADO_LAST_RUN.json'), 'utf8')); const e = (u.events ?? []).slice(-3);
      recibo.ponte = {at: u.at, modo: u.mode, ultimos: e.map(x => ({passed: x.passed, resumo_incluido: x.dispatchOverviewIncluded ?? null, detalhe: x.detail?.status ?? null, aceito: x.detail?.accepted ?? null, erro: x.error ?? null}))}; } catch { recibo.ponte = null; }
    recibo.estado = 'CONFERIDO';
  }
  salvar(); console.log(JSON.stringify(recibo));
})().catch(e => { recibo.estado = 'FALHOU'; recibo.erro = String(e.message).slice(0, 300); try { salvar(); } catch {} console.log(JSON.stringify(recibo)); process.exitCode = 1; });
function assert(c, m) { if (!c) throw Error(m); }
