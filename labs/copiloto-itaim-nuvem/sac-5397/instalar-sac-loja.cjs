'use strict';
// SAC da loja (T2) na 5397 — montagem, instalação, reinício em janela e rollback. Ecossistema Tatá Itaim, 06/12.
//
// No Foxxy:   node instalar-sac-loja.cjs montar <pasta-saida>     (o teste usa montarPasta, a mesma função)
// No caixa:   node instalar-sac-loja.cjs conferir                 (só lê: pasta, SHA, gancho, node --check)
//             node instalar-sac-loja.cjs instalar                 (copia sac-loja\, aplica o gancho; NÃO reinicia)
//             node instalar-sac-loja.cjs reiniciar                (JANELA SEGURA: encerra a 5397; o vigia-robo reabre)
//             node instalar-sac-loja.cjs reverter                 (devolve o copiloto-real-5397.cjs do backup; reiniciar depois)
// Backup com SHA-256 em claude-0612\sac-loja-rollback\. Nada aqui toca a 5298, o Teknisa, o robô ou a R84 (a R84 roda
// dentro da 5397 e volta com ela: o reinício só é feito fora do expediente, com a R84 IDLE e sem pedido aberto).
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const ARQS = [ // [origem relativa ao lab, destino relativo à pasta sac-loja]
  ['sac-5397/sac-loja-5397.cjs', 'sac-loja-5397.cjs'], ['sac-5397/sac-memoria-5397.cjs', 'sac-memoria-5397.cjs'], ['sac-5397/sac-chat-r115.mjs', 'sac-chat-r115.mjs'],
  ['sac-5397/identidade-loja-gestor.mjs', 'identidade-loja-gestor.mjs'], ['sac-5397/sac-loja.html', 'sac-loja.html'],
  ['sac-5397/assets/sac-loja-tela.js', 'assets/sac-loja-tela.js'], ['sac-5397/assets/sac-loja.css', 'assets/sac-loja.css'],
  ...['sac-list-r114.js', 'relogio-leitura.js', 'order-identity-r60.js', 'commercial-consultation-contract.js', 'native-sequence-proof-r70.js', 'revision-observation-r4.js']
    .map(n => ['assets/surfaces/' + n, 'assets/' + n])];

/** Monta a pasta sac-loja a partir do lab. Devolve o manifesto { destino: sha256 } e grava MANIFESTO.json. */
function montarPasta(lab, destino) {
  const manifesto = {};
  for (const [o, d] of ARQS) { const b = fs.readFileSync(path.join(lab, o)); fs.mkdirSync(path.dirname(path.join(destino, d)), { recursive: true });
    fs.writeFileSync(path.join(destino, d), b); manifesto[d] = sha(b); }
  fs.writeFileSync(path.join(destino, 'MANIFESTO.json'), JSON.stringify({ schema: 'deliveryos-sac-loja-manifesto@1', arquivos: manifesto }, null, 1));
  return manifesto;
}

// ---- gancho na 5397 (texto exato, conferido por âncora única) ----
const ANCORA_DEF = "let nucleoHttp = null; try { nucleoHttp = require('./nucleo-http-itaim.cjs'); } catch (e) { console.error('NUCLEO_INDISPONIVEL', e && e.message); }\n";
const DEF = "// 06/12 (Claude, SAC T2): chat do Gestor só na loja, rota /api/sac/chat e tela /sac; lista pela memória da página (gaveta só de reserva). Falha ao carregar = 5397 como antes.\n" +
  "let sacLoja = null; try { sacLoja = require('./sac-loja/sac-loja-5397.cjs').criar({ memoria: (() => { try { return require('./sac-loja/sac-memoria-5397.cjs').criarLeitorMemoria(); } catch (e) { console.error('SAC_MEMORIA_INDISPONIVEL', e && e.message); return null; } })(), mensagens: () => require('./robo-gestor.cjs').mensagens() }); } catch (e) { console.error('SAC_LOJA_INDISPONIVEL', e && e.message); }\n";
