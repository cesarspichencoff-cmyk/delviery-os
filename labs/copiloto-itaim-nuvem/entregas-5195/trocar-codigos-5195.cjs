'use strict';
// Troca os quatro códigos do console Entregas 5195 (D118), no caixa, e o da conta da ponte quando ela existe (D132). Uso:
//   node trocar-codigos-5195.cjs <publica.pem> <envelope-saida.json>
// - Mesmos atores, papéis, rótulos e comprimentos (43; o curto do motoboy interno é decisão do César). Permissões iguais.
// - Troca só os quatro valores no texto do console-operacional.json (o resto do arquivo fica byte a byte), escrita atômica.
// - Religa a 5195 pelo caminho oficial (abrir-entregas-itaim.cjs --verificar) e confere a saúde.
// - Logo depois usa cada código novo uma vez: o limitador de tentativas guarda o código aceito por origem, então um
//   console antigo ainda aberto, errando com o código velho, não trava a entrada com o novo.
// - Prova: código novo = ator certo; código velho = sem ator. Qualquer falha depois de gravar: volta o arquivo anterior,
//   religa e confere que voltou.
// - Os códigos novos saem só cifrados (RSA-OAEP + AES-GCM) para a chave pública dada. Toda saída passa por
//   cofre-seguro.dizer(), que recusa texto com segredo. A cópia com os códigos antigos é apagada no sucesso.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const C = require(process.env.COFRE_SEGURO || path.join(__dirname, 'cofre-seguro.cjs'));
const SVC = process.env.SVC_5195 || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-dispatch-service-20261204';
const CFG = path.join(SVC, 'console-operacional.json');
// Cópias conhecidas (busca de 07/12 por valor, só caminhos): o registro de provisionamento do app do Filho guarda o código
// dele em riderAccessCode (o crítico não o lê; usa keyId/privateDer/sessionSecret); e um .txt do caixa tinha Gerente e Líder
// em claro. O primeiro acompanha a troca; o segundo vira um aviso sem código.
const CHAVES_APP = process.env.CHAVES_APP_5195 || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-critical-service-20261204\\real-native-keys-20261204.json';
const TXT_CODIGOS = process.env.TXT_CODIGOS_5195 || path.join(SVC, 'perfis-entrega', 'CODIGOS_PERFIS_ITAIM.txt');
const AVISO_TXT = 'Os codigos do Entregas foram trocados em ' + new Date().toISOString().slice(0, 10) + ' e nao ficam mais neste arquivo.\r\nCada perfil recebe o seu codigo do Cesar (arquivo privado de acessos).\r\n';
const URL5195 = process.env.URL_5195 || 'http://127.0.0.1:5195', PORTA = Number(new URL(URL5195).port || 80);
const ESPERADO = [['atendimento', 'operador_expedicao'], ['itaim-motoboy-filho', 'motoboy_interno'], ['gerente-itaim', 'gerente'], ['lider-itaim', 'lider_delivery']];
// D132 (Q-044): a conta da ponte para a nuvem, quando existe, é a quinta e última (ponte-q044/conta-ponte-5195.cjs). Troca
// junto, porque a ponte lê o código da config a cada janela, e fica fora do envelope do César: não é entregue a ninguém.
const PONTE = ['ponte-nuvem', 'operador_expedicao'];
const [pubArq, saidaArq] = process.argv.slice(2);
const esperar = ms => new Promise(r => setTimeout(r, ms));
const saude = () => fetch(URL5195 + '/api/health', { signal: AbortSignal.timeout(1500) }).then(r => r.ok).catch(() => false);
const ator = tok => fetch(URL5195 + '/api/session', { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(3000) })
  .then(async r => r.status === 429 ? { recusado: 429 } : r.ok ? ((await r.json()).actor || null) : { recusado: r.status }).catch(e => ({ erro: e.code || e.name }));

function pidDaPorta() {
  const ps = 'Get-NetTCPConnection -LocalPort ' + PORTA + ' -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess';
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true, encoding: 'utf8', timeout: 15000 });
  const pid = Number((r.stdout || '').trim());
  if (!pid) return null;
  const q = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', '(Get-CimInstance Win32_Process -Filter "ProcessId=' + pid + '").CommandLine'], { windowsHide: true, encoding: 'utf8', timeout: 15000 });
  if (!/entregas_pilot_server\.js/.test(q.stdout || '')) throw new Error('PORTA_' + PORTA + '_COM_OUTRO_PROCESSO');
  return pid;
}

async function religar() {
  const pid = pidDaPorta();
  if (pid) process.kill(pid);
  for (let i = 0; i < 40 && await saude(); i++) await esperar(250);
  const r = cp.spawnSync(process.execPath, [path.join(SVC, 'abrir-entregas-itaim.cjs'), '--verificar'], { windowsHide: true, stdio: 'ignore', timeout: 30000 });
  for (let i = 0; i < 40; i++) { if (await saude()) return { pid_antes: pid, abrir_saida: r.status }; await esperar(500); }
  throw new Error('5195_NAO_VOLTOU');
}

