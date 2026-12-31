/**
 * A versão do aplicativo que a loja oferece aos celulares.
 * Contra o servidor REAL compilado; o "APK" é um arquivo de bytes sorteados.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APK_NAME, APP_RELEASE_SCHEMA, MAX_APK_BYTES, parseAppRelease, readAppRelease } from "./app-release";

const RAIZ = process.cwd();
let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try { await fn(); passed += 1; } catch (e) { failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
}

const apk = randomBytes(200_000);
const ficha = (over: Record<string, unknown> = {}) => ({
  schema: APP_RELEASE_SCHEMA, package: "br.com.tata.entregas.pilot", version_code: 2026123101, version_name: "1.0.0-teste",
  sha256: createHash("sha256").update(apk).digest("hex"), size: apk.length, apk: "tata-entregas-teste.apk", min_sdk: 26, ...over,
});

const dir = mkdtempSync(join(tmpdir(), "app-release-"));
const app = join(dir, "app");
mkdirSync(app);
const guardar = (manifest: unknown, body: Buffer | null = apk) => {
  rmSync(app, { recursive: true, force: true });
  mkdirSync(app);
  writeFileSync(join(app, "versao.json"), typeof manifest === "string" ? manifest : JSON.stringify(manifest));
  if (body) writeFileSync(join(app, "tata-entregas-teste.apk"), body);
};

async function portaLivre(): Promise<number> {
  const s = createServer();
  await new Promise<void>(ok => s.listen(0, "127.0.0.1", ok));
  const { port } = s.address() as AddressInfo;
  await new Promise(ok => s.close(ok));
  return port;
}

/** `http.request` cru: o caminho vai como escrito, sem o cliente arrumar `..`. */
function pedir(port: number, path: string, method = "GET", headers: Record<string, string> = {}): Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }> {
  return new Promise((ok, erro) => {
    const r = request({ host: "127.0.0.1", port, path, method, headers }, res => {
      const parts: Buffer[] = [];
      res.on("data", (p: Buffer) => parts.push(p)).on("end", () => ok({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts) }));
    });
    r.on("error", erro).end();
  });
}

