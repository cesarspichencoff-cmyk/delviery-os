import assert from "node:assert/strict";
import {verifyWebConsentRead} from "../foundation/web-consent-read";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { createServer as createHttpsServer, type Server } from "node:https";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stopTestProcess } from "./test-process-shutdown";
import { verifyTripCaptureGrant, pointFitsGrant } from "../foundation/trip-capture-grant";

const ROOT = process.cwd();
const RIDER = "CHANGE_ME_RIDER_TOKEN";
const OPS = "CHANGE_ME_OPS_TOKEN";
const ADMIN = "CHANGE_ME_ADMIN_TOKEN";
const DEVICE_BEARER = "device-token-q019";
const DEVICE_TERMINAL_BEARER = "device-token-q019-terminal";
const DEVICE_GENERIC_403_BEARER = "device-token-q019-generic-403";
const DEVICE_OTHER_UNIT_BEARER = "device-token-other-synthetic-unit";
const PILOT_UNIT = "ITAIM";
// X1: outro motoboy, da MESMA unidade, num aparelho próprio e válido.
const DEVICE_OTHER_RIDER_BEARER = "device-token-q019-outro-motoboy";
const TRIP_GRANT_SECRET = "segredo-sintetico-da-concessao-de-viagem-0123456789";
const WEB_READ_SECRET="synthetic-web-read-secret-only-fixture-0123456789";
const GRANT_SECRETS = new Map([[PILOT_UNIT, TRIP_GRANT_SECRET]]);
const grantOf = (body: Record<string, unknown>) => {
  const v = verifyTripCaptureGrant(body.trip_grant, GRANT_SECRETS, new Date());
  return v.ok ? v.claims : null;
};

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createNetServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });
}

/** Autorizado na loja sem reabrir o app, ainda não autorizado, e quantas vezes a plataforma foi perguntada por cada um. */
const LATE = "dev-q019-tarde", UNBOUND = "dev-q019-espera", bound = new Set(["dev-q019", "dev-q019-outro"]), asked = new Map<string, number>();

async function startIdentity(): Promise<{ base: string; server: Server; cert:string;dir:string }> {
  const dir=mkdtempSync(join(tmpdir(),"capture-identity-tls-"));
  const key=join(dir,"key.pem"),cert=join(dir,"cert.pem");
  for(const exe of ["openssl","C:/Program Files/Git/usr/bin/openssl.exe","C:/Program Files/Git/mingw64/bin/openssl.exe"]){const q=spawnSync(exe,["req","-x509","-newkey","rsa:2048","-nodes","-keyout",key,"-out",cert,"-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1"],{windowsHide:true,encoding:"utf8",env:{...process.env,MSYS_NO_PATHCONV:"1",MSYS2_ARG_CONV_EXCL:"*"}});if(q.status===0&&existsSync(cert))break;}
  if(!existsSync(cert)){rmSync(dir,{recursive:true,force:true});throw Error("openssl missing");}
  const port = await freePort();
  const server = createHttpsServer({key:readFileSync(key),cert:readFileSync(cert)},(req, res) => {
    if(req.url==="/api/device/location-authority"&&req.method==="GET"){
      if(req.headers["x-entregas-purpose"]==="web_consent") {
        const c=verifyWebConsentRead(String(req.headers.authorization??"").replace(/^Bearer\s+/,""),new Map([[PILOT_UNIT,WEB_READ_SECRET]]),new Date());
        if(!c||c.actor_id!=="rid-1"||c.unit_id!==PILOT_UNIT){res.writeHead(403);return res.end("{}");}
        asked.set(c.device_id,(asked.get(c.device_id)??0)+1);
        if(!bound.has(c.device_id)){res.writeHead(403);return res.end(JSON.stringify({ok:false,code:"web_consent_device_not_bound"}));}
        res.writeHead(200,{"content-type":"application/json"});return res.end(JSON.stringify({ok:true,authority_version:"location-authority@1",state:"not_withdrawn",unit_id:c.unit_id,rider_id:c.actor_id,device_id:c.device_id}));
      }
      const other=req.headers.authorization==="Bearer "+DEVICE_OTHER_RIDER_BEARER;
      if(!other&&req.headers.authorization!=="Bearer "+DEVICE_BEARER){res.writeHead(401);return res.end("{}");}
      res.writeHead(200,{"content-type":"application/json"});return res.end(JSON.stringify({ok:true,authority_version:"location-authority@1",state:"not_withdrawn",unit_id:PILOT_UNIT,rider_id:other?"rid-2":"rid-1",device_id:other?"dev-q019-rid2":"dev-q019"}));
    }
    if (req.url === "/api/device/identity" && req.method === "GET") {
      if (req.headers.authorization === `Bearer ${DEVICE_OTHER_UNIT_BEARER}`) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          ok: true, device_id: "dev-other-synthetic", unit_id: "UNIT_FICTICIA_NEGADA", actor_id: "rid-1",
        }));
        return;
      }
      if (req.headers.authorization === `Bearer ${DEVICE_OTHER_RIDER_BEARER}`) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, device_id: "dev-q019-rid2", unit_id: PILOT_UNIT, actor_id: "rid-2" }));
        return;
      }
      if (req.headers.authorization === `Bearer ${DEVICE_TERMINAL_BEARER}`) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(JSON.stringify({ instrucao: "parar_e_avisar", humano: "revogado" }));
        return;
      }
      if (req.headers.authorization === `Bearer ${DEVICE_GENERIC_403_BEARER}`) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(JSON.stringify({ human: "forbidden intermediario" }));
        return;
      }
      if (req.headers.authorization !== `Bearer ${DEVICE_BEARER}`) {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ instrucao: "renovar_e_repetir" }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        ok: true, device_id: "dev-q019", unit_id: PILOT_UNIT, actor_id: "rid-1",
      }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return { base: `https://127.0.0.1:${port}`, server,cert,dir };
}

