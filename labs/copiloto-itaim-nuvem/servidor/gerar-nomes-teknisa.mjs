// Gera servidor/nomes-teknisa-28nov.mjs a partir do cadastro Teknisa de 28/11 que as telas já usam
// (assets/surfaces/tata-cadastro-28nov.js). Só nome de produto por código; nunca praça, rota ou regra.
// Origem da perda: o adaptador da nuvem nomeava o item só por um dicionário V73 parcial e, fora dele, mostrava
// "SKU <código>" (103 linhas em 05/12), embora o cadastro tivesse o nome pelo PAR código de árvore + código interno.
// node servidor/gerar-nomes-teknisa.mjs  (reescreve o módulo; o teste confere o SHA da origem)
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const aqui = path.dirname(fileURLToPath(import.meta.url));
const origem = path.join(aqui, '..', 'assets', 'surfaces', 'tata-cadastro-28nov.js');
const texto = fs.readFileSync(origem, 'utf8');
const linhas = JSON.parse(texto.match(/\nconst catalog=(\[.*\]);\n/)[1]).map(r => [r[0], r[1], r[2]]);
const sha = createHash('sha256').update(texto).digest('hex');
const corpo = `// GERADO por servidor/gerar-nomes-teknisa.mjs. Não editar à mão.
// Nome de produto por código, do cadastro Teknisa de 28/11 (assets/surfaces/tata-cadastro-28nov.js, sha256 ${sha}).
// Identidade pelo PAR (código de árvore, código interno), como productIdentity das telas; nome ambíguo não sai.
export const ORIGEM_SHA256 = '${sha}';
const linhas = ${JSON.stringify(linhas)};
const norm = x => typeof x === 'string' && /^[0-9A-Za-z.]{1,40}$/.test(x) ? x.replaceAll('.', '').toUpperCase() : null;
const porArvore = new Map(); for (const r of linhas) { const k = norm(r[1]); if (k) porArvore.set(k, [...(porArvore.get(k) ?? []), r]); }
const unico = a => a && a.length && new Set(a.map(x => x[2])).size === 1 ? a[0][2] : null;
export function nomeTeknisa(arvore, interno = null) {
  const a = norm(arvore), b = norm(interno); if (!a) return null;
  const cand = porArvore.get(a) ?? [];
  const nome = unico(b ? cand.filter(x => norm(x[0]) === b || a === b) : cand);
  return nome ? nome + ' · ref. Teknisa 28/11' : null;
}
`;
fs.writeFileSync(path.join(aqui, 'nomes-teknisa-28nov.mjs'), corpo);
console.log(JSON.stringify({ linhas: linhas.length, origem_sha256: sha }));
