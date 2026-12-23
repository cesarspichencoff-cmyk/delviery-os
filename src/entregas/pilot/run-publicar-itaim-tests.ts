/**
 * A troca de versão no caixa: o que ela recusa, o que ela guarda e como ela volta.
 * A loja daqui é inventada: pasta temporária, piloto de mentira, lançador que confere os arquivos como o de verdade.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, get, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const TOOL = resolve("tools/entregas_publicar_itaim.cjs");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { lojaFechada, carregados } = require(TOOL) as { lojaFechada(window: [string, string], now: Date): boolean; carregados(programs: string[]): string[] };
const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
const root = mkdtempSync(join(tmpdir(), "publicar-itaim-")), CODE = "codigo-de-mentira-da-ponte-0001";
const SERVER = "dist/tools/entregas_pilot_server.js", RIDER = "src/entregas/ui/rider-mobile/rider.js", LOCKED = "src/platform/travado.ts", SHEET = "src/entregas/ui/relatorio/relatorio.js";

let passed = 0;
const failures: string[] = [], stores: Store[] = [];
async function test(name: string, run: () => Promise<void> | void) {
  try { await run(); passed++; console.log("  ok   " + name); } catch (e) { failures.push(name); console.log("  XX   " + name + "\n" + (e as Error).stack); }
}
const freePort = () => new Promise<number>(done => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address() as AddressInfo; s.close(() => done(port)); }); });
const read = (url: string) => new Promise<{ status: number; body: Buffer }>(done => {
  get(url, r => { const parts: Buffer[] = []; r.on("data", b => parts.push(b)).on("end", () => done({ status: r.statusCode ?? 0, body: Buffer.concat(parts) })); }).on("error", () => done({ status: 0, body: Buffer.alloc(0) }));
});

/** `boot`: "sobe" responde; "cai" encerra ao iniciar; "sem_gps" sobe sem o GPS ligado; "cai_depois", "adoece" e "renasce" passam em todas as provas e em seguida caem, perdem o GPS ou caem e são religados. */
const pilot = (version: string, boot: "sobe" | "cai" | "sem_gps" | "cai_depois" | "adoece" | "renasce" = "sobe") => `// ${version}
const http = require("http"), fs = require("fs"), path = require("path"), app = path.resolve(__dirname, "../..");
let gps = "${boot}" !== "sem_gps";
if ("${boot}" === "cai") process.exit(1);
const s = http.createServer((q, r) => {
  const url = q.url.split("?")[0];
  if (url === "/api/health") return r.end(JSON.stringify({ source_mode: "real", storage_backend: "postgres", gps_production: gps, term_publishable: true,
    dispatch_location_read_configured: true, lan: false, native_inbound_receipts: { available: true }, version: "${version}", pid: process.pid }));
  if (url === "/api/snapshot") {
    r.statusCode = q.headers.authorization === "Bearer ${CODE}" ? 200 : 401;
    if (r.statusCode === 200 && "${boot}" === "cai_depois") setTimeout(() => process.exit(1), 300);
    if (r.statusCode === 200 && "${boot}" === "adoece") setTimeout(() => { gps = false; }, 300);
    if (r.statusCode === 200 && "${boot}" === "renasce" && !process.argv[3]) setTimeout(() => {
      s.close(); s.closeAllConnections();
      require("child_process").spawn(process.execPath, [__filename, process.argv[2], "de novo"], { detached: true, stdio: "ignore" }).unref(); process.exit(1);
    }, 50);
    return r.end("{}");
  }
  const file = path.join(app, "src/entregas/ui", url);
  if (fs.existsSync(file)) return r.end(fs.readFileSync(file));
  r.statusCode = 404; r.end();
}).listen(Number(process.argv[2]), "127.0.0.1");
`;