interface Pilot { base: string; proc: ChildProcess; dir: string; log: string[] }

async function startPilot(platformBase: string,caCert:string): Promise<Pilot> {
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), "capture-http-"));
  const marca = "SEM VALOR LEGAL — APENAS TESTE SIMULADO";
  const termPath = join(dir, "term.json");
  const flagsPath = join(dir, "gps-flags.json");
  writeFileSync(termPath, JSON.stringify({
    version: "0.0.0-q019",
    material_version: "q019-1",
    unit_id: PILOT_UNIT,
    title: marca,
    body: marca,
    effective_date: marca,
    controller: {
      legal_name: marca,
      cnpj: marca,
      contact_channel: marca,
      contact_owner: marca,
    },
    retention: {
      operational_event_days: 1,
      detailed_point_days: 1,
      after_expiry: "delete",
    },
    access_roles: ["despacho_autorizado"],
    language: "pt-BR",
    approved: true,
  }), "utf8");
  writeFileSync(flagsPath, JSON.stringify({
    gps_capture_enabled: true,
    offline_queue_enabled: true,
    persistent_outbox_enabled: true,
  }), "utf8");
  const env = {
    ...process.env,
    ENTREGAS_UI_PORT: String(port),
    ENTREGAS_PILOT_CONFIG: "config/entregas-pilot.example.json",
    ENTREGAS_DATA_DIR: join(dir, "data"),
    ENTREGAS_PLATFORM_URL: platformBase,
    NODE_EXTRA_CA_CERTS:caCert,
    ENTREGAS_PLATFORM_READ_SECRET:WEB_READ_SECRET,
    ENTREGAS_TERM_CONFIG: termPath,
    ENTREGAS_GPS_FLAGS_CONFIG: flagsPath,
    ENTREGAS_LABORATORIO: "1",
    ENTREGAS_TRIP_GRANT_SECRET: TRIP_GRANT_SECRET,
  };
  delete (env as Record<string, string | undefined>).ENTREGAS_BIND;
  delete (env as Record<string, string | undefined>).ENTREGAS_HTTPS;
  const pilotJs = join(ROOT, "dist", "tools", "entregas_pilot_server.js");
  const proc = spawn(process.execPath, [pilotJs], {
    cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], windowsHide:true, detached: process.platform!=="win32",
  });
  const log: string[] = [];
  proc.stdout?.on("data", (d) => log.push(String(d)));
  proc.stderr?.on("data", (d) => log.push(String(d)));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return { base, proc, dir, log };
    } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`piloto não subiu: ${log.join("").slice(-500)}`);
}

