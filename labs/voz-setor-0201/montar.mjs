// Junta termômetro + regras + cola num bloco só, para o fim do /operacao-real.js. Mesmo desenho das camadas de 19/12 e 23/12.
//   node montar.mjs                → bloco.min.js
//   node montar.mjs <principal.js> → também voz-setor-0201.js, a camada do Worker (importa o principal do ar sem alterar)
import { readFileSync, writeFileSync } from 'node:fs'; import { createHash } from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const aqui = dirname(fileURLToPath(import.meta.url)), le = f => readFileSync(join(aqui, f), 'utf8'), sha = x => createHash('sha256').update(x).digest('hex');
// motor.js é a cópia fiel do que está no ar desde 23/12; pracas.js ganhou a função alvo em 02/01. Se alguém mexer, a montagem para aqui.
const ORIGEM = { 'motor.js': '559380fe96c1fa43aeadbf7df8bd7f20af36b9e0ddf728091cdf3bf105d5de50', 'pracas.js': 'e0c3d86f9d8926dbdb73fb946449882e3c98a27c2694cfe67f0730493a041d76' };
const motor = f => { const x = le('termometro/' + f); if (sha(x) !== ORIGEM[f]) throw new Error(f + ' não é mais a cópia do termômetro'); return '((module,window)=>{' + x + '\nreturn module.exports})({exports:{}})'; };
export function bloco() {
  const fonte = '(()=>{if(globalThis.__tataVozSetor)return;globalThis.__tataVozSetor=true;try{const T=' + motor('motor.js') + ',P=' + motor('pracas.js') + ';\n' + le('regras.mjs').replace(/^export /gm, '') + '\n' + le('cola.js') + '\n}catch(e){console.warn("voz-setor",e)}})();';
  return execFileSync('npx', ['--yes', 'esbuild@0.25.12', '--minify', '--charset=ascii', '--target=es2022'], { input: fonte, encoding: 'utf8' }).trim();
}
export const camada = (principal, B) => `import base from "./${principal}";
// Voz por setor (02/01/2027, Cesar): a voz oficial. So acrescenta um bloco ao /operacao-real.js servido; nada mais muda.
// Desligar: variavel VOZ_SETOR=0 (volta a voz de 19/12), ou publicar de novo a versao anterior a 100%.
const BLOCO = ${JSON.stringify(B)};
export default { ...base, async fetch(req, env, ctx) {
  const r = await base.fetch(req, env, ctx);
  if (env.VOZ_SETOR === "0" || req.method !== "GET" || r.status !== 200 || req.headers.has("range") || new URL(req.url).pathname !== "/operacao-real.js" || !/(java|ecma)script/i.test(r.headers.get("content-type") || "")) return r;
  try {
    const original = await r.clone().text(), h = new Headers(r.headers);
    for (const k of ["content-length", "etag", "content-encoding", "content-md5", "last-modified", "digest", "content-digest", "accept-ranges"]) h.delete(k);
    h.set("cache-control", "private, no-store"); h.set("x-tata-voz-setor", "1");
    void r.body?.cancel().catch(() => {});
    return new Response(original + "\\n;" + BLOCO + "\\n", { status: 200, headers: h });
  } catch { return r; }
} };
`;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const B = bloco(), p = process.argv[2]; writeFileSync(join(aqui, 'bloco.min.js'), B + '\n'); console.log('bloco ', B.length, 'bytes', sha(B));
  if (p) { if (!/^[\w-]+\.js$/.test(p)) throw new Error('Diga o módulo principal que está no ar, por exemplo relatorios-1912.js'); const M = camada(p, B); writeFileSync(join(aqui, 'voz-setor-0201.js'), M); console.log('camada', Buffer.byteLength(M), 'bytes', sha(M)); }
}
