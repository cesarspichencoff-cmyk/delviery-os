'use strict';
// Ativação definitiva do GPS de viagem da 5195 do Itaim (D125). Um ato só, na janela da loja fechada, com reversão.
// Tudo o que é técnico já está pronto e provado (banco 0013, limpeza de 24 h, cofre do dono). O que esta ferramenta
// NÃO decide sozinha, e pergunta ao César na tela: as confirmações jurídicas do termo. O aceite do motoboy acontece
// depois, no app, e sem ele nada é coletado (capture-control.js, capture-rule.js).
//
//   node ativacao-gps.cjs conferir    → só leitura: o que está pronto e o que falta
//   node ativacao-gps.cjs ligar       → confirmações do César, termo publicado, troca do lançador e da recuperação,
//                                       reinício da 5195 e do crítico, prova; qualquer falha desfaz sozinha
//   node ativacao-gps.cjs desligar    → devolve lançador e recuperação byte a byte ao original e reinicia
//
// Desenho: o arquivo compartilhado gps-disabled.json (gateways, recuperação, ferramentas do laboratório) NUNCA muda.
// A 5195 ligada lê um arquivo de flags próprio. Só dois arquivos do caminho vivo mudam, gerados a partir do original
// com hash fixado e substituições que casam exatamente uma vez; o original fica guardado e volta byte a byte.
// O segredo de leitura da posição (central ↔ crítico) é gerado aqui e guardado por DPAPI do usuário dos serviços.
// Nada de segredo é impresso, passado por argumento ou gravado em claro.
// Teste: --raiz DIR --ensaio --respostas ARQ --agora ISO --cand DIR (sem processos, sem kit).
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const modo = process.argv[2];
const ROOT = arg('raiz', 'C:\\Users\\Tata\\DeliveryOS-Ensaio');
const ENSAIO = process.argv.includes('--ensaio');
const SVC = path.join(ROOT, 'itaim-dispatch-service-20261204');
const CAND = arg('cand', path.join(ROOT, 'dispatch-intake-candidate-20261203'));
const ABRIR = path.join(SVC, 'abrir-entregas-itaim.cjs'), RECUP = path.join(SVC, 'recuperar-entregas-itaim.cjs');
const FLAGS = path.join(SVC, 'gps-itaim-ligado.json'), TERMO = path.join(SVC, 'termo-gps-itaim-publicado.json');
const COFRE_LEITURA = path.join(SVC, 'gps-leitura.cofre.json'), LEITOR = path.join(SVC, 'gps-leitura.cjs');
const ORIGINAIS = path.join(SVC, 'gps-desligado-originais');
const AQUI = __dirname, REG = path.join(arg('registro-dir', AQUI), 'ativacao-gps.jsonl');
const BASE = path.join(AQUI, 'termo-base.json');
const KIT = path.join(AQUI, '..', 'retencao-0013', 'kit-0013.cjs');
const LEITURA_VAR = 'ENTREGAS_PLATFORM_READ_' + 'SECRET', LEITURA_CRITICO = 'DELIVERYOS_PILOT_READ_' + 'SECRETS';

