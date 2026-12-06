// Veredito do laboratório: o original tem de REPRODUZIR a leitura rasgada e o estável não pode deixar nenhuma.
// Sem reprodução o resultado é INCONCLUSIVO (não passa). node lab-avaliar.mjs <raiz-lab> <saida.json>
import fs from 'node:fs'; import path from 'node:path';
const [lab, saida] = process.argv.slice(2);
const T = ['SOURCE_CHANGED', 'CURSOR', 'RECEIPT', 'FILE', 'READ_OR_PARSE_FAILED'];
const ler = m => JSON.parse(fs.readFileSync(path.join(lab, 'leitor-' + m + '.json'), 'utf8'));
const rasgos = x => Object.entries(x.contagem).filter(([k]) => T.some(t => k === 'UNKNOWN:' + t)).reduce((s, [, v]) => s + v, 0);
const o = ler('original'), e = ler('estavel');
const c = { original_rasgadas: rasgos(o), estavel_rasgadas: rasgos(e), amostras: [o.amostras, e.amostras], estavel_max_ms: e.max_ms, releituras: e.releituras };
c.reproduziu = c.original_rasgadas > 0;
c.passou = c.reproduziu && c.estavel_rasgadas === 0 && e.amostras >= 0.9 * o.amostras && e.max_ms <= 2500;
c.veredito = !c.reproduziu ? 'INCONCLUSIVO_SEM_REPRODUCAO' : c.passou ? 'PASSOU' : 'REPROVOU';
fs.writeFileSync(saida, JSON.stringify(c, null, 1)); console.log(JSON.stringify(c));
