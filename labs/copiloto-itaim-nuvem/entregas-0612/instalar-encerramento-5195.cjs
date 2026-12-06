'use strict';
// Instala o encerramento administrativo PORTADO na console da 5195 — só UI (console.js + console.css), sem reiniciar o
// piloto, sem tocar config, dados ou servidor. Ninguém encerra nada por esta instalação: o botão só aparece para
// líder/gerente, e hoje a config da 5195 não tem nenhum (perfil é decisão do César: perfil-entregas.cjs).
//   node instalar-encerramento-5195.cjs conferir | instalar [--fora-da-janela] | reverter
// Portões: teste noturno APROVADO com controle vermelho e com os MESMOS SHA (original, portado, css, servidor) que estão
// no disco agora; staging com esses SHA; 5298 fechada; janela 05h20–05h35 SP. Depois de copiar, lê pela própria 5195
// (GET /console/console.js) e confere o SHA servido; se não bater, REVERTE do backup.
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto');
const A = __dirname, CAND = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\dispatch-intake-candidate-20261203';
const C = path.join(CAND, 'src', 'entregas', 'ui', 'console'), SERVIDOR = path.join(CAND, 'dist', 'tools', 'entregas_pilot_server.js');
const ALVO = { js: path.join(C, 'console.js'), css: path.join(C, 'console.css') }, ST = { js: path.join(A, 'staging', 'console.js'), css: path.join(A, 'staging', 'console.css') };
const BK = path.join(A, 'rollback-console'), LOG = path.join(A, 'instalar-encerramento-5195.log'), RES = path.join(A, 'RESULTADO_ENCERRAMENTO_5195.json');
const ORIG_JS = '806465513C9C2F46D401DE307C7F2EEAF572B438475B67118D039DD169F3BD1A', ORIG_CSS = 'D905F3AD775C08A2E2C01069D40DAD0132CB15935EB1CD0209C19E0C650BD639';
const sha = b => crypto.createHash('sha256').update(b).digest('hex').toUpperCase(), shaF = f => sha(fs.readFileSync(f));
const log = x => { const l = new Date().toISOString() + ' ' + x; fs.appendFileSync(LOG, l + '\n'); console.log(l); };
const hm = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); return Number(f.find(x => x.type === 'hour').value + f.find(x => x.type === 'minute').value); };
const escuta = p => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: p }); s.setTimeout(1500); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.on('timeout', () => { s.destroy(); r(false); }); });
async function servido() { const r = await fetch('http://127.0.0.1:5195/console/console.js', { cache: 'no-store' }); return { status: r.status, sha: sha(Buffer.from(await r.arrayBuffer())) }; }

async function portoes(fora) {
  const p = {};
  try {
    const r = JSON.parse(fs.readFileSync(RES, 'utf8')), a = r.arquivos || {};
    p.teste = { ok: r.veredito === 'APROVADO' && r.controle?.controle_vermelho === true && r.provas.length >= 10 && r.provas.every(x => x.ok), veredito: r.veredito };
    p.mesmos_arquivos = { ok: a.console_original === ORIG_JS && a.css_original === ORIG_CSS && a.console_portado === shaF(ST.js) && a.css_portado === shaF(ST.css) && a.servidor === shaF(SERVIDOR) };
  } catch (e) { p.teste = { ok: false, erro: e.message }; p.mesmos_arquivos = { ok: false }; }
  p.producao_como_testada = { ok: shaF(ALVO.js) === ORIG_JS && shaF(ALVO.css) === ORIG_CSS };
  p.loja_fechada = { ok: !(await escuta(5298)) };
  try { const s = await servido(); p.console_5195_no_ar = { ok: s.status === 200 && s.sha === ORIG_JS, status: s.status }; } catch (e) { p.console_5195_no_ar = { ok: false, erro: e.message }; }
  const h = hm(); p.janela = { ok: fora || (h >= 520 && h <= 535), hm: h };
  return p;
}
async function reverter(motivo) {
  log('REVERTER ' + motivo);
  for (const k of ['js', 'css']) { const b = path.join(BK, path.basename(ALVO[k])); if (!fs.existsSync(b)) throw Error('SEM_BACKUP ' + k); fs.copyFileSync(b, ALVO[k]); }
  const s = await servido().catch(e => ({ erro: e.message })); log('revertido: disco ' + shaF(ALVO.js).slice(0, 16) + ' servido ' + JSON.stringify(s));
}
(async () => {
  const modo = process.argv[2], fora = process.argv.includes('--fora-da-janela');
  if (modo === 'conferir') return console.log(JSON.stringify(await portoes(fora), null, 1));
  if (modo === 'reverter') return reverter('pedido humano');
  if (modo !== 'instalar') throw Error('uso: conferir | instalar [--fora-da-janela] | reverter');
  const p = await portoes(fora), falhou = Object.entries(p).filter(([, x]) => !x.ok).map(([k]) => k);
  log('portoes ' + JSON.stringify(p)); if (falhou.length) { log('NAO_INSTALADO portões: ' + falhou.join(',')); process.exitCode = 2; return; }
  fs.mkdirSync(BK, { recursive: true });
  for (const k of ['js', 'css']) { const b = path.join(BK, path.basename(ALVO[k])); fs.copyFileSync(ALVO[k], b); if (shaF(b) !== shaF(ALVO[k])) throw Error('BACKUP_DIVERGE ' + k); }
  log('backup ok');
  for (const k of ['js', 'css']) { const tmp = ALVO[k] + '.novo'; fs.copyFileSync(ST[k], tmp); fs.renameSync(tmp, ALVO[k]); }
  const s = await servido().catch(e => ({ erro: e.message }));
  if (s.sha !== shaF(ST.js) || shaF(ALVO.css) !== shaF(ST.css)) { await reverter('SHA servido não bate: ' + JSON.stringify(s)); process.exitCode = 3; return; }
  log('INSTALADO: 5195 serve o console portado ' + s.sha.slice(0, 16) + '. Sem perfil de líder/gerente ninguém vê o botão; nenhuma viagem foi encerrada.');
})().catch(e => { log('ERRO ' + e.message); process.exitCode = 1; });