// Originais medidos no caixa em 08/12/2026 (GPS desligado). Se mudarem, nada é gerado: alguém mexeu e é preciso olhar.
const FONTES = [
  { arq: ABRIR, sha256: '4223216e9635d8cca0a3125348bcf259eaa676fb8482456e710a5042e7987043', trocas: [
    ["const flags = path.join(root,'gps-disabled.json');", "const flags = path.join(service,'gps-itaim-ligado.json'); // GPS de viagem ligado (D125)"],
    ['health.gps_production!==false', 'health.gps_production!==true||health.term_publishable!==true||health.dispatch_location_read_configured!==true'],
    [".gps_capture_enabled!==false)throw Error('CONFIG_INCOMPATIVEL')", ".gps_capture_enabled!==true)throw Error('CONFIG_INCOMPATIVEL')"],
    ['ENTREGAS_GPS_FLAGS_CONFIG:flags,', `ENTREGAS_GPS_FLAGS_CONFIG:flags,ENTREGAS_TERM_CONFIG:path.join(service,'termo-gps-itaim-publicado.json'),${LEITURA_VAR}:require(path.join(service,'gps-leitura.cjs'))(),`],
  ] },
  { arq: RECUP, sha256: '2f81fe811164abae524683dab1ba0ab84975d94b933092e7203eedce563810b6', trocas: [
    ['DELIVERYOS_PILOT_DELEGATION_KEY_ID:existing.keyId,', `DELIVERYOS_PILOT_DELEGATION_KEY_ID:existing.keyId,${LEITURA_CRITICO}:JSON.stringify({ITAIM:require(path.join(service,"gps-leitura.cjs"))()}),`],
    ['gps:false,campo', 'gps:true,campo'],
  ] },
];
// Termo-base: docs/entregas/pilot/termo-localizacao-itaim-v1.json, o blob do Git em 08/12 (fim de linha normalizado).
const BASE_SHA256 = 'b00eaa492baec1c162d3d286317707c4ae8223fdedc6b94ebbf8c4729a678047';
const FRASE_HISTORICO = 'eles fazem parte do histórico da operação da loja e não são apagados automaticamente.';

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const diz = (s) => console.log(s);
const reg = (o) => { const l = { em: new Date().toISOString(), ...o }; try { fs.appendFileSync(REG, JSON.stringify(l) + '\n'); } catch { } return l; };
const ok = (c, m) => { if (!c) throw Error(m); };

function ps(script, input) {
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], { input, windowsHide: true, encoding: 'utf8', timeout: 30000 });
  ok(r.status === 0 && r.stdout.trim(), 'DPAPI indisponível');
  return r.stdout.trim();
}
const PS_SELAR = '$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()) -AsPlainText -Force; ConvertFrom-SecureString $s';
const PS_ABRIR = '$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}';
const LEITOR_FONTE = `'use strict';
// Segredo de leitura da posição canônica (central da 5195 <-> crítico 8185), gerado na ativação do GPS (D125).
// Mora cifrado por DPAPI do usuário dos serviços em gps-leitura.cofre.json. Nunca é impresso. Falha fechada.
const fs = require('fs'), path = require('path'), cp = require('child_process');
module.exports = function lerSegredoDeLeitura() {
  const c = JSON.parse(fs.readFileSync(path.join(__dirname, 'gps-leitura.cofre.json'), 'utf8')).cifrado;
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ${JSON.stringify(PS_ABRIR)}], { input: c, windowsHide: true, encoding: 'utf8', timeout: 20000 });
  const s = (r.stdout || '').trim();
  if (r.status !== 0 || !/^[0-9a-f]{64}$/.test(s)) throw Error('GPS_LEITURA_INDISPONIVEL');
  return s;
};
`;

// ---------- termo ----------
function regrasDoTermo() { return require(path.join(CAND, 'dist', 'src', 'entregas', 'consent', 'term.js')); }
function lerBase() {
  const t = fs.readFileSync(BASE, 'utf8').replace(/\r\n/g, '\n');
  ok(sha256(t) === BASE_SHA256, 'termo-base diferente do que está no Git (docs/entregas/pilot/termo-localizacao-itaim-v1.json)');
  return JSON.parse(t);
}
// Prazo do histórico: só um número inteiro de dias, com "dias" opcional ("1825" ou "1825 dias"). Qualquer outra coisa
// ("5 anos", "sem prazo", vazio) não é convertida por palpite: recusa com a explicação. 0 é a recusa consciente.
function lerDias(v) { const m = /^\s*(\d{1,4})\s*(dias?)?\s*\.?\s*$/i.exec(String(v == null ? '' : v)); return m ? Number(m[1]) : NaN; }
function exigirDias(v) {
  const n = lerDias(v);
  ok(!Number.isNaN(n), 'prazo do histórico não entendido: digite só o número de dias, por exemplo 1825 (5 anos) ou 90; nada foi publicado');
  ok(n > 0, 'histórico sem prazo (0): o termo não é publicável pelas regras do produto (term.ts); histórico da operação precisa de prazo em dias; nada foi publicado');
  ok(n <= 3650, 'prazo do histórico da operação: inteiro de 1 a 3650 dias');
  return n;
}
function cnpjValido(c) {
  const d = String(c).replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n) => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const s = w.reduce((a, x, i) => a + x * Number(d[i]), 0) % 11; return s < 2 ? 0 : 11 - s; };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}
