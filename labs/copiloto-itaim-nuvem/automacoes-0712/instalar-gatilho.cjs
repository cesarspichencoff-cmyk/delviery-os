'use strict';
// Instalador do gatilho pelo evento do Gestor (07/12/2026). No caixa, em claude-0612\gatilho-0712\:
//   node instalar-gatilho.cjs testar     monta núcleo/http com o patch numa pasta temporária e prova (com CONTROLE vermelho
//                                        contra o núcleo instalado); grava TESTE_GATILHO.json com os SHA testados
//   node instalar-gatilho.cjs aplicar    só com teste APROVADO dos MESMOS SHA, loja fechada (23h30–05h00 SP, núcleo parado):
//                                        backup → cópia → node --check → chaves ligadas → reinício oficial → saúde;
//                                        qualquer falha de saúde → reverter sozinho
//   node instalar-gatilho.cjs reverter   devolve núcleo, http e config do backup e reinicia (mesmo reinício oficial)
// Nada aqui toca a 5298, o Teknisa, pedidos reais ou o Gestor: o teste usa fonte, robô e previsão sintéticos.
const fs = require('fs'), path = require('path'), os = require('os'), net = require('net'), crypto = require('crypto'), { spawnSync } = require('child_process');
const D = 'C:/Users/Tata/DeliveryOS-ReaderV3-Preflight/Ensaio-Copiloto-d5282034';
const B = 'C:/Users/Tata/DeliveryOS-Ensaio/claude-0612', AQUI = __dirname, BK = path.join(AQUI, 'rollback'), LOG = path.join(B, 'ATIVACAO_NOITE.jsonl');
const CFG = path.join(D, '_arquivo', 'acoes-itaim', 'config.json'), TESTE = path.join(AQUI, 'TESTE_GATILHO.json');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const reg = (passo, r) => { fs.appendFileSync(LOG, JSON.stringify({ em: new Date().toISOString(), passo: 'GATILHO_' + passo, ...r }) + '\n'); console.log(passo, JSON.stringify(r)); };
const troca = (s, de, para, rot) => { const n = s.split(de).length - 1; if (n !== 1) throw Error('ANCORA_' + rot + '_' + n); return s.replace(de, () => para); };

