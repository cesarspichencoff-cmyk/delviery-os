// Monta as duas peças que vão ao ar. A saída do termômetro leva o histórico da loja: fica fora do Git (o repositório é público).
//   node montar.mjs --historico <pracas.json> --saida <pasta fora do Git> [--termometro relatorios-1912.js] [--principal voz-setor-0201.js]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { createHash } from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const aqui = dirname(fileURLToPath(import.meta.url)), le = f => readFileSync(join(aqui, f), 'utf8'), sha = x => createHash('sha256').update(x).digest('hex'), VOZ = '../voz-setor-0201/', { LIMITES } = createRequire(import.meta.url)(VOZ + 'termometro/pracas.js');
const mini = x => execFileSync('npx', ['--yes', 'esbuild@0.25.12', '--minify', '--charset=ascii', '--target=es2022'], { input: x, encoding: 'utf8' }).trim();
const umd = f => '((module,window)=>{' + le(f) + '\nreturn module.exports})({exports:{}})', puro = f => le(f).replace(/^import .*$/gm, '').replace(/^export /gm, '');
// as regras da voz entram num cercado próprio: os nomes dela (REGRAS, volta…) não se misturam com os daqui
const regras = '{lembrar,parecePausada,PRACAS}=(()=>{' + puro(VOZ + 'regras.mjs') + '\nreturn{lembrar,parecePausada,PRACAS}})()', TP = 'const T=' + umd(VOZ + 'termometro/motor.js') + ',P=' + umd(VOZ + 'termometro/pracas.js');
export const blocoPausa = () => mini('(()=>{if(globalThis.__tataPausaPraca)return;globalThis.__tataPausaPraca=true;try{' + TP + ',' + regras + ',{novo,passo,parou,resumo,contar}=(()=>{' + puro('episodios.mjs') + '\nreturn{novo,passo,parou,resumo,contar}})(),{quadro,resposta}=(()=>{' + puro('quadro.mjs') + '\nreturn{quadro,resposta}})();\n' + le('cola.js') + '\n}catch(e){console.warn("pausa-praca",e)}})();');
export function blocoTermometro(H) {
  for (const k in LIMITES) if (H.pracas[k]?.limite !== LIMITES[k]) throw new Error('Histórico de outro limite: ' + k);
  return mini('(()=>{if(globalThis.__tataTermometro)return;globalThis.__tataTermometro=true;try{' + TP + ',F=' + umd('termometro/fala.js') + ',HISTORICO=' + JSON.stringify(H) + ';\n' + le('termometro/cola.js') + '\n}catch(e){console.warn("termometro",e)}})();');
}
const juntar = (chave, marca) => `if (env.${chave} === "0" || req.method !== "GET" || r.status !== 200 || req.headers.has("range") || new URL(req.url).pathname !== "/operacao-real.js" || !/(java|ecma)script/i.test(r.headers.get("content-type") || "")) return r;
  try {
    const original = await r.clone().text(), h = new Headers(r.headers);
    for (const k of ["content-length", "etag", "content-encoding", "content-md5", "last-modified", "digest", "content-digest", "accept-ranges"]) h.delete(k);
    h.set("cache-control", "private, no-store"); h.set("${marca}", "1");
    void r.body?.cancel().catch(() => {});
    return new Response(original + "\\n;" + BLOCO + "\\n", { status: 200, headers: h });
  } catch { return r; }`;
export const camadaTermometro = (principal, B) => `import base from "./${principal}";
// Termometro de pausa (23/12/2026). 02/01/2027: diz qual praca pausar antes de sugerir a loja toda.
// Desligar: variavel TERMOMETRO_PAUSA=0, ou publicar de novo a versao anterior a 100%.
const BLOCO = ${JSON.stringify(B)};
export default { ...base, async fetch(req, env, ctx) {
  const r = await base.fetch(req, env, ctx);
  ${juntar('TERMOMETRO_PAUSA', 'x-tata-termometro')}
} };
`;
export const camadaPausa = (principal, B) => `import base from "./${principal}";
// Pausa por praca (02/01/2027, Cesar): painel na tela Pracas, resposta da Tata, balao do copiloto e registro de cada pausa. Nunca pausa nada sozinho.
// Desligar: variavel PAUSA_PRACA=0, ou publicar de novo a versao anterior a 100%.
const BLOCO = ${JSON.stringify(B)};
const POR_CIMA = ${JSON.stringify(Object.fromEntries(['inteligencia-medias.js', 'tata-conversa.js'].map(f => ['/surfaces/' + f, mini(le('copiloto/' + f).replace('__LIMITES__', JSON.stringify(LIMITES)))])))};
${le('servidor.js')}
export default { ...base, async fetch(req, env, ctx) {
  const u = new URL(req.url), ligada = env.PAUSA_PRACA !== "0";
  if (ligada && u.pathname === ROTA) { try { return await pausas(req, env, ctx, base); } catch { return json({ erro: "interno" }, 500); } }
  const r = await base.fetch(req, env, ctx);
  // duas telas do copiloto ganham uma folha por cima; a original continua la, no mesmo endereco com ?original
  if (ligada && req.method === "GET" && r.status === 200 && Object.hasOwn(POR_CIMA, u.pathname) && !u.searchParams.has("original") && /(java|ecma)script/i.test(r.headers.get("content-type") || "")) { void r.body?.cancel().catch(() => {}); return new Response(POR_CIMA[u.pathname], { status: 200, headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "private, no-store", "x-content-type-options": "nosniff" } }); }
  ${juntar('PAUSA_PRACA', 'x-tata-pausa-praca')}
} };
`;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n, p) => { const i = process.argv.indexOf(n); return i < 0 ? p : process.argv[i + 1]; }, saida = arg('--saida'), H = JSON.parse(readFileSync(arg('--historico'), 'utf8')); if (!saida) throw new Error('Diga --saida, uma pasta fora do Git'); mkdirSync(saida, { recursive: true });
  const bt = blocoTermometro(H), bp = blocoPausa();
  for (const [f, x] of [['bloco-termometro.min.js', bt], ['bloco-pausa.min.js', bp], ['termometro-2312.js', camadaTermometro(arg('--termometro', 'relatorios-1912.js'), bt)], ['pausa-praca-0201.js', camadaPausa(arg('--principal', 'voz-setor-0201.js'), bp)]]) { writeFileSync(join(saida, f), x); console.log(f.padEnd(26), Buffer.byteLength(x), 'bytes', sha(x)); }
}
