import { isOperationalRef, operationalLabel, type OperationalStop } from "./operational-stops";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DomainEvent } from "../foundation/types";
import { readLocalRoadNetwork, type LocalRoadNetwork, type Point, type ResolvedStop } from "../foundation/dispatch-local-roads";
import { optimizeDispatchRoute, validDispatchRoute, type DispatchRoutePlan } from "../foundation/dispatch-route-plan";
import type { RoadDistance } from "./trip-reading";

const ITAIM_STORE: Point = [-23.5826319, -46.6784965];
const HANDLING_SECONDS = 180;
const PREVIEW_VALID_MS = 30 * 60_000;
const ACTIVE_DESTINATION_MS = 24 * 60 * 60_000;
/** Enquanto a viagem muda, as paradas que saem e as que entram ficam guardadas juntas por um instante. */
const MAX_KEPT = 12;

type RouteInput = { order_ref: string; destination: string; due_minutes?: number };
/** Espera e tempo na porta por pedido, apurados no SERVIDOR; nunca vêm do corpo da requisição. */
export type StopFacts = ReadonlyMap<string, { waited_seconds?: number; handling_seconds?: number }>;
type PreviewFailure = { ok: false; status: number; human: string; orders?: string[] };
type PaymentBrief = {name:string|null;address:string;payment:"online"|"pix"|"levar_maquina"|"dinheiro"|null; forma_pagamento?:string|null; pagamento_online?:boolean|null; valor_pedido?:number|null; contato?:string|null; observacao_entrega?:string|null};
type RouteBrief = PaymentBrief & {route:string; point?:string|null};
function privateBrief(brief:RouteBrief, address=brief.address):PaymentBrief {return {name:brief.name,address,payment:brief.payment,forma_pagamento:brief.forma_pagamento??null,pagamento_online:brief.pagamento_online??null,valor_pedido:brief.valor_pedido??null,contato:brief.contato??null,observacao_entrega:brief.observacao_entrega??null};}

type ActiveDestination = { order_ref: string; destination: string; point?: string; neemo?: PaymentBrief; operational?: {purpose:OperationalStop["purpose"];label:string;note:string};
  /** O endereço foi escrito pelo motoboy no lugar do que veio no pedido. */
  by_rider?: true };
type ActiveDestinations = { expires_at: number; stops: ActiveDestination[] };

const fromApp = (order_ref: string, brief: RouteBrief): ActiveDestination =>
  ({ order_ref, destination: brief.route, ...(brief.point ? { point: brief.point } : {}), neemo: privateBrief(brief) });
const fromService = ({ order_ref, destination, purpose, label, note }: OperationalStop): ActiveDestination => ({ order_ref, destination, operational: { purpose, label, note } });
/** Endereço reescrito: o ponto marcado no app e o nome do destino fixo eram do endereço de antes. */
const rewritten = (order_ref: string, destination: string, { neemo, operational }: Partial<ActiveDestination> = {}): ActiveDestination => ({ order_ref, destination, by_rider: true,
  ...(neemo ? { neemo: { ...neemo, address: destination } } : {}), ...(operational ? { operational: { ...operational, label: operationalLabel(order_ref) } } : {}) });