async function post(base: string, token: string, path: string, body: unknown) {
  const r = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() as Record<string, unknown> };
}

async function command(base: string, token: string, body: Record<string, unknown>) {
  return post(base, token, "/api/command", body);}

async function capture(base: string, tripId: string, bearer = DEVICE_BEARER) {
  const r = await fetch(`${base}/api/device/capture-state?trip_id=${encodeURIComponent(tripId)}`, {
    headers: { authorization: `Bearer ${bearer}` },
  });
  return { status: r.status, body: await r.json() as Record<string, unknown> };
}

async function main() {
  const identity = await startIdentity();
  const pilot = await startPilot(identity.base,identity.cert);
  const trip = "Q019-HTTP-1";
  const now = new Date().toISOString();
  try {
    // A gerência vê quem já foi autorizado, mesmo com o app fechado desde antes.
    const read = async (path: string, token: string) => { const r = await fetch(pilot.base + path, { headers: { authorization: `Bearer ${token}` } }); return { status: r.status, body: await r.json() as Record<string, unknown> }; };
    const listed = async () => ((await read("/api/snapshot", ADMIN)).body.phones as Array<{ device_id: string; state: string; last_seen: string }>).sort((a, b) => a.device_id < b.device_id ? -1 : 1);
    for (const device of [LATE, UNBOUND]) {
      const r = await read(`/api/term?device_id=${device}&device_proof=${"a".repeat(64)}`, RIDER);
      assert.deepEqual([r.status, r.body.code], [503, "device_not_authorized"]);
    }
    for (const token of [RIDER, OPS]) assert.equal((await read("/api/snapshot", token)).body.phones, undefined, "a lista de celulares é da gerência");
    bound.add(LATE);
    assert.equal(asked.get(LATE), 1, "só o próprio celular perguntou até aqui");
    const first = await listed();
    assert.deepEqual(first.map(p => [p.device_id, p.state]), [[UNBOUND, "waiting"], [LATE, "waiting"]], "a tela não espera a plataforma responder");
    let noticed = first;
    for (let i = 0; i < 50 && noticed[1].state === "waiting"; i++) { await new Promise(r => setTimeout(r, 50)); noticed = await listed(); }
    assert.deepEqual(noticed.map(p => [p.device_id, p.state, p.last_seen]), [[UNBOUND, "waiting", first[0].last_seen], [LATE, "authorized", first[1].last_seen]], "ninguém viu esse celular de novo: a hora do último contato não muda");
    for (let i = 0; i < 5; i++) await listed();
    assert.deepEqual([asked.get(LATE), asked.get(UNBOUND)], [2, 2], "perguntou à plataforma a cada leitura da tela");

    const ready = await post(pilot.base, OPS, "/api/ready-order", {
      order_ref: `P-${trip}`, label: "Pedido Q019",
    });
    assert.equal(ready.status, 200);

    const created = await command(pilot.base, OPS, {
      type: "CreateTrip", command_id: `create-${trip}`, occurred_at: now,
      unit_id: PILOT_UNIT, trip_id: trip, courier_actor_id: "rid-1",
      deliveries: [{ delivery_id: `D-${trip}`, order_ref: `P-${trip}` }],
      actor: { actor_id: "ops-console-1", role: "operador_expedicao" },
    });
    assert.equal((created.body.result as { ok?: boolean })?.ok, true);

    const departed = await command(pilot.base, RIDER, {
      type: "ConfirmTripDeparture", command_id: `depart-${trip}`,      occurred_at: new Date().toISOString(), unit_id: PILOT_UNIT, trip_id: trip,
      actor: { actor_id: "rid-1", role: "motoboy_interno" },
    });
    assert.equal((departed.body.result as { ok?: boolean })?.ok, true);

    const semAceite = await capture(pilot.base, trip);
    assert.equal(semAceite.status, 200);
    assert.equal(semAceite.body.capture, false);
    assert.equal(semAceite.body.reason, "term_not_acknowledged");
    assert.equal(semAceite.body.trip_grant, null, "concessão emitida sem aceite do termo");

    const ackOutroAparelho = await post(pilot.base, RIDER, "/api/term/acknowledge", {
      status: "accepted",
      device_id: "dev-q019-outro",
    });
    assert.equal(ackOutroAparelho.status, 200);
    const aindaSemAceite = await capture(pilot.base, trip);
    assert.equal(aindaSemAceite.body.capture, false);
    assert.equal(aindaSemAceite.body.reason, "term_not_acknowledged");

    const ack = await post(pilot.base, RIDER, "/api/term/acknowledge", {
      status: "accepted",
      device_id: "dev-q019",
    });
    assert.equal(ack.status, 200);

    const on = await capture(pilot.base, trip);
    assert.equal(on.status, 200);
    assert.equal(on.body.capture, true);
    // X1, lado do piloto: a concessão prende unidade, motoboy, aparelho e viagem.
    const aberta = grantOf(on.body);
    assert.ok(aberta, "viagem do próprio motoboy, captura liberada, e nenhuma concessão válida");
    assert.deepEqual([aberta.unit_id, aberta.actor_id, aberta.device_id, aberta.trip_id], [PILOT_UNIT, "rid-1", "dev-q019", trip]);
    assert.ok(aberta.window_end * 1000 > Date.now(), "viagem aberta com janela já fechada");

    // Outro motoboy, aparelho válido, mesma unidade, pedindo a viagem de rid-1.
    const intruso = await capture(pilot.base, trip, DEVICE_OTHER_RIDER_BEARER);
    assert.equal(intruso.status, 200);
    assert.equal(intruso.body.capture, false);
    assert.equal(intruso.body.reason, "trip_not_bound_to_device");
    assert.equal(intruso.body.trip_grant ?? null, null, "o piloto concedeu a viagem de rid-1 ao aparelho de rid-2");
    const inexistente = await capture(pilot.base, "TRIP-FICTICIA-AUSENTE");
    assert.equal(inexistente.body.trip_grant ?? null, null, "concessão para viagem que não existe");

    // A identidade atestada ainda deve pertencer ao alvo fixo do aplicativo.
    // Mesmo uma viagem inexistente nao pode ser consultada antes dessa guarda.
    for (const tripId of [trip, "TRIP-FICTICIA-AUSENTE"]) {
      const otherUnit = await capture(pilot.base, tripId, DEVICE_OTHER_UNIT_BEARER);
      assert.equal(otherUnit.status, 200);
      assert.equal(otherUnit.body.capture, false);
      assert.equal(otherUnit.body.reason, "device_unit_not_allowed");
      assert.equal(otherUnit.body.trip_id, tripId);
    }

    const generic403 = await capture(pilot.base, trip, DEVICE_GENERIC_403_BEARER);
    assert.equal(generic403.status, 503);
    assert.equal(generic403.body.unknown, true);

    const terminal = await capture(pilot.base, trip, DEVICE_TERMINAL_BEARER);
    assert.equal(terminal.status, 410);
    assert.equal(terminal.body.terminal, true);

    const closed = await command(pilot.base, ADMIN, {
      type: "CloseTripManually", command_id: `close-${trip}`,
      occurred_at: new Date().toISOString(), unit_id: PILOT_UNIT, trip_id: trip,
      reason: "Q019 prova HTTP",
      actor: { actor_id: "admin-1", role: "gerente" },
    });
    assert.equal((closed.body.result as { ok?: boolean })?.ok, true);

    const off = await capture(pilot.base, trip);
    assert.equal(off.status, 200);
    assert.equal(off.body.capture, false);
    assert.equal(off.body.reason, "trip_not_active");
    // Encerrada continua DELE: a janela fecha no encerramento — a fila offline da
    // viagem sobe, ponto novo depois do fim não.
    const fechada = grantOf(off.body);
    assert.ok(fechada, "viagem encerrada sem concessão: a fila offline dela ficaria presa");
    assert.ok(fechada.window_end * 1000 <= Date.now() + 1000, "janela da viagem encerrada continua aberta");
    assert.equal(pointFitsGrant(Date.now() + 10 * 60_000, Date.now() + 10 * 60_000, fechada), false, "ponto depois do fim cabe na janela");
    assert.equal(pointFitsGrant(fechada.window_end * 1000 - 60_000, Date.now() + 3600_000, fechada), true, "ponto da viagem não cabe na janela");
    const intrusoFechada = await capture(pilot.base, trip, DEVICE_OTHER_RIDER_BEARER);
    assert.equal(intrusoFechada.body.trip_grant ?? null, null, "viagem encerrada de rid-1 concedida a rid-2");

    // Esquecida aberta: saiu há 4 h e não registrou mais nada. O celular para, e o que ele guardou da viagem ainda sobe.
    const lost = `${trip}-ESQUECIDA`, ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
    const did = async (type: string, at: string, more: Record<string, unknown> = {}, token = RIDER) => {
      const r = await command(pilot.base, token, { type, command_id: `${type}-${lost}`, occurred_at: at, unit_id: PILOT_UNIT, trip_id: lost, ...more });
      assert.equal((r.body.result as { ok?: boolean })?.ok, true, `${type}: ${JSON.stringify(r.body.result)}`);
      return (r.body.snapshot as { trips: Array<{ trip_id: string; left_open?: string }> }).trips.find(t => t.trip_id === lost)?.left_open; // o que as telas leem
    };
    const window = (b: Record<string, unknown>) => { const g = grantOf(b); assert.ok(g, "viagem dele sem concessão: a fila offline ficaria presa"); return (Date.now() - g.window_end * 1000) / 3600_000; };
    const near = (value: number, expected: number, what: string) => assert.ok(Math.abs(value - expected) < 0.02, `${what}: ${value}`);
    await post(pilot.base, OPS, "/api/ready-order", { order_ref: `P-${lost}`, label: "Pedido esquecido" });
    await did("CreateTrip", ago(4.1), { courier_actor_id: "rid-1", deliveries: [{ delivery_id: `D-${lost}`, order_ref: `P-${lost}` }] }, OPS);
    assert.match(await did("ConfirmTripDeparture", ago(4)) ?? "", /às \d\d:\d\d$/);
    const forgotten = await capture(pilot.base, lost);
    assert.deepEqual([forgotten.status, forgotten.body.capture, forgotten.body.reason], [200, false, "trip_left_open"], "o GPS seguiu ligado numa viagem sem registro há 4 h");
    near(window(forgotten.body), 1, "a janela tinha de fechar 3 h depois da saída");
    assert.equal((await capture(pilot.base, lost, DEVICE_OTHER_RIDER_BEARER)).body.trip_grant ?? null, null);
    // Ele registra: está na rua de novo. Avisa a volta há uma hora e pouco e não registra a chegada: para outra vez.
    assert.equal(await did("ConfirmDelivery", ago(2), { delivery_id: `D-${lost}` }), undefined, "registrou há 2 h: está na rua, e as telas diziam que ficou aberta");
    assert.deepEqual(await capture(pilot.base, lost).then(r => [r.body.capture, r.body.reason]), [true, null]);
    assert.match(await did("StartTripReturn", ago(1.5)) ?? "", /às \d\d:\d\d$/);
    const back = await capture(pilot.base, lost);
    assert.deepEqual([back.body.capture, back.body.reason], [false, "trip_left_open"], "avisou a volta e o GPS seguiu até em casa");
    near(window(back.body), 0.5, "a janela tinha de fechar 1 h depois do aviso de volta");
    assert.equal(await did("CloseTripManually", new Date().toISOString(), { reason: "Q019 prova HTTP, dia seguinte" }, ADMIN), undefined, "encerrada não está aberta");
    const after = await capture(pilot.base, lost);
    assert.equal(after.body.reason, "trip_not_active");
    near(window(after.body), 0.5, "encerrar depois abriu a janela de novo");

    console.log("CAPTURE_CONTROL_HTTP: 8/8 PASS + X1 PILOTO 6/6 + ESQUECIDA 6/6 + CELULAR JÁ AUTORIZADO 1/1");
  } finally {
    await stopTestProcess(pilot.proc);
    rmSync(pilot.dir, { recursive: true, force: true });
    await new Promise<void>((resolve) => identity.server.close(() => resolve()));
    rmSync(identity.dir,{recursive:true,force:true});
  }
}
void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
