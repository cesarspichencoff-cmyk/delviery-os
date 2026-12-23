import { isOperationalRef, type OperationalStop } from "./operational-stops";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DomainEvent } from "../foundation/types";
import { LocalRoadNetwork, readLocalRoadNetwork, type Point } from "../foundation/dispatch-local-roads";
import { optimizeDispatchRoute, validDispatchRoute, type DispatchRoutePlan } from "../foundation/dispatch-route-plan";

const ITAIM_STORE: Point = [-23.5826319, -46.6784965];
const HANDLING_SECONDS = 180;
const PREVIEW_VALID_MS = 30 * 60_000;
const ACTIVE_DESTINATION_MS = 24 * 60 * 60_000;

type RouteInput = { order_ref: string; destination: string; due_minutes?: number };
/** Espera e tempo na porta por pedido, apurados no SERVIDOR; nunca vêm do corpo da requisição. */
export type StopFacts = ReadonlyMap<string, { waited_seconds?: number; handling_seconds?: number }>;
type PreviewFailure = { ok: false; status: number; human: string; orders?: string[] };
type PaymentBrief = {name:string|null;address:string;payment:"online"|"pix"|"levar_maquina"|"dinheiro"|null; forma_pagamento?:string|null; pagamento_online?:boolean|null; valor_pedido?:number|null; contato?:string|null; observacao_entrega?:string|null};
type RouteBrief = PaymentBrief & {route:string};
function privateBrief(brief:RouteBrief, address=brief.address):PaymentBrief {return {name:brief.name,address,payment:brief.payment,forma_pagamento:brief.forma_pagamento??null,pagamento_online:brief.pagamento_online??null,valor_pedido:brief.valor_pedido??null,contato:brief.contato??null,observacao_entrega:brief.observacao_entrega??null};}

type ActiveDestination = { order_ref: string; destination: string; neemo?: PaymentBrief; operational?: {purpose:OperationalStop["purpose"];label:string;note:string} };
type ActiveDestinations = { expires_at: number; stops: ActiveDestination[] };

function readyInput(input: unknown, eligible: Set<string>, maxStops: number): RouteInput[] | null {
  if (typeof input !== "object" || input === null) return null;
  const items = (input as { stops?: unknown }).stops;
  if (!Array.isArray(items) || items.length < 1 || items.length > Math.min(5, maxStops)) return null;
  const valid = (s: unknown): s is RouteInput => {
    if (typeof s !== "object" || s === null) return false;
    const value = s as RouteInput;
    return typeof value.order_ref === "string" && eligible.has(value.order_ref) &&
      typeof value.destination === "string" && value.destination.trim().length >= 6 &&
      value.destination.length <= 180 && !/[\u0000-\u001f]/.test(value.destination) &&
      (value.due_minutes === undefined ||
        (Number.isInteger(value.due_minutes) && value.due_minutes >= 1 && value.due_minutes <= 180));
  };
  return items.every(valid) && new Set(items.map(x => x.order_ref)).size === items.length ? items : null;
}

export class DispatchRouting {
  private network: LocalRoadNetwork | null = null;
  private mapStamp: number | null = null;
  private secret: Buffer | null = null;

  constructor(private readonly dataDir: string) {
    this.removeExpiredDestinations();
    setInterval(() => this.removeExpiredDestinations(), 15 * 60_000).unref();
  }

  private key(): Buffer {
    if (this.secret) return this.secret;
    const file = join(this.dataDir, "routing-preview.key");
    try {
      writeFileSync(file, randomBytes(32), { mode: 0o600, flag: "wx" });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    const key = readFileSync(file);
    if (key.length !== 32) throw new Error("chave_de_roteiro_invalida");
    this.secret = key;
    return key;
  }

  private destinationKey() {
    return createHmac("sha256", this.key()).update("itaim-destino-ativo-v1").digest();
  }

  private sealDestinations(value: ActiveDestinations): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.destinationKey(), iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
  }