async function main() {
  await test("sai a ficha e o APK que ela nomeia", () => {
    guardar(ficha());
    assert.deepEqual(JSON.parse(readAppRelease(dir, "versao.json")!.body.toString("utf8")), ficha());
    assert.ok(readAppRelease(dir, "tata-entregas-teste.apk")!.body.equals(apk));
  });
  await test("sem ficha, sem APK, APK cortado ou trocado: não há versão", () => {
    assert.equal(readAppRelease(join(dir, "vazio"), "versao.json"), null);
    for (const body of [null, apk.subarray(0, 1000), randomBytes(apk.length)]) {
      guardar(ficha(), body);
      for (const name of ["", "versao.json", "tata-entregas-teste.apk"]) assert.equal(readAppRelease(dir, name), null);
    }
  });
  await test("nenhum outro nome sai, nem de fora da pasta", () => {
    guardar(ficha());
    writeFileSync(join(app, "outro.apk"), apk);
    writeFileSync(join(dir, "segredo.json"), "{}");
    for (const name of ["outro.apk", "../segredo.json", "..\\segredo.json", "versao.json/", "VERSAO.JSON", "tata-entregas-teste.apk.part"])
      assert.equal(readAppRelease(dir, name), null, name);
  });
  await test("ficha errada não vale", () => {
    for (const over of [{ schema: "entregas-app@2" }, { package: "" }, { version_code: 0 }, { version_code: "2026123101" }, { sha256: "00" },
      { sha256: ficha().sha256.toUpperCase() }, { size: 0 }, { size: MAX_APK_BYTES + 1 }, { apk: "../segredo.apk" }, { apk: "pasta/x.apk" },
      { apk: "x.zip" }, { apk: ".apk" }, { min_sdk: null }]) assert.equal(parseAppRelease(JSON.stringify(ficha(over))), null, JSON.stringify(over));
    for (const text of ["", "null", "[]", "{", '"texto"']) assert.equal(parseAppRelease(text), null, text);
  });
  await test("loja e celular seguem as mesmas regras", () => {
    const kt = readFileSync(join(RAIZ, "android/app/src/main/java/br/com/tata/entregas/update/AppRelease.kt"), "utf8");
    assert.ok(kt.includes(`const val SCHEMA = "${APP_RELEASE_SCHEMA}"`));
    assert.ok(kt.includes(`const val MAX_APK_BYTES = ${MAX_APK_BYTES / 1024 / 1024}L * 1024L * 1024L`));
    assert.ok(kt.includes(`Regex("${APK_NAME.source.replace(/\\/g, "\\\\")}")`), "nome do APK");
    for (const campo of Object.keys(ficha())) assert.ok(kt.includes(`"${campo}"`), campo);
    const fonte = readFileSync(join(RAIZ, "android/app/src/main/java/br/com/tata/entregas/update/ReleaseSource.kt"), "utf8");
    assert.ok(fonte.includes('"$baseUrl/rider-mobile/app/$name"') && fonte.includes('open("versao.json")'));
  });

  const port = await portaLivre();
  const dados = join(dir, "servidor");
  const unidade = join(dir, "unidade.json");
  writeFileSync(unidade, JSON.stringify({ unit_id: "ITAIM" }));
  const agora = new Date().toISOString();
  mkdirSync(dados);
  writeFileSync(join(dados, "celulares.json"), JSON.stringify(["r54", "r55"].map(r => ({ rider_id: "rid-1", device_id: `aparelho-${r}`, state: "accepted",
    first_seen: agora, last_seen: agora, proof: null, app_version: `1.0.0-20261231-${r}-pilot` }))));
  /** O que a tela da gerência recebe: de qual celular falta trocar o aplicativo à mão. */
  const faltaInstalar = async () => {
    const r = await pedir(port, "/api/snapshot", "GET", { Authorization: "Bearer CHANGE_ME_ADMIN_TOKEN" });
    const { phones } = JSON.parse(r.body.toString("utf8")) as { phones: { device_id: string; needs_install: boolean }[] };
    return Object.fromEntries(phones.map(p => [p.device_id, p.needs_install]));
  };
  const env: NodeJS.ProcessEnv = { ...process.env, ENTREGAS_PILOT_CONFIG: join(RAIZ, "config", "entregas-pilot.example.json"), ENTREGAS_UI_PORT: String(port),
    ENTREGAS_DATA_DIR: dados, ENTREGAS_TERM_CONFIG: join(dir, "sem-termo.json"), ENTREGAS_UNIT_CONFIG: unidade,
    ENTREGAS_GPS_FLAGS_CONFIG: join(dir, "sem-flags.json"), ENTREGAS_HTTPS: "" };
  for (const k of ["ENTREGAS_LABORATORIO", "ENTREGAS_ENV", "ENTREGAS_BIND", "ENTREGAS_USERS", "ENTREGAS_ALLOWED_ORIGINS"]) delete env[k];
  let saida = "";
  const servidor: ChildProcess = spawn(process.execPath, [join(RAIZ, "dist", "tools", "entregas_pilot_server.js")], { cwd: RAIZ, env, stdio: ["ignore", "pipe", "pipe"] });
  for (const s of [servidor.stdout, servidor.stderr]) s?.on("data", d => (saida += String(d)));
  try {
    for (let i = 0; i < 100 && !(await pedir(port, "/api/health").then(r => r.status === 200, () => false)); i++) await new Promise(r => setTimeout(r, 150));

    await test("servidor: antes de haver versão, 404 — e a página do motoboy continua no ar", async () => {
      assert.equal((await pedir(port, "/rider-mobile/app/versao.json")).status, 404, saida.slice(-300));
      assert.equal((await pedir(port, "/rider-mobile/")).status, 200);
      assert.deepEqual(await faltaInstalar(), { "aparelho-r54": false, "aparelho-r55": false });
    });
    await test("servidor: posta a versão na pasta, ela sai sem reiniciar e byte a byte igual", async () => {
      mkdirSync(join(dados, "app"));
      writeFileSync(join(dados, "app", "tata-entregas-teste.apk"), apk);
      writeFileSync(join(dados, "app", "versao.json"), JSON.stringify(ficha()));
      const v = await pedir(port, "/rider-mobile/app/versao.json");
      assert.equal(v.status, 200);
      assert.equal(v.headers["cache-control"], "no-store");
      assert.deepEqual(JSON.parse(v.body.toString("utf8")), ficha());
      const a = await pedir(port, "/rider-mobile/app/tata-entregas-teste.apk");
      assert.equal(a.headers["content-type"], "application/vnd.android.package-archive");
      assert.equal(a.headers["content-length"], String(apk.length));
      assert.ok(a.body.equals(apk));
      const h = await pedir(port, "/rider-mobile/app/tata-entregas-teste.apk", "HEAD");
      assert.deepEqual([h.status, h.body.length, h.headers["content-length"]], [200, 0, String(apk.length)]);
    });
    await test("servidor: com versão a oferecer, a gerência vê só o celular que não se atualiza sozinho", async () => {
      assert.deepEqual(await faltaInstalar(), { "aparelho-r54": true, "aparelho-r55": false });
    });
    await test("servidor: o endereço puro é a página que leva à versão de agora", async () => {
      for (const path of ["/rider-mobile/app/", "/rider-mobile/app"]) {
        const r = await pedir(port, path);
        assert.equal(r.status, 200, path);
        assert.equal(r.headers["content-type"], "text/html; charset=utf-8");
        assert.match(String(r.headers["content-security-policy"]), /default-src 'none'.*frame-ancestors 'none'/);
        const links = [...r.body.toString("utf8").matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1]);
        assert.deepEqual(links, ["/shared/tokens.css", "/rider-mobile/rider.css", "/rider-mobile/app/tata-entregas-teste.apk"]);
        for (const link of links) assert.equal((await pedir(port, link)).status, 200, link);
        assert.ok(!r.body.includes("<script"));
      }
    });
    await test("servidor: nada além disso sai daquele endereço", async () => {
      writeFileSync(join(dados, "app", "outro.txt"), "segredo");
      for (const path of ["/rider-mobile/app/outro.txt", "/rider-mobile/app/..%2fconsole-operacional.json", "/rider-mobile/app/%2e%2e/store.json"]) {
        const r = await pedir(port, path);
        assert.equal(r.status, 404, path);
        assert.ok(!r.body.includes("segredo"), path);
      }
      assert.equal((await pedir(port, "/rider-mobile/app/versao.json", "POST")).status, 404);
    });

    /** A ferramenta que o computador da loja roda, contra este servidor no lugar do portão. */
    const loja = join(dir, "loja.json"), entrega = join(dir, "entrega");
    writeFileSync(loja, JSON.stringify({ app: RAIZ, dados, portao: `http://127.0.0.1:${port}` }));
    const naLoja = (...args: string[]) => new Promise<{ code: number | null; out: string }>(ok => {
      let out = "";
      const p = spawn(process.execPath, [join(RAIZ, "tools", "entregas_app_na_loja.cjs"), ...args], { env: { ...process.env, ENTREGAS_LOJA: loja } });
      for (const s of [p.stdout, p.stderr]) s.on("data", d => (out += String(d)));
      p.on("close", code => ok({ code, out }));
    });
    const preparar = (over: Record<string, unknown>, corpo = apk) => {
      const f = Buffer.from(JSON.stringify(ficha({ sha256: createHash("sha256").update(corpo).digest("hex"), size: corpo.length, ...over })));
      rmSync(entrega, { recursive: true, force: true });
      mkdirSync(entrega);
      writeFileSync(join(entrega, "versao.json"), f);
      writeFileSync(join(entrega, String(over.apk)), corpo);
      return createHash("sha256").update(f).digest("hex");
    };
    const oferecida = async () => (JSON.parse((await pedir(port, "/rider-mobile/app/versao.json")).body.toString("utf8")) as { apk: string }).apk;

    await test("na loja: conferir não muda nada; publicar troca a oferta; voltar traz a de antes", async () => {
      const novo = randomBytes(120_000), assinatura = preparar({ version_code: 2026123102, apk: "tata-entregas-nova.apk" }, novo);
      const antes = await naLoja("conferir", entrega, assinatura);
      assert.match(antes.out, /PODE_PUBLICAR/);
      assert.equal(await oferecida(), "tata-entregas-teste.apk");
      const feito = await naLoja("publicar=SIM", entrega, assinatura);
      assert.deepEqual([feito.code, /"PUBLICADO"/.test(feito.out)], [0, true], feito.out);
      assert.equal(await oferecida(), "tata-entregas-nova.apk");
      assert.ok((await pedir(port, "/rider-mobile/app/tata-entregas-nova.apk")).body.equals(novo));
      assert.match((await naLoja("voltar=SIM")).out, /"VOLTOU"/);
      assert.equal(await oferecida(), "tata-entregas-teste.apk");
    });
    await test("na loja: o que não é o autorizado, o que é mais velho e o que não é o aplicativo ficam de fora", async () => {
      const boa = { version_code: 2026123103, apk: "tata-entregas-outra.apk" };
      const recusa = async (motivo: RegExp, assinatura: string, preparo: () => void = () => {}) => {
        preparo();
        const r = await naLoja("publicar=SIM", entrega, assinatura);
        assert.equal(r.code, 1, r.out);
        assert.match(r.out, motivo);
        assert.equal(await oferecida(), "tata-entregas-teste.apk");
      };
      preparar(boa);
      await recusa(/não é o que foi autorizado/, "0".repeat(64));
      await recusa(/igual ou mais nova/, preparar({ ...boa, version_code: ficha().version_code }));
      await recusa(/não é de uma versão do aplicativo/, preparar({ ...boa, package: "br.com.outro" }));
      await recusa(/não é o que o versao\.json descreve/, preparar(boa), () => writeFileSync(join(entrega, boa.apk), randomBytes(apk.length)));
      await recusa(/Uso:/, "curto");
      writeFileSync(loja, JSON.stringify({ app: dir, dados, portao: `http://127.0.0.1:${port}` }));
      await recusa(/ainda não sabe oferecer o aplicativo/, preparar(boa)); // servidor de antes desta versão
      writeFileSync(loja, JSON.stringify({ app: RAIZ, dados, portao: `http://127.0.0.1:${port}` }));
    });
    await test("na loja: sem versão de antes, voltar deixa de oferecer", async () => {
      rmSync(join(dados, "app"), { recursive: true });
      const assinatura = preparar({ version_code: 1, apk: "tata-entregas-primeira.apk" });
      assert.equal((await naLoja("publicar=SIM", entrega, assinatura)).code, 0);
      assert.equal(await oferecida(), "tata-entregas-primeira.apk");
      assert.match((await naLoja("voltar=SIM")).out, /"oferece": null/);
      assert.equal((await pedir(port, "/rider-mobile/app/versao.json")).status, 404);
    });
  } finally {
    servidor.kill("SIGKILL");
  }

  rmSync(dir, { recursive: true, force: true });
  if (failures.length) { console.error(failures.map(f => `FALHOU ${f}`).join("\n")); process.exit(1); }
  console.log(`VERSAO_DO_APP_GREEN: ${passed} testes; servidor real, APK sorteado`);
}

void main();