interface Store { dir: string; port: number; gate: Server; put(file: string, text: string): void; text(file: string): string; tree(): Record<string, string>; health(): Promise<{ version: string; pid: number } | null>; run(...args: string[]): Promise<{ code: number; out: string; result: Record<string, any> }> }
async function store(over: Record<string, unknown> = {}, first = pilot("antiga")): Promise<Store> {
  const dir = mkdtempSync(join(root, "loja-")), port = await freePort();
  const put = (file: string, text: string) => { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), text); };
  // O portão só deixa passar a página do motoboy.
  const gate = createServer((q, r) => { if (!q.url!.startsWith("/rider-mobile/")) { r.statusCode = 404; return r.end(); }
    void read(`http://127.0.0.1:${port}${q.url}`).then(x => { r.statusCode = x.status || 502; r.end(x.body); }); });
  await new Promise<void>(done => gate.listen(0, "127.0.0.1", done));
  const old: Record<string, string> = { [SERVER]: first, [RIDER]: "// tela antiga\n", [LOCKED]: "// travado\n" };
  for (const [file, text] of Object.entries(old)) put("app/" + file, text);
  put("app/RELEASE.json", JSON.stringify({ at: "2026-12-04", files: Object.entries(old).map(([name, text]) => ({ name, sha256: sha(text) })), registro_antigo: { ok: true } }));
  put("dados/routing-road-network.json", "mapa antigo");
  put("dados/viagens.jsonl", "histórico\n");
  put("mesa/Autorizar.cmd", "botao antigo\r\n");
  put("contas.json", JSON.stringify({ users: [{ actor_id: "ponte-nuvem", role: "operador_expedicao", token: CODE }] }));
  put("viagens.txt", "0");
  put("religar.txt", "sobe");
  put("viagens.cjs", `console.log(require("fs").readFileSync(${JSON.stringify(join(dir, "viagens.txt"))}, "utf8"));`);
  put("religar.cjs", `const fs = require("fs"), path = require("path"), app = ${JSON.stringify(join(dir, "app"))}, url = "http://127.0.0.1:${port}/api/health";
const up = () => fetch(url).then(r => r.ok, () => false);
(async () => {
  const mode = fs.readFileSync(${JSON.stringify(join(dir, "religar.txt"))}, "utf8");
  if (mode === "nunca") { console.log("BANCO_FORA"); process.exit(1); }
  if (mode === "trava") return setTimeout(() => {}, 1500);
  if (mode === "intruso") { require("child_process").spawn(process.execPath, ["-e", "require('http').createServer((q, r) => r.end(JSON.stringify({ pid: process.pid }))).listen(${port}, '127.0.0.1')"], { detached: true, stdio: "ignore" }).unref(); while (!await up()); return; }
  if (await up()) return;
  const files = JSON.parse(fs.readFileSync(path.join(app, "RELEASE.json"), "utf8")).files;
  if (files.length !== 3 || files.some(f => require("crypto").createHash("sha256").update(fs.readFileSync(path.join(app, f.name))).digest("hex") !== f.sha256)) { console.log("ARQUIVOS_ALTERADOS"); process.exit(1); }
  require("child_process").spawn(process.execPath, [path.join(app, "${SERVER}"), "${port}"], { detached: true, stdio: "ignore" }).unref();
  for (let i = 0; i < 30; i++) { if (await up()) return; await new Promise(r => setTimeout(r, 50)); }
  console.log("CONSOLE_INDISPONIVEL"); process.exit(1);
})();`);
  put("loja.json", JSON.stringify({ app: join(dir, "app"), dados: join(dir, "dados"), mesa: join(dir, "mesa"), publicacoes: join(dir, "publicacoes"), contas: join(dir, "contas.json"), manifesto: "RELEASE.json",
    religar: join(dir, "religar.cjs"), viagens: join(dir, "viagens.cjs"), piloto: `http://127.0.0.1:${port}`, portao: `http://127.0.0.1:${(gate.address() as AddressInfo).port}`, fechada: ["00:00", "24:00"], observar_ms: 180, ...over }));
  const node = (args: string[]) => new Promise<{ code: number; out: string }>(done => {
    const child = spawn(process.execPath, args, { env: { ...process.env, ENTREGAS_LOJA: join(dir, "loja.json") } }); let out = "";
    child.stdout.on("data", b => { out += b; }); child.stderr.on("data", b => { out += b; }); child.on("close", code => done({ code: code ?? -1, out }));
  });
  assert.equal((await node([join(dir, "religar.cjs")])).code, 0);
  const s: Store = { dir, port, gate, put, text: file => readFileSync(join(dir, file), "utf8"),
    tree: () => Object.fromEntries(["app", "dados", "mesa"].flatMap(d => readdirSync(join(dir, d), { recursive: true, withFileTypes: true }).filter(e => e.isFile())
      .map(e => join((e as unknown as { parentPath: string }).parentPath, e.name)).map(f => [relative(dir, f), sha(readFileSync(f))]))),
    health: async () => { const x = await read(`http://127.0.0.1:${port}/api/health`); return x.status === 200 ? JSON.parse(x.body.toString()) : null; },
    run: async (...args) => { const r = await node([TOOL, ...args]); return { ...r, result: JSON.parse(r.out) }; } };
  stores.push(s);
  return s;
}