const ANCORA_ROTA = "  if (u.pathname === '/robo-pronto-tela.js') return";
const ROTA = "  try { if (sacLoja && sacLoja.tratar(req, res, u)) return; } catch (e) { console.error('SAC_LOJA_ERRO', e && e.message); }\n";
function aplicarGancho(texto) {
  const t = texto.replace(/\r\n/g, '\n');
  if (t.includes('SAC_LOJA_INDISPONIVEL')) return { ok: false, motivo: 'gancho_ja_aplicado' };
  const iDef = t.indexOf(ANCORA_DEF), iRota = t.indexOf(ANCORA_ROTA);
  if (iDef < 0 || t.indexOf(ANCORA_DEF, iDef + 1) >= 0) return { ok: false, motivo: 'ancora_def' };
  if (iRota < 0 || t.indexOf(ANCORA_ROTA, iRota + 1) >= 0) return { ok: false, motivo: 'ancora_rota' };
  const iHost = t.indexOf("endereco_recusado"), iApi = t.indexOf("if (u.pathname.startsWith('/api/'))"), iMetodo = t.indexOf("if (req.method !== 'GET' && req.method !== 'HEAD')");
  if (!(iHost > 0 && iHost < iRota && iRota < iMetodo && iRota < iApi)) return { ok: false, motivo: 'ordem_host_rota_api' };
  let n = t.slice(0, iDef + ANCORA_DEF.length) + DEF + t.slice(iDef + ANCORA_DEF.length);
  const j = n.indexOf(ANCORA_ROTA); n = n.slice(0, j) + ROTA + n.slice(j);
  return { ok: true, texto: texto.includes('\r\n') ? n.replace(/\n/g, '\r\n') : n };
}

