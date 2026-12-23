/* Provas da camada do servidor, sem navegador: node labs/copiloto-itaim-nuvem/termometro-2312/testes.mjs
   Só mexe no /operacao-real.js entregue com sucesso. Em qualquer outro caso devolve a MESMA resposta que recebeu. */
import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { createRequire } from "node:module";
const { camada } = createRequire(import.meta.url)("./montar.js"), pasta = fs.mkdtempSync(path.join(os.tmpdir(), "termometro-")), BLOCO = "/*bloco \"com aspas\" e \\ barra*/";
fs.writeFileSync(path.join(pasta, "base.mjs"), "let r;export const responder=x=>{r=x};export default{scheduled:1,async fetch(){return r}}");
fs.writeFileSync(path.join(pasta, "camada.mjs"), camada("base.js", BLOCO).replace("./base.js", "./base.mjs"));
const { responder } = await import(path.join(pasta, "base.mjs")), { default: w } = await import(path.join(pasta, "camada.mjs"));
const js = (corpo = "let a=1", o = {}) => new Response(corpo, { status: 200, headers: { "content-type": "application/javascript", "content-length": "7", etag: "x", "content-security-policy": "default-src 'self'", ...o.headers }, ...o.resto });
const pede = (r, { url = "https://loja/operacao-real.js", env = {}, ...o } = {}) => { responder(r); return w.fetch(new Request(url, o), env, {}); };
let n = 0; const prova = async (nome, f) => { await f(); n++; };

await prova("acrescenta o bloco no fim e não deixa o navegador guardar", async () => { const r = await pede(js()); assert.equal(await r.text(), "let a=1\n;" + BLOCO + "\n"); assert.equal(r.headers.get("x-tata-termometro"), "1"); assert.equal(r.headers.get("cache-control"), "private, no-store"); assert.equal(r.headers.get("etag"), null); assert.equal(r.headers.get("content-length"), null); });
await prova("mantém as outras proteções da resposta", async () => assert.equal((await pede(js())).headers.get("content-security-policy"), "default-src 'self'"));
await prova("mantém os outros serviços do Worker", async () => assert.equal(w.scheduled, 1));
await prova("versão na URL também recebe", async () => assert.match(await (await pede(js(), { url: "https://loja/operacao-real.js?v=2" })).text(), /bloco/));
for (const [nome, r, o] of [["outro arquivo", js(), { url: "https://loja/central.js" }], ["outro método", js(), { method: "POST" }], ["só cabeçalho", js(), { method: "HEAD" }], ["pedaço do arquivo", js(), { headers: { range: "bytes=0-3" } }], ["não é script", js("<p>", { headers: { "content-type": "text/html" } })],
  ["sem sessão", new Response("", { status: 302, headers: { location: "/entrar" } })], ["erro", new Response("x", { status: 503, headers: { "content-type": "application/javascript" } })], ["não mudou", new Response(null, { status: 304 })], ["desligado pela chave", js(), { env: { TERMOMETRO_PAUSA: "0" } }]])
  await prova("intacto: " + nome, async () => assert.equal(await pede(r, o), r, nome));
await prova("corpo que falha no meio: devolve o que recebeu", async () => { const r = js(new ReadableStream({ start(c) { c.error(new Error("queda")); } })); assert.equal(await pede(r), r); });
fs.rmSync(pasta, { recursive: true }); console.log(n + " provas da camada passaram");
