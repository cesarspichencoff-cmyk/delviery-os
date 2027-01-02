// Entrega única do Salão (01/01/2027). Roda uma vez NO CAIXA, com a casa fechada, na pasta do coletor. Não lê o Teknisa.
//   node entregar-r1.mjs --ensaio      abre os pacotes, confere o SHA-256 de cada um e diz o que mandaria. Não envia nada.
//   node entregar-r1.mjs --tela        manda o texto da tela nova (a nuvem só aceita o texto exato que ela já espera)
//   node entregar-r1.mjs --historia    manda os dias antigos do salão, um por um, assinados com a chave da ponte
// Os pacotes chegam em pedaços de texto legível (pacote-<nome>-01.txt, -02.txt...) e só valem inteiros: uma letra trocada e ele para.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import {fileURLToPath, pathToFileURL} from 'node:url';
import {canon} from './salao-gestao-r1.mjs';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), BASE = 'https://tata-delivery-os.tata-selecao.workers.dev/api/salao-gestao/';
const ASSINANTE = 'file:///C:/Users/Tata/DeliveryOS-V124-Integracao-Lab/assinante-dois-leitores-v1.mjs', CHAVE = 'C:/Users/Tata/DeliveryOS-V124-Integracao-Lab/itaim-reader-bridge-key.dpapi';
export function abrir(nome, pasta = AQUI) {
  const esperado = JSON.parse(fs.readFileSync(path.join(pasta, 'pacotes.json'), 'utf8'))[nome], ps = fs.readdirSync(pasta).filter(f => f.startsWith('pacote-' + nome + '-') && f.endsWith('.txt')).sort();
  if (!esperado || ps.length !== esperado.pedacos) throw Error('PEDACOS_' + nome + '_' + ps.length);
  const t = ps.map(f => fs.readFileSync(path.join(pasta, f), 'utf8')).join(''); if (crypto.createHash('sha256').update(t, 'utf8').digest('hex') !== esperado.sha256) throw Error('SHA_' + nome);
  return t;
}
export async function entregar({tela = false, historia = false, ensaio = false, enviar, chave, pasta = AQUI, agora = Date.now, espera = 250}) {
  const r = {tela: null, dias: {}};
  if (tela || ensaio) {const t = abrir('tela', pasta); r.tela = ensaio ? 'CONFERE_' + Buffer.byteLength(t) : await enviar('tela', t, 'text/plain; charset=utf-8').then(z => z.corpo?.estado ?? 'RECUSADO_' + z.status);}
  if (historia || ensaio) {
    const ds = JSON.parse(abrir('historia', pasta)), k = ensaio ? null : await chave();
    for (const d of ds) {
      if (d.origem !== 'historia' || d.gestao !== null) throw Error('PACOTE_' + d.dia);
      if (ensaio) {r.dias.CONFERE = (r.dias.CONFERE ?? 0) + 1; continue;}
      const e = {schema: 'tata.salao.gestao.v1', issued: agora(), ...d}, z = await enviar('ingest', canon({envelope: e, signature: crypto.sign(null, Buffer.from(canon(e)), k).toString('hex')}), 'application/json'), s = z.corpo?.estado ?? 'RECUSADO_' + z.status + '_' + (z.corpo?.error ?? '');
      r.dias[s] = (r.dias[s] ?? 0) + 1; if (!z.corpo?.accepted) {r.parou_em = d.dia; break;} if (espera) await new Promise(f => setTimeout(f, espera));
    }
  }
  return r;
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const tem = a => process.argv.includes(a), enviar = async (rota, corpo, tipo) => {const q = await fetch(BASE + rota, {method: 'POST', headers: {'Content-Type': tipo}, body: corpo, redirect: 'error', signal: AbortSignal.timeout(30_000)}); return {status: q.status, corpo: await q.json().catch(() => null)};};
  if (!tem('--ensaio') && !tem('--tela') && !tem('--historia')) {console.log('diga --ensaio, --tela ou --historia'); process.exitCode = 2;}
  else try {console.log(JSON.stringify(await entregar({tela: tem('--tela'), historia: tem('--historia'), ensaio: tem('--ensaio'), enviar, chave: async () => (await import(ASSINANTE)).loadKey(CHAVE)})));} catch (x) {console.log('ERRO ' + String(x?.message ?? x).slice(0, 200)); process.exitCode = 1;}
}