  private openDestinations(envelope: string): ActiveDestinations | null {
    if (!/^[A-Za-z0-9_-]{39,5200}$/.test(envelope)) return null;
    try {
      const buffer = Buffer.from(envelope, "base64url");
      const decipher = createDecipheriv("aes-256-gcm", this.destinationKey(), buffer.subarray(0, 12));
      decipher.setAuthTag(buffer.subarray(12, 28));
      const v = JSON.parse(Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]).toString("utf8"));
      return Number.isSafeInteger(v?.expires_at) && Array.isArray(v?.stops) &&
        v.stops.length > 0 && v.stops.length <= 5 && v.stops.every((s: ActiveDestination) =>
          typeof s?.order_ref === "string" && typeof s?.destination === "string" &&
          s.destination.length > 0 && s.destination.length <= 180 && !/[\u0000-\u001f]/.test(s.destination)) ? v : null;
    } catch { return null; }
  }

  private destinationDir() { return join(this.dataDir, "destinos-ativos"); }
  private destinationPath(tripId: string) {
    return join(this.destinationDir(), createHash("sha256").update(tripId).digest("hex") + ".sealed");
  }

  storeDestination(tripId: string, sealed: string): boolean {
    const data = this.openDestinations(sealed);
    if (!data || data.expires_at <= Date.now() || !tripId || tripId.length > 160) return false;
    mkdirSync(this.destinationDir(), { recursive: true, mode: 0o700 });
    const file = this.destinationPath(tripId);
    try {
      writeFileSync(file, sealed, { flag: "wx", mode: 0o600 });
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      return readFileSync(file, "utf8") === sealed;
    }
  }

  destinationsFor(tripId: string): ActiveDestination[] {
    try {
      const data = this.openDestinations(readFileSync(this.destinationPath(tripId), "utf8"));
      return data && data.expires_at > Date.now() ? data.stops : [];
    } catch { return []; }
  }

  clearDestination(tripId: string): void {
    try { unlinkSync(this.destinationPath(tripId)); } catch { /* Expiry also removes the entry. */ }
  }

  private removeExpiredDestinations(): void {
    try {
      const dir = this.destinationDir();
      for (const name of readdirSync(dir)) {
        if (!/^[0-9a-f]{64}\.sealed$/.test(name)) continue;
        const file = join(dir, name);
        try {
          const data = this.openDestinations(readFileSync(file, "utf8"));
          if (!data || data.expires_at <= Date.now()) unlinkSync(file);
        } catch { /* Continue with the other entries. */ }
      }
    } catch { /* The directory may not exist before the first trip. */ }
  }

  private openMap() {
    const path = join(this.dataDir, "routing-road-network.json");
    const stat = statSync(path);
    if (!stat.isFile()) throw new Error("mapa_invalido");
    if (this.mapStamp !== stat.mtimeMs || !this.network) {
      this.network = readLocalRoadNetwork(path);
      this.mapStamp = stat.mtimeMs;
    }
    return this.network;
  }

  saveOperationalDestinations(tripId:string, refs:readonly string[], neemo:ReadonlyMap<string,RouteBrief>, manual:readonly OperationalStop[]): boolean {
    const byRef=new Map(manual.map(s=>[s.order_ref,s]));
    if (!manual.length || manual.length!==byRef.size || manual.some(s=>!isOperationalRef(s.order_ref)||!refs.includes(s.order_ref))) return false;
    const matches=(saved:ActiveDestination[])=>manual.every(s=>saved.some(d=>d.order_ref===s.order_ref&&d.destination===s.destination&&d.operational?.purpose===s.purpose&&d.operational.label===s.label&&d.operational.note===s.note))&&saved.every(d=>refs.includes(d.order_ref));
    const prior=this.destinationsFor(tripId);
    if(prior.length)return matches(prior);
    const stops:ActiveDestination[]=refs.flatMap((order_ref):ActiveDestination[]=>{
      const s=byRef.get(order_ref);if(s)return [{order_ref,destination:s.destination,operational:{purpose:s.purpose,label:s.label,note:s.note}}];
      const brief=neemo.get(order_ref);return brief?[{order_ref,destination:brief.route,neemo:privateBrief(brief)}]:[];
    });
    this.storeDestination(tripId,this.sealDestinations({expires_at:Date.now()+ACTIVE_DESTINATION_MS,stops}));
    return matches(this.destinationsFor(tripId));
  }

  saveReadyDestinations(tripId: string, refs: readonly string[], neemo: ReadonlyMap<string, RouteBrief>): void {
    if (this.destinationsFor(tripId).length) return;
    const stops = refs.flatMap(order_ref => {
      const brief = neemo.get(order_ref);
      if (!brief) return [];
      return [{order_ref, destination: brief.route, neemo: privateBrief(brief)}];
    });
    if (stops.length) this.storeDestination(tripId, this.sealDestinations({
      expires_at: Date.now() + ACTIVE_DESTINATION_MS, stops,
    }));
  }

  /** Viagem editada: acompanha os pedidos que ficaram e guarda o destino dos que entraram. */
  syncDestinations(tripId: string, refs: readonly string[], neemo: ReadonlyMap<string, RouteBrief>): void {
    const saved = new Map(this.destinationsFor(tripId).map(d => [d.order_ref, d]));
    const stops = refs.flatMap((order_ref): ActiveDestination[] => {
      const kept = saved.get(order_ref);
      if (kept) return [kept];
      const brief = neemo.get(order_ref);
      return brief ? [{ order_ref, destination: brief.route, neemo: privateBrief(brief) }] : [];
    });
    if (!stops.length) return;
    mkdirSync(this.destinationDir(), { recursive: true, mode: 0o700 });
    const file = this.destinationPath(tripId), draft = file + "." + randomBytes(6).toString("hex");
    writeFileSync(draft, this.sealDestinations({ expires_at: Date.now() + ACTIVE_DESTINATION_MS, stops }), { flag: "wx", mode: 0o600 });
    renameSync(draft, file);
  }

  preview(input: unknown, actor: string, readyOrders: readonly string[], maxStops: number, now = new Date(), neemo: ReadonlyMap<string,RouteBrief> = new Map(), preserveOrder = false, facts: StopFacts = new Map()):
    PreviewFailure | { ok: true; route: DispatchRoutePlan; proof: string } {
    const stops = readyInput(input, new Set(readyOrders), maxStops);
    if (!stops) return { ok: false, status: 400, human: "Confira os pedidos prontos, os destinos e os prazos informados." };
    let map: LocalRoadNetwork;
    try { map = this.openMap(); } catch {
      return { ok: false, status: 503, human: "O mapa local está indisponível. A montagem manual continua disponível." };
    }
    const resolved = stops.map(s => map.resolve(s.destination));
    const missing = stops.filter((_, i) => !resolved[i]).map(s => s.order_ref);
    if (missing.length > 0) {
      return { ok: false, status: 422, orders: missing,
        human: "Destino não localizado no mapa local. Confira rua e número ou informe as coordenadas da entrada." };
    }
    const matrix = map.matrix([ITAIM_STORE, ...resolved.flatMap(stop => stop ? [stop.point] : [])]);
    const plan = matrix && optimizeDispatchRoute(stops.map(s => ({
      order_ref: s.order_ref, ...facts.get(s.order_ref), ...(s.due_minutes !== undefined ? { due_in_seconds: s.due_minutes * 60 } : {}),
    })), matrix, HANDLING_SECONDS, map.mapDate, now, preserveOrder);
    if (!plan) return { ok: false, status: 422,
      human: "O mapa local não confirmou o trajeto completo, incluindo a volta. Confira os destinos." };
    const sealed = this.sealDestinations({
      expires_at: now.getTime() + ACTIVE_DESTINATION_MS,
      stops: stops.map(s => {
        const brief=neemo.get(s.order_ref);
        const destination=s.destination.trim();
        return {order_ref:s.order_ref,destination,...(brief?{neemo:privateBrief(brief,destination===brief.route?brief.address:destination)}:{})};
      }),
    });
    const payload = Buffer.from(JSON.stringify({ actor, plan, sealed })).toString("base64url");
    const mac = createHmac("sha256", this.key()).update(payload).digest("base64url");
    return { ok: true, route: plan, proof: payload + "." + mac };
  }

  check(proof: unknown, actor: string, refs: readonly string[], now = new Date()):
    { plan: DispatchRoutePlan; sealed: string | null } | null {
    if (typeof proof !== "string" || proof.length > 11_000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(proof)) return null;
    const [payload, supplied] = proof.split(".");
    const mac = createHmac("sha256", this.key()).update(payload).digest();
    if (!timingSafeEqual(mac, Buffer.from(supplied, "base64url"))) return null;
    try {
      const { actor: signer, plan, sealed } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      if (signer !== actor || !Array.isArray(plan?.stops)) return null;
      const planned = plan.stops.map((stop: { order_ref: string }) => stop.order_ref);
      if (new Set(refs).size !== refs.length || refs.length !== planned.length || !refs.every(ref => planned.includes(ref)) ||
          !validDispatchRoute(plan, planned)) return null;
      const age = now.getTime() - Date.parse(plan.created_at);
      if (age < -3_000 || age > PREVIEW_VALID_MS) return null;
      // A preview issued before the active-destination feature is still usable.
      if (sealed === undefined) return { plan, sealed: null };
      const destinations = typeof sealed === "string" ? this.openDestinations(sealed) : null;
      if (!destinations || destinations.expires_at <= now.getTime() ||
          destinations.stops.length !== planned.length || new Set(destinations.stops.map(s => s.order_ref)).size !== planned.length ||
          !destinations.stops.every(s => planned.includes(s.order_ref))) return null;
      return { plan, sealed };
    } catch { return null; }
  }
}

export function tripRouteSummary(events: readonly DomainEvent[], currentOrders: readonly string[]) {
  const created = events.find(event => event.event_type === "trip_created");
  const plan = created?.payload.route_plan;
  if (!plan || typeof plan !== "object") return null;
  const stops = (plan as DispatchRoutePlan).stops;
  if (!Array.isArray(stops) || !validDispatchRoute(plan, stops.map(stop => stop?.order_ref))) return null;
  const started = events.find(event => event.event_type === "trip_started")?.occurred_at ?? null;
  const closed = events.find(event => ["trip_closed_manual", "trip_closed_automatic"].includes(event.event_type))?.occurred_at ?? null;
  const elapsed = started && closed ? Math.round((Date.parse(closed) - Date.parse(started)) / 1000) : null;
  const changed = currentOrders.length !== stops.length ||
    currentOrders.some((ref, i) => ref !== stops[i]?.order_ref);
  return { plan, started_at: started, closed_at: closed, route_changed: changed,
    elapsed_seconds: elapsed !== null && Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null };
}
