'use strict';
// Cofre do dono do banco 55436 (D125). A senha do `deliveryos_owner` (gerada pela preparação do laboratório em 26/10)
// passa a ficar cifrada por DPAPI do usuário do Windows que roda os serviços, numa pasta só dele. Nunca é impressa,
// gravada em claro nem passada por argumento ou variável de ambiente; nenhuma senha é trocada.
//   node cofre-dono.cjs selar                  → cifra o campo do dono de private-local.json e confere que abre igual
//   node cofre-dono.cjs conferir               → abre o cofre e entra no banco como dono (só leitura); só booleanos
//   node cofre-dono.cjs envelope <publica.pem> → cópia de recuperação selada para a chave pública do cofre do César
//   node cofre-dono.cjs retirar-claro <sha16>  → com cofre e cópia conferidos: tira o valor em claro do disco
//   require('./cofre-dono.cjs').lerDono()      → para com-dono.cjs e o kit do banco do GPS
// Teste: COFRE_DONO_DIR, COFRE_DONO_LAB, COFRE_DONO_PWF e --sem-banco.
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const ROOT = 'C:\\Users\\Tata\\DeliveryOS-Ensaio';
const DIR = process.env.COFRE_DONO_DIR || __dirname;
const COFRE = path.join(DIR, 'dono-55436.dpapi');
const LAB = process.env.COFRE_DONO_LAB || path.join(ROOT, 'private-local.json');
const PWF = process.env.COFRE_DONO_PWF || path.join(ROOT, 'pg-password.txt');
const SEM_BANCO = process.argv.includes('--sem-banco');
const ok = (c, m) => { if (!c) throw Error(m); };
const agora = () => new Date().toISOString();

function ps(script, input) {
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], { input, windowsHide: true, encoding: 'utf8', timeout: 30000 });
  ok(r.status === 0 && r.stdout.trim(), 'DPAPI indisponível');
  return r.stdout.trim();
}
// O mesmo DPAPI do cofre do César (CurrentUser): ConvertFrom-SecureString sem chave.
const selarDpapi = (t) => ps('$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()) -AsPlainText -Force; ConvertFrom-SecureString $s', t);
const abrirDpapi = (c) => ps('$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}', c);
const formato = (s) => typeof s === 'string' && /^[0-9a-f]{32,128}$/.test(s);
const sha16 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

