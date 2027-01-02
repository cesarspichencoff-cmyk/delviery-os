// Previsao do salao e do delivery: dia em que a casa nao abriu deixa de travar a conta dos dias seguintes.
// Uso:  node corrigir-previsao-r1.mjs            so confere e mostra o que mudaria (nao escreve nada)
//       node corrigir-previsao-r1.mjs --aplicar  guarda a copia de antes e troca o arquivo
//       node corrigir-previsao-r1.mjs --desfazer volta a copia de antes
import fs from 'node:fs'; import path from 'node:path'; import {createHash} from 'node:crypto';
export const ALVO = 'C:\\Users\\Tata\\TATA-ITAIM-SALAO-ANALISE\\forecast-daily-r86.mjs';
export const sha = b => createHash('sha256').update(b).digest('hex');
export const TROCAS = [
  ["for(const {j,hash} of snap){assert.equal(j.filial,'0001');assert.equal(j.loja,'01');",
   "const fechados=new Set(),semMovimento=j=>j.summary?.estado==='SEM_REGISTROS'&&j.vendas.length===0&&j.itens.length===0;for(const {j,hash} of snap){assert.equal(j.filial,'0001');assert.equal(j.loja,'01');if(semMovimento(j)){fechados.add(j.dia);continue}"],
  ["assert(E.rows.some(x=>x.day===cutoff),'Fechamento D-2 ausente '+cutoff);",
   "let ultimo=cutoff;while(fechados.has(ultimo))ultimo=new Date(dt(ultimo)-86400000).toISOString().slice(0,10);assert(E.rows.some(x=>x.day===ultimo),'Fechamento D-2 ausente '+cutoff);"]];
export function corrigir(texto) {
  let t = texto; for (const [de, para] of TROCAS) {const n = t.split(de).length - 1; if (n !== 1) throw Error('ponto de troca apareceu ' + n + ' vezes: ' + de.slice(0, 40)); t = t.replace(de, () => para);} return t;
}
export function executar({alvo = ALVO, modo = 'conferir', antesDe = null} = {}) {
  const copia = alvo.replace(/\.mjs$/, '.antes-dos-dias-fechados.mjs'), atual = fs.readFileSync(alvo), h = sha(atual);
  if (modo === 'desfazer') {const b = fs.readFileSync(copia), t = alvo + '.tmp'; fs.writeFileSync(t, b); fs.renameSync(t, alvo); return {modo, de: h, para: sha(fs.readFileSync(alvo))};}
  const novo = Buffer.from(corrigir(atual.toString('utf8')), 'utf8'); if (antesDe && h !== antesDe) throw Error('o arquivo mudou desde a prova: ' + h);
  if (modo !== 'aplicar') return {modo: 'conferir', de: h, para: sha(novo), bytes: [atual.length, novo.length]};
  if (fs.existsSync(copia)) throw Error('ja existe uma copia de antes: ' + path.basename(copia)); fs.writeFileSync(copia, atual, {flag: 'wx'}); if (sha(fs.readFileSync(copia)) !== h) throw Error('copia de antes saiu diferente');
  const t = alvo + '.tmp'; fs.writeFileSync(t, novo); fs.renameSync(t, alvo); return {modo, de: h, para: sha(fs.readFileSync(alvo)), copia};
}
const arg = process.argv.slice(2);
if (/corrigir-previsao-r1\.mjs$/.test(process.argv[1] ?? '') || arg.includes('--por-texto')) {
  try {console.log(JSON.stringify(executar({modo: arg.includes('--aplicar') ? 'aplicar' : arg.includes('--desfazer') ? 'desfazer' : 'conferir', antesDe: arg.find(a => /^[0-9a-f]{64}$/.test(a)) ?? null})));} catch (x) {console.log(JSON.stringify({erro: String(x.message).slice(0, 200)})); process.exitCode = 1;}
}
