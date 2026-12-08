'use strict';
// Q-044 (D132, autorizada pelo César em 08/12): conta própria da ponte para a nuvem na console de Entregas do Itaim (5195).
// A ponte do caixa lê /api/central/mapa para levar à nuvem só a hora prevista de volta e a base dela. Com o GPS de viagem
// ligado, a Central registra a leitura de rota na auditoria em nome da conta usada (no máximo 1 linha a cada 10 min por conta
// e viagem). Com esta conta, a leitura de máquina entra na auditoria como `ponte-nuvem`, e não em nome de uma pessoa.
//
//   node conta-ponte-5195.cjs conferir [--config <arq>]
//   node conta-ponte-5195.cjs emitir  --decisao-cesar "<ref>" [--config <arq>]
//   node conta-ponte-5195.cjs revogar --decisao-cesar "<ref>" [--config <arq>]
//
// - Papel operador_expedicao: o menor papel que a Central aceita para ver a rota (route-access.ts não muda). Nenhuma tela usa
//   esta conta. O código não sai em tela, log ou recibo; fica só na config (de onde a ponte o lê a cada janela) e nas cópias
//   de segurança dela em perfis-backup, ao lado, como os demais códigos.
// - Entra no FIM de users: quem procura o primeiro operador (a ponte, instalar-central-5195) ou usa índice (integrar-p5)
//   continua achando o atendimento humano.
// - Conferido depois de escrever (senão a config volta do backup): usuários existentes byte a byte iguais e na mesma ordem;
//   exatamente 1 conta nova, a da ponte, no fim; ids e tokens únicos; o resto da config igual; o primeiro operador é pessoa.
// - Revogar devolve os bytes exatos de antes da emissão quando a config não mudou desde ela; se mudou (por exemplo, a troca
//   de códigos da D118 rodou), só retira a conta e mantém o resto.
// - Vale depois do reinício da 5195 (o piloto lê a config na partida): executar-q044.cjs faz isso com prova e rollback.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const PADRAO = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-dispatch-service-20261204\\console-operacional.json';
const ID = 'ponte-nuvem', PAPEL = 'operador_expedicao', ROTULO = 'Ponte para a nuvem (máquina, só leitura)';
const arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; };
const CFG = arg('config') || PADRAO, A = path.dirname(CFG);
const AUD = path.join(A, 'perfis-auditoria.jsonl'), BK = path.join(A, 'perfis-backup');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const ler = () => { const b = fs.readFileSync(CFG); return { b, j: JSON.parse(b.toString('utf8').replace(/^\uFEFF/, '')) }; };
const dizer = (estado, extra = {}) => console.log(JSON.stringify({ estado, ...extra }));
const recusar = m => { dizer('RECUSADO', { motivo: m }); process.exit(2); };

function invariantes(a, d, acao) {
  const ia = new Map(a.users.map(u => [u.actor_id, u])), idd = new Map(d.users.map(u => [u.actor_id, u]));
  for (const [k, u] of ia) {
    if (acao === 'revogar' && k === ID) { if (idd.has(k)) throw Error('a conta da ponte não saiu'); continue; }
    const v = idd.get(k); if (!v) throw Error('usuário sumiu: ' + k);
    if (JSON.stringify(u) !== JSON.stringify(v)) throw Error('usuário existente mudou: ' + k);
  }
  const ordem = x => x.users.filter(u => u.actor_id !== ID).map(u => u.actor_id).join('\n');
  if (ordem(a) !== ordem(d)) throw Error('a ordem dos usuários existentes mudou');
  const novos = d.users.filter(u => !ia.has(u.actor_id));
  if (acao === 'emitir') {
    const n = novos[0];
    if (novos.length !== 1 || n !== d.users[d.users.length - 1]) throw Error('esperada exatamente 1 conta nova, no fim');
    if (n.actor_id !== ID || n.role !== PAPEL || n.label !== ROTULO || Object.keys(n).sort().join() !== 'actor_id,label,role,token'
      || typeof n.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(n.token)) throw Error('conta nova fora do esperado');
  }
  if (acao === 'revogar' && novos.length) throw Error('revogar não acrescenta ninguém');
  if (new Set(d.users.map(u => u.actor_id)).size !== d.users.length) throw Error('actor_id repetido');
  if (new Set(d.users.map(u => u.token)).size !== d.users.length) throw Error('token repetido');
  const resto = x => { const r = { ...x }; delete r.users; return JSON.stringify(r); };
  if (resto(a) !== resto(d)) throw Error('parte da config fora de users mudou');
  const primeiro = d.users.find(u => u.role === PAPEL);
  if (!primeiro || primeiro.actor_id === ID) throw Error('o primeiro operador de expedição tem de continuar sendo uma pessoa');
}