(async () => {
  if (!pubArq || !saidaArq) throw new Error('USO');
  const pub = fs.readFileSync(pubArq, 'utf8');
  const texto = fs.readFileSync(CFG, 'utf8');
  const cfg = JSON.parse(texto);
  const ESP = cfg.users.length === 5 && cfg.users[4].actor_id === PONTE[0] && cfg.users[4].role === PONTE[1] ? [...ESPERADO, PONTE] : ESPERADO;
  if (cfg.users.length !== ESP.length || ESP.some(([a, r], i) => cfg.users[i].actor_id !== a || cfg.users[i].role !== r)) throw new Error('PERFIS_DIFERENTES_DO_ESPERADO');
  const antigos = cfg.users.map(u => u.token);
  const novos = cfg.users.map(u => C.codigoNovo(u.token.length, antigos));
  const segredos = [...antigos, ...novos];
  const diz = o => C.dizer(JSON.stringify(o), segredos);
  if (!(await saude())) throw new Error('5195_FORA_ANTES');

  let novoTexto = texto;
  antigos.forEach((a, i) => { const k = JSON.stringify(a); if (novoTexto.split(k).length !== 2) throw new Error('CODIGO_NAO_UNICO_NO_ARQUIVO'); novoTexto = novoTexto.replace(k, () => JSON.stringify(novos[i])); });
  const ncfg = JSON.parse(novoTexto);
  if (JSON.stringify({ ...ncfg, users: ncfg.users.map(u => ({ ...u, token: 0 })) }) !== JSON.stringify({ ...cfg, users: cfg.users.map(u => ({ ...u, token: 0 })) })) throw new Error('ARQUIVO_MUDARIA_ALEM_DOS_CODIGOS');

  const copia = CFG + '.antes-troca-' + Date.now();
  fs.writeFileSync(copia, texto);
  const gravarEm = (arq, t) => { const tmp = arq + '.tmp-' + process.pid; fs.writeFileSync(tmp, t); fs.renameSync(tmp, arq); };
  const gravar = t => gravarEm(CFG, t);
  // riderAccessCode: troca só se o valor atual for exatamente o código antigo do Filho, uma vez.
  const appTexto = fs.existsSync(CHAVES_APP) ? fs.readFileSync(CHAVES_APP, 'utf8') : null;
  const appK = JSON.stringify(antigos[1]);
  const appNovo = appTexto && appTexto.split(appK).length === 2 && JSON.parse(appTexto).riderAccessCode === antigos[1] ? appTexto.replace(appK, () => JSON.stringify(novos[1])) : null;
  const txtTexto = fs.existsSync(TXT_CODIGOS) ? fs.readFileSync(TXT_CODIGOS, 'utf8') : null;
  const recibo = { quando: new Date().toISOString(), perfis: ESP.map(([a, r]) => a + ':' + r), comprimentos: novos.map(n => n.length) };
  try {
    gravar(novoTexto);
    recibo.religar = await religar();
    if (appNovo) { gravarEm(CHAVES_APP, appNovo); JSON.parse(fs.readFileSync(CHAVES_APP, 'utf8')); }
    recibo.registro_app_atualizado = Boolean(appNovo);
    if (txtTexto !== null) gravarEm(TXT_CODIGOS, AVISO_TXT);
    recibo.txt_codigos_virou_aviso = txtTexto !== null;
    recibo.novos = [];
    for (let i = 0; i < ESP.length; i++) { const a = await ator(novos[i]); recibo.novos.push(Boolean(a && a.actor_id === ESP[i][0] && a.role === ESP[i][1])); }
    recibo.antigos_sem_ator = [];
    for (const a of antigos) { const r = await ator(a); recibo.antigos_sem_ator.push(r === null || (r && r.recusado === 429)); }
    if (recibo.novos.some(x => !x) || recibo.antigos_sem_ator.some(x => !x)) throw new Error('PROVA_FALHOU');
  } catch (e) {
    recibo.erro = e.message;
    gravar(texto);
    if (appNovo && appTexto) gravarEm(CHAVES_APP, appTexto);
    if (txtTexto !== null) gravarEm(TXT_CODIGOS, txtTexto);
    try { await religar(); const a = await ator(antigos[0]); recibo.revertido = Boolean(a && a.actor_id === ESPERADO[0][0]); } catch (e2) { recibo.revertido = false; recibo.erro_reverter = e2.message; }
    fs.rmSync(copia, { force: true });
    diz({ estado: 'REVERTIDO', ...recibo });
    process.exitCode = 1; return;
  }
  const env = C.selar({ users: ncfg.users.filter(u => u.actor_id !== PONTE[0]).map(u => ({ actor_id: u.actor_id, role: u.role, label: u.label, token: u.token })) }, pub);
  fs.writeFileSync(saidaArq, JSON.stringify(env));
  fs.rmSync(copia, { force: true });
  recibo.estado = 'TROCADO';
  fs.writeFileSync(path.join(SVC, 'RECIBO_TROCA_CODIGOS_5195.json'), C.semSegredo(JSON.stringify(recibo, null, 2), segredos));
  diz(recibo);
})().catch(e => { console.log(JSON.stringify({ estado: 'NAO_INICIADO', erro: e.message })); process.exitCode = 1; });