// ---- caixa ----
const CAIXA = { copiloto: 'C:\\Users\\Tata\\DeliveryOS-ReaderV3-Preflight\\Ensaio-Copiloto-d5282034',
  ensaio: 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612', saude: 'C:\\Users\\Tata\\DeliveryOS-Nucleo-Lab-38670f46\\R84_TRANSPORT_HEALTH.json' };
const ARQ5397 = () => path.join(CAIXA.copiloto, 'copiloto-real-5397.cjs');
const BK = () => path.join(CAIXA.ensaio, 'sac-loja-rollback');
const log = m => { const l = '[' + new Date().toISOString() + '] ' + m; console.log(l); fs.appendFileSync(path.join(CAIXA.ensaio, 'sac-loja-instalar.log'), l + '\n'); };
function conferirPasta(dir) {
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'MANIFESTO.json'), 'utf8')).arquivos;
  const erros = Object.entries(m).filter(([d, h]) => { try { return sha(fs.readFileSync(path.join(dir, d))) !== h; } catch { return true; } }).map(([d]) => d);
  return { n: Object.keys(m).length, erros };
}
function pid5397() {
  const out = execFileSync('powershell', ['-NoProfile', '-Command', "(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'copiloto-real-5397' }).ProcessId"], { encoding: 'utf8', windowsHide: true });
  return out.split(/\s+/).filter(Boolean).map(Number);
}
const saudeR84 = () => { try { return JSON.parse(fs.readFileSync(CAIXA.saude, 'utf8')); } catch { return null; } };
async function caixa(cmd) {
  const alvo = ARQ5397(), pasta = path.join(CAIXA.copiloto, 'sac-loja'), origem = path.join(CAIXA.ensaio, 'sac-loja');
  if (cmd === 'conferir') {
    const t = fs.readFileSync(alvo, 'utf8');
    log('5397 sha=' + sha(Buffer.from(t)) + ' gancho=' + t.includes('SAC_LOJA_INDISPONIVEL') + ' pasta=' + (fs.existsSync(pasta) ? JSON.stringify(conferirPasta(pasta)) : 'ausente') + ' pids=' + pid5397().join(',') + ' r84=' + JSON.stringify(saudeR84()));
    return;
  }
  if (cmd === 'instalar') {
    const c = conferirPasta(origem); if (c.erros.length) throw Error('pasta de origem com SHA divergente: ' + c.erros.join(','));
    const t = fs.readFileSync(alvo); const g = aplicarGancho(t.toString('utf8')); if (!g.ok) throw Error('gancho: ' + g.motivo);
    fs.mkdirSync(BK(), { recursive: true });
    const bk = path.join(BK(), 'copiloto-real-5397.cjs.' + sha(t).slice(0, 12)); if (!fs.existsSync(bk)) fs.writeFileSync(bk, t);
    if (sha(fs.readFileSync(bk)) !== sha(t)) throw Error('backup divergente');
    fs.writeFileSync(path.join(BK(), 'ULTIMO.json'), JSON.stringify({ arquivo: bk, sha256: sha(t), em: new Date().toISOString() }));
    fs.cpSync(origem, pasta, { recursive: true }); const c2 = conferirPasta(pasta); if (c2.erros.length) throw Error('copia divergente: ' + c2.erros.join(','));
    const novo = alvo.slice(0, -'.cjs'.length) + '.novo.cjs'; fs.writeFileSync(novo, g.texto); // `node --check` recusa extensão desconhecida (.novo)
    execFileSync(process.execPath, ['--check', novo], { windowsHide: true });
    fs.renameSync(novo, alvo);
    log('instalado: 5397 ' + sha(t) + ' -> ' + sha(fs.readFileSync(alvo)) + '; pasta ' + c2.n + ' arquivos; backup ' + bk + '; REINICIO PENDENTE (janela)');
    return;
  }
  if (cmd === 'reverter') {
    const u = JSON.parse(fs.readFileSync(path.join(BK(), 'ULTIMO.json'), 'utf8')); const b = fs.readFileSync(u.arquivo);
    if (sha(b) !== u.sha256) throw Error('backup com SHA divergente');
    fs.writeFileSync(alvo, b); log('revertido para ' + u.sha256 + ' (a pasta sac-loja fica, inerte); REINICIO PENDENTE');
    return;
  }
  if (cmd === 'reiniciar') {
    const antes = saudeR84(), pids = pid5397();
    if (!antes || antes.state !== 'CONNECTED' || antes.result !== 'IDLE') throw Error('R84 nao esta CONNECTED/IDLE: ' + JSON.stringify(antes));
    log('reiniciar: pids ' + pids.join(',') + ' r84 ' + JSON.stringify(antes));
    for (const p of pids) { try { execFileSync('taskkill', ['/PID', String(p), '/F'], { windowsHide: true, stdio: 'pipe' }); } catch (e) { log('taskkill ' + p + ' (ja encerrado?): ' + String(e.stderr || e.message).trim().slice(0, 120)); } }
    const t0 = Date.now(); let novo = [];
    while (Date.now() - t0 < 120000) { await new Promise(r => setTimeout(r, 3000)); novo = pid5397().filter(p => !pids.includes(p)); if (novo.length) break; }
    log('5397 reaberta: pids ' + novo.join(',') + ' em ' + Math.round((Date.now() - t0) / 1000) + ' s');
    await new Promise(r => setTimeout(r, 20000)); log('r84 depois ' + JSON.stringify(saudeR84()));
    return;
  }
  throw Error('comando desconhecido: ' + cmd);
}
module.exports = { montarPasta, aplicarGancho, ARQS, DEF, ROTA };
if (require.main === module) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'montar') { console.log(JSON.stringify(montarPasta(path.join(__dirname, '..'), path.resolve(arg)), null, 1)); }
  else caixa(cmd).catch(e => { log('ERRO ' + e.message); process.exitCode = 1; });
}