function escrever(antes, bytes, acao, extra) {
  fs.mkdirSync(BK, { recursive: true });
  const shaAntes = sha(antes.b), bk = path.join(BK, 'console-operacional.' + shaAntes.slice(0, 16) + '.json');
  if (!fs.existsSync(bk)) fs.writeFileSync(bk, antes.b);
  if (sha(fs.readFileSync(bk)) !== shaAntes) recusar('backup diverge');
  const tmp = CFG + '.ponte-tmp-' + process.pid; fs.writeFileSync(tmp, bytes, { flag: 'wx' }); fs.renameSync(tmp, CFG);
  const depois = ler();
  try { invariantes(antes.j, depois.j, acao); }
  catch (e) { fs.copyFileSync(bk, CFG); recusar('invariante quebrada depois de escrever, config restaurada do backup: ' + e.message); }
  const linha = { quando: new Date().toISOString(), acao, ...extra, decisao_cesar: arg('decisao-cesar'), por: os.userInfo().username + '@' + os.hostname(),
    config_sha_antes: shaAntes, config_sha_depois: sha(depois.b), backup: path.basename(bk) };
  fs.appendFileSync(AUD, JSON.stringify(linha) + '\n');
  return linha;
}

// A última emissão desta conta registrada na auditoria (para revogar devolvendo os bytes exatos de antes dela).
function ultimaEmissao() {
  if (!fs.existsSync(AUD)) return null;
  const l = fs.readFileSync(AUD, 'utf8').split('\n').filter(Boolean).flatMap(x => { try { return [JSON.parse(x)]; } catch { return []; } });
  return l.filter(x => x.acao === 'emitir' && x.actor_id === ID).pop() || null;
}

const modo = process.argv[2];
if (modo === 'conferir') {
  const { b, j } = ler(), p = j.users.findIndex(u => u.actor_id === ID);
  dizer('CONFERIDO', { config_sha256_12: sha(b).slice(0, 12), usuarios: j.users.length, papeis: j.users.map(u => u.role),
    ponte: p < 0 ? null : { posicao: p, no_fim: p === j.users.length - 1, papel: j.users[p].role, token_len: String(j.users[p].token || '').length,
      token_sha256_12: sha(String(j.users[p].token || '')).slice(0, 12) } });
} else if (modo === 'emitir') {
  if (!arg('decisao-cesar')) recusar('emitir exige --decisao-cesar com a referência da decisão');
  const antes = ler();
  if (!Array.isArray(antes.j.users)) recusar('config sem users');
  const ja = antes.j.users.find(u => u.actor_id === ID);
  if (ja) {
    if (ja.role !== PAPEL) recusar('já existe ' + ID + ' com outro papel: ' + ja.role);
    dizer('JA_EMITIDA', { actor_id: ID, token_sha256_12: sha(ja.token).slice(0, 12) }); process.exit(0);
  }
  if (!antes.j.users.some(u => u.role === PAPEL)) recusar('sem operador de expedição humano na config');
  const token = crypto.randomBytes(32).toString('base64url');
  const novo = { ...antes.j, users: [...antes.j.users, { actor_id: ID, role: PAPEL, label: ROTULO, token }] };
  const l = escrever(antes, JSON.stringify(novo, null, 2) + '\n', 'emitir', { actor_id: ID, papel: PAPEL, rotulo: ROTULO, token_sha256_12: sha(token).slice(0, 12) });
  dizer('EMITIDA', { actor_id: ID, papel: PAPEL, token_sha256_12: l.token_sha256_12, config_sha_antes_12: l.config_sha_antes.slice(0, 12),
    config_sha_depois_12: l.config_sha_depois.slice(0, 12), backup: l.backup, vale: 'depois do reinício da 5195' });
} else if (modo === 'revogar') {
  if (!arg('decisao-cesar')) recusar('revogar exige --decisao-cesar');
  const antes = ler(), u = antes.j.users.find(x => x.actor_id === ID);
  if (!u) { dizer('SEM_CONTA', { actor_id: ID }); process.exit(0); }
  if (u.role !== PAPEL) recusar(ID + ' tem papel inesperado: ' + u.role);
  const e = ultimaEmissao(), bk = e && path.join(BK, e.backup);
  const exato = !!(e && e.config_sha_depois === sha(antes.b) && fs.existsSync(bk) && sha(fs.readFileSync(bk)) === e.config_sha_antes);
  const bytes = exato ? fs.readFileSync(bk) : JSON.stringify({ ...antes.j, users: antes.j.users.filter(x => x.actor_id !== ID) }, null, 2) + '\n';
  const l = escrever(antes, bytes, 'revogar', { actor_id: ID, papel: u.role, token_sha256_12: sha(u.token).slice(0, 12), bytes_de_antes_da_emissao: exato });
  dizer('REVOGADA', { actor_id: ID, bytes_de_antes_da_emissao: exato, config_sha_depois_12: l.config_sha_depois.slice(0, 12), vale: 'depois do reinício da 5195' });
} else {
  console.error('uso: conferir | emitir --decisao-cesar "<ref>" | revogar --decisao-cesar "<ref>"   [--config <arq>]');
  process.exit(1);
}
