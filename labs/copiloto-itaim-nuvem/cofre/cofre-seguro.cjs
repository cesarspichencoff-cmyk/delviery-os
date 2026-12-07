'use strict';
// Cofre seguro (D118). Único caminho para transportar, abrir, resumir e trocar segredos de acesso (códigos do
// Entregas 5195, tokens de estação). Nasceu de um vazamento real em 07/12: um resumo ad hoc escondia campos por
// NOME ("token", "codigo"…) e, quando o objeto veio num formato que ele não previa ({users:[…]} embrulhado num
// array), imprimiu os quatro códigos na saída da sessão.
// Regras que este módulo garante e que o teste qa/cofre-seguro.test.mjs prende:
//  1. Resumo por LISTA PERMITIDA: só sai valor de chave permitida, e só com forma humana (FORMA_HUMANA).
//     Qualquer outra coisa vira "<tipo len N>", em qualquer profundidade e qualquer formato.
//  2. Toda saída para console passa por `dizer()`, que recusa (lança) se o texto contém algum segredo conhecido.
//  3. Abrir envelope grava no destino e apaga envelope e chave de transporte no mesmo passo.
const crypto = require('crypto'), fs = require('fs'), path = require('path');

const PERMITIDAS = new Set(['actor_id', 'role', 'label', 'unit_id', 'username', 'sector', 'kind', 'status', 'papel', 'perfil']);
// Valor de chave permitida só sai com forma humana: identificador minúsculo (atendimento, lider-itaim, pending_activation)
// ou rótulo de palavras capitalizadas (Atendimento Itaim, Filho). Código aleatório quase nunca tem essa forma, e `dizer()`
// recusa de qualquer jeito.
const FORMA_HUMANA = /^(?:[a-z][a-z0-9_-]{0,39}|[A-ZÀ-Ú][a-zà-ú]+(?: [A-ZÀ-Úa-zà-ú][a-zà-ú]+){0,4})$/;

function resumir(valor, chave) {
  if (Array.isArray(valor)) return valor.map(v => resumir(v, chave));
  if (valor && typeof valor === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(valor)) o[k] = resumir(v, k);
    return o;
  }
  if (valor === null || valor === undefined || typeof valor === 'boolean') return valor;
  const s = String(valor);
  if (PERMITIDAS.has(chave) && FORMA_HUMANA.test(s)) return valor;
  return '<' + typeof valor + ' len' + s.length + '>';
}

// Junta todo valor folha que NÃO é de chave permitida: é o que nunca pode aparecer em texto.
function segredosDe(valor, chave, acc = []) {
  if (Array.isArray(valor)) { for (const v of valor) segredosDe(v, chave, acc); return acc; }
  if (valor && typeof valor === 'object') { for (const [k, v] of Object.entries(valor)) segredosDe(v, k, acc); return acc; }
  if (typeof valor === 'string' && valor.length >= 8 && !PERMITIDAS.has(chave)) acc.push(valor);
  return acc;
}

function semSegredo(texto, segredos) {
  const t = String(texto);
  for (const s of segredos) if (s && s.length >= 8 && t.includes(s)) throw new Error('COFRE_RECUSA_IMPRIMIR_SEGREDO');
  return t;
}

function dizer(texto, segredos, saida = console.log) { saida(semSegredo(texto, segredos)); }

function selar(objeto, publicaPem) {
  const claro = Buffer.from(JSON.stringify(objeto));
  const k = crypto.randomBytes(32), iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', k, iv);
  const dados = Buffer.concat([ci.update(claro), ci.final()]);
  return {
    chave: crypto.publicEncrypt({ key: publicaPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, k).toString('base64'),
    iv: iv.toString('base64'), tag: ci.getAuthTag().toString('base64'), dados: dados.toString('base64'),
  };
}

function abrir(envelope, privadaPem) {
  const k = crypto.privateDecrypt({ key: privadaPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(envelope.chave, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(envelope.iv, 'base64'));
  d.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(envelope.dados, 'base64')), d.final()]).toString('utf8'));
}

// Abre o envelope para o cofre: grava o claro em `destino`, apaga envelope e chave, devolve só o resumo.
function abrirParaCofre({ envelopeArq, chaveArq, destino }) {
  const obj = abrir(JSON.parse(fs.readFileSync(envelopeArq, 'utf8')), fs.readFileSync(chaveArq));
  const tmp = destino + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(obj)); fs.renameSync(tmp, destino);
  fs.rmSync(envelopeArq, { force: true }); fs.rmSync(chaveArq, { force: true });
  return { resumo: resumir(obj), segredos: segredosDe(obj) };
}

function parDeTransporte() {
  return crypto.generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
}

// Código novo com o mesmo comprimento do anterior (43 = 32 bytes em base64url; curtos são decisão do César).
function codigoNovo(tamanho, anteriores = []) {
  for (;;) {
    const c = crypto.randomBytes(Math.ceil(tamanho * 3 / 4) + 3).toString('base64url').slice(0, tamanho);
    if (c.length === tamanho && !anteriores.includes(c)) return c;
  }
}

module.exports = { PERMITIDAS, resumir, segredosDe, semSegredo, dizer, selar, abrir, abrirParaCofre, parDeTransporte, codigoNovo };
