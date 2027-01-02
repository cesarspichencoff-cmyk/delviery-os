// Salão · uma vez só: lê o registro das maquininhas e monta a memória dos meses (r1, 02/01/2027). Roda NO CAIXA, com a casa fechada.
//   node importar-ano-r1.mjs            lê tudo e grava ano.json nesta pasta (se já existir, para: não refaz por cima)
//   node importar-ano-r1.mjs --ensaio   lê e mostra os totais; não grava nada
// Só lê: C:\TEKNISA\LOG*\vendaApi. O registro tem a nota inteira; daqui só saem hora, produto, quantidade, valor e desconto.
// E o registro de impressão, desde maio de 2026: quantas comandas a impressora não imprimiu, por dia e por impressora.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import {execFileSync} from 'node:child_process'; import {fileURLToPath, pathToFileURL} from 'node:url';
import {vazio, cadastro, somar, resumoDosMeses} from './salao-ano-r1.mjs'; import {lerDia, quedasAntigas} from './salao-comandas-r1.mjs';
const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
/** Um arquivo do registro → contas pagas. Cada conta é um bloco "LOG DE VENDA" com a nota dentro. vistas evita contar duas vezes. */
export function contasDoRegistro(texto, caixa, por, vistas) {
  let fora = 0;
  for (const b of texto.split('| LOG DE VENDA - ').slice(1)) {
    const d = /Data: (\d{4}-\d\d-\d\d) (\d\d):(\d\d)/.exec(b), seq = /NRSEQVENDA: (\d+)/.exec(b)?.[1], i = b.indexOf('<infNFe'), f = b.indexOf('</infNFe>', i);
    if (!d || !seq || i < 0 || f < 0 || !b.includes('VENDA REALIZADA COM SUCESSO')) {fora++; continue;}
    if (vistas.has(caixa + seq)) continue; vistas.add(caixa + seq);
    const h = Number(d[2]), dia = h < 5 ? new Date(Date.parse(d[1] + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10) : d[1], x = b.slice(i, f), itens = []; let servico = 0;
    for (const z of x.split('<prod>').slice(1)) {const p = z.slice(0, z.indexOf('</prod>')), q = k => {const a = p.indexOf('<' + k + '>'); return a < 0 ? '' : p.slice(a + k.length + 2, p.indexOf('</' + k + '>', a));}, cod = q('cProd'); if (cod.startsWith('998')) {servico += Number(q('vProd')); continue;} itens.push([cod, Number(q('qCom')) || 0, r2(q('vProd')), r2(q('vDesc'))]);}
    if (!por.has(dia)) por.set(dia, []); por.get(dia).push({min: (h < 5 ? 1440 : 0) + h * 60 + Number(d[3]), venda: r2(Number(/<vNF>([\d.]+)</.exec(x)?.[1] ?? 0) - servico), itens});
  }
  return fora;
}
export function lerRegistro(teknisa = 'C:/TEKNISA') {
  const por = new Map(), vistas = new Set(); let fora = 0, arquivos = 0;
  for (const r of fs.readdirSync(teknisa).filter(x => /^LOG/.test(x))) {
    const b = path.join(teknisa, r, 'vendaApi'); if (!fs.existsSync(b)) continue;
    for (const o of fs.readdirSync(b)) for (const c of fs.readdirSync(path.join(b, o))) {const p = path.join(b, o, c); if (!fs.statSync(p).isDirectory()) continue;
      for (const m of fs.readdirSync(p)) {const z = path.join(p, m); if (!fs.statSync(z).isDirectory()) continue; for (const f of fs.readdirSync(z)) if (/^\d\d-\d\d-\d{4}\.txt$/.test(f)) {arquivos++; fora += contasDoRegistro(fs.readFileSync(path.join(z, f), 'utf8'), c.slice(-3), por, vistas);}}}
  }
  return {por, fora, arquivos, contas: vistas.size};
}
/** antes: endereços que a casa usou e não estão mais no cadastro, [[nome, endereço]] (impressoras-antigas.json, se houver). */
export function lerQuedas({impressoras, produtos}, de, ate, {ler = lerDia, antes = []} = {}) {
  const enderecos = [...impressoras.filter(x => x[1]), ...antes], guarda = new Map(), out = [];
  for (let d = de; d <= ate; d = new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)) {out.push(...quedasAntigas(ler(d, {guarda}), {enderecos, produtos}, d)); guarda.delete(d);}
  return out;
}
export function montar(por, produtos, ate) {const cad = cadastro(produtos), s = vazio(); for (const dia of [...por.keys()].sort()) if (dia <= ate) somar(s, dia, por.get(dia), cad.nomes); return s;}
async function principal() {
  try {os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);} catch {}
  const AQUI = path.dirname(fileURLToPath(import.meta.url)), ALVO = path.join(AQUI, 'ano.json'), ensaio = process.argv.includes('--ensaio'), t0 = Date.now();
  if (!ensaio && fs.existsSync(ALVO)) {console.log('JA_EXISTE'); process.exitCode = 1; return;}
  const hoje = new Date(Date.now() - 8 * 3600e3).toISOString().slice(0, 10), ontem = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10), q = s => s.replaceAll('-', '');
  const l = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(AQUI, 'consulta-salao-gestao-r1.ps1'), '-De', q(ontem), '-Ate', q(hoje)], {windowsHide: true, timeout: 40_000, maxBuffer: 64e6, encoding: 'utf8'}).replace(/^\uFEFF/, '').trim());
  let antes = []; try {antes = JSON.parse(fs.readFileSync(path.join(AQUI, 'impressoras-antigas.json'), 'utf8'));} catch {}
  const r = lerRegistro(), s = montar(r.por, l.produtos, ontem); s.comandas = lerQuedas(l, '2026-05-01', ontem, {antes}); const z = resumoDosMeses(s);
  console.log(JSON.stringify({de: s.de, ate: s.ate, arquivos: r.arquivos, contas: r.contas, fora: r.fora, meses: z.operacao.meses.length, venda: z.valores.venda.reduce((a, x) => a + x[0] + x[1], 0), operacao: JSON.stringify(z.operacao).length, valores: JSON.stringify(z.valores).length, reajustes: z.valores.reajustes.length, quedas: s.comandas.length, comandas: s.comandas.reduce((a, x) => a + x[4], 0), semCopia: s.comandas.reduce((a, x) => a + x[5], 0), ms: Date.now() - t0}));
  if (!ensaio) {fs.writeFileSync(ALVO + '.tmp', JSON.stringify(s)); fs.renameSync(ALVO + '.tmp', ALVO);}
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await principal();
