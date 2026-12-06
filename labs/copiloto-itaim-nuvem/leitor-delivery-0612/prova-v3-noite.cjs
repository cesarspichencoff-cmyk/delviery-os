'use strict';
// PROVA NOTURNA do leitor v3 CANDIDATO (só leitura no SQL; nada instala; nada em ProgramData é escrito).
// Uma execução, oculta, em 07/12 entre 00h40 e 01h30 SP, só com a loja fechada (5298 sem escutar). Ordem:
//   1. escolhe a variante pelo resultado do laboratório das 23h15 (V1 aceita > V2s aceita > V0: só leitura em bloco e
//      segunda tentativa);
//   2. gera o v3 e os chicotes (gerar-watcher-v3.cjs, âncoras exatas sobre a v2 de SHA A6307AEB…);
//   3. roda, como o usuário atual e em pastas temporárias, 3 ciclos de cada um:
//        v2 (referência) · v3 · v2 de novo (estabilidade) · v2 com tempo-limite injetado no 2º ciclo (REPRODUZ a perda do
//        lote) · v3 com o mesmo tempo-limite (deve completar com 1 segunda tentativa) · v3 com erro de sintaxe injetado
//        (não é passageiro: deve continuar falhando);
//   4. compara os eventos emitidos POR NOME (comanda + hash da base do evento): igualdade prova a mesma base byte a byte;
//   5. apaga as pastas temporárias (contêm observações de pedidos) e grava só contagens, hashes e veredito.
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto'), { spawnSync } = require('child_process');
const A = __dirname, LOG = path.join(A, 'prova-v3.log'), OUT = path.join(A, 'RESULTADO_V3.json'), TMP = path.join(A, 'tmp-v3');
const V2 = 'C:\\ProgramData\\TataComandaReader\\bin\\tata_reader_continuous_watch_candidate_v2.ps1';
const log = x => fs.appendFileSync(LOG, new Date().toISOString() + ' ' + x + '\n');
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour') + g('minute')) }; };
const escuta = p => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: p }); s.setTimeout(1500); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.on('timeout', () => { s.destroy(); r(false); }); });
const H = s => crypto.createHash('sha256').update(s).digest('hex');
const DIA = process.env.PROVA_DIA || '2026-12-07', INI = Number(process.env.PROVA_INI || 40), FIM = Number(process.env.PROVA_FIM || 130);

function escolher() {
  try {
    const r = JSON.parse(fs.readFileSync(path.join(A, 'RESULTADO_LAB_LEITOR.json'), 'utf8').replace(/^\uFEFF/, ''));
    if (r.aceite?.V1?.aceita) return { variante: 'V1', motivo: 'V1 aceita pelo laboratório' };
    if (r.aceite?.V2s?.aceita) return { variante: 'V2s', motivo: 'V1 recusada; V2s aceita' };
    return { variante: 'V0', motivo: 'nenhuma variante aceita: v3 só com leitura em bloco e segunda tentativa' };
  } catch (e) { return { variante: 'V0', motivo: 'resultado do laboratório ausente ou ilegível: ' + e.message }; }
}

function rodar(nome, arquivo) {
  const d = path.join(TMP, nome); fs.mkdirSync(d, { recursive: true });
  const t0 = Date.now();
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', arquivo,
    '-MaxPolls', '3', '-PollSeconds', '1', '-StablePolls', '2', '-TopOrders', '50', '-EmitExistingOnBootstrap',
    '-CheckpointPath', path.join(d, 'cp.json'), '-EventDir', path.join(d, 'ev')], { windowsHide: true, encoding: 'utf8', timeout: 120000 });
  let run = null; try { run = JSON.parse(r.stdout); } catch {}
  const ev = fs.existsSync(path.join(d, 'ev')) ? fs.readdirSync(path.join(d, 'ev')).sort() : [];
  const erro = (r.stderr || '').match(/(Tempo Limite|Timeout|SELEC|Sintaxe|syntax|[A-Z_]{8,})/i);
  return { nome, codigo: r.status, ms: Date.now() - t0, status: run?.status ?? null, polls: run?.polls ?? null,
    poll_errors: run?.poll_errors ?? null, poll_retries: run?.poll_retries ?? null, eventos: ev.length,
    eventos_hash: H(ev.join('\n')), erro_classe: r.status === 0 ? null : (erro ? erro[1] : 'outro') };
}

(async () => {
  log('inicio pid ' + process.pid + ' ' + JSON.stringify(sp()));
  while (!(sp().dia === DIA && sp().hm >= INI) && sp().dia <= DIA) await new Promise(r => setTimeout(r, 30000));
  const s = sp(); if (s.dia !== DIA || s.hm > FIM) return log('fora da janela: nada feito ' + JSON.stringify(s));
  if (await escuta(5298)) return log('5298 escutando: loja não fechada, nada feito');
  const esc = escolher(); log('variante ' + JSON.stringify(esc));
  const dirV3 = path.join(A, 'v3-noite');
  const g = spawnSync(process.execPath, [path.join(A, 'gerar-watcher-v3.cjs'), V2, esc.variante, dirV3], { windowsHide: true, encoding: 'utf8', timeout: 60000 });
  if (g.status !== 0) { fs.writeFileSync(OUT, JSON.stringify({ veredito: 'GERACAO_FALHOU', esc, erro: (g.stderr || '').slice(-300) }, null, 1)); return log('geracao falhou'); }
  const manifesto = JSON.parse(fs.readFileSync(path.join(dirV3, 'MANIFESTO_V3.json'), 'utf8'));
  const f = n => path.join(dirV3, n);
  const r = {};
  try {
    r.v2 = rodar('v2', f('chicote-v2.ps1'));
    r.v3 = rodar('v3', f('chicote-v3.ps1'));
    r.v2b = rodar('v2b', f('chicote-v2.ps1'));
    r.v2_tempo = rodar('v2_tempo', f('chicote-v2-falha-tempo.ps1'));
    r.v3_tempo = rodar('v3_tempo', f('chicote-v3-falha-tempo.ps1'));
    r.v3_sintaxe = rodar('v3_sintaxe', f('chicote-v3-falha-sintaxe.ps1'));
  } finally { fs.rmSync(TMP, { recursive: true, force: true }); }
  const ok = (x, c) => x && x.codigo === 0 && x.status === 'COMPLETED' && x.poll_errors === 0 && (c ? c(x) : true);
  const criterios = {
    dados_estaveis: r.v2.eventos_hash === r.v2b.eventos_hash && r.v2.eventos > 0,
    v3_identico_a_v2: ok(r.v3, x => x.poll_retries === 0) && r.v3.eventos_hash === r.v2.eventos_hash,
    v2_reproduz_perda: r.v2_tempo.codigo !== 0,
    v3_absorve_tempo_limite: ok(r.v3_tempo, x => x.poll_retries === 1) && r.v3_tempo.eventos_hash === r.v2.eventos_hash,
    v3_nao_mascara_erro_real: r.v3_sintaxe.codigo !== 0,
  };
  const veredito = Object.values(criterios).every(Boolean) ? 'V3_PROVADO_EM_LABORATORIO' : 'V3_REPROVADO';
  fs.writeFileSync(OUT, JSON.stringify({ schema: 'deliveryos-prova-leitor-v3@1', quando: new Date().toISOString(), escolha: esc,
    manifesto, execucoes: r, criterios, veredito, pastas_temporarias_apagadas: !fs.existsSync(TMP) }, null, 1));
  log('veredito ' + veredito);
})().catch(e => { log('ERRO ' + e.message); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} });
