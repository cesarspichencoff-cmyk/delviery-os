'use strict';
// Instalação do leitor v3 CANDIDATO no caixa: só com decisão do César, numa janela segura (loja fechada).
//   node instalar-leitor-v3.cjs conferir    só lê: portões abaixo, nada muda
//   node instalar-leitor-v3.cjs instalar    portões → backup por SHA → v3 ao lado da v2 → config aponta v3 → reinicia o
//                                          serviço → espera o 1º lote OK com o SHA novo; se não vier em 4 min, REVERTE
//   node instalar-leitor-v3.cjs reverter    devolve a config do backup (a v2 nunca é apagada) e reinicia o serviço
// Portões: prova noturna V3_PROVADO_EM_LABORATORIO; v2 e config com os SHA de hoje; v3 com o SHA do manifesto da prova;
// serviço rodando; leitor sem falha seguida; 5298 fechada; janela 05h20–05h35 SP (ou --fora-da-janela, nunca automático).
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto'), { execFileSync } = require('child_process');
const A = __dirname, BIN = 'C:\\ProgramData\\TataComandaReader\\bin', ST = 'C:\\ProgramData\\TataComandaReader\\state';
const CFG = path.join(BIN, 'tata_reader_supervisor_v1.config.json'), V2 = path.join(BIN, 'tata_reader_continuous_watch_candidate_v2.ps1');
const V3_DEST = path.join(BIN, 'tata_reader_continuous_watch_candidate_v3.ps1'), HB = path.join(ST, 'reader-heartbeat-v1.json');
const V2_SHA = 'A6307AEB2E47B2F03AD8A1CEA190C9EFF0C90C9CA3D3F5CA58E6CFEA7649B2E5';
const PROVA = path.join(A, 'RESULTADO_V3.json'), V3_SRC = path.join(A, 'v3-noite', 'tata_reader_continuous_watch_candidate_v3.ps1');
const BK = path.join(A, 'rollback-v3'), LOG = path.join(A, 'instalar-leitor-v3.log');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').toUpperCase();
const log = x => { const l = new Date().toISOString() + ' ' + x; fs.appendFileSync(LOG, l + '\n'); console.log(l); };
const jl = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); return Number(f.find(x => x.type === 'hour').value + f.find(x => x.type === 'minute').value); };
const escuta = p => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: p }); s.setTimeout(1500); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.on('timeout', () => { s.destroy(); r(false); }); });
const servico = acao => execFileSync('powershell.exe', ['-NoProfile', '-Command', acao === 'status' ? "(Get-Service TataComandaReader).Status.ToString()" : 'Restart-Service TataComandaReader -Force; (Get-Service TataComandaReader).Status.ToString()'], { windowsHide: true, encoding: 'utf8', timeout: 90000 }).trim();
const dorme = ms => new Promise(r => setTimeout(r, ms));

async function portoes(foraDaJanela) {
  const p = {};
  try {
    const r = jl(PROVA); p.prova = { ok: r.veredito === 'V3_PROVADO_EM_LABORATORIO', veredito: r.veredito, variante: r.escolha?.variante };
    // Equivalência, integridade e recuperação: TODO critério da prova verdadeiro, um a um (não só o veredito).
    const c = r.criterios || {}; p.criterios = { ok: ['dados_estaveis', 'v3_identico_a_v2', 'v2_reproduz_perda', 'v3_absorve_tempo_limite', 'v3_nao_mascara_erro_real'].every(k => c[k] === true), criterios: c };
    p.v3 = { ok: fs.existsSync(V3_SRC) && sha(V3_SRC) === r.manifesto?.arquivos?.['tata_reader_continuous_watch_candidate_v3.ps1'] && r.manifesto?.v2_sha256 === V2_SHA };
  } catch (e) { p.prova = { ok: false, erro: e.message }; p.criterios = { ok: false }; p.v3 = { ok: false }; }
  p.v2 = { ok: sha(V2) === V2_SHA };
  const cfg = jl(CFG); p.config = { ok: cfg.watcher_path === V2 && String(cfg.watcher_sha256).toUpperCase() === V2_SHA };
  p.servico = { ok: servico('status') === 'Running' };
  const hb = jl(HB); p.leitor = { ok: hb.state === 'RUNNING' && hb.consecutive_failures === 0 && hb.last_batch?.outcome === 'OK', estado: hb.state };
  p.loja_fechada = { ok: !(await escuta(5298)) };
  const hm = sp(); p.janela = { ok: foraDaJanela || (hm >= 520 && hm <= 535), hm };
  return p;
}
async function esperarLoteV3(shaV3, ms) {
  const fim = Date.now() + ms, desde = Date.now();
  while (Date.now() < fim) {
    await dorme(10000);
    try { const hb = jl(HB); if (hb.watcher?.expected_sha256 === shaV3 && hb.watcher?.sha256_verified && hb.last_batch?.outcome === 'OK' && Date.parse(hb.last_batch.finished_at) > desde) return { ok: true, lote: hb.last_batch.seq }; } catch {}
  }
  return { ok: false };
}
async function reverter(motivo) {
  log('REVERTER ' + motivo);
  const b = path.join(BK, 'tata_reader_supervisor_v1.config.json');
  if (!fs.existsSync(b)) throw Error('SEM_BACKUP_DA_CONFIG');
  fs.copyFileSync(b, CFG); log('config restaurada sha=' + sha(CFG) + ' servico=' + servico('restart'));
  const v = await esperarLoteV3(V2_SHA, 240000); log('v2 de volta: ' + JSON.stringify(v)); return v;
}

(async () => {
  const modo = process.argv[2], fora = process.argv.includes('--fora-da-janela');
  if (modo === 'conferir') { console.log(JSON.stringify(await portoes(fora), null, 1)); return; }
  if (modo === 'reverter') { await reverter('pedido humano'); return; }
  if (modo !== 'instalar') throw Error('uso: conferir | instalar [--fora-da-janela] | reverter');
  const p = await portoes(fora), falhou = Object.entries(p).filter(([, x]) => !x.ok).map(([k]) => k);
  log('portoes ' + JSON.stringify(p)); if (falhou.length) { log('NAO_INSTALADO portões: ' + falhou.join(',')); process.exitCode = 2; return; }
  fs.mkdirSync(BK, { recursive: true });
  for (const f of [CFG, V2]) { fs.copyFileSync(f, path.join(BK, path.basename(f))); if (sha(f) !== sha(path.join(BK, path.basename(f)))) throw Error('BACKUP_DIVERGE ' + f); }
  log('backup ok ' + JSON.stringify({ config: sha(CFG), v2: sha(V2) }));
  fs.copyFileSync(V3_SRC, V3_DEST); const shaV3 = sha(V3_DEST); if (shaV3 !== sha(V3_SRC)) throw Error('COPIA_V3_DIVERGE');
  const cfg = jl(CFG); cfg.watcher_path = V3_DEST; cfg.watcher_sha256 = shaV3;
  const tmp = CFG + '.v3tmp'; fs.writeFileSync(tmp, JSON.stringify(cfg, null, 4)); fs.renameSync(tmp, CFG);
  log('config aponta v3 sha=' + shaV3 + ' servico=' + servico('restart'));
  const r = await esperarLoteV3(shaV3, 240000);
  if (!r.ok) { await reverter('sem lote OK do v3 em 4 min'); process.exitCode = 3; return; }
  log('INSTALADO lote ' + r.lote + ' OK com v3. Medir um almoço inteiro antes de declarar estabilidade.');
})().catch(e => { log('ERRO ' + e.message); process.exitCode = 1; });
