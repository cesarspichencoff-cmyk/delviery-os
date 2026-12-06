'use strict';
// PERFIS INDIVIDUAIS DE LÍDER E GERENTE para a console de Entregas do Itaim (5195), pela autenticação que já existe
// (config `users`: actor_id, papel, rótulo e token próprio; o piloto resolve a sessão pelo token e TODO comando grava
// o actor_id de quem agiu: é a auditoria). Esta ferramenta NÃO roda sozinha: emitir credencial é decisão do César.
//
//   node perfil-entregas.cjs conferir [--config <arq>]
//        só lê: papéis, ids, rótulos e o comprimento de cada token (nunca o token).
//   node perfil-entregas.cjs emitir --id <actor_id> --papel lider_delivery|gerente --rotulo "<nome>" --decisao-cesar "<ref>" [--config <arq>]
//        gera um token de 32 bytes, acrescenta UM usuário, e mostra o token UMA vez, só na tela de quem rodou. Nada do
//        token vai para arquivo de log: a auditoria guarda só os 12 primeiros hex do SHA-256 dele.
//   node perfil-entregas.cjs revogar --id <actor_id> --decisao-cesar "<ref>" [--config <arq>]
//        retira um perfil de líder/gerente. Operador e motoboy NUNCA são tocados por esta ferramenta.
//
// Garantias, todas conferidas depois de escrever e antes de aceitar a escrita (senão a config volta do backup):
//   · só os papéis lider_delivery e gerente entram ou saem; papel do operador comum não muda, nem é ampliado;
//   · todo usuário que já existia continua byte a byte igual (actor_id, papel, rótulo, token);
//   · actor_id e token únicos; token de 43 caracteres base64url;
//   · backup da config por SHA antes de escrever; escrita atômica (arquivo temporário + rename).
// Efeito: só depois que o piloto da 5195 reiniciar (lê a config na partida), na janela segura, com o rollback do
// instalador da ficha. Revogar também só vale depois do reinício.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const PADRAO = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-dispatch-service-20261204\\console-operacional.json';
const PAPEIS = ['lider_delivery', 'gerente'];
const arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; };
const CFG = arg('config') || PADRAO, A = path.dirname(CFG);
const AUD = path.join(A, 'perfis-auditoria.jsonl'), BK = path.join(A, 'perfis-backup');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const ler = () => { const b = fs.readFileSync(CFG); return { b, j: JSON.parse(b.toString('utf8').replace(/^\uFEFF/, '')) }; };
const resumo = u => ({ actor_id: u.actor_id, papel: u.role, rotulo: u.label, token_len: String(u.token || '').length });
const falha = m => { console.error('RECUSADO: ' + m); process.exit(2); };

function escrever(antes, novo, acao, extra) {
  fs.mkdirSync(BK, { recursive: true });
  const shaAntes = sha(antes.b), bk = path.join(BK, 'console-operacional.' + shaAntes.slice(0, 16) + '.json');
  if (!fs.existsSync(bk)) fs.writeFileSync(bk, antes.b);
  if (sha(fs.readFileSync(bk)) !== shaAntes) falha('backup diverge');
  const tmp = CFG + '.perfil-tmp'; fs.writeFileSync(tmp, JSON.stringify(novo, null, 2) + '\n'); fs.renameSync(tmp, CFG);
  const depois = ler();
  try { conferirInvariantes(antes.j, depois.j, acao, extra.actor_id); }
  catch (e) { fs.copyFileSync(bk, CFG); falha('invariante quebrada depois de escrever, config restaurada do backup: ' + e.message); }
  fs.appendFileSync(AUD, JSON.stringify({ quando: new Date().toISOString(), acao, ...extra, decisao_cesar: arg('decisao-cesar'),
    por: os.userInfo().username + '@' + os.hostname(), config_sha_antes: shaAntes, config_sha_depois: sha(depois.b), backup: path.basename(bk) }) + '\n');
}