type Entry = { onde: string; path: string; antes: string | null; conteudo: string };
/** Um pacote para esta loja: servidor, tela, folha nova, mapa e botão. */
function pack(s: Store, change: { server?: string; files?: Entry[]; provas?: unknown[]; spoil?: (p: any) => void; id?: string } = {}): [string, string] {
  const now = (dir: string, path: string) => existsSync(join(s.dir, dir, path)) ? sha(readFileSync(join(s.dir, dir, path))) : null;
  const files: Entry[] = change.files ?? [
    { onde: "app", path: SERVER, antes: now("app", SERVER), conteudo: change.server ?? pilot("nova") },
    { onde: "app", path: RIDER, antes: now("app", RIDER), conteudo: "// tela nova\n" },
    { onde: "app", path: SHEET, antes: null, conteudo: "// folha\n" },
    { onde: "dados", path: "routing-road-network.json", antes: now("dados", "routing-road-network.json"), conteudo: "mapa novo" },
    { onde: "mesa", path: "Autorizar.cmd", antes: now("mesa", "Autorizar.cmd"), conteudo: "botao novo\r\n" },
  ];
  const p = { v: 1, id: change.id ?? "entregas-teste-1", commit: "0".repeat(40), arquivos: files.map(f => ({ ...f, depois: sha(f.conteudo) })), apoio: [{ path: LOCKED, sha256: sha("// travado\n") }], provas: change.provas ?? [
    { porta: "portao", rota: "/rider-mobile/rider.js", status: 200, sha256: sha("// tela nova\n") }, { porta: "piloto", rota: "/relatorio/relatorio.js", status: 200 },
    { porta: "portao", rota: "/relatorio/relatorio.js", status: 404 }, { porta: "piloto", rota: "/api/snapshot", status: 401 }, { porta: "piloto", rota: "/api/snapshot", status: 200, conta: "ponte-nuvem" }] };
  change.spoil?.(p);
  const bytes = gzipSync(JSON.stringify(p)), file = join(s.dir, `pacote-${sha(bytes).slice(0, 12)}.gz`);
  writeFileSync(file, bytes);
  return [file, sha(bytes)];
}
/** Recusou: nada mudou nos arquivos e o mesmo piloto segue no ar. */
async function refuses(s: Store, args: [string, string], why: RegExp, state = "NADA_MUDOU") {
  const tree = s.tree(), pid = (await s.health())?.pid, look = await s.run("conferir", ...args), r = await s.run("publicar=SIM", ...args);
  assert.equal(r.result.estado, state, r.out);
  assert.deepEqual([look.result.estado, look.result.impede, look.code], [state === "ERRO" ? "ERRO" : "NAO_PODE_AGORA", r.result.impede, r.code], "conferir disse outra coisa: " + look.out);
  assert.match(JSON.stringify(r.result.impede ?? r.result.motivo), why);
  assert.notEqual(r.code, 0);
  assert.deepEqual(s.tree(), tree, "arquivo mudou numa recusa");
  assert.equal((await s.health())?.pid, pid, "reiniciou numa recusa");
}

