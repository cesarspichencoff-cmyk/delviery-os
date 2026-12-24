import assert from "node:assert/strict";
import {
  decidirControleDeCaptura,
  decidirPrerequisitosDeCaptura,
} from "./capture-control";
import { consultarIdentidadeDoAparelho } from "./device-identity-client";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; }
  catch (e) { throw new Error(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
}

const identity = { device_id: "dev-1", unit_id: "ITAIM", actor_id: "rid-1" };
const trip = (state: string, rider = "rid-1", unit = "ITAIM") => ({
  trip_id: "T-1", unit_id: unit, courier_actor_id: rider, state,
});

async function main() {
  for (const state of ["em_rota", "retornando", "sem_atualizacao"]) {
    await test(`mantém captura em ${state}`, () => {
      assert.equal(decidirControleDeCaptura(identity, "T-1", trip(state)).decision, "continue");
    });
  }

  for (const state of ["preparando_saida", "encerrada"]) {
    await test(`para captura em ${state}`, () => {
      assert.equal(decidirControleDeCaptura(identity, "T-1", trip(state)).decision, "stop");
    });
  }

  await test("viagem esquecida aberta para; em andamento, sem limite ou com limite ilegível, continua", () => {
    const now = Date.parse("2026-12-23T23:00:00Z");
    const until = (capture_until: string | null, state = "retornando") => decidirControleDeCaptura(identity, "T-1", { ...trip(state), capture_until }, now);
    for (const state of ["em_rota", "retornando", "sem_atualizacao"]) for (const at of ["2026-12-23T22:46:00Z", "2026-12-23T23:00:00Z"])
      assert.deepEqual(until(at, state), { decision: "stop", trip_id: "T-1", reason: "trip_left_open" }, `${state} ${at}`);
    for (const at of ["2026-12-23T23:00:01Z", null, "ontem"]) assert.equal(until(at).decision, "continue", String(at));
    assert.equal(until("2026-12-23T22:46:00Z", "encerrada").reason, "trip_not_active", "encerrada diz que terminou, não que foi esquecida");
    assert.equal(decidirControleDeCaptura(identity, "T-1", { ...trip("em_rota", "rid-2"), capture_until: "2026-12-23T22:46:00Z" }, now).reason, "trip_not_bound_to_device");
  });

  await test("estado futuro/desconhecido é UNKNOWN, nunca stop", () => {
    const r = decidirControleDeCaptura(identity, "T-1", trip("novo_estado_futuro"));
    assert.equal(r.decision, "unknown");
    assert.equal(r.reason, "trip_state_unknown");
  });

  await test("viagem ausente para", () => {
    assert.equal(decidirControleDeCaptura(identity, "T-1", null).decision, "stop");
  });
  await test("reatribuição ou unidade divergente para", () => {
    assert.equal(decidirControleDeCaptura(identity, "T-1", trip("em_rota", "rid-2")).decision, "stop");
    assert.equal(decidirControleDeCaptura(identity, "T-1", trip("em_rota", "rid-1", "PINHEIROS")).decision, "stop");
  });

  await test("device sem actor é UNKNOWN, nunca stop", () => {
    assert.equal(
      decidirControleDeCaptura({ ...identity, actor_id: null }, "T-1", trip("em_rota")).decision,
      "unknown",
    );
  });

  await test("flag desligada para captura mesmo com viagem ativa", () => {
    const r = decidirPrerequisitosDeCaptura("T-1", {
      capture_enabled: false,
      term_publishable: true,
      term_accepted_for_device: true,
    });
    assert.equal(r.decision, "stop");
    assert.equal(r.reason, "capture_disabled");
  });

  await test("termo não publicável para captura", () => {
    const r = decidirPrerequisitosDeCaptura("T-1", {
      capture_enabled: true,
      term_publishable: false,
      term_accepted_for_device: true,
    });
    assert.equal(r.decision, "stop");
    assert.equal(r.reason, "term_not_publishable");
  });

  await test("termo sem aceite neste aparelho para captura", () => {
    const r = decidirPrerequisitosDeCaptura("T-1", {
      capture_enabled: true,
      term_publishable: true,
      term_accepted_for_device: false,
    });
    assert.equal(r.decision, "stop");
    assert.equal(r.reason, "term_not_acknowledged");
  });

  await test("pré-condições completas mantêm captura", () => {
    const r = decidirPrerequisitosDeCaptura("T-1", {
      capture_enabled: true,
      term_publishable: true,
      term_accepted_for_device: true,
    });
    assert.equal(r.decision, "continue");
  });

  const fake = (status: number, body: Record<string, unknown>) =>
    (async () => new Response(JSON.stringify(body), {
      status, headers: { "content-type": "application/json" },
    })) as typeof fetch;

  await test("identity 200 devolve só identidade", async () => {
    const r = await consultarIdentidadeDoAparelho({
      platformBaseUrl: "https://platform.test", authorization: "Bearer x",
      fetchImpl: fake(200, identity),
    });
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.identity.actor_id, "rid-1");
  });

  await test("identity renovável e terminal ficam distintos", async () => {
    const renew = await consultarIdentidadeDoAparelho({
      platformBaseUrl: "https://platform.test", authorization: "Bearer x",
      fetchImpl: fake(403, { instrucao: "renovar_e_repetir", humano: "renove" }),
    });
    assert.deepEqual(renew.ok ? null : renew.kind, "renew");    const terminal = await consultarIdentidadeDoAparelho({
      platformBaseUrl: "https://platform.test", authorization: "Bearer x",
      fetchImpl: fake(403, { instrucao: "parar_e_avisar", humano: "revogado" }),
    });
    assert.deepEqual(terminal.ok ? null : terminal.kind, "terminal");
  });

  await test("403 genérico não vira revogação terminal", async () => {
    const r = await consultarIdentidadeDoAparelho({
      platformBaseUrl: "https://platform.test", authorization: "Bearer x",
      fetchImpl: fake(403, { human: "bloqueado por camada intermediária" }),
    });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.kind, "unavailable");
  });

  await test("plataforma ausente é unavailable", async () => {
    const r = await consultarIdentidadeDoAparelho({
      platformBaseUrl: "", authorization: "Bearer x", fetchImpl: fake(200, identity),
    });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.kind, "unavailable");
  });

  console.log(`CAPTURE_CONTROL: ${passed}/18 PASS`);
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
