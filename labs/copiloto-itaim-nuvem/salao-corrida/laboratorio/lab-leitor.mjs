// Leitor do laboratório: chama a lerSalao REAL (sem correção) ou a lerSalaoEstavel (com correção) sobre a raiz do lab,
// a cada -intervalo ms, enquanto o escritor publica. Hora simulada pelo relogio.json; amostra em que a geração do
// relógio mudou durante a chamada é descartada (artefato do relógio do lab, não do leitor). Só contagens.
// node lab-leitor.mjs <original|estavel> <raiz-lab> <leitor-real.mjs> <ler-salao-estavel.mjs> <segundos> <intervalo-ms>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [modo, lab, leitor, estavelArq, segTxt, intTxt] = process.argv.slice(2);
const { lerSalao } = await import(pathToFileURL(leitor).href);
const { lerSalaoEstavel } = await import(pathToFileURL(estavelArq).href);
const relogio = () => { try { return JSON.parse(fs.readFileSync(path.join(lab, 'relogio.json'), 'utf8')); } catch { return null; } };
const fim = Date.now() + Number(segTxt) * 1000, cont = {}, releu = {}; let descartadas = 0, maxMs = 0, n = 0;
const um = () => {
  const c1 = relogio(); if (!c1) { cont.SEM_RELOGIO = (cont.SEM_RELOGIO || 0) + 1; return; }
  const agora = () => c1.obs + 1000 + (Date.now() - c1.real), t0 = Date.now();
  const r = modo === 'estavel' ? lerSalaoEstavel(lerSalao, lab, agora, { aoReler: (m, i) => { releu[m + '#' + i] = (releu[m + '#' + i] || 0) + 1; } }) : lerSalao(lab, agora());
  const ms = Date.now() - t0, c2 = relogio();
  if (!c2 || c2.k !== c1.k) { descartadas++; return; }
  n++; maxMs = Math.max(maxMs, ms);
  const k = r?.status === 'OBSERVED_SHADOW' ? 'OK:' + (r.alignment ?? '?') : (r?.status + ':' + r?.reason);
  cont[k] = (cont[k] || 0) + 1;
};
while (Date.now() < fim && !fs.existsSync(path.join(lab, 'parar'))) { um(); await new Promise(f => setTimeout(f, Number(intTxt))); }
const ruins = Object.entries(cont).filter(([k]) => !k.startsWith('OK')).reduce((s, [, v]) => s + v, 0);
fs.writeFileSync(path.join(lab, 'leitor-' + modo + '.json'), JSON.stringify({ modo, amostras: n, ruins, descartadas_relogio: descartadas, max_ms: maxMs, contagem: cont, releituras: releu }, null, 1));