async function main() {
  const closed = (h: string) => lojaFechada(["23:05", "10:00"], new Date(`2026-12-23T${h}:00`));

  await test("a janela atravessa a meia-noite: da loja fechada até antes de abrir", () => {
    assert.deepEqual(["23:04", "23:05", "23:59", "00:00", "09:59", "10:00", "14:10"].map(closed), [false, true, true, true, true, false, false]);
  });

  await test("o pacote sabe tudo o que a versão nova carrega, e arquivo que falta é erro ao empacotar", () => {
    const dir = mkdtempSync(join(root, "carrega-")), put = (f: string, text: string) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); };
    put("a.js", 'const b = require("./b"), p = require("node:path"); Promise.resolve().then(() => require("./so/quando/precisa"));');
    put("b.js", 'require("./c.cjs"); require("./a");'); put("c.cjs", 'module.exports = require("./d.json");'); put("d.json", "{}"); put("so/quando/precisa.js", ""); put("solto.js", "");
    assert.deepEqual(carregados([join(dir, "a.js")]).map(f => relative(dir, f)).sort(), ["a.js", "b.js", "c.cjs", "d.json", join("so", "quando", "precisa.js")]);
    put("b.js", 'require("./nao-existe");');
    assert.throws(() => carregados([join(dir, "a.js")]), /nao-existe/);
  });

  await test("publica: troca tudo, atualiza o manifesto do lançador, guarda o que saiu e não mostra o código da conta", async () => {
    const s = await store(), before = s.tree(), old = await s.health(), args = pack(s);
    const look = await s.run("conferir", ...args);
    assert.deepEqual([look.result, look.code], [{ estado: "PODE_PUBLICAR", impede: [] }, 0]);
    assert.deepEqual(s.tree(), before, "conferir escreveu");
    assert.ok(!existsSync(join(s.dir, "publicacoes")), "conferir criou pasta");
    const r = await s.run("publicar=SIM", ...args);
    assert.deepEqual([r.result.estado, r.result.arquivos, r.result.provas, r.result.avisos, r.code], ["PUBLICADO", 5, 5, [], 0], r.out);
    const now = await s.health();
    assert.equal(now?.version, "nova");
    assert.notEqual(now?.pid, old?.pid);
    assert.deepEqual([s.text("app/" + RIDER), s.text("app/" + SHEET), s.text("dados/routing-road-network.json"), s.text("mesa/Autorizar.cmd")], ["// tela nova\n", "// folha\n", "mapa novo", "botao novo\r\n"]);
    const m = JSON.parse(s.text("app/RELEASE.json"));
    assert.deepEqual(m.files.map((f: { name: string; sha256: string }) => [f.name, f.sha256]), [SERVER, RIDER, LOCKED].map(f => [f, sha(s.text("app/" + f))]));
    assert.ok(m.registro_antigo.ok && m.publicacao_entregas_teste_1.commit);
    for (const [file, hash] of Object.entries(before)) if (s.tree()[file] !== hash) {
      const kept = file === join("app", "RELEASE.json") ? "RELEASE.json" : file;
      assert.equal(sha(readFileSync(join(s.dir, "publicacoes/entregas-teste-1/antes", kept))), hash, "sem cópia de " + file);
    }
    assert.equal(s.text("dados/viagens.jsonl"), "histórico\n");
    assert.ok(![r.out, look.out, s.text("publicacoes/entregas-teste-1/estado.json"), s.text("app/RELEASE.json")].some(x => x.includes(CODE)), "código da conta apareceu");
    assert.deepEqual(Object.keys(s.tree()).filter(f => f.endsWith(".novo")), []);
    await refuses(s, args, /já está na loja/);
    // E desfaz: tudo como antes, byte a byte, com a versão antiga no ar.
    const back = await s.run("voltar=SIM", "entregas-teste-1");
    assert.deepEqual([back.result.estado, back.code], ["DESFEITA", 0], back.out);
    assert.deepEqual(s.tree(), before);
    assert.ok(!existsSync(dirname(join(s.dir, "app", SHEET))), "sobrou pasta vazia");
    assert.equal((await s.health())?.version, "antiga");
    assert.match((await s.run("voltar=SIM", "entregas-teste-1")).out, /já está como antes/);
    await refuses(s, args, /já foi tentada: DESFEITA/);
  });

  await test("recusa sem tocar em nada: pacote trocado, arquivo que mudou na loja, manifesto que não bate, viagem na rua, loja aberta", async () => {
    const s = await store(), args = pack(s);
    await refuses(s, [args[0], "0".repeat(64)], /não é o que foi conferido/, "ERRO");
    await refuses(s, pack(s, { spoil: p => { p.arquivos[1].conteudo = "outra coisa"; } }), /Conteúdo diferente do conferido/, "ERRO");
    for (const path of ["../contas.json", "src//x.js", "a\\b.js", "C:/x.js"])
      await refuses(s, pack(s, { files: [{ onde: "app", path, antes: null, conteudo: "x" }] }), /Caminho fora da pasta/, "ERRO");
    await refuses(s, pack(s, { files: [{ onde: "servico", path: "x.js", antes: null, conteudo: "x" }] }), /Caminho fora da pasta/, "ERRO");
    const good = pack(s);
    s.put("viagens.txt", "2"); await refuses(s, good, /Há 2 viagem\(ns\) aberta/);
    for (const unknown of ["-1", ""]) { s.put("viagens.txt", unknown); await refuses(s, good, /Não deu para contar/); }
    s.put("viagens.txt", "0");
    s.put("app/" + SHEET, "alguém criou"); await refuses(s, good, /Diferente do esperado: app .*relatorio\.js/); rmSync(join(s.dir, "app", SHEET));
    s.put("dados/routing-road-network.json", "outro mapa"); await refuses(s, good, /Diferente do esperado: dados/); s.put("dados/routing-road-network.json", "mapa antigo");
    s.put("app/" + LOCKED, "// mexido\n"); await refuses(s, good, /Fora do manifesto da loja: src\/platform\/travado/); s.put("app/" + LOCKED, "// travado\n");
    for (const apoio of [{ path: LOCKED, sha256: sha("// outra versão\n") }, { path: "dist/src/que-nao-existe.js", sha256: sha("") }])
      await refuses(s, pack(s, { spoil: p => { p.apoio.push(apoio); } }), /depende de um arquivo que na loja falta ou é outro/);
    assert.equal((await s.run("conferir", ...good)).result.estado, "PODE_PUBLICAR");
    process.kill((await s.health())!.pid);
    while (await s.health()) await new Promise(r => setTimeout(r, 50));
    await refuses(s, good, /Há 0 pilotos no ar/);
    const open = await store({ fechada: ["23:05", "23:05"] });
    await refuses(open, pack(open), /Loja aberta/);
    const blind = await store({}, pilot("antiga", "sem_gps"));
    await refuses(blind, pack(blind), /Saúde do piloto: gps_production/);
  });

  await test("versão que não sobe, sobe sem GPS ou falha na prova volta sozinha, byte a byte, com a antiga no ar", async () => {
    const bad: [string, Parameters<typeof pack>[1], RegExp][] = [["não sobe", { server: pilot("nova", "cai") }, /não subiu/], ["sem GPS", { server: pilot("nova", "sem_gps") }, /gps_production/],
      ["prova", { provas: [{ porta: "portao", rota: "/rider-mobile/rider.js", status: 200, sha256: sha("outra") }] }, /portao .*conteúdo diferente/],
      ["conta", { provas: [{ porta: "piloto", rota: "/api/snapshot", status: 200, conta: "quem-nao-existe" }] }, /conta de conferência ausente/],
      ["contém", { provas: [{ porta: "piloto", rota: "/api/health", status: 200, contem: "versão fantasma" }] }, /conteúdo diferente/]];
    for (const [name, change, why] of bad) {
      const s = await store(), before = s.tree(), r = await s.run("publicar=SIM", ...pack(s, change));
      assert.equal(r.result.estado, "VOLTOU_SOZINHO", name + r.out);
      assert.match(r.result.motivo, why);
      assert.equal(r.code, 1);
      assert.deepEqual(s.tree(), before, name + ": a volta não ficou igual");
      assert.equal((await s.health())?.version, "antiga", name);
      assert.equal(JSON.parse(s.text("publicacoes/entregas-teste-1/estado.json")).estado, "VOLTOU_SOZINHO");
    }
  });

  await test("versão que passa em todas as provas e cai ou adoece em seguida também volta sozinha", async () => {
    for (const [boot, why, observar_ms] of [["cai_depois", /caiu logo depois de subir/, 1800], ["adoece", /gps_production/, 1800], ["renasce", /caiu logo depois de subir/, 3600]] as const) {
      const s = await store({ observar_ms }), before = s.tree(), r = await s.run("publicar=SIM", ...pack(s, { server: pilot("nova", boot) }));
      assert.equal(r.result.estado, "VOLTOU_SOZINHO", boot + r.out);
      assert.match(r.result.motivo, why);
      assert.deepEqual(s.tree(), before, boot + ": a volta não ficou igual");
      assert.equal((await s.health())?.version, "antiga", boot);
    }
  });

  await test("prova que só avisa não derruba a versão", async () => {
    const s = await store(), r = await s.run("publicar=SIM", ...pack(s, { provas: [{ porta: "piloto", rota: "/api/snapshot", status: 200, conta: "ponte-nuvem" }, { porta: "piloto", rota: "/nada", status: 200, so_avisa: true }] }));
    assert.deepEqual([r.result.estado, r.result.avisos], ["PUBLICADO", ["piloto /nada: respondeu 404"]], r.out);
  });

  await test("falha no meio da troca volta sozinha, inclusive arquivo que já tinha entrado", async () => {
    const s = await store();
    s.put("app/src/entregas/ui/relatorio", "aqui não cabe pasta");
    const before = s.tree(), r = await s.run("publicar=SIM", ...pack(s));
    assert.equal(r.result.estado, "VOLTOU_SOZINHO", r.out);
    assert.deepEqual(s.tree(), before);
    assert.equal((await s.health())?.version, "antiga");
  });

  await test("se nem a versão antiga sobe, os arquivos voltam e o recibo diz que ela ficou fora do ar", async () => {
    const s = await store(), before = s.tree(), args = pack(s);
    s.put("religar.txt", "nunca");
    const r = await s.run("publicar=SIM", ...args);
    assert.deepEqual([r.result.estado, r.code], ["VOLTA_FALHOU", 1], r.out);
    assert.match(r.result.motivo + r.result.volta, /BANCO_FORA.*BANCO_FORA/);
    assert.deepEqual(s.tree(), before);
    assert.equal(JSON.parse(s.text("publicacoes/entregas-teste-1/estado.json")).estado, "VOLTA_FALHOU");
  });

  await test("se outro programa segura a porta, os arquivos voltam assim mesmo e o recibo diz que o piloto não subiu", async () => {
    const s = await store({ soltar_ms: 1500 }), before = s.tree(), args = pack(s);
    s.put("religar.txt", "intruso");
    const r = await s.run("publicar=SIM", ...args);
    assert.deepEqual([r.result.estado, r.result.volta, r.code], ["VOLTA_FALHOU", "A porta do piloto não soltou.", 1], r.out);
    assert.deepEqual(s.tree(), before);
  });

  if (process.getuid?.() !== 0) console.log("  --   PULADO: falta de permissão para parar o piloto (só dá para montar como root)");
  else await test("sem permissão para parar o piloto, recusa antes de começar", async () => {
    const s = await store(), args = pack(s), nobody = 65534;
    for (const d of [root, s.dir]) chmodSync(d, 0o755);
    const child = spawn(process.execPath, [TOOL, "conferir", ...args], { env: { ...process.env, ENTREGAS_LOJA: join(s.dir, "loja.json") }, uid: nobody, gid: nobody, cwd: "/" });
    let out = ""; child.stdout.on("data", b => { out += b; }); child.stderr.on("data", b => { out += b; });
    await new Promise(done => child.on("close", done));
    assert.deepEqual(JSON.parse(out).impede, ["Sem permissão para parar o piloto: EPERM"], out);
  });

  await test("interrompida no meio, desfazer deixa tudo como antes", async () => {
    const s = await store(), before = s.tree(), args = pack(s);
    s.put("religar.txt", "trava");
    const child = spawn(process.execPath, [TOOL, "publicar=SIM", ...args], { env: { ...process.env, ENTREGAS_LOJA: join(s.dir, "loja.json") }, stdio: "ignore" });
    for (let i = 0; i < 400 && !s.text("app/RELEASE.json").includes("publicacao_"); i++) await new Promise(r => setTimeout(r, 20));
    child.kill("SIGKILL");
    assert.equal(JSON.parse(s.text("publicacoes/entregas-teste-1/estado.json")).estado, "TROCANDO");
    assert.equal(await s.health(), null);
    s.put("religar.txt", "sobe");
    s.put("app/" + RIDER, "// tela antiga\n"); // a troca parou com um arquivo ainda por trocar
    assert.equal((await s.run("voltar=SIM", "entregas-teste-1")).result.estado, "DESFEITA");
    assert.deepEqual(s.tree(), before);
    assert.equal((await s.health())?.version, "antiga");
  });

  await test("desfazer não apaga mudança que outra pessoa fez depois", async () => {
    const s = await store();
    assert.equal((await s.run("publicar=SIM", ...pack(s))).result.estado, "PUBLICADO");
    s.put("app/" + RIDER, "// conserto de outra pessoa\n");
    const tree = s.tree(), up = await s.health(), r = await s.run("voltar=SIM", "entregas-teste-1");
    assert.match(r.out, /Mudou depois da publicação: .*rider\.js/);
    assert.deepEqual([s.tree(), await s.health()], [tree, up]);
    assert.match((await s.run("voltar=SIM", "../x")).out, /Diga qual/);
  });
}

main().finally(async () => {
  for (const s of stores) { const up = await s.health(); if (up) process.kill(up.pid); s.gate.close(); }
  rmSync(root, { recursive: true, force: true });
  console.log(`\n${passed} provas da troca de versão, ${failures.length} falhas`);
  if (failures.length) process.exit(1);
});