/** Onde a parada fica: o ponto que o cliente marcou no app; sem ele, rua e número procurados no mapa. */
export function placeOf(map: LocalRoadNetwork, stop: { destination: string; point?: string | null }): ResolvedStop | null {
  if (!stop.point) return map.resolve(stop.destination);
  const marked = map.resolve(stop.point);
  return marked && { ...marked, street: stop.destination.replace(/,[^,]*$/, "") };
}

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
  private roads: { stamp: string; all: ReadonlyMap<string, RoadDistance> } | null = null;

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
    if (envelope.length > 40_000 || !/^[A-Za-z0-9_-]{39,}$/.test(envelope)) return null;
    try {
      const buffer = Buffer.from(envelope, "base64url");
      const decipher = createDecipheriv("aes-256-gcm", this.destinationKey(), buffer.subarray(0, 12));
      decipher.setAuthTag(buffer.subarray(12, 28));
      const v = JSON.parse(Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]).toString("utf8"));
      return Number.isSafeInteger(v?.expires_at) && Array.isArray(v?.stops) &&
        v.stops.length > 0 && v.stops.length <= MAX_KEPT && v.stops.every((s: ActiveDestination) =>
          typeof s?.order_ref === "string" && typeof s?.destination === "string" &&
          s.destination.length > 0 && s.destination.length <= 180 && !/[\u0000-\u001f]/.test(s.destination) &&
          (s.point === undefined || /^-\d{2}\.\d{5},-\d{2}\.\d{5}$/.test(s.point))) ? v : null;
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

  /** Os destinos guardados da viagem no formato do pedido do app, para refazer a conta sem o pedido à mão. */
  savedBriefs(tripId: string): Map<string, RouteBrief> {
    return new Map(this.destinationsFor(tripId).map(d => [d.order_ref, { name: null, address: d.destination, payment: null, ...d.neemo, route: d.destination, point: d.point }]));
  }

  clearDestination(tripId: string): void {
    try { unlinkSync(this.destinationPath(tripId)); } catch { /* Expiry also removes the entry. */ }
  }

  private get roadsFile() { return join(this.dataDir, "km-pelas-ruas.jsonl"); }

  /** Quantos km cada viagem encerrada teve pelas ruas. Só números: nem endereço, nem ponto, nem nome. */
  roadDistances(): ReadonlyMap<string, RoadDistance> {
    const at = statSync(this.roadsFile, { throwIfNoEntry: false }), stamp = at ? at.mtimeMs + "/" + at.size : "";
    if (this.roads?.stamp !== stamp) {
      const lines = at ? readFileSync(this.roadsFile, "utf8").split("\n").filter(Boolean) : [];
      this.roads = { stamp, all: new Map(lines.flatMap(line => {
        try { const r = JSON.parse(line); return r?.v === 1 && r.meters > 0 ? [[r.trip_id, { meters: r.meters, unplaced: r.unplaced }] as const] : []; } catch { return []; }
      })) };
    }
    return this.roads.all;
  }

  /**
   * A viagem acabou: o destino some e fica só quantos km o caminho dela tem pelas ruas. `made` são as paradas feitas,
   * na ordem em que foram feitas; `app` acha o pedido no programa do app quando o destino não ficou guardado aqui.
   */
  finishTrip(tripId: string, made: readonly string[], app: (ref: string) => RouteBrief | undefined = () => undefined): void {
    try {
      if (!made.length || this.roadDistances().has(tripId)) return;
      const saved = new Map(this.destinationsFor(tripId).map(d => [d.order_ref, d]));
      const distance = this.along(made.map(ref => { const kept = saved.get(ref), brief = kept ? undefined : app(ref); return kept ?? (brief && fromApp(ref, brief)); }));
      if (distance) appendFileSync(this.roadsFile, JSON.stringify({ v: 1, trip_id: tripId, ...distance }) + "\n", { encoding: "utf8", mode: 0o600 });
    } finally { this.clearDestination(tripId); }
  }

  /** Metros da loja às paradas, nesta ordem, e de volta. Parada sem endereço no mapa fica fora da soma e é contada. */
  private along(stops: ReadonlyArray<ActiveDestination | undefined>): RoadDistance | null {
    if (!stops.some(stop => stop)) return null;
    const map = this.openMap(), places = stops.flatMap(stop => (stop && placeOf(map, stop)) ?? []);
    const legs = places.length ? map.matrix([ITAIM_STORE, ...places]) : null;
    const path = legs?.map((row, i) => row[(i + 1) % legs.length]);
    return path?.every(leg => leg) ? { meters: Math.round(path.reduce((sum, leg) => sum + leg!.meters, 0)), unplaced: stops.length - places.length } : null;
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

  openMap(): LocalRoadNetwork {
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
      const s=byRef.get(order_ref);if(s)return [fromService(s)];
      const brief=neemo.get(order_ref);return brief?[fromApp(order_ref,brief)]:[];
    });
    this.storeDestination(tripId,this.sealDestinations({expires_at:Date.now()+ACTIVE_DESTINATION_MS,stops}));
    return matches(this.destinationsFor(tripId));
  }

  saveReadyDestinations(tripId: string, refs: readonly string[], neemo: ReadonlyMap<string, RouteBrief>): void {
    if (this.destinationsFor(tripId).length) return;
    const stops = refs.flatMap(order_ref => {
      const brief = neemo.get(order_ref);
      return brief ? [fromApp(order_ref, brief)] : [];
    });
    if (stops.length) this.storeDestination(tripId, this.sealDestinations({
      expires_at: Date.now() + ACTIVE_DESTINATION_MS, stops,
    }));
  }

  /** Viagem editada: acompanha os pedidos que ficaram, guarda o destino dos que entraram e o endereço que o motoboy escreveu. */
  syncDestinations(tripId: string, refs: readonly string[], neemo: ReadonlyMap<string, RouteBrief>, services: readonly OperationalStop[] = [], written: ReadonlyMap<string, string> = new Map()): void {
    const saved = new Map(this.destinationsFor(tripId).map(d => [d.order_ref, d])), made = new Map(services.map(s => [s.order_ref, s]));
    const stops = refs.flatMap((order_ref): ActiveDestination[] => {
      const service = made.get(order_ref), brief = neemo.get(order_ref), address = written.get(order_ref);
      const known = saved.get(order_ref) ?? (service ? fromService(service) : brief && fromApp(order_ref, brief));
      if (address && address !== known?.destination) return [rewritten(order_ref, address, known)];
      return known ? [known] : [];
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
    // O ponto do app vale enquanto o destino é o do pedido. Se alguém escreveu outro endereço, vale o escrito.
    const marked = (s: RouteInput) => { const brief = neemo.get(s.order_ref); return s.destination.trim() === brief?.route ? brief.point ?? undefined : undefined; };
    const resolved = stops.map(s => placeOf(map, { destination: s.destination, point: marked(s) }));
    const missing = stops.filter((_, i) => !resolved[i]).map(s => s.order_ref);
    if (missing.length > 0) {
      return { ok: false, status: 422, orders: missing,
        human: "Destino não localizado no mapa local. Confira rua e número ou informe as coordenadas da entrada." };
    }
    const matrix = map.matrix([ITAIM_STORE, ...resolved.flatMap(stop => stop ?? [])]);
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
        const point=marked(s);
        return {order_ref:s.order_ref,destination,...(point?{point}:{}),...(brief?{neemo:privateBrief(brief,destination===brief.route?brief.address:destination)}:{})};
      }),
    });
    const payload = Buffer.from(JSON.stringify({ actor, plan, sealed })).toString("base64url");
    const mac = createHmac("sha256", this.key()).update(payload).digest("base64url");
    return { ok: true, route: plan, proof: payload + "." + mac };
  }

  /** Previsão de uma viagem já montada, na ordem em que ela está. Parada sem destino no mapa: não há previsão. */
  planInOrder(stops: ReadonlyArray<{ order_ref: string; destination?: string; point?: string }>, facts: StopFacts = new Map(), now = new Date()): DispatchRoutePlan | null {
    try {
      const map = this.openMap(), places = stops.flatMap(({ destination, point }) => (destination ? placeOf(map, { destination, point }) ?? [] : []));
      if (places.length !== stops.length) return null;
      const matrix = map.matrix([ITAIM_STORE, ...places]);
      return matrix && optimizeDispatchRoute(stops.map(s => ({ order_ref: s.order_ref, ...facts.get(s.order_ref) })), matrix, HANDLING_SECONDS, map.mapDate, now, true);
    } catch { return null; }
  }

  /**
   * A melhor ordem do que falta, terminando na loja. Sai da loja ou, com `from`, da parada em que o motoboy está.
   * Um endereço que o mapa não conhece, dele ou de alguma parada, e não há ordem pelas ruas.
   */
  bestOrder(stops: ReadonlyArray<{ order_ref: string; destination?: string; point?: string | null }>, facts: StopFacts = new Map(), from?: { destination?: string; point?: string | null } | null, now = new Date()): string[] | null {
    try {
      const map = this.openMap(), places = [...(from === undefined ? [] : [from]), ...stops].flatMap(stop => (stop?.destination ? placeOf(map, { destination: stop.destination, point: stop.point }) ?? [] : []));
      const away = places.length - stops.length;
      if (away !== (from === undefined ? 0 : 1)) return null;
      const all = map.matrix([ITAIM_STORE, ...places]);
      // Da rua: a primeira linha passa a ser a de onde ele está, e a primeira coluna segue sendo a volta à loja.
      const legs = away ? all?.slice(1).map(row => [row[0]!, ...row.slice(2)]) : all;
      const plan = legs && optimizeDispatchRoute(stops.map(s => ({ order_ref: s.order_ref, ...facts.get(s.order_ref) })), legs, HANDLING_SECONDS, map.mapDate, now);
      return plan ? plan.stops.map(s => s.order_ref) : null;
    } catch { return null; }
  }

  check(proof: unknown, actor: string, refs: readonly string[], now = new Date()):
    { plan: DispatchRoutePlan; sealed: string | null } | null {
    if (typeof proof !== "string" || proof.length > 64_000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(proof)) return null;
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

/** A previsão que vale: a da montagem ou, se o motoboy mudou a viagem, a da última mudança. Mudança que grava `null` diz que a de antes não vale mais. */
export function latestPlan(events: readonly DomainEvent[]): DispatchRoutePlan | null {
  let latest: DispatchRoutePlan | null = null;
  for (const event of events) {
    if (!["trip_created", "stop_reordered"].includes(event.event_type)) continue;
    const plan = event.payload.route_plan as DispatchRoutePlan | null | undefined;
    if (plan === null || (Array.isArray(plan?.stops) && validDispatchRoute(plan, plan.stops.map(stop => stop?.order_ref)))) latest = plan;
  }
  return latest;
}

export function tripRouteSummary(events: readonly DomainEvent[], currentOrders: readonly string[]) {
  const plan = latestPlan(events);
  if (!plan) return null;
  const stops = plan.stops;
  const started = events.find(event => event.event_type === "trip_started")?.occurred_at ?? null;
  const closed = events.find(event => ["trip_closed_manual", "trip_closed_automatic"].includes(event.event_type))?.occurred_at ?? null;
  const elapsed = started && closed ? Math.round((Date.parse(closed) - Date.parse(started)) / 1000) : null;
  const changed = currentOrders.length !== stops.length ||
    currentOrders.some((ref, i) => ref !== stops[i]?.order_ref);
  return { plan, started_at: started, closed_at: closed, route_changed: changed,
    elapsed_seconds: elapsed !== null && Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null };
}
