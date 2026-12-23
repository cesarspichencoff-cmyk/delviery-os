/* Monta a camada do termômetro para o Worker do Itaim: junta motor, praças, falas, cola e os precedentes num bloco só.
     node tools/termometro-pausa/pracas.js                              (gera os precedentes)
     node labs/copiloto-itaim-nuvem/termometro-2312/montar.js <principal> (módulo principal que está no ar)
   A saída leva dado da loja, então fica fora do Git: data/generated/termometro-pausa/camada/termometro-2312.js */
const fs = require("fs"), path = require("path"), crypto = require("crypto"), { execFileSync } = require("child_process"), RAIZ = path.join(__dirname, "../../.."), SAIDA = path.join(RAIZ, "data/generated/termometro-pausa");
const le = f => fs.readFileSync(path.join(RAIZ, f), "utf8"), sha = x => crypto.createHash("sha256").update(x).digest("hex");
const modulo = f => "((module,window)=>{" + le("src/termometro-pausa/" + f) + "\nreturn module.exports})({exports:{}})";
// compacto e só com ASCII: o que foi provado é o mesmo texto que sobe, conferido por sha256
const compacto = x => execFileSync("npx", ["--yes", "esbuild@0.25.12", "--minify", "--charset=ascii", "--target=es2022"], { input: x, encoding: "utf8" }).trim();

/* o que vai para o navegador, colado no fim do /operacao-real.js */
function bloco() {
  const H = JSON.parse(fs.readFileSync(path.join(SAIDA, "pracas.json"), "utf8")), { LIMITES } = require(path.join(RAIZ, "src/termometro-pausa/pracas.js"));
  for (const k in LIMITES) if (H.pracas[k]?.limite !== LIMITES[k]) throw new Error("Precedentes de outro limite (" + k + "). Rode tools/termometro-pausa/pracas.js de novo.");
  return compacto("(()=>{if(globalThis.__tataTermometro)return;globalThis.__tataTermometro=true;try{const T=" + modulo("motor.js") + ",P=" + modulo("pracas.js") + ",F=" + modulo("fala.js") + ",HISTORICO=" + JSON.stringify(H) + ";\n"
    + le("labs/copiloto-itaim-nuvem/termometro-2312/cola.js") + "\n}catch(e){console.warn(\"termometro\",e)}})();");
}
/* a camada do servidor: igual à da voz (19/12). Se algo der errado, devolve o arquivo como veio. */
const camada = (principal, B) => `import base from "./${principal}";
// Termômetro de pausa (23/12/2026). Só acrescenta um bloco ao /operacao-real.js servido; nada mais muda.
// Desligar: variável TERMOMETRO_PAUSA=0, ou publicar de novo a versão anterior a 100%.
const BLOCO = ${JSON.stringify(B)};
export default { ...base, async fetch(req, env, ctx) {
  const r = await base.fetch(req, env, ctx);
  if (env.TERMOMETRO_PAUSA === "0" || req.method !== "GET" || r.status !== 200 || req.headers.has("range") || new URL(req.url).pathname !== "/operacao-real.js" || !/(java|ecma)script/i.test(r.headers.get("content-type") || "")) return r;
  try {
    const original = await r.clone().text(), h = new Headers(r.headers);
    for (const k of ["content-length", "etag", "content-encoding", "content-md5", "last-modified", "digest", "content-digest", "accept-ranges"]) h.delete(k);
    h.set("cache-control", "private, no-store"); h.set("x-tata-termometro", "1");
    void r.body?.cancel().catch(() => {});
    return new Response(original + "\\n;" + BLOCO + "\\n", { status: 200, headers: h });
  } catch { return r; }
} };
`;
module.exports = { bloco, camada };

if (require.main === module) {
  const principal = process.argv[2]; if (!/^[\w-]+\.js$/.test(principal || "")) { console.error("Diga o módulo principal que está no ar, por exemplo: relatorios-1912.js"); process.exit(2); }
  const B = bloco(), M = camada(principal, B), pasta = path.join(SAIDA, "camada"); fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, "bloco.min.js"), B); fs.writeFileSync(path.join(pasta, "termometro-2312.js"), M);
  console.log("bloco  ", B.length, "bytes", sha(B)); console.log("módulo ", Buffer.byteLength(M), "bytes", sha(M));
}