function lerDono() {
  ok(fs.existsSync(COFRE), 'cofre do dono ausente: ' + COFRE);
  const s = abrirDpapi(JSON.parse(fs.readFileSync(COFRE, 'utf8')).cifrado);
  ok(formato(s), 'cofre do dono ilegível');
  return s;
}
function claroDoLab() { try { return JSON.parse(fs.readFileSync(LAB, 'utf8')).admin; } catch { return undefined; } }
function aclDe(alvo) {
  const t = cp.execFileSync('icacls', [alvo], { encoding: 'utf8', windowsHide: true });
  return t.split(/\r?\n/).map((s) => s.replace(alvo, '').trim()).filter((s) => /:\(/.test(s));
}
// Só o usuário dos serviços e o SYSTEM; sem herança. Nada mais muda.
function restringir(alvo, pasta) {
  const u = process.env.USERNAME, h = pasta ? '(OI)(CI)F' : 'F';
  const r = cp.spawnSync('icacls', [alvo, '/inheritance:r', '/grant:r', `${u}:${h}`, `*S-1-5-18:${h}`], { windowsHide: true, encoding: 'utf8' });
  ok(r.status === 0, 'icacls falhou em ' + alvo);
  return aclDe(alvo);
}
const aclRestrita = (acl) => acl.length > 0 && acl.every((l) => new RegExp('^(.*\\\\)?(' + process.env.USERNAME + '|SYSTEM|AUTORIDADE NT\\\\SISTEMA|NT AUTHORITY\\\\SYSTEM):').test(l));

async function entrarComoDono(senha) {
  if (SEM_BANCO) return true;
  const pg = require(path.join(ROOT, 'dispatch-intake-candidate-20261203', 'node_modules', 'pg'));
  const cl = new pg.Client({ host: '127.0.0.1', port: 55436, database: 'deliveryos_itaim_operacional_stage', user: 'deliveryos_owner', password: senha, ssl: false, connectionTimeoutMillis: 5000, application_name: 'cofre-dono' });
  await cl.connect();
  try {
    const r = (await cl.query('SELECT current_user AS u, (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS su')).rows[0];
    return r.u === 'deliveryos_owner' && r.su === true;
  } finally { await cl.end(); }
}

function selarEnvelope(objeto, publicaPem) {
  const claro = Buffer.from(JSON.stringify(objeto));
  const k = crypto.randomBytes(32), iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', k, iv);
  const dados = Buffer.concat([ci.update(claro), ci.final()]);
  return { chave: crypto.publicEncrypt({ key: publicaPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, k).toString('base64'), iv: iv.toString('base64'), tag: ci.getAuthTag().toString('base64'), dados: dados.toString('base64') };
}

async function main() {
  const [modo, a1] = process.argv.slice(2);
  if (modo === 'selar') {
    const claro = claroDoLab();
    ok(formato(claro), 'o campo do dono não está em claro no arquivo do laboratório (já retirado?)');
    fs.mkdirSync(DIR, { recursive: true });
    const aclDir = restringir(DIR, true);
    if (fs.existsSync(COFRE)) ok(lerDono() === claro, 'o cofre existente não é igual ao laboratório: nada foi alterado');
    else {
      const tmp = COFRE + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify({ versao: 1, papel: 'deliveryos_owner', cluster: '127.0.0.1:55436', origem: 'prepare-local.cjs, 26/10/2026 (private-local.json, campo admin)', selado_em: agora(), escopo: 'DPAPI CurrentUser ' + process.env.USERNAME, cifrado: selarDpapi(claro) }), { flag: 'wx' });
      fs.renameSync(tmp, COFRE);
    }
    restringir(COFRE, false);
    const igual = lerDono() === claro;
    console.log(JSON.stringify({ estado: igual ? 'SELADO' : 'FALHOU', abre_igual: igual, sha16: sha16(claro), acl_restrita: aclRestrita(aclDir) && aclRestrita(aclDe(COFRE)) }));
    if (!igual) process.exitCode = 1;
  } else if (modo === 'conferir') {
    const s = lerDono();
    const dono = await entrarComoDono(s);
    const claro = claroDoLab();
    console.log(JSON.stringify({ cofre_abre: true, dono_entra: dono, sha16: sha16(s), claro_no_laboratorio: formato(claro), pwfile_existe: fs.existsSync(PWF), acl_cofre_restrita: aclRestrita(aclDe(COFRE)) && aclRestrita(aclDe(DIR)), acl_laboratorio_restrita: fs.existsSync(LAB) ? aclRestrita(aclDe(LAB)) : null }));
    if (!dono) process.exitCode = 1;
  } else if (modo === 'envelope') {
    ok(a1 && fs.existsSync(a1), 'uso: envelope <publica.pem>');
    const s = lerDono();
    const env = selarEnvelope({ papel: 'deliveryos_owner', cluster: '127.0.0.1:55436', banco: 'deliveryos_itaim_operacional_stage', senha: s, selado_em: agora() }, fs.readFileSync(a1, 'utf8'));
    const hex = Buffer.from(JSON.stringify(env)).toString('hex');
    const out = path.join(DIR, 'envelope-dono.hex');
    fs.writeFileSync(out, hex.match(/.{1,64}/g).join('\n') + '\n');
    console.log(JSON.stringify({ estado: 'ENVELOPE', arquivo: out, bytes: hex.length / 2, sha16_envelope: sha16(hex), sha16: sha16(s) }));
  } else if (modo === 'retirar-claro') {
    ok(/^[0-9a-f]{16}$/.test(a1 || ''), 'uso: retirar-claro <sha16 da cópia aberta no cofre do César>');
    const s = lerDono();
    ok(sha16(s) === a1, 'a cópia de recuperação não confere com o cofre: nada foi alterado');
    ok(await entrarComoDono(s), 'o cofre não entra no banco como dono: nada foi alterado');
    const t = fs.readFileSync(LAB, 'utf8'), j = JSON.parse(t);
    if (j.admin !== undefined) {
      ok(j.admin === s, 'o laboratório e o cofre diferem: nada foi alterado');
      delete j.admin;
      const tmp = LAB + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(j, null, 2), { flag: 'wx' });
      fs.renameSync(tmp, LAB);
    }
    if (fs.existsSync(PWF)) { ok(fs.readFileSync(PWF, 'utf8').trim() === s, 'o pwfile difere do cofre: nada mais foi alterado'); fs.unlinkSync(PWF); }
    const acl = restringir(LAB, false);
    console.log(JSON.stringify({ estado: 'CLARO_RETIRADO', campo_no_laboratorio: claroDoLab() !== undefined, pwfile_existe: fs.existsSync(PWF), demais_campos: Object.keys(JSON.parse(fs.readFileSync(LAB, 'utf8'))), acl_laboratorio_restrita: aclRestrita(acl) }));
  } else { console.log('uso: selar | conferir | envelope <publica.pem> | retirar-claro <sha16>'); process.exitCode = 64; }
}
module.exports = { lerDono, sha16, COFRE };
if (require.main === module) main().catch((e) => { console.log('NADA MAIS FOI ALTERADO: ' + String(e.message).slice(0, 160)); process.exitCode = 1; });