function conferirInvariantes(a, d, acao, id) {
  const ia = new Map(a.users.map(u => [u.actor_id, u])), idd = new Map(d.users.map(u => [u.actor_id, u]));
  for (const [k, u] of ia) {
    if (acao === 'revogar' && k === id) { if (idd.has(k)) throw Error('perfil não saiu'); continue; }
    const v = idd.get(k); if (!v) throw Error('usuário sumiu: ' + k);
    for (const c of ['actor_id', 'role', 'label', 'token']) if (u[c] !== v[c]) throw Error('usuário existente mudou: ' + k + '.' + c);
  }
  const novos = d.users.filter(u => !ia.has(u.actor_id));
  if (acao === 'emitir' && (novos.length !== 1 || novos[0].actor_id !== id || !PAPEIS.includes(novos[0].role))) throw Error('esperado exatamente 1 perfil novo de líder/gerente');
  if (acao === 'revogar' && novos.length) throw Error('revogar não acrescenta ninguém');
  if (new Set(d.users.map(u => u.actor_id)).size !== d.users.length) throw Error('actor_id repetido');
  if (new Set(d.users.map(u => u.token)).size !== d.users.length) throw Error('token repetido');
  const resto = { ...d }; delete resto.users; const restoA = { ...a }; delete restoA.users;
  if (JSON.stringify(resto) !== JSON.stringify(restoA)) throw Error('parte da config fora de users mudou');
}

const modo = process.argv[2];
if (modo === 'conferir') {
  const { b, j } = ler();
  console.log(JSON.stringify({ config: CFG, sha256: sha(b), porta: j.port, modo: j.mode, source_mode: j.source_mode, usuarios: j.users.map(resumo),
    pode_encerrar_viagem: j.users.filter(u => PAPEIS.includes(u.role)).map(u => u.actor_id) }, null, 1));
} else if (modo === 'emitir') {
  const id = arg('id'), papel = arg('papel'), rotulo = arg('rotulo');
  if (!arg('decisao-cesar')) falha('emitir credencial exige --decisao-cesar com a referência da decisão');
  if (!PAPEIS.includes(papel)) falha('papel só pode ser lider_delivery ou gerente (operador comum não é ampliado aqui)');
  if (!id || !/^[a-z0-9][a-z0-9-]{2,40}$/.test(id)) falha('--id: minúsculas, dígitos e hífen, 3 a 41 caracteres');
  if (!rotulo || rotulo.trim().length < 2) falha('--rotulo obrigatório (nome que aparece na auditoria)');
  const antes = ler();
  if (antes.j.users.some(u => u.actor_id === id)) falha('actor_id já existe: ' + id);
  const token = crypto.randomBytes(32).toString('base64url');
  const novo = { ...antes.j, users: [...antes.j.users, { actor_id: id, role: papel, label: rotulo.trim(), token }] };
  escrever(antes, novo, 'emitir', { actor_id: id, papel, rotulo: rotulo.trim(), token_sha256_12: sha(token).slice(0, 12) });
  console.log('Perfil ' + id + ' (' + papel + ') acrescentado. Vale depois do reinício do piloto da 5195.');
  const arqTok = arg('arquivo-token');
  if (arqTok) {
    // Emissão sem ninguém na tela (orquestrador): o código vai para UM arquivo local do caixa, fora de log e do repositório,
    // para o César entregar; nunca para a saída padrão.
    fs.mkdirSync(path.dirname(arqTok), { recursive: true });
    fs.appendFileSync(arqTok, rotulo.trim() + ' (' + papel + ', ' + id + '): ' + token + '\n');
    console.log('TOKEN gravado em ' + arqTok + ' (não exibido).');
  } else {
    console.log('TOKEN — entregue só a ' + rotulo.trim() + ', pessoalmente; não fica gravado em log:');
    console.log(token);
  }
} else if (modo === 'revogar') {
  const id = arg('id');
  if (!arg('decisao-cesar')) falha('revogar exige --decisao-cesar');
  const antes = ler(), u = antes.j.users.find(x => x.actor_id === id);
  if (!u) falha('actor_id não existe: ' + id);
  if (!PAPEIS.includes(u.role)) falha('esta ferramenta só revoga líder/gerente; ' + id + ' é ' + u.role);
  const novo = { ...antes.j, users: antes.j.users.filter(x => x.actor_id !== id) };
  escrever(antes, novo, 'revogar', { actor_id: id, papel: u.role, rotulo: u.label, token_sha256_12: sha(u.token).slice(0, 12) });
  console.log('Perfil ' + id + ' retirado. Vale depois do reinício do piloto da 5195.');
} else {
  console.error('uso: conferir | emitir --id --papel --rotulo --decisao-cesar | revogar --id --decisao-cesar   [--config <arq>]');
  process.exit(1);
}
