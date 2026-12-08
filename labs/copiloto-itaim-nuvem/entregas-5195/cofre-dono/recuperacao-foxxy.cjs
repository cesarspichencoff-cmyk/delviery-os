'use strict';
// Cópia de recuperação da senha do dono do banco 55436 no cofre local do César (Foxxy, DPAPI do usuário dele), D125.
// Serve se o cofre do caixa ficar ilegível (perfil do Windows perdido, senha do usuário redefinida por administrador).
// Nunca imprime o valor: só o sha16, para conferir com o caixa.
//   node recuperacao-foxxy.cjs gerar          → par RSA de transporte; privada no cofre, pública em ./transporte-dono.pub
//   node recuperacao-foxxy.cjs abrir <hex>    → abre o envelope do caixa direto no cofre (DPAPI); apaga privada e envelope
//   node recuperacao-foxxy.cjs conferir       → sha16 da cópia guardada
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const COFRE = path.join(process.env.LOCALAPPDATA, 'TATA', 'EstacaoTataR6');
const PRIV = path.join(COFRE, 'transporte-dono.privada'), PUB = path.join(__dirname, 'transporte-dono.pub');
const DEST = path.join(COFRE, 'dono-banco-55436.dpapi.json');
const sha16 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
function ps(script, input) {
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], { input, windowsHide: true, encoding: 'utf8', timeout: 30000 });
  if (r.status !== 0 || !r.stdout.trim()) throw Error('DPAPI indisponível');
  return r.stdout.trim();
}
const selar = (t) => ps('$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()) -AsPlainText -Force; ConvertFrom-SecureString $s', t);
const abrirDpapi = (c) => ps('$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}', c);
const [modo, arq] = process.argv.slice(2);
if (modo === 'gerar') {
  if (fs.existsSync(PRIV)) { console.log(JSON.stringify({ estado: 'JA_EXISTE', publica: PUB })); process.exit(0); }
  const p = crypto.generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  fs.writeFileSync(PRIV, p.privateKey, { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(PUB, p.publicKey);
  console.log(JSON.stringify({ estado: 'GERADO', publica: PUB, privada_no_cofre: true }));
} else if (modo === 'abrir') {
  const hex = fs.readFileSync(arq, 'utf8').replace(/[^0-9a-f]/g, '');
  const e = JSON.parse(Buffer.from(hex, 'hex').toString('utf8'));
  const k = crypto.privateDecrypt({ key: fs.readFileSync(PRIV), padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(e.chave, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(e.iv, 'base64')); d.setAuthTag(Buffer.from(e.tag, 'base64'));
  const o = JSON.parse(Buffer.concat([d.update(Buffer.from(e.dados, 'base64')), d.final()]).toString('utf8'));
  if (o.papel !== 'deliveryos_owner' || !/^[0-9a-f]{32,128}$/.test(o.senha)) throw Error('envelope inesperado');
  const tmp = DEST + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify({ papel: o.papel, cluster: o.cluster, banco: o.banco, vem_de: 'caixa CAIXA_MOOCA, cofre-dono (D125)', selado_no_caixa_em: o.selado_em, guardado_em: new Date().toISOString(), cifrado: selar(o.senha) }), { flag: 'wx' });
  fs.renameSync(tmp, DEST);
  const volta = abrirDpapi(JSON.parse(fs.readFileSync(DEST, 'utf8')).cifrado) === o.senha;
  fs.rmSync(PRIV, { force: true }); fs.rmSync(arq, { force: true });
  console.log(JSON.stringify({ estado: volta ? 'GUARDADO_NO_COFRE' : 'FALHOU', abre_igual: volta, sha16: sha16(o.senha), privada_apagada: !fs.existsSync(PRIV), envelope_apagado: !fs.existsSync(arq) }));
} else if (modo === 'conferir') {
  const s = abrirDpapi(JSON.parse(fs.readFileSync(DEST, 'utf8')).cifrado);
  console.log(JSON.stringify({ copia_abre: /^[0-9a-f]{32,128}$/.test(s), sha16: sha16(s) }));
} else { console.log('uso: gerar | abrir <hex> | conferir'); process.exitCode = 64; }