const formatarCnpj = (c) => { const d = String(c).replace(/\D/g, ''); return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`; };
function dataSP(agora) { const d = new Date(agora.getTime() - 3 * 3600e3); return d.toISOString().slice(0, 10); }
// Loja fechada (23h10–10h30) e fora da janela do Salão (05h15–05h40), como o kit do banco; o núcleo sem pedido é
// conferido à parte, ao vivo.
function janelaAberta(agora) { const d = new Date(agora.getTime() - 3 * 3600e3), m = d.getUTCHours() * 60 + d.getUTCMinutes(); return (m >= 23 * 60 + 10 || m < 10 * 60 + 30) && !(m >= 315 && m < 340); }
async function nucleoSemPedido() {
  if (ENSAIO) return true;
  try { const x = await fetch('http://127.0.0.1:5397/nucleo/estado', { signal: AbortSignal.timeout(5000) }); const e = await x.json(); return x.status === 200 && !e.pedido && Array.isArray(e.aConferir) && e.aConferir.length === 0; }
  catch { return false; }
}
const esperar = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// r = respostas do César: { controlador: {legal_name, cnpj, contact_channel, contact_owner}, historico_dias, confirmacoes: [...] }
function montarTermo(base, r, agora) {
  const t = JSON.parse(JSON.stringify(base));
  for (const k of Object.keys(t)) if (k.startsWith('_')) delete t[k];
  const antes = { ...t.controller };
  ok(cnpjValido(r.controlador.cnpj), 'CNPJ inválido (dígito verificador)');
  t.controller = { legal_name: r.controlador.legal_name.trim(), cnpj: formatarCnpj(r.controlador.cnpj), contact_channel: r.controlador.contact_channel.trim(), contact_owner: r.controlador.contact_owner.trim() };
  for (const [campo, v] of Object.entries(t.controller)) ok(v && !/\[\[|PENDENTE/i.test(v), 'campo do controlador vazio: ' + campo);
  // O corpo cita o controlador; cada valor trocado precisa aparecer exatamente uma vez.
  for (const campo of ['legal_name', 'cnpj', 'contact_channel', 'contact_owner']) {
    if (antes[campo] === t.controller[campo]) continue;
    ok(t.body.split(antes[campo]).length === 2, 'o texto não cita o valor anterior de ' + campo + ' exatamente uma vez');
    t.body = t.body.replace(antes[campo], t.controller[campo]);
  }
  const n = exigirDias(r.historico_dias);
  ok(t.body.split(FRASE_HISTORICO).length === 2, 'o texto do histórico mudou: frase esperada ausente');
  t.body = t.body.replace(FRASE_HISTORICO, `eles fazem parte do histórico da operação da loja e são guardados por até ${n} dias.`);
  t.retention.operational_event_days = n;
  ok(t.retention.detailed_point_days === 1 && t.retention.after_expiry === 'delete', 'retenção do ponto detalhado diferente de 24 h');
  const data = dataSP(agora);
  t.effective_date = data;
  t.version = `itaim-${data}-v3`;
  t.approved = true;
  const regras = regrasDoTermo();
  const pend = regras.pendingFields(t);
  ok(pend.length === 0 && regras.isPublishable(t), 'o termo ainda não é publicável: ' + pend.map((p) => p.field).join(', '));
  return { termo: t, hash: regras.hashTerm(t) };
}

// ---------- fontes ----------
function gerar(fonte, conteudo) {
  ok(sha256(conteudo) === fonte.sha256, 'ARQUIVO_ALTERADO: ' + path.basename(fonte.arq) + ' não é o original medido em 08/12');
  let t = conteudo.toString('utf8');
  for (const [velho, novo] of fonte.trocas) { ok(t.split(velho).length === 2, 'troca não casa uma vez em ' + path.basename(fonte.arq)); t = t.replace(velho, novo); }
  return t;
}
function sintaxe(texto, nome) {
  const tmp = path.join(require('os').tmpdir(), 'gps-ativacao-' + process.pid + '-' + nome);
  fs.writeFileSync(tmp, texto);
  try { const r = cp.spawnSync(process.execPath, ['--check', tmp], { windowsHide: true, encoding: 'utf8' }); return r.status === 0; } finally { fs.rmSync(tmp, { force: true }); }
}
function gravarAtomico(alvo, texto) { const tmp = alvo + '.tmp-' + process.pid; fs.writeFileSync(tmp, texto, { flag: 'wx' }); fs.renameSync(tmp, alvo); }
const ligado = () => fs.existsSync(path.join(ORIGINAIS, 'estado.json'));

// ---------- processos ----------
function quemEscuta(porta) {
  const q = `$c=Get-NetTCPConnection -State Listen -LocalPort ${porta} -ErrorAction SilentlyContinue | Select-Object -First 1; if(-not $c){exit 0}; $p=Get-CimInstance Win32_Process -Filter ('ProcessId='+$c.OwningProcess); Write-Output ([string]$p.ProcessId+'|'+$p.CommandLine)`;
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', q], { windowsHide: true, encoding: 'utf8', timeout: 15000 });
  const [pid, ...linha] = (r.stdout || '').trim().split('|');
  return pid ? { pid: Number(pid), cmd: linha.join('|') } : null;
}
function parar(porta, script) {
  const p = quemEscuta(porta);
  if (!p) return false;
  ok(p.cmd.includes(script), `porta ${porta} ocupada por outro processo: nada foi parado`);
  cp.spawnSync('taskkill', ['/PID', String(p.pid), '/F'], { windowsHide: true, stdio: 'ignore' });
  for (let i = 0; i < 40 && quemEscuta(porta); i++) esperar(250);
  ok(!quemEscuta(porta), `porta ${porta} não liberou`);
  return true;
}
function reiniciar() {
  if (ENSAIO) return { state: 'ENSAIO' };
  parar(5195, 'entregas_pilot_server.js');
  parar(8185, 'critical.js');
  const r = cp.spawnSync(process.execPath, [RECUP], { cwd: SVC, windowsHide: true, encoding: 'utf8', timeout: 120000 });
  let j = null; try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { }
  return j || { state: 'SEM_RESPOSTA', status: r.status };
}
async function json(url) { const r = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: 'error' }); return { status: r.status, body: await r.json().catch(() => null) }; }
async function provar(esperaLigado) {
  if (ENSAIO) return { ok: true, ensaio: true };
  const h = (await json('http://127.0.0.1:5195/api/health').catch(() => ({}))).body || {};
  const c = (await json('http://127.0.0.1:8185/ready').catch(() => ({}))).body || {};
  const kit = cp.spawnSync(process.execPath, [KIT, 'verificar'], { cwd: path.dirname(KIT), windowsHide: true, encoding: 'utf8', timeout: 60000 });
  let k = {}; try { k = JSON.parse((kit.stdout || '').trim().split('\n').pop()); } catch { }
  const p = {
    console_real: h.source_mode === 'real' && h.storage_backend === 'postgres',
    gps_5195: h.gps_production === esperaLigado,
    termo_publicavel: esperaLigado ? h.term_publishable === true && h.term_synthetic === false : true,
    leitura_central: esperaLigado ? h.dispatch_location_read_configured === true : true,
    critico_pronto: c.ready === true,
    banco_e_limpeza: k.ok === true && k.limpeza_viva === true,
  };
  return { ok: Object.values(p).every(Boolean), ...p };
}

// ---------- confirmações (tela do César) ----------
async function perguntar(base) {
  if (arg('respostas')) return JSON.parse(fs.readFileSync(arg('respostas'), 'utf8'));
  const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
  const q = (t) => new Promise((res) => rl.question(t, (x) => res(x.trim())));
  const c = base.controller, r = { controlador: { ...c }, confirmacoes: [] };
  diz('\n=== Confirmações jurídicas do termo de localização do Itaim (só o César responde) ===');
  diz('Enter mantém o valor mostrado; digitar troca. Nada é publicado sem a confirmação final.\n');
  diz('1) Controlador dos dados dos motoboys do Itaim. Hoje: ' + c.legal_name + ', CNPJ ' + c.cnpj + ' (informado como MATRIZ).');
  diz('   Se o controlador for o estabelecimento da Rua João Cachoeira, 278 (filial), digite o CNPJ da filial.');
  r.controlador.cnpj = (await q('   CNPJ do controlador: ')) || c.cnpj;
  r.controlador.legal_name = (await q('   Razão social exatamente como no cartão CNPJ [' + c.legal_name + ']: ')) || c.legal_name;
  diz('2) Canal para pedidos sobre os dados: ' + c.contact_channel + ', atendido por ' + c.contact_owner + '.');
  r.controlador.contact_channel = (await q('   Canal [' + c.contact_channel + ']: ')) || c.contact_channel;
  r.controlador.contact_owner = (await q('   Quem atende [' + c.contact_owner + ']: ')) || c.contact_owner;
  if ((await q('   Esse responsável atende esses pedidos e sabe o que fazer com eles? (SIM/NAO) ')).toUpperCase() !== 'SIM') { rl.close(); throw Error('canal não confirmado'); }
  r.confirmacoes.push('canal atendido e orientado');
  diz('3) Histórico da operação (saída, entrega, volta, horários, aparelho; SEM posição).');
  diz('   O termo só é publicável com um prazo em dias (regra do produto, term.ts). HOJE NADA APAGA esse histórico por prazo:');
  diz('   o event_log é append-only (Q-015). Publicar N dias cria a obrigação de existir essa eliminação antes do dia N.');
  diz('   Se o histórico precisa ficar sem prazo, responda 0: nada é publicado e a decisão volta ao produto.');
  diz('   Digite só o número de dias (por exemplo 1825 para 5 anos, ou 90). Palavras como "anos" não são convertidas.');
  try { r.historico_dias = exigirDias(await q('   Prazo do histórico da operação, em dias (definido pelo jurídico): ')); } catch (e) { rl.close(); throw e; }
  r.confirmacoes.push(`obrigação de eliminar o histórico da operação em até ${r.historico_dias} dias reconhecida`);
  diz('4) Pontos detalhados do percurso: até 24 h, apagados automaticamente (já provado no banco). Vigência: hoje.');
  r.final = await q('\nPara publicar o termo e ligar a coleta, digite exatamente LIGAR GPS: ');
  rl.close();
  return r;
}

// ---------- modos ----------
async function conferir() {
  const itens = {};
  for (const f of FONTES) {
    try { const t = gerar(f, fs.readFileSync(f.arq)); itens[path.basename(f.arq)] = sintaxe(t, path.basename(f.arq)) ? 'original intacto; versão ligada gerada e sintaxe ok' : 'versão ligada com erro de sintaxe'; }
    catch (e) { itens[path.basename(f.arq)] = ligado() ? 'ligado (original guardado)' : e.message; }
  }
  let pend = [];
  try { pend = regrasDoTermo().pendingFields(lerBase()).map((p) => p.field); itens.termo_base = 'carregado pelas regras instaladas (term.js)'; } catch (e) { itens.termo_base = 'erro: ' + e.message; }
  itens.cnpj_informado_valido = (() => { try { return cnpjValido(lerBase().controller.cnpj); } catch { return false; } })();
  itens.estado = ligado() ? 'LIGADO' : 'DESLIGADO';
  if (!ENSAIO) {
    const k = cp.spawnSync(process.execPath, [KIT, 'verificar'], { cwd: path.dirname(KIT), windowsHide: true, encoding: 'utf8', timeout: 60000 });
    try { const j = JSON.parse(k.stdout.trim().split('\n').pop()); itens.banco_0013 = j.ledger_0013 === true; itens.limpeza_24h_viva = j.limpeza_viva === true; itens.critico_minimo = j.critico_nao_le_detalhe_cru === true && j.critico_nao_altera_fato === true; } catch { itens.banco_0013 = 'sem resposta do kit'; }
  }
  const falta = [
    'César, em "Ligar GPS.cmd": controlador (matriz ou filial) e razão social; canal e quem atende',
    ...(pend.includes('retention.operational_event_days') ? ['César, em "Ligar GPS.cmd": prazo em dias do histórico da operação (term.ts exige; hoje nada apaga por prazo, Q-015)'] : []),
    'motoboy: aceite do termo no app, neste aparelho (depois de ligar)',
  ];
  const r = reg({ passo: 'conferir', ...itens, pendentes_do_termo: pend, falta });
  diz(JSON.stringify(r, null, 1));
  return 0;
}

async function ligar() {
  ok(!ligado(), 'o GPS já está ligado: nada foi alterado');
  for (const a of [FLAGS, TERMO, COFRE_LEITURA, LEITOR]) ok(!fs.existsSync(a), 'resto de ativação anterior em ' + path.basename(a) + ': nada foi alterado');
  const agora = arg('agora') ? new Date(arg('agora')) : new Date();
  ok(janelaAberta(agora), 'fora da janela: só depois das 23h10 ou antes das 10h30 (horário de São Paulo), fora de 05h15–05h40');
  ok(await nucleoSemPedido(), 'há pedido no núcleo (ou o 5397 não respondeu): espere a loja parar');
  const geradas = FONTES.map((f) => { const t = gerar(f, fs.readFileSync(f.arq)); ok(sintaxe(t, path.basename(f.arq)), 'sintaxe da versão ligada falhou'); return t; });
  if (!ENSAIO) {
    const p0 = await provar(false);
    ok(p0.ok, 'pré-condição falhou (5195, crítico, banco ou limpeza): ' + JSON.stringify(p0));
  }
  const base = lerBase();
  const r = await perguntar(base);
  ok(r.final === 'LIGAR GPS', 'confirmação final ausente: nada foi alterado');
  const { termo, hash } = montarTermo(base, r, agora);

  // A partir daqui altera; qualquer falha desfaz.
  fs.mkdirSync(ORIGINAIS, { recursive: false });
  const feitos = [];
  let mexeuProcessos = false;
  try {
    for (const f of FONTES) fs.copyFileSync(f.arq, path.join(ORIGINAIS, path.basename(f.arq)), fs.constants.COPYFILE_EXCL);
    fs.writeFileSync(TERMO, JSON.stringify({ ...termo, _ativacao: { publicado_em: agora.toISOString(), hash_material: hash, confirmacoes: r.confirmacoes, decisao: 'D125' } }, null, 2), { flag: 'wx' }); feitos.push(TERMO);
    fs.writeFileSync(FLAGS, JSON.stringify({ gps_capture_enabled: true }), { flag: 'wx' }); feitos.push(FLAGS);
    const segredo = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(COFRE_LEITURA, JSON.stringify({ versao: 1, uso: 'leitura da posição canônica: central 5195 <-> crítico 8185', escopo: 'DPAPI CurrentUser ' + process.env.USERNAME, criado_em: agora.toISOString(), cifrado: ps(PS_SELAR, segredo) }), { flag: 'wx' }); feitos.push(COFRE_LEITURA);
    fs.writeFileSync(LEITOR, LEITOR_FONTE, { flag: 'wx' }); feitos.push(LEITOR);
    delete require.cache[LEITOR];
    ok(require(LEITOR)() === segredo, 'o cofre de leitura não abre igual');
    FONTES.forEach((f, i) => gravarAtomico(f.arq, geradas[i]));
    fs.writeFileSync(path.join(ORIGINAIS, 'estado.json'), JSON.stringify({ ligado_em: agora.toISOString(), termo_hash: hash, termo_versao: termo.version, originais: FONTES.map((f) => ({ arq: path.basename(f.arq), sha256: f.sha256 })) }, null, 2));
    mexeuProcessos = true;
    const rec = reiniciar();
    ok(rec.state === 'OPERATIONAL_RUNTIME_READY' || rec.state === 'HEALTHY' || rec.state === 'ENSAIO', 'recuperação não voltou: ' + rec.state);
    const p = await provar(true);
    ok(p.ok, 'prova depois de ligar falhou: ' + JSON.stringify(p));
    diz(JSON.stringify(reg({ passo: 'ligar', estado: 'LIGADO', termo_versao: termo.version, termo_hash: hash, historico_dias: termo.retention.operational_event_days, vigencia: termo.effective_date, prova: p })));
    diz('\nGPS LIGADO. Falta só o aceite do motoboy, no app, neste aparelho. Sem ele nada é coletado.');
    return 0;
  } catch (e) {
    diz('FALHOU: ' + String(e.message).slice(0, 200) + '. Desfazendo...');
    const d = await desfazer(feitos, mexeuProcessos);
    diz(JSON.stringify(reg({ passo: 'ligar', estado: 'DESFEITO', erro: String(e.message).slice(0, 200), desfeito: d })));
    return 1;
  }
}

async function desfazer(extras, reiniciarDepois) {
  const out = { restaurados: [] };
  for (const f of FONTES) {
    const copia = path.join(ORIGINAIS, path.basename(f.arq));
    if (!fs.existsSync(copia)) continue;
    const b = fs.readFileSync(copia);
    ok(sha256(b) === f.sha256, 'a cópia guardada de ' + path.basename(f.arq) + ' não é o original: nada foi restaurado');
    if (sha256(fs.readFileSync(f.arq)) !== f.sha256) gravarAtomico(f.arq, b);
    out.restaurados.push(path.basename(f.arq));
  }
  for (const f of FONTES) ok(sha256(fs.readFileSync(f.arq)) === f.sha256, 'restauração incompleta');
  for (const a of [FLAGS, LEITOR, COFRE_LEITURA, ...(extras || [])]) if (fs.existsSync(a) && a !== TERMO) fs.rmSync(a);
  // O termo publicado fica como registro (o aceite aponta para o hash dele), renomeado para não ser lido.
  if (fs.existsSync(TERMO)) fs.renameSync(TERMO, TERMO.replace(/\.json$/, `.retirado-${Date.now()}.json`));
  fs.rmSync(ORIGINAIS, { recursive: true, force: true });
  if (reiniciarDepois) { out.recuperacao = reiniciar().state; out.prova = await provar(false); }
  return out;
}

async function desligar() {
  ok(ligado(), 'o GPS não está ligado por esta ferramenta: nada foi alterado');
  const d = await desfazer([], true);
  diz(JSON.stringify(reg({ passo: 'desligar', estado: d.prova?.ok ? 'DESLIGADO' : 'DESLIGADO_COM_PROVA_FALHA', ...d })));
  return d.prova?.ok ? 0 : 1;
}

module.exports = { montarTermo, cnpjValido, janelaAberta, gerar, FONTES };
if (require.main === module) {
  const m = { conferir, ligar, desligar }[modo];
  if (!m) { diz('uso: node ativacao-gps.cjs conferir | ligar | desligar'); process.exitCode = 64; }
  else m().then((c) => { process.exitCode = c; }, (e) => { diz('NADA FOI ALTERADO: ' + String(e.message).slice(0, 200)); reg({ passo: modo, estado: 'RECUSADO', erro: String(e.message).slice(0, 200) }); process.exitCode = 2; });
}
