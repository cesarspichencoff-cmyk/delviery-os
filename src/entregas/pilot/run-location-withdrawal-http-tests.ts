/**
 * X1 — a rota de concessões do piloto pela credencial DELEGADA (pt1).
 *
 * Piloto real (dist/) com chave pública de delegação, plataforma falsa em HTTPS
 * (a autorização delegada exige HTTPS) com certificado de bancada gerado na hora,
 * credenciais pt1 assinadas com a chave privada que só o teste tem. Prova que:
 * o motoboy recebe a concessão da PRÓPRIA viagem; outro motoboy recebe nulo;
 * viagem sem saída recebe nulo; sem pt1, ou com o token da plataforma, nada sai.
 * Sintético: viagens, motoboys e aparelhos fabricados.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, sign, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createServer as createHttpsServer, type Server } from "node:https";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stopTestProcess } from "./test-process-shutdown";
import { acknowledgementId, ACK_SCHEMA_VERSION } from "../consent/acknowledgement";
import { hashTerm, type LocationTerm } from "../consent/term";
import { tratarIdentidadeDelegadaPiloto, tratarIdentidadeDelegadaTermo } from "../../platform/runtime/rota-identidade-delegada-piloto";
import { tratarDelegacaoTermo } from "../../platform/runtime/rota-delegacao-piloto";
import { emitirToken } from "../../platform/auth/device-token";
import { tratarRetiradaLocalizacao } from "../../platform/runtime/rota-retirada-localizacao";
import type { SqlClient, SqlRow } from "../../platform/persistence/sql-client";
import {
  PILOT_DELEGATION_AUDIENCE, PILOT_DELEGATION_ISSUER, PILOT_DELEGATION_SCOPE, PILOT_DELEGATION_VERSION,
} from "./delegated-authorization";

const ROOT = process.cwd();
const RIDER = "CHANGE_ME_RIDER_TOKEN";
const OPS = "CHANGE_ME_OPS_TOKEN";
const UNIT = "ITAIM";
const KID = "kid-x1-teste";
const SECRET = "segredo-sintetico-da-concessao-de-viagem-0123456789";
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
let revoked = false;
const registry = { find: async (id: string) => id === "dev-r1" ? { state: revoked ? "revoked" as const : "active" as const, device_id:id,actor_id:"rid-1",unit_id:UNIT,role:"motoboy_interno" } : null };
const secret = "synthetic-platform-only-secret".padEnd(55,"x");

function pt1(device_id: string, actor_id: string): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = { v: PILOT_DELEGATION_VERSION, iss: PILOT_DELEGATION_ISSUER, aud: PILOT_DELEGATION_AUDIENCE,
    scope: PILOT_DELEGATION_SCOPE, kid: KID, jti: randomBytes(12).toString("base64url"),
    device_id, actor_id, unit_id: UNIT, role: "motoboy_interno", iat: now, nbf: now, exp: now + 120 };
  const unsigned = "pt1." + Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  return unsigned + "." + sign(null, Buffer.from(unsigned, "utf8"), privateKey).toString("base64url");
}

const freePort = () => new Promise<number>((resolve) => {
  const s = createNetServer();
  s.listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => resolve(p)); });
});

function tlsDeBancada(dir: string): { key: string; cert: string } | null {
  for (const exe of ["openssl", "C:/Program Files/Git/usr/bin/openssl.exe", "C:/Program Files/Git/mingw64/bin/openssl.exe"]) {
    const r = spawnSync(exe, ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem"),
      "-days", "1", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1"],
      { windowsHide:true, encoding: "utf8", env: { ...process.env, MSYS_NO_PATHCONV: "1", MSYS2_ARG_CONV_EXCL: "*" } });
    if (r.status === 0 && existsSync(join(dir, "c.pem"))) return { key: join(dir, "k.pem"), cert: join(dir, "c.pem") };
  }
  return null;
}

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "native-term-pt1-"));
  const tls = tlsDeBancada(dir);
  if (!tls) { console.log("PULADO EM VOZ ALTA: openssl ausente — a rota de concessões por pt1 NAO foi exercitada"); process.exit(1); }
  // Real route logic with synthetic registry and explicit simulated SQL authority.
  let storageFailed = false;
  let stored: SqlRow | null = null;
  const sql: SqlClient = {query: async <T extends SqlRow>(statement:string,params?:readonly unknown[]):Promise<T[]>=>{
    assert.match(statement,/identity\.record_location_withdrawal/);
    assert.equal(params?.[0],UNIT);assert.equal(params?.[1],"rid-1");assert.equal(params?.[2],"dev-r1");
    if(storageFailed)throw Error("synthetic storage failure");
    stored ??= {withdrawal_id:params?.[3],device_id:params?.[2],withdrawn_at:new Date()};
    return [stored as T];
  }};
  const plataforma: Server = createHttpsServer({ key: readFileSync(tls.key), cert: readFileSync(tls.cert) }, async (req, res) => {
    if ((req.url === "/api/device/pilot-term-identity" || req.url === "/api/device/pilot-identity") && req.method === "GET") {
      const result = await (req.url === "/api/device/pilot-term-identity" ? tratarIdentidadeDelegadaTermo : tratarIdentidadeDelegadaPiloto)(req.headers.authorization, String(req.headers["x-entregas-unit"]||""),{key_id:KID,public_key:publicKey,registry,now:()=>new Date()});
      res.writeHead(result.status,{"content-type":"application/json"});
      return res.end(JSON.stringify(result.corpo));
    }
    if(req.url==="/api/device/location-authority"&&req.method==="GET") {
      const purpose=req.headers["x-entregas-purpose"];
      const verifier=purpose==="event"?tratarIdentidadeDelegadaPiloto:tratarIdentidadeDelegadaTermo;
      const verified=await verifier(req.headers.authorization,String(req.headers["x-entregas-unit"]||""),{key_id:KID,public_key:publicKey,registry,now:()=>new Date()});
      if(verified.status!==200){res.writeHead(verified.status,{"content-type":"application/json"});return res.end(JSON.stringify(verified.corpo));}
      const i=verified.corpo;
      res.writeHead(200,{"content-type":"application/json"});return res.end(JSON.stringify({ok:true,authority_version:"location-authority@1",state:stored?"withdrawn":"not_withdrawn",unit_id:i.unit_id,rider_id:i.actor_id,device_id:i.device_id}));
    }
    if(req.url === "/api/device/location-withdrawal" && req.method === "POST") {
      let raw=""; for await (const chunk of req) raw+=String(chunk);
      const result=await tratarRetiradaLocalizacao(req.headers.authorization,String(req.headers["x-entregas-unit"]||""),JSON.parse(raw),{key_id:KID,public_key:publicKey,registry,now:()=>new Date(),sql});
      res.writeHead(result.status,{"content-type":"application/json"});return res.end(JSON.stringify(result.corpo));
    }
    res.writeHead(404); res.end();
  });
  const portaPlataforma = await freePort();
  await new Promise<void>((r) => plataforma.listen(portaPlataforma, "127.0.0.1", r));

  const port = await freePort();
  const marca = "SEM VALOR LEGAL — APENAS TESTE SIMULADO";
  writeFileSync(join(dir, "term.json"), JSON.stringify({ version: "0.0.0-x1", material_version: "x1-1", unit_id: UNIT, title: marca, body: marca,
    effective_date: marca, controller: { legal_name: marca, cnpj: marca, contact_channel: marca, contact_owner: marca },
    retention: { operational_event_days: 1, detailed_point_days: 1, after_expiry: "delete" },
    access_roles: ["despacho_autorizado"], language: "pt-BR", approved: true }));
  writeFileSync(join(dir, "flags.json"), JSON.stringify({ gps_capture_enabled: true, offline_queue_enabled: true, persistent_outbox_enabled: true }));
  const env: NodeJS.ProcessEnv = { ...process.env, ENTREGAS_UI_PORT: String(port), ENTREGAS_PILOT_CONFIG: "config/entregas-pilot.example.json",
    ENTREGAS_DATA_DIR: join(dir, "data"), ENTREGAS_PLATFORM_URL: `https://127.0.0.1:${portaPlataforma}`,
    ENTREGAS_TERM_CONFIG: join(dir, "term.json"), ENTREGAS_GPS_FLAGS_CONFIG: join(dir, "flags.json"), ENTREGAS_LABORATORIO: "1",
    ENTREGAS_TRIP_GRANT_SECRET: SECRET, NODE_EXTRA_CA_CERTS: tls.cert,
    ENTREGAS_PILOT_DELEGATION_PUBLIC_KEY_B64: Buffer.from(publicKey.export({ type: "spki", format: "pem" }) as string).toString("base64"),
    ENTREGAS_PILOT_DELEGATION_KEY_ID: KID };
  for (const k of ["ENTREGAS_BIND", "ENTREGAS_HTTPS", "ENTREGAS_USERS", "ENTREGAS_STORAGE_BACKEND"]) delete env[k];
  const proc: ChildProcess = spawn(process.execPath, [join(ROOT, "dist", "tools", "entregas_pilot_server.js")],
    // Grupo próprio (fora do Windows): é o que deixa a limpeza encerrar o piloto e os filhos dele.
    { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, detached: process.platform !== "win32" });
  const log: string[] = [];
  proc.stdout?.on("data", (d) => log.push(String(d)));
  proc.stderr?.on("data", (d) => log.push(String(d)));
  const base = `http://127.0.0.1:${port}`;
  let ok = 0;
  const prova = async (nome: string, fn: () => Promise<void>) => { await fn(); ok += 1; console.log("PASS " + nome); };
  const pedir = async (auth: string | null, trip_ids: unknown) => {
    const r = await fetch(base + "/api/device/trip-grants", { method: "POST",
      headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) }, body: JSON.stringify({ trip_ids }) });
    return { status: r.status, body: (await r.json()) as Record<string, any> };
  };
  const cmd = async (token: string, body: Record<string, unknown>) => {
    const r = await fetch(base + "/api/command", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    return (await r.json()) as Record<string, any>;
  };
  try {
    let subiu = false;
    for (let i = 0; i < 100 && !subiu; i++) { try { subiu = (await fetch(base + "/api/health")).ok; } catch { /* subindo */ } if (!subiu) await new Promise((r) => setTimeout(r, 200)); }
    if (!subiu) throw new Error("piloto não subiu: " + log.join("").slice(-500));
    const term=JSON.parse(readFileSync(join(dir,"term.json"),"utf8")) as LocationTerm;
    const hash=hashTerm(term);
    const input={acknowledgement_id:acknowledgementId({rider_id:"rid-1",device_id:"dev-r1",unit_id:UNIT,term_material_version:term.material_version,term_hash:hash}),rider_id:"rid-1",device_id:"dev-r1",unit_id:UNIT,term_version:term.version,term_material_version:term.material_version,term_hash:hash,status:"accepted",accepted_at:new Date().toISOString(),app_version:"LAB",language:term.language,origin:"rider_app",correlation_id:"LAB-TERM",schema_version:ACK_SCHEMA_VERSION};
    const platformToken=emitirToken({device_id:"dev-r1",actor_id:"rid-1",unit_id:UNIT,issued_by:"LAB",agora:new Date(),validade_s:300,segredo:secret}).token;
    const issuance=await tratarDelegacaoTermo("Bearer "+platformToken,{platform_secret:secret,private_key:privateKey,key_id:KID,registry,now:()=>new Date()});
    assert.equal(issuance.status,200); const token=String((issuance.corpo as any).pilot_token);
    const ack=async (auth:string|null,body:Record<string,unknown>=input)=>{const rr=await fetch(base+"/api/term/acknowledge-native",{method:"POST",headers:{"content-type":"application/json",...(auth?{authorization:auth}:{})},body:JSON.stringify(body)});return {status:rr.status,body:await rr.json() as any}};
    const bearer="Bearer "+token;
    await prova("native route requires specific bearer",async()=>{assert.equal((await ack(null)).status,401);assert.equal((await ack("Bearer "+platformToken)).status,401);assert.equal((await ack("Bearer "+pt1("dev-r1","rid-1"))).status,401)});
    await prova("wrong unit actor or device blocked",async()=>{for(const key of ["rider_id","device_id","unit_id"])assert.equal((await ack(bearer,{...input,[key]:"OTHER"})).status,403)});
    await prova("invalid decision blocked",async()=>assert.equal((await ack(bearer,{...input,status:"unknown"})).status,400));
    await prova("stale version or hash blocked",async()=>{assert.equal((await ack(bearer,{...input,term_hash:"OTHER"})).status,409);assert.equal((await ack(bearer,{...input,term_version:"OTHER"})).status,409)});
    await prova("first authenticated write yields exact receipt",async()=>{const z=await ack(bearer);assert.equal(z.status,200,JSON.stringify(z.body));assert.equal(z.body.record.rider_id,"rid-1");assert.equal(z.body.record.device_id,"dev-r1");assert.equal(z.body.record.status,"accepted");assert.equal(z.body.receipt.recibo,input.acknowledgement_id);assert.equal(z.body.stored,true)});
    await prova("identical retry returns original receipt",async()=>{const z=await ack(bearer);assert.equal(z.status,200);assert.equal(z.body.stored,false);assert.equal(z.body.receipt.recibo,input.acknowledgement_id)});
    await prova("opposite decision cannot overwrite original",async()=>assert.equal((await ack(bearer,{...input,status:"declined"})).status,409));
    await prova("revoked device refused online after issue",async()=>{revoked=true;assert.equal((await ack(bearer)).status,403);revoked=false});
    await prova("term token cannot authorize event route",async()=>{const z=await fetch(base+"/api/events/batch",{method:"POST",headers:{"content-type":"application/json",authorization:bearer},body:JSON.stringify({events:[]})});assert.equal(z.status,401)});
    const eventBearer="Bearer "+pt1("dev-r1","rid-1");
    const withdraw=async(auth:string|null,body:unknown={withdraw:true})=>{const z=await fetch(base+"/api/term/withdraw-native",{method:"POST",headers:{"content-type":"application/json",...(auth?{authorization:auth}:{})},body:JSON.stringify(body)});return {status:z.status,body:await z.json() as any}};
    const order=await fetch(base+"/api/ready-order",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+OPS},body:JSON.stringify({order_ref:"LAB-WITHDRAW-ORDER",label:"Pedido sintético"})});
    assert.equal(order.status,200);
    const trip=await cmd(OPS,{type:"CreateTrip",command_id:"LAB-WITHDRAW-CREATE",occurred_at:new Date().toISOString(),unit_id:UNIT,trip_id:"LAB-WITHDRAW-TRIP",courier_actor_id:"rid-1",deliveries:[{delivery_id:"LAB-WITHDRAW-DELIVERY",order_ref:"LAB-WITHDRAW-ORDER"}],actor:{actor_id:"ops-console-1",role:"operador_expedicao"}});
    assert.equal(trip.result?.ok,true);
    const departure=await cmd(RIDER,{type:"ConfirmTripDeparture",command_id:"LAB-WITHDRAW-DEPARTURE",occurred_at:new Date().toISOString(),unit_id:UNIT,trip_id:"LAB-WITHDRAW-TRIP",actor:{actor_id:"rid-1",role:"motoboy_interno"}});
    assert.equal(departure.result?.ok,true);
    await prova("active trip can obtain grant before withdrawal",async()=>{const z=await pedir(eventBearer,["LAB-WITHDRAW-TRIP"]);assert.equal(z.status,200);assert.ok(z.body.grants["LAB-WITHDRAW-TRIP"])});
    const ackPath=join(dir,"data","term-acks.jsonl"),before=readFileSync(ackPath,"utf8");
    await prova("withdrawal cannot be implicit or use event credential",async()=>{assert.equal((await withdraw(null)).status,401);assert.equal((await withdraw(eventBearer)).status,401);assert.equal((await withdraw(bearer,{})).status,400);assert.equal((await withdraw(bearer,{withdraw:true,rider_id:"OTHER"})).status,400)});
    await prova("remote storage failure blocks locally but does not confirm",async()=>{storageFailed=true;try{const z=await withdraw(bearer);assert.equal(z.status,503);assert.equal(z.body.ok,false);assert.equal(stored,null);const g=await pedir(eventBearer,["LAB-WITHDRAW-TRIP"]);assert.equal(g.body.grants["LAB-WITHDRAW-TRIP"],null);}finally{storageFailed=false}});
    await prova("authorized withdrawal persists without rewriting acceptance",async()=>{const z=await withdraw(bearer);assert.equal(z.status,200);assert.equal(z.body.capture,false);assert.equal(z.body.rider_id,"rid-1");assert.equal(readFileSync(ackPath,"utf8"),before)});
    await prova("duplicate withdrawal returns same receipt",async()=>{const x=await withdraw(bearer),y=await withdraw(bearer);assert.equal(x.status,200);assert.deepEqual(x.body,y.body);assert.equal(readFileSync(join(dir,"data","location-withdrawals.jsonl"),"utf8").trim().split("\n").length,1)});
    await prova("old native and legacy acceptance cannot restart capture",async()=>{assert.equal((await ack(bearer)).status,409);const z=await fetch(base+"/api/term/acknowledge",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+RIDER},body:JSON.stringify({status:"accepted"})});assert.equal(z.status,409);assert.equal(readFileSync(ackPath,"utf8"),before)});
    await prova("active trip cannot get new grant after withdrawal",async()=>{const z=await pedir(eventBearer,["LAB-WITHDRAW-TRIP"]);assert.equal(z.status,200);assert.equal(z.body.grants["LAB-WITHDRAW-TRIP"],null)});
    await prova("operational trip remains active",async()=>{const z=await fetch(base+"/api/snapshot",{headers:{authorization:"Bearer "+RIDER}});assert.equal(z.status,200);const body=await z.json() as any;const text=JSON.stringify(body);assert.ok(text.includes("LAB-WITHDRAW-TRIP"));assert.ok(text.includes("em_rota"))});
    console.log("WITHDRAWAL_REAL_SERVER_PASS",ok);

  } finally {
    await stopTestProcess(proc);
    plataforma.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  // Na CI, a falha vira anotação pública (sem segredo: só a mensagem do teste).
  if (process.env.GITHUB_ACTIONS === "true")
    console.log("::error title=X1 rota delegada::" + String((e as Error)?.message ?? e).split(/\r?\n/).slice(0, 4).join(" | ").slice(0, 900).replace(/%/g, "%25"));
  process.exit(1);
});