function patchNucleo(s) {
  s = troca(s, "async function executar({ tipo, origem, chave, pedido, n, recibo, individual=false }) {", "async function executar({ tipo, origem, chave, pedido, n, recibo, individual=false, meta }) {", 'EXEC');
  s = troca(s, "n: tipo === 'AVISO' ? n : undefined, inicio };", "n: tipo === 'AVISO' ? n : undefined, inicio, ...(meta || {}) };", 'BASE');
  s = troca(s, "    if ((tipo==='PRONTO'?conferencia.completo!==true:conferencia.montagem!==true) ||",
    "    // 07/12 (César): o aviso também nasce do Pronto dado no Gestor, com a quantidade EXATA prevista pelo motor de sacolas.\n" +
    "    // Fica registrado como PREVISTA_EXATA (nunca conferida); a montagem conferida continua aceita como antes.\n" +
    "    const pelaPrevisao = tipo === 'AVISO' && conferencia.gatilho === 'GESTOR_PRONTO' && conferencia.base === 'PREVISTA_EXATA', meta = pelaPrevisao ? { gatilho: 'GESTOR_PRONTO', base: 'PREVISTA_EXATA' } : undefined;\n" +
    "    if ((tipo==='PRONTO'?conferencia.completo!==true:(conferencia.montagem!==true&&!pelaPrevisao)) ||", 'CONF');
  s = troca(s, "n: tipo === 'AVISO' ? n : undefined, estado: 'AGENDADO', executaEm });", "n: tipo === 'AVISO' ? n : undefined, estado: 'AGENDADO', executaEm, ...(meta || {}) });", 'AGENDA');
  s = troca(s, "const fim = await executar({ tipo, origem: 'AUTO', chave: v.chave, pedido: v.pedido, n, recibo });", "const fim = await executar({ tipo, origem: 'AUTO', chave: v.chave, pedido: v.pedido, n, recibo, meta });", 'TIMER');
  return s;
}
function patchHttp(s) {
  s = troca(s, "setTimeout(() => { try { nucleo.retomar(); } catch {} }, 2000);",
    "setTimeout(() => { try { nucleo.retomar(); } catch {} }, 2000);\n" +
    "// 07/12: gatilho pelo evento do Gestor (Pronto registrado do Gestor; aviso com a quantidade exata do motor). Falha = 5397 como antes.\n" +
    "let gatilho = null; try { gatilho = require('./gatilho-gestor-itaim.cjs').criarGatilho({ nucleo, fonte, livro, chaveDe: N.chaveDe, config: lerConfig }); gatilho.iniciar(15000); } catch (e) { console.error('GATILHO_INDISPONIVEL', e && e.message); }", 'START');
  s = troca(s, "    if (req.method === 'GET' && u.pathname === '/nucleo/evidencia')",
    "    if (req.method === 'GET' && u.pathname === '/nucleo/gatilho') { responder(res, 200, gatilho ? gatilho.estado() : { estado: 'indisponivel' }); return true; }\n    if (req.method === 'GET' && u.pathname === '/nucleo/evidencia')", 'ROTA');
  s = troca(s, "provaLista: r.provaLista || null })) });", "provaLista: r.provaLista || null, gatilho: r.gatilho || null, base: r.base || null })) });", 'LIVRO');
  return s;
}
function montar(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const nuc = patchNucleo(fs.readFileSync(path.join(D, 'nucleo-acoes-itaim.cjs'), 'utf8')), htp = patchHttp(fs.readFileSync(path.join(D, 'nucleo-http-itaim.cjs'), 'utf8')), gat = fs.readFileSync(path.join(AQUI, 'gatilho-gestor-itaim.cjs'), 'utf8');
  fs.writeFileSync(path.join(dir, 'nucleo-acoes-itaim.cjs'), nuc); fs.writeFileSync(path.join(dir, 'nucleo-http-itaim.cjs'), htp); fs.writeFileSync(path.join(dir, 'gatilho-gestor-itaim.cjs'), gat);
  fs.copyFileSync(path.join(D, 'teste-supervisao-dupla.cjs'), path.join(dir, 'teste-supervisao-dupla.cjs'));
  return { nucleo: sha(nuc), http: sha(htp), gatilho: sha(gat), base_nucleo: sha(fs.readFileSync(path.join(D, 'nucleo-acoes-itaim.cjs'))), base_http: sha(fs.readFileSync(path.join(D, 'nucleo-http-itaim.cjs'))) };
}

