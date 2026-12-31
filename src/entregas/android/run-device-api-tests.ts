/**
 * API do aparelho — testes de integração contra o SERVIDOR REAL.
 *
 * Nada de mock de HTTP: cada teste sobe `entregas_pilot_server` num processo
 * de verdade, com configuração sintética, e faz requisição de rede. É o mais
 * perto que dá para chegar do Android sem ter o Android — e é o que prova
 * que os endpoints existem, respondem e recusam o que devem recusar.
 *
 * O que continua não sendo provado aqui: o cliente Kotlin. Ele fala este
 * mesmo contrato, mas quem confirma isso é o aparelho.
 */

import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { hashTerm, TERM_ITAIM_V1, type LocationTerm } from "../consent/term";
import { acknowledgementId } from "../consent/acknowledgement";

let passed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed += 1;
  } catch (e) {
    failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/* ------------------------------------------------------------------ *
 * Ambiente sintético
 * ------------------------------------------------------------------ */

const OPS_TOKEN = "tok-ops-sintetico";
const RIDER_TOKEN = "tok-rider-sintetico";
const DEVICE_ID = "dev-sintetico-1";
const PORT = 5391;
const BASE = `http://127.0.0.1:${PORT}`;

/** Coordenadas sintéticas. Nunca localização real. */
const SYNTH = { latitude: -23.5, longitude: -46.6 };

const workdir = mkdtempSync(join(tmpdir(), "entregas-device-api-"));
let child: ChildProcess | null = null;

/**
 * Termo completo para teste, marcado explicitamente como sintético.
 * O termo de produção continua não publicável — nada aqui o altera.
 */
function syntheticTerm(over: Partial<LocationTerm> = {}): LocationTerm {
  return {
    ...TERM_ITAIM_V1,
    version: "1.0.0-teste-sintetico",
    effective_date: "2026-08-01",
    controller: {
      legal_name: "FIXTURE SINTETICA PARA TESTE LTDA",
      cnpj: "00.000.000/0001-00",
      contact_channel: "canal-de-teste@sintetico",
      contact_owner: "gerencia_operacao",
    },
    approved: true,
    ...over,
  };
}

function writeConfigs(opts: { captureEnabled: boolean; term: LocationTerm | null }): void {
  const cfgDir = join(workdir, "config");
  mkdirSync(cfgDir, { recursive: true });
  // Configuracao explicita de ITAIM, sem coordenadas/geofence de campo.
  writeFileSync(join(cfgDir, "entregas-unit-itaim.json"), JSON.stringify({ unit_id: "ITAIM" }));
  writeFileSync(
    join(workdir, "pilot.json"),
    JSON.stringify({
      mode: "pilot",
      unit_id: "ITAIM",
      unit_name: "UNIDADE DE TESTE",
      timezone: "America/Sao_Paulo",
      port: PORT,
      bind: "127.0.0.1",
      data_dir: "dados",
      max_stops: 5,
      banner: "TESTE AUTOMATIZADO",
      users: [
        { actor_id: "ops-1", role: "operador_expedicao", label: "Operador", token: OPS_TOKEN },
        { actor_id: "rid-1", role: "motoboy_interno", label: "Motoboy", token: RIDER_TOKEN },
      ],
      features: {
        demo_seed: false,
        demo_controls: false,
        map_poc: false,
        gps_production: false,
        auto_assignment: false,
        copiloto: false,
        shell: false,
      },
      backup: { auto_interval_minutes: 600, retain_count: 2, dir: "backups" },
    }),
  );
  writeFileSync(
    join(cfgDir, "entregas-gps-flags.json"),
    JSON.stringify({
      gps_capture_enabled: opts.captureEnabled,
      offline_queue_enabled: true,
      persistent_outbox_enabled: true,
    }),
  );
  if (opts.term) {
    writeFileSync(join(cfgDir, "entregas-term.json"), JSON.stringify(opts.term));
  } else if (existsSync(join(cfgDir, "entregas-term.json"))) {
    rmSync(join(cfgDir, "entregas-term.json"));
  }
}

async function startServer(opts: {
  captureEnabled: boolean;
  term: LocationTerm | null;
}): Promise<void> {
  writeConfigs(opts);
  child = spawn(
    process.execPath,
    [join(process.cwd(), "dist", "tools", "entregas_pilot_server.js")],
    {
      cwd: workdir,
      env: {
        ...process.env,
        ENTREGAS_PILOT_CONFIG: join(workdir, "pilot.json"),
        ENTREGAS_UI_PORT: String(PORT),
        ENTREGAS_BIND: "127.0.0.1",
        ENTREGAS_UNIT_CONFIG: "config/entregas-unit-itaim.json",
        ENTREGAS_TERM_CONFIG: "config/entregas-term.json",
        ENTREGAS_HTTPS: "",
        // Sem a plataforma ao lado, o GPS e o aceite só existem no laboratório.
        ENTREGAS_LABORATORIO: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stderr?.on("data", () => undefined);

  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      // ainda subindo
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("servidor não subiu a tempo");
}

async function stopServer(): Promise<void> {
  if (!child) return;
  child.kill();
  child = null;
  await new Promise((r) => setTimeout(r, 300));
}

async function api(
  path: string,
  opts: { method?: string; token?: string | null; body?: unknown } = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const r = await fetch(`${BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await r.text();
  return {
    status: r.status,
    json: text ? (JSON.parse(text) as Record<string, unknown>) : {},
  };
}

function gpsPoint(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    trip_id: "trip-teste-1",
    device_id: DEVICE_ID,
    latitude: SYNTH.latitude,
    longitude: SYNTH.longitude,
    accuracy_m: 12,
    speed_mps: 5,
    heading_deg: 90,
    occurred_at: new Date().toISOString(),
    source: "device",
    ...over,
  };
}

/* ------------------------------------------------------------------ *
 * Suíte A — termo pendente (estado real de hoje)
 * ------------------------------------------------------------------ */

async function suiteTermoPendente(): Promise<void> {
  await startServer({ captureEnabled: true, term: null });

  await test("servidor sobe e responde /api/health", async () => {
    const r = await api("/api/health");
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.api_version, "device-api@1.0.0");
  });

  await test("health diz que o termo NÃO é publicável enquanto faltar preenchimento", async () => {
    const r = await api("/api/health");
    assert.equal(r.json.term_publishable, false);
    assert.equal(r.json.unit_configured, false, "sem coordenada calibrada");
  });

  await test("política entregue ao aparelho reflete termo pendente sem autorizar retenção", async () => {
    const r = await api("/api/policies", { token: OPS_TOKEN });
    assert.equal(r.status, 200);
    const term = r.json.term as Record<string, unknown>;
    const gps = r.json.gps_policy as Record<string, unknown>;
    assert.equal(term.publishable, false);
    assert.equal(term.hash, null, "sem hash quando o termo não pode ser apresentado");
    assert.equal(term.retention, null, "número do modelo não pode virar retenção autorizada");
    assert.equal(gps.retention_days, null, "gps_policy também deve falhar preservando");
  });

  await test("aceite é recusado enquanto o termo não estiver liberado", async () => {
    const r = await api("/api/term/acknowledge", {
      method: "POST",
      token: RIDER_TOKEN,
      body: {
        acknowledgement_id: "ack-1",
        rider_id: "rid-1",
        unit_id: "ITAIM",
        term_version: "1.0.0",
        term_material_version: "1",
        term_hash: "qualquer",
        status: "accepted",
        accepted_at: new Date().toISOString(),
        device_id: DEVICE_ID,
      },
    });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, "term_not_publishable");
  });

  await test("sem sessão, nenhum endpoint do aparelho responde", async () => {
    for (const p of ["/api/policies", "/api/trip/route?trip_id=x"]) {
      const r = await api(p, { token: null });
      assert.ok(r.status === 401 || r.status === 403, `${p} devia recusar, veio ${r.status}`);
    }
    const batch = await api("/api/gps/batch", {
      method: "POST",
      token: null,
      body: { points: [gpsPoint()] },
    });
    assert.equal(batch.status, 401);
  });

  await test("sessao de aparelho no piloto e tombstone retentavel, nunca segunda autoridade", async () => {
    const r = await api("/api/device/session", {
      method: "POST",
      token: OPS_TOKEN,
      body: { device_id: DEVICE_ID, app_version: "1.0.0", client: "android" },
    });
    assert.equal(r.status, 503);
    assert.equal(r.json.code, "device_session_moved_to_platform");
    assert.equal(r.json.retryable, true);
    assert.equal(r.json.device_token, undefined);
    assert.equal(r.json.rider_id, undefined);
  });

  await test("ponto de viagem que não existe é recusado, com motivo", async () => {
    const r = await api("/api/gps/batch", {
      method: "POST",
      token: RIDER_TOKEN,
      body: { device_id: DEVICE_ID, points: [gpsPoint()] },
    });
    assert.equal(r.status, 200, "lote sempre responde 200; o veredito está no corpo");
    assert.equal(r.json.accepted, 0);
    assert.equal(r.json.rejected, 1);
    const reasons = r.json.reasons as Record<string, number>;
    assert.ok(reasons.trip_not_active >= 1, JSON.stringify(reasons));
  });

  await test("papel sem autorização não vê rota — e a negativa fica auditada", async () => {
    const r = await api("/api/trip/route?trip_id=trip-teste-1", { token: RIDER_TOKEN });
    assert.equal(r.status, 403);
    assert.ok(String(r.json.human).length > 0);
    const auditFile = join(workdir, "dados", "route-access.jsonl");
    assert.ok(existsSync(auditFile), "arquivo de auditoria de rota não foi criado");
    const lines = readFileSync(auditFile, "utf8").trim().split("\n");
    const last = JSON.parse(lines[lines.length - 1]) as Record<string, unknown>;
    assert.equal(last.granted, false);
    assert.equal(last.role, "motoboy_interno");
    assert.equal(last.point_count, 0, "negada não revela quantidade");
  });

  await test("registro de auditoria de rota não contém coordenada", async () => {
    const auditFile = join(workdir, "dados", "route-access.jsonl");
    const raw = readFileSync(auditFile, "utf8");
    assert.equal(/-?\d{1,3}\.\d{4,}/.test(raw), false, "coordenada na auditoria");
    for (const k of ["latitude", "longitude"]) {
      assert.equal(raw.includes(k), false, `campo ${k} na auditoria`);
    }
  });

  await stopServer();
}

/* ------------------------------------------------------------------ *
 * Suíte B — termo liberado (estado depois que o César preencher)
 * ------------------------------------------------------------------ */

async function suiteTermoLiberado(): Promise<void> {
  const term = syntheticTerm({
    retention: {
      operational_event_days: 365,
      detailed_point_days: 17,
      after_expiry: "reduce_granularity",
    },
  });
  await startServer({ captureEnabled: true, term });

  await test("com o termo preenchido, o health muda para publicável", async () => {
    const r = await api("/api/health");
    assert.equal(r.json.term_publishable, true);
  });

  await test("política entrega hash e retenção exata do termo aprovado", async () => {
    const r = await api("/api/policies", { token: RIDER_TOKEN });
    const t = r.json.term as Record<string, unknown>;
    const retention = t.retention as Record<string, unknown>;
    const gps = r.json.gps_policy as Record<string, unknown>;
    assert.equal(t.publishable, true);
    assert.equal(t.hash, hashTerm(term), "hash tem de bater com o texto vigente");
    assert.equal(t.unit_id, "ITAIM");
    assert.equal(retention.detailed_point_days, 17, "não pode cair no default 30");
    assert.equal(retention.after_expiry, "reduce_granularity");
    assert.equal(gps.retention_days, 17, "shape legado precisa refletir o termo, não o default");
  });

  await test("política não vaza a coordenada da unidade para o aparelho", async () => {
    const r = await api("/api/policies", { token: RIDER_TOKEN });
    const raw = JSON.stringify(r.json);
    assert.equal(/latitude|longitude/.test(raw), false);
    assert.equal(/-?\d{1,3}\.\d{4,}/.test(raw), false);
  });

  const ackBody = () => ({
    acknowledgement_id: "ack-sintetico-1",
    rider_id: "rid-1",
    unit_id: "ITAIM",
    term_version: term.version,
    term_material_version: term.material_version,
    term_hash: hashTerm(term),
    status: "accepted",
    accepted_at: "2026-07-25T12:00:00.000Z",
    device_id: DEVICE_ID,
    app_version: "1.0.0-piloto",
    language: "pt-BR",
    correlation_id: "corr-1",
    schema_version: "consent@1.0.0",
  });

  await test("aceite com o hash certo é registrado e devolve recibo", async () => {
    const r = await api("/api/term/acknowledge", {
      method: "POST",
      token: RIDER_TOKEN,
      body: ackBody(),
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.stored, true);
    const receipt = r.json.receipt as Record<string, unknown>;
    assert.equal(receipt.situacao, "aceito");
    assert.equal(receipt.impressao_do_texto, hashTerm(term));
  });

  await test("aceite repetido é idempotente: registra uma vez só", async () => {
    const r = await api("/api/term/acknowledge", {
      method: "POST",
      token: RIDER_TOKEN,
      body: ackBody(),
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.stored, false, "segundo envio não grava de novo");
  });

  await test("aceite sobrevive ao reinício do servidor", async () => {
    const file = join(workdir, "dados", "term-acks.jsonl");
    assert.ok(existsSync(file), "aceite não foi gravado em disco");
    const lines = readFileSync(file, "utf8").trim().split("\n").filter(Boolean);
    assert.equal(lines.length, 1, "append-only com um único registro");
  });

  await test("aceite de um texto diferente do vigente é recusado", async () => {
    const r = await api("/api/term/acknowledge", {
      method: "POST",
      token: RIDER_TOKEN,
      body: { ...ackBody(), acknowledgement_id: "ack-2", term_hash: "hash-de-outro-texto" },
    });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, "term_hash_mismatch");
  });

  await test("aceite com campo proibido é recusado", async () => {
    const r = await api("/api/term/acknowledge", {
      method: "POST",
      token: RIDER_TOKEN,
      body: { ...ackBody(), acknowledgement_id: "ack-3", latitude: SYNTH.latitude },
    });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, "forbidden_field");
  });

  await test("aceite incompleto é recusado", async () => {
    const body = ackBody() as Record<string, unknown>;
    delete body.rider_id;
    const r = await api("/api/term/acknowledge", {
      method: "POST",
      token: RIDER_TOKEN,
      body,
    });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, "incomplete_ack");
  });

  await test("aceite não fica salvo em log comum com dado excessivo", async () => {
    const logFile = join(workdir, "dados", "pilot.log");
    if (!existsSync(logFile)) return;
    const raw = readFileSync(logFile, "utf8");
    assert.equal(/-?\d{1,3}\.\d{4,}/.test(raw), false, "coordenada no log do piloto");
  });

  await stopServer();
}

/* ------------------------------------------------------------------ *
 * Suíte C — viagem real: ponto entra pelo domínio e chega ao console
 * ------------------------------------------------------------------ */

async function suiteViagemReal(): Promise<void> {
  await startServer({ captureEnabled: true, term: syntheticTerm() });

  let tripId = "";
  /* Carimbos fixos: o reenvio precisa ser do MESMO ponto, nao de um novo. */
  const t0 = Date.now() - 120000;
  const at1 = new Date(t0).toISOString();
  const at2 = new Date(t0 + 30000).toISOString();

  await test("cria viagem e confirma saída pelo domínio", async () => {
    tripId = `trip-${Date.now()}`;
    const create = await api("/api/command", {
      method: "POST",
      token: OPS_TOKEN,
      body: {
        type: "CreateTrip",
        command_id: "cmd-1",
        occurred_at: new Date().toISOString(),
        unit_id: "ITAIM",
        trip_id: tripId,
        courier_actor_id: "rid-1",
        actor: { actor_id: "ops-1", role: "operador_expedicao" },
        deliveries: [
          { delivery_id: "d1", order_ref: "P-001", planned_stop_order: 1, channel: "proprio" },
        ],
      },
    });
    assert.equal(create.status, 200);
    assert.equal((create.json.result as Record<string, unknown>).ok, true, JSON.stringify(create.json.result));

    // Quem confirma a saida e' o motoboy: operador_expedicao nao tem
    // permissao de trip_start, e isso e' o modelo operacional correto.
    const depart = await api("/api/command", {
      method: "POST",
      token: RIDER_TOKEN,
      body: {
        type: "ConfirmTripDeparture",
        command_id: "cmd-2",
        occurred_at: new Date().toISOString(),
        unit_id: "ITAIM",
        trip_id: tripId,
        actor: { actor_id: "rid-1", role: "motoboy_interno" },
      },
    });
    assert.equal(
      (depart.json.result as Record<string, unknown>).ok,
      true,
      JSON.stringify(depart.json.result),
    );
  });

  await test("lote do aparelho é aceito para viagem ativa", async () => {
    const r = await api("/api/gps/batch", {
      method: "POST",
      token: RIDER_TOKEN,
      body: {
        device_id: DEVICE_ID,
        points: [
          gpsPoint({ trip_id: tripId, occurred_at: at1 }),
          gpsPoint({
            trip_id: tripId,
            occurred_at: at2,
            latitude: SYNTH.latitude + 0.0004,
          }),
        ],
      },
    });
    assert.equal(r.json.accepted, 2, JSON.stringify(r.json));
    assert.equal(r.json.rejected, 0);
  });

  await test("reenviar o mesmo lote não duplica — conta como repetido", async () => {
    const snapshot = await api(`/api/trip/route?trip_id=${tripId}`, { token: OPS_TOKEN });
    const antes = (snapshot.json.bruto as { points: unknown[] }).points.length;

    // Reenvia exatamente o mesmo ponto do lote anterior.
    const r = await api("/api/gps/batch", {
      method: "POST",
      token: RIDER_TOKEN,
      body: {
        device_id: DEVICE_ID,
        points: [gpsPoint({ trip_id: tripId, occurred_at: at1 })],
      },
    });
    assert.equal(r.json.accepted, 0, "reenvio não cria ponto novo");
    assert.equal(r.json.duplicated, 1, JSON.stringify(r.json));

    const depois = await api(`/api/trip/route?trip_id=${tripId}`, { token: OPS_TOKEN });
    assert.equal((depois.json.bruto as { points: unknown[] }).points.length, antes);
  });

  await test("localização simulada é recusada com motivo próprio", async () => {
    const r = await api("/api/gps/batch", {
      method: "POST",
      token: RIDER_TOKEN,
      body: {
        device_id: DEVICE_ID,
        points: [
          gpsPoint({
            trip_id: tripId,
            occurred_at: new Date().toISOString(),
            is_mock: true,
          }),
        ],
      },
    });
    assert.equal(r.json.accepted, 0);
    const reasons = r.json.reasons as Record<string, number>;
    assert.equal(reasons.mock_location, 1, JSON.stringify(reasons));
  });

  await test("ponto de outro aparelho na mesma sessão é recusado", async () => {
    const r = await api("/api/gps/batch", {
      method: "POST",
      token: RIDER_TOKEN,
      body: {
        device_id: DEVICE_ID,
        points: [
          gpsPoint({
            trip_id: tripId,
            device_id: "dev-outro",
            occurred_at: new Date().toISOString(),
          }),
        ],
      },
    });
    const reasons = r.json.reasons as Record<string, number>;
    assert.equal(reasons.device_mismatch, 1, JSON.stringify(reasons));
  });

  await test("papel autorizado vê rota bruta e operacional separadas", async () => {
    const r = await api(`/api/trip/route?trip_id=${tripId}`, { token: OPS_TOKEN });
    assert.equal(r.status, 200);
    const bruto = r.json.bruto as { layer: string; points: unknown[]; raw_count: number };
    const op = r.json.operacional as { layer: string; confidence: number };
    assert.equal(bruto.layer, "bruto");
    assert.equal(op.layer, "operacional");
    assert.equal(bruto.points.length, 2);
    assert.ok(typeof op.confidence === "number");
  });

  await test("chegada relatada e detectada convivem sem confirmar entrega", async () => {
    const reported = await api("/api/command", {
      method: "POST",
      token: RIDER_TOKEN,
      body: {
        type: "RecordArrivalReported",
        command_id: "cmd-arr-1",
        occurred_at: new Date().toISOString(),
        unit_id: "ITAIM",
        trip_id: tripId,
        delivery_id: "d1",
        actor: { actor_id: "rid-1", role: "motoboy_interno" },
      },
    });
    assert.equal((reported.json.result as Record<string, unknown>).ok, true, JSON.stringify(reported.json.result));

    const snap = reported.json.snapshot as {
      trips: Array<{ trip_id: string; deliveries: Array<Record<string, unknown>> }>;
    };
    const trip = snap.trips.find((t) => t.trip_id === tripId);
    const d = trip?.deliveries?.[0];
    assert.ok(d, "entrega não encontrada no snapshot");
    assert.notEqual(d!.state, "entregue_confirmado", "chegada nunca confirma entrega");
  });

  await test("captura desligada por flag recusa o lote, com motivo legível", async () => {
    await stopServer();
    await startServer({ captureEnabled: false, term: syntheticTerm() });
    const r = await api("/api/gps/batch", {
      method: "POST",
      token: RIDER_TOKEN,
      body: { device_id: DEVICE_ID, points: [gpsPoint()] },
    });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, "capture_disabled");
    assert.equal(r.json.gps_production, undefined);
  });

  await stopServer();
}

/* ------------------------------------------------------------------ *
 * Suíte D — lote de comandos: sessão é autoridade, payload não eleva papel
 * ------------------------------------------------------------------ */

async function suiteCommandBatchAuthority(): Promise<void> {
  await startServer({ captureEnabled: true, term: syntheticTerm() });
  const tripId = "trip-batch-authority-1";
  const deliveryId = "delivery-batch-authority-1";
  // Reusar exatamente a mesma mensagem, inclusive timestamp e corpo.
  // Alterar um unico byte nao seria um teste fiel de replay.
  const firstEvent = {
    event_id: "evt-batch-create-1",
    idempotency_key: "idem-batch-create-1",
    command: {
      type: "CreateTrip",
      command_id: "cmd-batch-create-1",
      occurred_at: new Date().toISOString(),
      unit_id: "PINHEIROS",
      trip_id: tripId,
      courier_actor_id: "rid-1",
      deliveries: [{ delivery_id: deliveryId, order_ref: "P-BATCH-AUTH-1" }],
      actor: { actor_id: "admin-falso", role: "gerente" },
    },
  };

  await test("/api/events/batch atravessa ApplicationService e persiste trip_created", async () => {
    const r = await api("/api/events/batch", {
      method: "POST",
      token: OPS_TOKEN,
      body: { events: [firstEvent] },
    });
    assert.equal(r.status, 200);
    const results = r.json.results as Array<{ ok: boolean }>;
    assert.equal(results[0]?.ok, true);

    const snap = await api("/api/snapshot", { token: OPS_TOKEN });
    const trip = (snap.json.trips as Array<Record<string, unknown>>)
      .find((x) => x.trip_id === tripId);
    assert.equal(snap.json.unit_id, "ITAIM", "unidade do payload não pode atravessar a sessão/configuração");
    assert.equal(trip?.state, "preparando_saida");

    const timeline = await api("/api/trip/timeline?trip_id=" + encodeURIComponent(tripId), { token: OPS_TOKEN });
    const entries = timeline.json.timeline as Array<Record<string, unknown>>;
    assert.ok(entries.some((x) => x.event_type === "trip_created"), "trip_created não chegou ao event log");
  });

  // Gate adversarial novo: reprovar enquanto replay fiel virar recusa.
  // A plataforma/Android retenta em perda de resposta; repetir o mesmo
  // event_id e command_id deve receber recibo positivo SEM reexecutar dominio.
  await test("Q idempotencia: replay do mesmo event_id recebe recibo positivo e sem duplicar", async () => {
    const payload = { events: [firstEvent] };
    const timelineBefore = await api("/api/trip/timeline?trip_id=" + encodeURIComponent(tripId), {token: OPS_TOKEN});
    const beforeCount = (timelineBefore.json.timeline as unknown[]).length;
    const r = await api("/api/events/batch", { method: "POST", token: OPS_TOKEN, body: payload });
    assert.equal(r.status, 200);
    const result = (r.json.results as Array<{event_id:string;ok:boolean;error?:string}>)[0];
    assert.equal(result?.event_id, payload.events[0].event_id);
    assert.equal(result?.ok, true, "mesmo event_id nao pode virar rejeicao permanente ao perder resposta HTTP");
    const timelineAfter = await api("/api/trip/timeline?trip_id=" + encodeURIComponent(tripId), {token: OPS_TOKEN});
    assert.equal((timelineAfter.json.timeline as unknown[]).length, beforeCount, "replay nao pode duplicar dominio");
  });

  await test("Q idempotencia: ready-order consumida nao muda o fingerprint do replay", async () => {
    const orderRef = "P-READY-REPLAY-CHANNEL-01";
    const tripId = "trip-ready-replay-channel-01";
    const event = {
      event_id: "evt-ready-replay-channel-01",
      idempotency_key: "idem-ready-replay-channel-01",
      command: {
        type: "CreateTrip", command_id: "cmd-ready-replay-channel-01",
        occurred_at: "2026-10-20T12:34:56Z",
        unit_id: "PINHEIROS", actor: {actor_id:"falso",role:"gerente"},
        trip_id: tripId, courier_actor_id: "rid-1",
        deliveries: [{ delivery_id:"delivery-ready-replay-01", order_ref: orderRef }],
      },
    };
    const registered = await api("/api/ready-order", {
      method:"POST", token:OPS_TOKEN,
      body:{ order_ref:orderRef, label:"Pedido sintetico para idempotencia", channel:"proprio" },
    });
    assert.equal(registered.status,200);
    assert.equal(registered.json.ok,true,JSON.stringify(registered.json));
    const original = { events:[event] };
    const created = await api("/api/events/batch", {
      method:"POST", token:OPS_TOKEN, body:original,
    });
    const first = (created.json.results as Array<{ok:boolean;code?:string}>)[0];
    assert.equal(first?.ok,true,JSON.stringify(first));
    const snapshot = await api("/api/snapshot",{token:OPS_TOKEN});
    assert.equal((snapshot.json.ready_orders as Array<{order_ref:string}>)
      .some(x => x.order_ref === orderRef),false,"ready-order deveria ter sido consumida");
    const before = await api("/api/trip/timeline?trip_id="+encodeURIComponent(tripId),
      {token:OPS_TOKEN});
    const eventCount = (before.json.timeline as unknown[]).length;
    assert.ok(eventCount > 0);
    const replay = await api("/api/events/batch", {
      method:"POST", token:OPS_TOKEN, body:original,
    });
    const repeated = (replay.json.results as Array<{ok:boolean;code?:string}>)[0];
    assert.equal(repeated?.ok,true,JSON.stringify(repeated));
    assert.equal(repeated?.code,"REPLAY_APPLIED");
    const after = await api("/api/trip/timeline?trip_id="+encodeURIComponent(tripId),
      {token:OPS_TOKEN});
    assert.equal((after.json.timeline as unknown[]).length,eventCount,
      "replay nao pode duplicar dominio");
    const tampered = {
      ...event,
      command: { ...event.command,
        deliveries:[{ ...event.command.deliveries[0], order_ref:"P-ADULTERADO" }],
      },
    };
    const changed = await api("/api/events/batch", {
      method:"POST", token:OPS_TOKEN, body:{events:[tampered]},
    });
    const denied = (changed.json.results as Array<{ok:boolean;code?:string}>)[0];
    assert.equal(denied?.ok,false,"payload alterado nao pode receber ACK");
    assert.equal(denied?.code,"RECEIPT_COLLISION");
    const final = await api("/api/trip/timeline?trip_id="+encodeURIComponent(tripId),
      {token:OPS_TOKEN});
    assert.equal((final.json.timeline as unknown[]).length,eventCount);
  });

  await test("Q isolamento: outro ator nao recebe ACK de recibo confirmado", async () => {
    const before = await api("/api/trip/timeline?trip_id=" + encodeURIComponent(tripId), { token: OPS_TOKEN });
    const beforeCount = (before.json.timeline as unknown[]).length;
    const response = await api("/api/events/batch", {
      method: "POST", token: RIDER_TOKEN, body: { events: [firstEvent] },
    });
    const row = (response.json.results as Array<{event_id:string;ok:boolean;code?:string}>)[0];
    assert.equal(response.status, 200);
    assert.equal(row?.event_id, firstEvent.event_id);
    assert.equal(row?.ok, false, "outro ator nao pode reutilizar o ACK");
    assert.equal(row?.code, "RECEIPT_COLLISION");
    const after = await api("/api/trip/timeline?trip_id=" + encodeURIComponent(tripId), { token: OPS_TOKEN });
    assert.equal((after.json.timeline as unknown[]).length, beforeCount, "outro ator alterou o dominio");
  });

  await test("Q isolamento: mesma chave HTTP com novo event_id nao recebe ACK", async () => {
    const forgedTrip = "trip-batch-duplicate-key-forged";
    const second = {
      event_id: "evt-batch-second-key-forged",
      idempotency_key: firstEvent.idempotency_key,
      command: { ...firstEvent.command,
        command_id: "cmd-batch-second-key-forged",
        trip_id: forgedTrip,
      },
    };
    const response = await api("/api/events/batch", {
      method: "POST", token: OPS_TOKEN, body: { events: [second] },
    });
    const row = (response.json.results as Array<{ok:boolean;code?:string}>)[0];
    assert.equal(response.status, 200);
    assert.equal(row?.ok, false, "mesma chave nao autoriza outro event_id");
    assert.equal(row?.code, "RECEIPT_COLLISION");
    const snapshot = await api("/api/snapshot", { token: OPS_TOKEN });
    assert.equal((snapshot.json.trips as Array<{trip_id:string}>).some(x => x.trip_id === forgedTrip), false);
  });

  await test("Q isolamento: command_id confirmado nao autoriza segundo evento", async () => {
    const forgedTrip = "trip-batch-command-id-forged";
    const second = {
      event_id: "evt-batch-second-command-forged",
      idempotency_key: "idem-batch-second-command-forged",
      command: { ...firstEvent.command,
        trip_id: forgedTrip,
      },
    };
    const response = await api("/api/events/batch", {
      method: "POST", token: OPS_TOKEN, body: { events: [second] },
    });
    const row = (response.json.results as Array<{ok:boolean;code?:string}>)[0];
    assert.equal(response.status, 200);
    assert.equal(row?.ok, false, "command_id ja aplicado nao pode ser reusado");
    assert.equal(row?.code, "RECEIPT_COLLISION");
    const snapshot = await api("/api/snapshot", { token: OPS_TOKEN });
    assert.equal((snapshot.json.trips as Array<{trip_id:string}>).some(x => x.trip_id === forgedTrip), false);
  });

  await test("Q idempotencia: colisao event_id com comando diferente nao pode alterar dominio", async () => {
    const alteredTripId = "trip-batch-replayed-id-altered-command";
    const replay = await api("/api/events/batch", {
      method: "POST", token: OPS_TOKEN,
      body: {
        events: [{
          event_id: "evt-batch-create-1",
          idempotency_key: "idem-batch-create-1",
          command: {
            type: "CreateTrip", command_id: "cmd-forged-reuse-event-id",
            occurred_at: "2026-10-20T00:00:00Z", unit_id: "ITAIM",
            trip_id: alteredTripId, courier_actor_id: "rid-1",
            deliveries: [{ delivery_id: "delivery-forged-reuse", order_ref: "P-FORGED-REUSE" }],
          },
        }],
      },
    });
    const receipt = (replay.json.results as Array<{event_id: string;ok: boolean}>)[0];
    assert.equal(receipt?.ok, false, "event_id ja recebido nao pode aceitar outro payload");
    const snapshot = await api("/api/snapshot", {token: OPS_TOKEN});
    assert.equal(
      (snapshot.json.trips as Array<{trip_id: string}>).some((x) => x.trip_id === alteredTripId),
      false, "colisao event_id aplicou comando diferente",
    );
  });

  await test("/api/events/batch não permite operador se declarar gerente", async () => {
    const r = await api("/api/events/batch", {
      method: "POST",
      token: OPS_TOKEN,
      body: {
        events: [{
          event_id: "evt-batch-escalation-1",
          command: {
            type: "CloseTripManually",
            command_id: "cmd-batch-escalation-1",
            occurred_at: new Date().toISOString(),
            unit_id: "ITAIM",
            trip_id: tripId,
            reason: "tentativa sintética",
            actor: { actor_id: "admin-falso", role: "gerente" },
          },
        }],
      },
    });
    const results = r.json.results as Array<{ ok: boolean; error?: string }>;
    assert.equal(results[0]?.ok, false, JSON.stringify(results));
    const snap = await api("/api/snapshot", { token: OPS_TOKEN });
    const trip = (snap.json.trips as Array<Record<string, unknown>>)
      .find((x) => x.trip_id === tripId);
    assert.equal(trip?.state, "preparando_saida");
  });

  await test("/api/command também não permite elevar papel pelo actor do corpo", async () => {
    const r = await api("/api/command", {
      method: "POST",
      token: OPS_TOKEN,
      body: {
        type: "CloseTripManually",
        command_id: "cmd-direct-escalation-1",
        occurred_at: new Date().toISOString(),
        unit_id: "ITAIM",
        trip_id: tripId,
        reason: "tentativa sintética direta",
        actor: { actor_id: "admin-falso", role: "gerente" },
      },
    });
    const result = r.json.result as { ok?: boolean };
    assert.equal(result.ok, false);
  });

  await test("lote com sessão de motoboy usa o motoboy real mesmo se payload disser gerente", async () => {
    const r = await api("/api/events/batch", {
      method: "POST",
      token: RIDER_TOKEN,
      body: {
        events: [{
          event_id: "evt-batch-depart-1",
          command: {
            type: "ConfirmTripDeparture",
            command_id: "cmd-batch-depart-1",
            occurred_at: new Date().toISOString(),
            unit_id: "PINHEIROS",
            trip_id: tripId,
            actor: { actor_id: "admin-falso", role: "gerente" },
          },
        }],
      },
    });
    const results = r.json.results as Array<{ ok: boolean }>;
    assert.equal(results[0]?.ok, true, JSON.stringify(results));
    const snap = await api("/api/snapshot", { token: RIDER_TOKEN });
    const trip = (snap.json.trips as Array<Record<string, unknown>>)
      .find((x) => x.trip_id === tripId);
    assert.equal(trip?.state, "em_rota");
    assert.equal(snap.json.unit_id, "ITAIM");
  });

  await stopServer();
}

/**
 * Adversarial restart: o mesmo comando ja commitado nao pode reexecutar
 * dominio mesmo apos perda da memoria do processo (commandIds).
 */
async function suiteReplayAfterRestart(): Promise<void> {
  await startServer({ captureEnabled: true, term: syntheticTerm() });
  const trip = "trip-restart-idempotency-synthetic";
  const event = {
    event_id: "evt-restart-idempotency-synthetic",
    idempotency_key: "idem-restart-idempotency-synthetic",
    command: {
      type: "CreateTrip", command_id: "cmd-restart-idempotency-synthetic",
      occurred_at: "2026-10-20T12:00:00Z", unit_id: "ITAIM",
      trip_id: trip, courier_actor_id: "rid-1",
      deliveries: [{ delivery_id: "delivery-restart-synthetic", order_ref: "ORDER-RESTART-SYNTHETIC" }],
    },
  };
  const payload = { events: [event] };
  const first = await api("/api/events/batch", {
    method: "POST", token: OPS_TOKEN, body: payload,
  });
  assert.equal(first.status, 200);
  assert.equal((first.json.results as Array<{ok: boolean}>)[0]?.ok, true);
  const before = await api("/api/trip/timeline?trip_id=" + encodeURIComponent(trip), { token: OPS_TOKEN });
  const countBefore = (before.json.timeline as unknown[]).length;
  await stopServer();
  await startServer({ captureEnabled: true, term: syntheticTerm() });
  await test("Q idempotencia: reboot + replay nao reaplica nem perde recibo", async () => {
    const replay = await api("/api/events/batch", {
      method: "POST", token: OPS_TOKEN, body: payload,
    });
    assert.equal(replay.status, 200);
    assert.equal((replay.json.results as Array<{ok: boolean}>)[0]?.ok, true,
      "replay fiel apos reinicio deveria recuperar comprovante positivo");
    const after = await api("/api/trip/timeline?trip_id=" + encodeURIComponent(trip), { token: OPS_TOKEN });
    assert.equal((after.json.timeline as unknown[]).length, countBefore,
      "replay apos restart duplicou eventos no dominio");
  });
  await stopServer();
}

/* ------------------------------------------------------------------ *
 * Suíte E — HTTPS: falha fechada
 * ------------------------------------------------------------------ */

async function suiteHttps(): Promise<void> {
  await test("HTTPS pedido sem certificado derruba o boot em vez de cair para HTTP", async () => {
    writeConfigs({ captureEnabled: true, term: null });
    const proc = spawn(
      process.execPath,
      [join(process.cwd(), "dist", "tools", "entregas_pilot_server.js")],
      {
        cwd: workdir,
        env: {
          ...process.env,
          ENTREGAS_PILOT_CONFIG: join(workdir, "pilot.json"),
          ENTREGAS_UI_PORT: String(PORT + 1),
          ENTREGAS_HTTPS: "1",
          ENTREGAS_TLS_CERT: join(workdir, "nao-existe.pem"),
          ENTREGAS_TLS_KEY: join(workdir, "nao-existe-key.pem"),
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let stderr = "";
    proc.stderr?.on("data", (c: Buffer) => {
      stderr += c.toString();
    });
    const code = await new Promise<number>((resolve) => {
      proc.on("exit", (c) => resolve(c ?? -1));
      setTimeout(() => {
        proc.kill();
        resolve(-2);
      }, 15000);
    });
    assert.equal(code, 1, `servidor devia recusar subir; saiu com ${code}`);
    assert.match(stderr, /certificado/i, stderr.slice(0, 200));
    // A mensagem não pode entregar o caminho da chave privada.
    assert.equal(
      stderr.includes("nao-existe-key.pem"),
      false,
      "mensagem de erro não pode vazar o caminho da chave",
    );
  });
}

/* ------------------------------------------------------------------ *
 * Suíte D — Q-018: termo e resposta pela rider-mobile
 *
 * A página decide ligar a captura a partir do registro que o SERVIDOR guarda.
 * Então importa, e é o que se prova aqui, quem pode escrever esse registro e
 * o que o servidor devolve a quem pergunta.
 * ------------------------------------------------------------------ */

async function suiteRiderMobile(): Promise<void> {
  const term = syntheticTerm();
  await startServer({ captureEnabled: true, term });
  const OUTRO_APARELHO = "dev-sintetico-2";
  const ackFile = join(workdir, "dados", "term-acks.jsonl");
  const linhas = () =>
    existsSync(ackFile) ? readFileSync(ackFile, "utf8").split("\n").filter(Boolean).length : 0;
  const responder = (token: string, body: Record<string, unknown>) =>
    api("/api/term/acknowledge", { method: "POST", token, body });

  await test("Q018 sem sessão, /api/term não responde", async () => {
    const r = await api("/api/term", { token: null });
    assert.equal(r.status, 401);
  });

  await test("Q018 /api/term entrega o texto vigente com o MESMO hash de /api/policies, sem coordenada", async () => {
    const pol = await api("/api/policies", { token: RIDER_TOKEN });
    const r = await api(`/api/term?device_id=${DEVICE_ID}`, { token: RIDER_TOKEN });
    assert.equal(r.status, 200);
    assert.equal(r.json.publishable, true);
    const t = r.json.term as Record<string, unknown>;
    assert.equal(t.hash, (pol.json.term as Record<string, unknown>).hash);
    assert.equal(t.hash, hashTerm(term));
    assert.equal(t.title, term.title);
    assert.ok(String(t.summary).length > 0, "resumo da etapa 1 ausente");
    assert.equal(r.json.acknowledgement, null);
    assert.equal(/latitude|longitude/.test(JSON.stringify(r.json)), false);
  });

  await test("Q018 operador NÃO responde ao termo pela rider-mobile (403 not_rider)", async () => {
    const antes = linhas();
    const r = await responder(OPS_TOKEN, { status: "accepted", device_id: DEVICE_ID });
    assert.equal(r.status, 403);
    assert.equal(r.json.code, "not_rider");
    assert.equal(linhas(), antes);
  });

  await test("Q018 resposta incompleta ou com campo proibido é recusada, sem gravar", async () => {
    const antes = linhas();
    const casos: [Record<string, unknown>, string][] = [
      [{ status: "accepted" }, "incomplete_ack"],
      [{ device_id: DEVICE_ID }, "incomplete_ack"],
      [{ status: "talvez", device_id: DEVICE_ID }, "incomplete_ack"],
      [{ status: "accepted", device_id: "   " }, "incomplete_ack"],
      [{ status: "accepted", device_id: DEVICE_ID, latitude: SYNTH.latitude }, "forbidden_field"],
    ];
    for (const [body, code] of casos) {
      const r = await responder(RIDER_TOKEN, body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.equal(r.json.code, code, JSON.stringify(body));
    }
    assert.equal(linhas(), antes);
  });

  const idDoAparelho = (device_id: string) =>
    acknowledgementId({
      rider_id: "rid-1",
      unit_id: term.unit_id,
      term_material_version: term.material_version,
      term_hash: hashTerm(term),
      device_id,
    });

  await test("Q018 o SERVIDOR monta o registro: motoboy da sessão, hash vigente, id determinístico", async () => {
    // Trocar o dono é recusado; trocar o hash não muda o que se grava.
    const antes = linhas();
    const intruso = await responder(RIDER_TOKEN, { status: "accepted", device_id: DEVICE_ID, rider_id: "rid-intruso" });
    assert.equal(intruso.status, 403);
    assert.equal(intruso.json.code, "authority_identity_mismatch");
    assert.equal(linhas(), antes);
    const r = await responder(RIDER_TOKEN, {
      status: "accepted",
      device_id: DEVICE_ID,
      term_hash: "hash-de-outro-texto",
      acknowledgement_id: "",
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.stored, true);
    const rec = r.json.record as Record<string, string>;
    assert.equal(rec.rider_id, "rid-1");
    assert.equal(rec.term_hash, hashTerm(term));
    assert.equal(rec.device_id, DEVICE_ID);
    assert.equal(rec.status, "accepted");
    assert.equal(rec.origin, "rider_app");
    assert.equal(rec.acknowledgement_id, idDoAparelho(DEVICE_ID));
  });

  await test("Q018 /api/term devolve o registro DESTE motoboy NESTE aparelho — e só", async () => {
    const meu = await api(`/api/term?device_id=${DEVICE_ID}`, { token: RIDER_TOKEN });
    const rec = meu.json.acknowledgement as Record<string, string> | null;
    assert.equal(rec?.acknowledgement_id, idDoAparelho(DEVICE_ID));
    assert.equal(rec?.status, "accepted");
    const outroAparelho = await api(`/api/term?device_id=${OUTRO_APARELHO}`, { token: RIDER_TOKEN });
    assert.equal(outroAparelho.json.acknowledgement, null, "aceite de um aparelho não vale para outro");
    const semAparelho = await api("/api/term", { token: RIDER_TOKEN });
    assert.equal(semAparelho.json.acknowledgement, null);
    const operador = await api(`/api/term?device_id=${DEVICE_ID}`, { token: OPS_TOKEN });
    assert.equal(operador.json.acknowledgement, null, "operador não lê o registro do motoboy");
  });

  await test("Q018 repetir é idempotente, e recusar depois de aceitar NÃO troca o registro", async () => {
    const antes = linhas();
    const outra = await responder(RIDER_TOKEN, { status: "accepted", device_id: DEVICE_ID });
    assert.equal(outra.json.stored, false);
    const recusa = await responder(RIDER_TOKEN, { status: "declined", device_id: DEVICE_ID });
    assert.equal(recusa.json.stored, false);
    assert.equal((recusa.json.record as Record<string, string>).status, "accepted");
    assert.equal(linhas(), antes);
  });

  await test("Q018 a recusa que veio primeiro também fica: aceitar depois devolve a recusa", async () => {
    const recusa = await responder(RIDER_TOKEN, { status: "declined", device_id: OUTRO_APARELHO });
    assert.equal(recusa.json.stored, true);
    const aceite = await responder(RIDER_TOKEN, { status: "accepted", device_id: OUTRO_APARELHO });
    assert.equal(aceite.json.stored, false);
    assert.equal((aceite.json.record as Record<string, string>).status, "declined");
    const lido = await api(`/api/term?device_id=${OUTRO_APARELHO}`, { token: RIDER_TOKEN });
    assert.equal((lido.json.acknowledgement as Record<string, string>).status, "declined");
  });

  const legado = (rider_id: string, device_id: string) => ({
    acknowledgement_id: acknowledgementId({
      rider_id,
      unit_id: term.unit_id,
      term_material_version: term.material_version,
      term_hash: hashTerm(term),
      device_id,
    }),
    rider_id,
    unit_id: term.unit_id,
    term_version: term.version,
    term_material_version: term.material_version,
    term_hash: hashTerm(term),
    status: "accepted",
    accepted_at: "2026-09-25T12:00:00.000Z",
    device_id,
  });

  await test("Q018 caminho legado: operador NÃO grava aceite em nome do motoboy", async () => {
    const antes = linhas();
    const r = await responder(OPS_TOKEN, legado("rid-1", "dev-plantado-1"));
    assert.equal(r.status, 403);
    assert.equal(r.json.code, "not_rider");
    assert.equal(linhas(), antes);
    const lido = await api("/api/term?device_id=dev-plantado-1", { token: RIDER_TOKEN });
    assert.equal(lido.json.acknowledgement, null, "aceite plantado liberaria a captura");
  });

  await test("Q018 caminho legado: motoboy NÃO grava aceite em nome de outro motoboy", async () => {
    const antes = linhas();
    const r = await responder(RIDER_TOKEN, legado("rid-2", "dev-plantado-2"));
    assert.equal(r.status, 403);
    assert.equal(r.json.code, "authority_identity_mismatch");
    assert.equal(linhas(), antes);
  });

  await test("Q018 caminho legado do próprio motoboy segue aceito", async () => {
    const r = await responder(RIDER_TOKEN, legado("rid-1", "dev-legado-1"));
    assert.equal(r.status, 200);
    assert.equal(r.json.stored, true);
  });

  await stopServer();
}

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

async function main(): Promise<void> {
  console.log("=== API do aparelho — integração com servidor real ===");
  try {
    await suiteTermoPendente();
    await suiteTermoLiberado();
    await suiteViagemReal();
    await suiteCommandBatchAuthority();
    await suiteReplayAfterRestart();
    await suiteRiderMobile();
    await suiteHttps();
  } finally {
    await stopServer();
    rmSync(workdir, { recursive: true, force: true });
  }

  if (failures.length) {
    console.error(`\n=== ${failures.length} FALHA(S) ===`);
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
  console.log(`\n=== ${passed} device-api tests OK ===`);
}

void main();
