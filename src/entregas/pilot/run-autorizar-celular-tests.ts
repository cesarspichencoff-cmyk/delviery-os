/**
 * A ferramenta que conecta o celular do motoboy: o que ela mostra, o que ela grava e o que ela recusa.
 * Piloto de mentira; banco de verdade, criado e apagado por esta suíte (DELIVERYOS_PG_URL). Sem banco, só a parte que não grava.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { bancoIsolado, type BancoIsolado } from "../../platform/banco-isolado";
import type { Phone } from "./phone-enrollment";

const TOOL = resolve(__dirname, "../../../tools/entregas_autorizar_celular" + extname(__filename));
const root = mkdtempSync(join(tmpdir(), "autorizar-celular-")), receipts = join(root, "recibos");
const code = (who: string) => `codigo-de-mentira-${who}`, proof = (n: number) => String(n).repeat(64).slice(0, 64);
const [MARCELO, FILHO, SEM_CODIGO] = ["itaim-motoboy-marcelo", "itaim-motoboy-filho", "itaim-motoboy-sem-codigo"];

let passed = 0;
const failures: string[] = [];
async function test(name: string, run: () => Promise<void>) {
  try { await run(); passed++; console.log("  ok   " + name); } catch (e) { failures.push(name); console.log("  XX   " + name + "\n" + (e as Error).stack); }
}

let phones: (Phone & { label: string; needs_install: boolean })[] | undefined = [];
const phone = (rider_id: string, n: number, over: Partial<Phone> = {}) => ({ rider_id, device_id: `device-${n}`, proof: proof(n), app_version: "0.9.0-itaim-r54", state: "waiting" as const,
  first_seen: "2026-12-23T20:00:00Z", last_seen: "2026-12-23T20:01:00Z", label: rider_id === MARCELO ? "Marcelo" : "Filho", needs_install: false, ...over });

async function main() {
  const pilot = createServer((q, r) => {
    const ok = q.url === "/api/snapshot" && q.headers.authorization === "Bearer " + code("gerente");
    r.statusCode = ok ? 200 : 401; r.end(JSON.stringify(ok ? { ok, phones } : {}));
  });
  await new Promise<void>(done => pilot.listen(0, "127.0.0.1", done));
  const config = join(root, "piloto.json"), users = [["atendimento", "operador_expedicao", "Atendimento"], ["gerente", "gerente", "Gerente"], [MARCELO, "motoboy_interno", "Marcelo"], [FILHO, "motoboy_interno", "Filho"]]
    .map(([actor_id, role, label]) => ({ actor_id, role, label, token: code(actor_id) }));
  writeFileSync(config, JSON.stringify({ unit_id: "ITAIM", users }));
  const oldCode = join(root, "codigo-velho.json");
  writeFileSync(oldCode, JSON.stringify({ unit_id: "ITAIM", users: users.map(u => ({ ...u, token: u.token + "-velho" })) }));
  const local = `http://127.0.0.1:${(pilot.address() as AddressInfo).port}`;
  let db: BancoIsolado | null = null;

  const run = (args: string[], over: Record<string, string> = {}, input = "") => new Promise<{ code: number | null; out: string; json: any }>(done => {
    const child = spawn(process.execPath, [...process.execArgv, TOOL, ...args], { env: { ...process.env, ENTREGAS_PILOT_CONFIG: config, ENTREGAS_PILOT_LOCAL: local, DELIVERYOS_DATABASE_URL: db?.url ?? "", ENTREGAS_RECIBOS_DIR: "", ...over } });
    let out = ""; child.stdout.on("data", b => { out += b; }); child.stderr.on("data", b => { out += b; });
    child.on("close", exit => { let json: any = null; try { json = JSON.parse(out); } catch { /* resposta em texto */ } done({ code: exit, out, json }); });
    child.stdin.end(input);
  });
  const refuses = async (args: string[], why: RegExp, over: Record<string, string> = {}) => { const r = await run(args, over); assert.equal(r.code, 1, r.out); assert.match(r.out, why); };
  const quiet = (out: string) => { for (const secret of [...users.map(u => u.token), ...[1, 2, 3, 4].map(proof)]) assert.ok(!out.includes(secret), "apareceu um código na tela"); };

  await test("a lista mostra quem espera sem abrir o banco e sem mostrar código de acesso", async () => {
    phones = [phone(MARCELO, 1)];
    const r = await run(["--lista"], { DELIVERYOS_DATABASE_URL: "" });
    assert.deepEqual([r.code, r.json.phones.map((p: Phone) => p.device_id)], [0, ["device-1"]], r.out);
    for (const u of users) assert.ok(!r.out.includes(u.token));
  });

  await test("recusa outra máquina, cadastro que não existe, código vencido, versão antiga do sistema e celular que não se apresentou", async () => {
    await refuses(["--lista"], /endereço desta máquina/, { ENTREGAS_PILOT_LOCAL: "http://10.0.0.5:5195" });
    await refuses(["--lista"], /não aponta para o cadastro/, { ENTREGAS_PILOT_CONFIG: join(root, "nao-existe.json") });
    await refuses(["--lista"], /respondeu 401/, { ENTREGAS_PILOT_CONFIG: oldCode });
    await refuses(["--celular", "device-1", "--confirmar=SIM"], /banco desta máquina/, { DELIVERYOS_DATABASE_URL: "postgres://dono@10.0.0.5/x" });
    await refuses(["--celular", "device-9", "--confirmar=SIM"], /não está na lista de quem abriu o app/);
    phones = undefined;
    await refuses(["--lista"], /versão antiga/);
  });

  const base = process.env.DELIVERYOS_PG_URL;
  if (!base) console.log("  PULADO: DELIVERYOS_PG_URL não definida — a gravação da autorização NÃO foi exercitada.");
  else try {
    db = await bancoIsolado(base, "autorizar_celular");
    await db.migrarTudo();
    const sql = db.cliente, rows = async (q: string, ...p: unknown[]) => await sql.query(q, p) as any[];
    await sql.query("INSERT INTO identity.unit(unit_id, display_name) VALUES ('ITAIM', 'Itaim') ON CONFLICT DO NOTHING");
    await sql.query("INSERT INTO identity.actor(actor_id, unit_id, role, label) VALUES ($1, 'ITAIM', 'motoboy_interno', 'Filho')", [FILHO]);
    const everything = async () => JSON.stringify([await rows("SELECT * FROM identity.actor ORDER BY actor_id"), await rows("SELECT * FROM identity.device ORDER BY device_id")]);
    const device = async (n: number) => (await rows("SELECT actor_id, secret_hash, revoked_at IS NULL AS active FROM identity.device WHERE device_id = $1", `device-${n}`))[0];
    const keeps = async (act: () => Promise<unknown>) => { const before = await everything(); await act(); assert.equal(await everything(), before, "gravou numa recusa"); };

    await test("sem o SIM, mostra o plano e não grava nada", () => keeps(async () => {
      phones = [phone(MARCELO, 1)];
      for (const args of [[], ["--confirmar=NAO"]]) {
        const r = await run(["--celular", "device-1", ...args]);
        assert.deepEqual([r.code, r.json?.write_performed, r.json?.target.creates_rider], [0, false, "Marcelo"], r.out);
        quiet(r.out);
      }
    }));

    await test("confirmado, cadastra o motoboy que faltava, vincula o celular dele e deixa recibo sem o código", async () => {
      mkdirSync(receipts);
      const r = await run(["--celular", "device-1", "--confirmar=SIM", "--por", "ensaio"], { ENTREGAS_RECIBOS_DIR: receipts });
      assert.deepEqual([r.code, r.json?.applied, r.json?.rider_created, r.json?.by, r.json?.revoked_devices], [0, true, true, "ensaio", []], r.out);
      assert.deepEqual(await rows("SELECT unit_id, role, label, active FROM identity.actor WHERE actor_id = $1", MARCELO), [{ unit_id: "ITAIM", role: "motoboy_interno", label: "Marcelo", active: true }]);
      assert.deepEqual(await device(1), { actor_id: MARCELO, secret_hash: proof(1), active: true });
      const [file, ...more] = readdirSync(receipts);
      assert.equal(more.length, 0);
      quiet(r.out + readFileSync(join(receipts, file), "utf8"));
      await keeps(async () => { const again = await run(["--celular", "device-1", "--confirmar=SIM"]); assert.deepEqual([again.code, again.json?.applied], [0, false], again.out); });
    });

    await test("aparelho novo: o antigo fica, a não ser que alguém mande desativar, e os dois entram juntos ou nenhum entra", async () => {
      phones = [phone(MARCELO, 2), phone(MARCELO, 3)];
      const plan = await run(["--celular", "device-2"]);
      assert.deepEqual(plan.json?.other_devices.map((d: { device_id: string }) => d.device_id), ["device-1"], plan.out);
      assert.deepEqual((await run(["--celular", "device-2", "--confirmar=SIM"])).json?.revoked_devices, []);
      assert.deepEqual([(await device(1)).active, (await device(2)).active], [true, true]);
      // Falha ao desativar o antigo desfaz também a autorização do novo.
      await sql.query("CREATE FUNCTION identity.barra() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'barrado pelo teste'; END $$");
      await sql.query("CREATE TRIGGER barra BEFORE UPDATE ON identity.device FOR EACH ROW EXECUTE FUNCTION identity.barra()");
      await keeps(() => refuses(["--celular", "device-3", "--confirmar=SIM", "--desativar-antigos=SIM"], /barrado pelo teste/));
      await sql.query("DROP TRIGGER barra ON identity.device");
      const r = await run(["--celular", "device-3", "--confirmar=SIM", "--desativar-antigos=SIM"]);
      assert.deepEqual([r.code, r.json?.revoked_devices.sort()], [0, ["device-1", "device-2"]], r.out);
      assert.deepEqual([(await device(1)).active, (await device(2)).active, (await device(3)).active], [false, false, true]);
    });

    await test("recusa celular sem código, de outra pessoa, desativado, de quem não é motoboy, e motoboy sem código de entrada ou desativado", () => keeps(async () => {
      const no = (p: (typeof phones & object)[number], why: RegExp) => { phones = [p]; return refuses(["--celular", p.device_id, "--confirmar=SIM"], why); };
      await no(phone(FILHO, 4, { proof: null }), /ainda não mandou o código dele/);
      await no(phone(FILHO, 3), /já está autorizado para outra pessoa/);
      await no(phone(MARCELO, 1), /foi desativado antes/);
      await no(phone(SEM_CODIGO, 4), /não tem código de entrada/);
      await no(phone("gerente", 4), /não tem código de entrada/);
      await sql.query("UPDATE identity.actor SET active = false WHERE actor_id = $1", [FILHO]);
      await no(phone(FILHO, 4), /cadastro deste motoboy está desativado/);
      await sql.query("UPDATE identity.actor SET active = true WHERE actor_id = $1", [FILHO]);
    }));

    await test("na tela: número errado e N não mudam nada, S autoriza", async () => {
      phones = [phone(FILHO, 4, { app_version: "0.9.0-itaim-r53" }), phone(MARCELO, 3, { state: "accepted" })];
      phones[0].needs_install = true;
      await keeps(async () => {
        const no = await run([], {}, "7\n1\nN\n\n");
        assert.equal(no.code, 0, no.out);
        assert.match(no.out, /Esperando autorização:\n {2}1\) Filho \| celular final ce-4 \| app r53 \(ANTIGO: falta instalar a versão nova.*Já autorizados:\n {5}Marcelo .*GPS pronto.*Número fora da lista.*Nada foi alterado/s);
      });
      const yes = await run([], {}, "1\nS\n\n");
      assert.match(yes.out, /o app mostra "Celular final ce-4".*PRONTO: celular do Filho autorizado/s);
      assert.ok(!/1\) Filho/.test(yes.out.split("PRONTO")[1]), "continuou na lista de espera");
      assert.deepEqual(await device(4), { actor_id: FILHO, secret_hash: proof(4), active: true });
      quiet(yes.out);
      // O app dele ainda não reabriu e segue na lista de espera: a ferramenta diz o que falta, sem perguntar nem gravar.
      await keeps(async () => {
        const again = await run([], {}, "1\n\n");
        assert.match(again.out, /1\) Filho.*O celular do Filho já está autorizado\. Falta abrir o app nele, aceitar o termo e permitir a localização\./s);
        assert.ok(!/Digite S|PRONTO/.test(again.out), again.out);
      });
    });

    await test("na tela: pergunta do aparelho antigo e só desativa com S", async () => {
      phones = [phone(MARCELO, 5)];
      const r = await run([], {}, "1\nS\nN\n\n");
      assert.match(r.out, /já tem outro celular autorizado \(final ce-3, nunca usado\)\. Desativar o antigo\?.*PRONTO/s);
      assert.deepEqual([(await device(3)).active, (await device(5)).active], [true, true]);
      phones = [phone(MARCELO, 6)];
      await run([], {}, "1\nS\nS\n\n");
      assert.deepEqual([(await device(3)).active, (await device(5)).active, (await device(6)).active], [false, false, true]);
    });
  } finally { await db?.descartar(); }

  pilot.close();
  rmSync(root, { recursive: true, force: true });
  console.log(`\n${passed} provas de autorizar celular, ${failures.length} falhas${base ? "" : " (parte do banco PULADA)"}`);
  process.exit(failures.length ? 1 : 0);
}
void main();