// ── Prova sintética: fonte, robô e previsão falsos; núcleo e livro reais (em pasta temporária). ──
async function cenario(dirNucleo) {
  for (const k of Object.keys(require.cache)) if (k.startsWith(dirNucleo)) delete require.cache[k];
  const N = require(path.join(dirNucleo, 'nucleo-acoes-itaim.cjs')), G = require(path.join(AQUI, 'gatilho-gestor-itaim.cjs'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gat-')), agora = Date.now(), iso = t => new Date(t).toISOString(), h = x => crypto.createHash('sha256').update(x).digest('hex');
  const uid = i => '00000000-0000-4000-8000-00000000000' + i;
  const ped = (i, cod, ev) => ({ id_interno: uid(i), codigo_curto: cod, criado_em: iso(agora - 20 * 60e3), itens: [], eventos: { CONFIRMED: iso(agora - 19 * 60e3), ...ev } });
  let pedidos = [];
  const fonte = N.criarFonte({ leitor: () => ({ estado: 'lido', pedidos }), cacheMs: 0 });
  const chamadas = { aviso: [], pronto: 0 };
  const robo = { aviso: async (c, n, o) => { if (!o.podeAgir()) return { resultado: 'acao_revogada' }; chamadas.aviso.push(c + ':' + n); return { resultado: 'enviado' }; }, pronto: async () => { chamadas.pronto++; return { resultado: 'pronto_no_gestor' }; } };
  const mk = cfgExtra => { const livro = N.criarLivro(path.join(tmp, 'livro-' + Math.random().toString(36).slice(2) + '.jsonl')); const cfg = { unidade: 'ITAIM', vinculoVerificado: true, prontoAutomatico: true, avisoAutomatico: true, dispensaEvidenciaSupervisionada: true, janelaCancelarMs: 40, ...cfgExtra };
    const nucleo = N.criarNucleo({ fonte, livro, robo, config: () => cfg, validarRecibo: ({ tipo, n }) => tipo === 'PRONTO' || (Number.isInteger(n) && n >= 2) }); return { livro, nucleo, cfg }; };
  let snap = null; const lerPrevisao = async () => snap;
  const { livro, nucleo, cfg } = mk({});
  const gat = G.criarGatilho({ nucleo, fonte, livro, chaveDe: N.chaveDe, config: () => cfg, lerPrevisao });
  const ready = iso(agora + 1000);
  pedidos = [ped(1, '1111', { READY_TO_PICKUP: ready }), ped(2, '2222', { READY_TO_PICKUP: ready }), ped(3, '3333', { READY_TO_PICKUP: ready }),
    ped(4, '4444', { READY_TO_PICKUP: iso(agora - 10 * 60e3) }), ped(5, '5555', { READY_TO_PICKUP: ready, CANCELLED: ready }), ped(8, '8888', { READY_TO_PICKUP: ready })];
  snap = { operacao_ifood: { gravado_em: iso(Date.now()), medicao_itaim: { duas_sacolas: [{ chave_gestor: h(uid(1)), exatas: 3, minimo: 3 }, { chave_gestor: h(uid(2)), exatas: null, minimo: 2 }, { chave_gestor: h(uid(5)), exatas: 2, minimo: 2 }, { chave_gestor: h(uid(8)), exatas: 1, minimo: 1 }] } } };
  await gat.ciclo(); await new Promise(r => setTimeout(r, 400)); await gat.ciclo(); await new Promise(r => setTimeout(r, 200));
  const av1 = livro.estado(N.chaveDe('AVISO', uid(1))), pr1 = livro.estado(N.chaveDe('PRONTO', uid(1)));
  const repetirPronto = await nucleo.direto({ tipo: 'PRONTO', codigo: '1111' });
  const gesto = await nucleo.direto({ tipo: 'AVISO', origem: 'BOTAO', codigo: '2222', n: 2 });
  // leitura velha da previsão → nada; chave desligada → nada
  const b = mk({}); const gat2 = G.criarGatilho({ nucleo: b.nucleo, fonte, livro: b.livro, chaveDe: N.chaveDe, config: () => b.cfg, lerPrevisao: async () => ({ operacao_ifood: { gravado_em: iso(Date.now() - 10 * 60e3), medicao_itaim: snap.operacao_ifood.medicao_itaim } }) });
  const antes2 = chamadas.aviso.length; await gat2.ciclo(); await new Promise(r => setTimeout(r, 300));
  const c = mk({ avisoAutomatico: false }); const gat3 = G.criarGatilho({ nucleo: c.nucleo, fonte, livro: c.livro, chaveDe: N.chaveDe, config: () => c.cfg, lerPrevisao });
  await gat3.ciclo(); await new Promise(r => setTimeout(r, 300));
  return {
    E1_aviso_exato_enviado_uma_vez: chamadas.aviso.filter(x => x === '1111:3').length === 1 && av1?.estado === 'ENVIADO' && av1?.origem === 'AUTO',
    E2_aviso_marcado_previsto_nunca_conferido: av1?.base === 'PREVISTA_EXATA' && av1?.gatilho === 'GESTOR_PRONTO',
    E3_pronto_registrado_do_gestor_sem_clique: pr1?.estado === 'CONFIRMADO' && pr1?.origem === 'GESTOR' && chamadas.pronto === 0,
    E4_robo_nao_repete_pronto_do_gestor: repetirPronto?.motivo === 'ja_pronto' || repetirPronto?.motivo === 'duplicado_no_livro',
    E5_minimo_nao_dispara: chamadas.aviso.filter(x => x.startsWith('2222:')).length === 1 && livro.estado(N.chaveDe('AVISO', uid(2)))?.origem === 'BOTAO',
    E6_sem_previsao_nao_dispara: !chamadas.aviso.some(x => x.startsWith('3333:')),
    E7_pronto_antigo_ignorado: !livro.estado(N.chaveDe('PRONTO', uid(4))) && !chamadas.aviso.some(x => x.startsWith('4444:')),
    E8_cancelado_nao_dispara: !chamadas.aviso.some(x => x.startsWith('5555:')),
    E9_uma_sacola_nao_dispara: !chamadas.aviso.some(x => x.startsWith('8888:')),
    E10_gesto_humano_intacto: gesto?.estado === 'enviado' && chamadas.aviso.includes('2222:2'),
    E11_previsao_velha_nao_dispara: chamadas.aviso.length === antes2 + 0 && gat2.estado().recusados.previsao_velha >= 1,
    E12_chave_desligada_nao_dispara: !c.livro.estado(N.chaveDe('AVISO', uid(1))) && gat3.estado().recusados.automatico_desligado >= 1,
  };
}
async function testar() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gat-nuc-')), shas = montar(dir);
  for (const f of ['nucleo-acoes-itaim.cjs', 'nucleo-http-itaim.cjs', 'gatilho-gestor-itaim.cjs']) { const r = spawnSync(process.execPath, ['--check', path.join(dir, f)], { encoding: 'utf8', windowsHide: true }); if (r.status !== 0) throw Error('CHECK_' + f + ' ' + r.stderr); }
  const novo = await cenario(dir);
  const ctl = fs.mkdtempSync(path.join(os.tmpdir(), 'gat-ctl-')); for (const f of ['nucleo-acoes-itaim.cjs', 'teste-supervisao-dupla.cjs']) fs.copyFileSync(path.join(D, f), path.join(ctl, f));
  const controle = await cenario(ctl);
  const aprovado = Object.values(novo).every(Boolean) && controle.E1_aviso_exato_enviado_uma_vez === false;
  const out = { em: new Date().toISOString(), veredito: aprovado ? 'APROVADO' : 'REPROVADO', shas, novo, controle_instalado_E1: controle.E1_aviso_exato_enviado_uma_vez };
  fs.writeFileSync(TESTE, JSON.stringify(out, null, 1)); reg('teste', { veredito: out.veredito, falhas: Object.entries(novo).filter(([, v]) => !v).map(([k]) => k), controle_E1: controle.E1_aviso_exato_enviado_uma_vez });
  return out;
}
const hm = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return +(g('hour') + g('minute')); };
const escuta = p => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: p }); s.setTimeout(1500); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.on('timeout', () => { s.destroy(); r(false); }); });
const reiniciar = () => { const r = spawnSync(process.execPath, [path.join(B, 'instalar-sac-loja.cjs'), 'reiniciar'], { cwd: B, encoding: 'utf8', windowsHide: true, timeout: 10 * 60000 }); return { codigo: r.status, saida: ((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).slice(-3).join(' | ').slice(0, 500) }; };
const get = async p => { try { const x = await fetch('http://127.0.0.1:5397' + p, { signal: AbortSignal.timeout(6000) }); return { status: x.status, j: await x.json() }; } catch (e) { return { status: 'ERR', j: { erro: e.message } }; } };
const ligarChaves = v => { const c = JSON.parse(fs.readFileSync(CFG, 'utf8')); const n = { ...c, prontoAutomatico: v, avisoAutomatico: v }; delete n.desligadoEm; delete n.desligadoPor; if (v) { n.religadoEm = new Date().toISOString(); n.religadoPor = 'cesar (missão final 07/12: automações com gatilho pelo evento do Gestor) via claude'; } fs.writeFileSync(CFG + '.tmp', JSON.stringify(n, null, 2)); fs.renameSync(CFG + '.tmp', CFG); };
function restaurar() { for (const f of ['nucleo-acoes-itaim.cjs', 'nucleo-http-itaim.cjs', 'config.json']) { const de = path.join(BK, f), para = f === 'config.json' ? CFG : path.join(D, f); if (fs.existsSync(de)) fs.copyFileSync(de, para); } const g = path.join(D, 'gatilho-gestor-itaim.cjs'); if (fs.existsSync(g)) fs.renameSync(g, g + '.revertido-' + Date.now()); }
async function aplicar() {
  const t = JSON.parse(fs.readFileSync(TESTE, 'utf8')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gat-apl-')), shas = montar(dir);
  if (t.veredito !== 'APROVADO' || JSON.stringify(t.shas) !== JSON.stringify(shas)) throw Error('TESTE_NAO_CORRESPONDE');
  // Loja fechada = janela 23h30–05h00 SP E núcleo parado (sem pedido em curso, nada a conferir). Até 05/12 a 5298 se
  // desligava às 23h05 e servia de sinal; desde 05/12 ela roda sem encerramento programado (estado-5298.json:
  // "sem_encerramento_programado"), então "5298 escutando" deixou de significar loja aberta. Mesmo critério da janela do Salão.
  // --autorizado-agora: César, 07/12 ~21h ("execução imediata... sem perder pedidos"): só o relógio sai; o núcleo parado fica.
  const h = hm(), agora = process.argv.includes('--autorizado-agora'); if (!agora && !(h >= 2330 || h < 500)) throw Error('FORA_DA_JANELA ' + h);
  if (agora) reg('portao_relogio', { h, autorizado_agora: true });
  const parado = await get('/nucleo/estado'); if (!(parado.status === 200 && !parado.j.pedido && Array.isArray(parado.j.aConferir) && parado.j.aConferir.length === 0)) throw Error('LOJA_EM_MOVIMENTO');
  fs.mkdirSync(BK, { recursive: true });
  const bk = {}; for (const f of ['nucleo-acoes-itaim.cjs', 'nucleo-http-itaim.cjs']) { fs.copyFileSync(path.join(D, f), path.join(BK, f)); bk[f] = sha(fs.readFileSync(path.join(BK, f))); } fs.copyFileSync(CFG, path.join(BK, 'config.json')); bk.config = sha(fs.readFileSync(path.join(BK, 'config.json')));
  reg('backup', bk);
  for (const f of ['gatilho-gestor-itaim.cjs', 'nucleo-acoes-itaim.cjs', 'nucleo-http-itaim.cjs']) { fs.copyFileSync(path.join(dir, f), path.join(D, f + '.novo')); fs.renameSync(path.join(D, f + '.novo'), path.join(D, f)); }
  const conf = { nucleo: sha(fs.readFileSync(path.join(D, 'nucleo-acoes-itaim.cjs'))) === shas.nucleo, http: sha(fs.readFileSync(path.join(D, 'nucleo-http-itaim.cjs'))) === shas.http, gatilho: sha(fs.readFileSync(path.join(D, 'gatilho-gestor-itaim.cjs'))) === shas.gatilho };
  ligarChaves(true); reg('copiado', conf);
  const r = reiniciar(); reg('reinicio', r);
  await new Promise(ok => setTimeout(ok, 20000));
  const est = await get('/nucleo/estado'), gat = await get('/nucleo/gatilho');
  const saude = est.status === 200 && est.j.vinculo === true && est.j.pedidoDoGerente?.avisoAutomatico === true && est.j.pedidoDoGerente?.prontoAutomatico === true && gat.status === 200 && typeof gat.j.ciclos === 'number' && r.codigo === 0 && Object.values(conf).every(Boolean);
  reg('saude', { ok: saude, vinculo: est.j.vinculo, efetivo: { pronto: est.j.prontoAutomatico, aviso: est.j.avisoAutomatico }, gatilho: gat.status === 200 ? { ciclos: gat.j.ciclos, inicio: gat.j.inicio } : gat.j });
  if (!saude) { restaurar(); const r2 = reiniciar(); reg('revertido_por_saude', r2); process.exitCode = 1; }
}
async function reverter() { restaurar(); reg('reverter', reiniciar()); }
const cmd = process.argv[2];
(cmd === 'testar' ? testar() : cmd === 'aplicar' ? aplicar() : cmd === 'reverter' ? reverter() : Promise.reject(Error('uso: testar|aplicar|reverter'))).catch(e => { reg('erro', { cmd, erro: e.message }); process.exitCode = 1; });
