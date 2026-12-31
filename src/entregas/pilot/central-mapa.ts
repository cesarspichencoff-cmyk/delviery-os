/**
 * Central de acompanhamento do Itaim — leitura agregada para Gerência e Expedição.
 *
 * Não é motor novo: usa o mapa de ruas e o modelo de custo do motor de roteirização que já roda
 * (LocalRoadNetwork, aberto pelo próprio DispatchRouting), o GPS canônico da plataforma
 * (platform.event_log, retenção de 24 h da 0013) e o plano gravado na criação da viagem.
 *
 * Regras que este módulo obedece e que o teste cobra:
 *  - só papel com direito a rota (gerente, líder, operador de expedição) lê; motoboy não;
 *  - nenhuma posição ou trajeto inventado: trilha é só ponto real; previsão é o caminho do motor
 *    pelas ruas, rotulado como previsão; sem ponto útil, a previsão vem do plano e diz isso;
 *  - lacuna de sinal NUNCA vira parada: parada exige amostragem contínua dentro do raio;
 *  - ponto registrado sem internet (captured_offline) prova que o GPS funcionou e a rede não;
 *  - depois de encerrada, a viagem só deixa indicadores (tempo, distância, desempenho), sem
 *    coordenada, endereço, cliente ou motoboy;
 *  - referência aprendida só com n ≥ 5 viagens reais no recorte; antes disso, nenhuma média.
 */
import { appendFileSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import type { LocalRoadNetwork, Point } from "../foundation/dispatch-local-roads";
import type { TripDistance } from "./trip-reading";
import { placeOf } from "./dispatch-routing";
import type { PhoneState } from "./phone-enrollment";
import type { RiderNotice } from "./rider-notices";
import { describeWhereabouts } from "./whereabouts";

export type LatLon = [number, number];
type Actor = { actor_id: string; role: string };
type Delivery = { delivery_id: string; order_ref: string; planned_stop_order?: number; state: string; active: boolean };
type Trip = { trip_id: string; state: string; courier_actor_id?: string; deliveries: Delivery[]; notices?: RiderNotice[]; left_open?: string };
/** O que basta de uma viagem para tirar os números dela depois do encerramento. */
export type EndedTrip = { trip_id: string; state: string; courier_actor_id?: string; deliveries: readonly { order_ref: string; active: boolean }[] };
type Snapshot = { trips: Trip[]; internal_riders?: { rider_id: string; label: string }[] };
type Evt = { event_type: string; occurred_at: string; payload: Record<string, unknown> };
type PlanStop = { order_ref: string; arrival_seconds: number; travel_seconds: number; travel_meters: number; late_seconds?: number };
type Plan = { total_seconds: number; total_meters: number; return_seconds: number; handling_seconds: number; stops: PlanStop[] };
type RouteSummary = { plan: Plan; started_at: string | null; closed_at: string | null; route_changed: boolean; elapsed_seconds: number | null } | null;
export type GpsPt = {
  point_id: string; latitude: number; longitude: number; accuracy_m: number; occurred_at: string; recorded_at: string;
  captured_offline: boolean; quality?: string;
};
type Fresh = { freshness: string; label: string; age_s?: number; accuracy_m?: number; point_count: number; usable: boolean };

export interface CentralDeps {
  dataDir: string;
  gpsActive: boolean;
  now?: () => Date;
  snapshot(actor: Actor): Promise<Snapshot>;
  listTripEvents(tripId: string): Promise<Evt[]>;
  routeSummary(events: Evt[], currentOrders: string[]): RouteSummary;
  destinationsFor(tripId: string): { order_ref: string; destination: string; point?: string; neemo?: { address?: string }; by_rider?: true }[];
  openMap(): LocalRoadNetwork;
  /** Situação do celular que este motoboy usou por último, quando ele já abriu o app. */
  phoneState?(riderId: string): PhoneState | null;
  canSeeRoute(role: string | undefined): boolean;
  freshnessOf(last: GpsPt | undefined, count: number, now: Date): Fresh;
  readGps(actor: Actor, tripId: string): Promise<{ ok: true; points: GpsPt[] } | { ok: false; status: number; human?: string }>;
  audit(actor: Actor, tripId: string, pointCount: number): void;
  /**
   * O termo que este motoboy tinha aceito na saída diz que os km da viagem ficam no relatório com o nome dele?
   * Sem isso, a distância continua só nas médias da loja, como o termo antigo promete.
   */
  distanceByName?(riderId: string, startedAt: string): boolean;
}

export const STORE: LatLon = [-23.5826319, -46.6784965];
const HANDLING_S = 180;
const SAMPLE_GAP_S = 90;      // acima disso entre dois pontos não há amostragem contínua
const SIGNAL_LOST_S = 300;    // DEFAULT_GPS_POLICY.signal_lost_after_s
const USABLE_ACC_M = 100;     // DEFAULT_GPS_POLICY.max_accuracy_usable_m
const STOP_RADIUS_M = 40, STOP_MIN_S = 120, NEAR_DEST_M = 60, NEAR_STORE_M = 80;
/** Parado, o GPS treme: deslocamento menor que o tremor não é caminho andado. */
const JITTER_M = 15, JITTER_MAX_M = 40;
/** Buraco de sinal menor que isto não muda o número: não precisa de "pelo menos". */
const GAP_TOLERATED = 0.05;
/** Até aqui o celular ainda pode mandar ponto guardado sem internet: o número já vale, mas não é gravado. */
const SETTLE_AFTER_MS = 10 * 60_000, REREAD_MS = 60_000;
/** Os pontos somem em 24 h. Leitura que falhou antes disso é tentada de novo, nunca vira "sem GPS". */
const GPS_KEPT_MS = 24 * 3600_000;
const MIN_REF_N = 5;
const ACTIVE = new Set(["preparando_saida", "em_rota", "retornando"]);
const DONE_DELIVERY = new Set(["entregue_confirmado", "cliente_nao_encontrado", "cancelada", "retorno_solicitado", "cancelado", "removido_da_viagem"]);
/** Rua pequena só é desenhada perto da loja (uns 4 km); as principais, no mapa todo. */
const SMALL_STREETS_DEG = 0.036;
const SMALL = 3; // a partir desta importância a rua é pequena
const PHONE_NUMBERS = 12_000; // cerca de 120 KB, no plano de dados do motoboy
/** Uma rua para desenhar: 1 = principal, 2 = pequena; e os pontos em fila (lat, lon, lat, lon...). */
type DrawnStreet = [number, number[]];

export function meters(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180, dy = (b[0] - a[0]) * r, dx = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) * r / 2);
  return Math.hypot(dx, dy) * 6_371_000;
}
const ll = (p: GpsPt): LatLon => [p.latitude, p.longitude];
const r5 = (x: number) => Math.round(x * 1e5) / 1e5;
const rp = (p: Point): LatLon => [r5(p[0]), r5(p[1])];
const ts = (s: string) => Date.parse(s);

type Streets = ReturnType<LocalRoadNetwork["drawing"]>;
/** Ruas do mapa local para a camada de base da Central (sem custo, sem internet), as maiores primeiro. As pequenas, só perto da casa. */
export function streetLayer(net: LocalRoadNetwork, all: Streets): { map_date: string; credit: string; bounds: LocalRoadNetwork["bounds"]; lines: DrawnStreet[] } {
  const near = (p: Point) => Math.abs(p[0] - STORE[0]) < SMALL_STREETS_DEG && Math.abs(p[1] - STORE[1]) < SMALL_STREETS_DEG;
  return { map_date: net.mapDate, credit: net.credit, bounds: net.bounds, lines: all.filter(way => way.rank < SMALL || way.path.some(near))
    .sort((a, b) => a.rank - b.rank).map(way => [way.rank < SMALL ? 1 : 2, way.path.flatMap(rp)]) };
}

/**
 * As ruas que aparecem no mapa do celular: a mesma janela que rider.js monta em volta da viagem (painel de 360 × 230),
 * com um ponto por pixel. Cada grupo de ruas entra inteiro ou não entra: o mapa perde detalhe, nunca um pedaço.
 */
export function phoneStreets(all: Streets, trip: readonly Point[], budget = PHONE_NUMBERS): DrawnStreet[] {
  const [lat, lon] = [0, 1].map(k => [Math.min(...trip.map(p => p[k])) - .002, Math.max(...trip.map(p => p[k])) + .002]);
  const pixel = Math.max((lat[1] - lat[0]) / 194, (lon[1] - lon[0]) * .92 / 324), center = [(lat[0] + lat[1]) / 2, (lon[0] + lon[1]) / 2];
  const inside = (p?: Point) => !!p && Math.abs(p[0] - center[0]) <= 115 * pixel && Math.abs(p[1] - center[1]) * .92 <= 180 * pixel;
  const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * .92);
  const group = (rank: number, step: number): DrawnStreet[] => all.filter(way => way.rank === rank).flatMap(({ path }) => {
    const pieces: Point[][] = [[]];
    path.forEach((p, i) => {
      const piece = pieces[pieces.length - 1], goesOn = i + 1 < path.length && (inside(p) || inside(path[i + 1]));
      if (goesOn ? !piece.length || apart(p, piece[piece.length - 1]) >= step : piece.length) piece.push(p);
      if (!goesOn) pieces.push([]);
    });
    return pieces.filter(piece => piece.some(p => apart(p, piece[0]) >= step)).map((piece): DrawnStreet => [rank < SMALL ? 1 : 2, piece.flatMap(rp)]);
  });
  const size = (lines: DrawnStreet[]) => lines.reduce((sum, [, line]) => sum + line.length, 0);
  let step = pixel, lines = group(0, step);
  while (size(lines) > budget) lines = group(0, step *= 1.5); // viagem muito longa: as avenidas aparecem sempre, com menos pontos
  for (const rank of [1, 2, 3]) {
    const more = [...lines, ...group(rank, step)];
    if (size(more) > budget) break;
    lines = more;
  }
  return lines;
}

/* ------------------------------------------------------------------ *
 * Leitura do GPS real: trilha, lacunas, paradas, distância medida
 * ------------------------------------------------------------------ */
export type Gap = { from: LatLon; to: LatLon; start: string; end: string; seconds: number };
export type ObservedStop = { at: LatLon; start: string; end: string; seconds: number; near: "entrega" | "casa" | "fora"; order_ref?: string };

export function readTrail(points: GpsPt[], dests: { order_ref: string; point: LatLon | null }[]) {
  const seen = new Set<string>();
  const pts = points
    .filter(p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Number.isFinite(ts(p.occurred_at)) &&
      p.accuracy_m <= USABLE_ACC_M && p.quality !== "unusable")
    .filter(p => { const k = p.point_id || p.occurred_at; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => ts(a.occurred_at) - ts(b.occurred_at));
  const segments: { path: LatLon[]; offline: boolean }[] = [];
  const gaps: Gap[] = [];
  let measured = 0, across = 0, anchor = pts[0];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], prev = pts[i - 1];
    const gapS = prev ? (ts(p.occurred_at) - ts(prev.occurred_at)) / 1000 : 0;
    if (!prev || gapS > SAMPLE_GAP_S) {
      if (prev) {
        gaps.push({ from: rp(ll(prev)), to: rp(ll(p)), start: prev.occurred_at, end: p.occurred_at, seconds: Math.round(gapS) });
        across += meters(ll(anchor), ll(p));
      }
      anchor = p;
      segments.push({ path: [rp(ll(p))], offline: p.captured_offline });
      continue;
    }
    const d = meters(ll(anchor), ll(p));
    // salto maior que 60 m/s é ruído de GPS: não soma distância, nem na ida nem na volta do salto
    if (meters(ll(prev), ll(p)) / Math.max(1, gapS) <= 60 && d > Math.max(JITTER_M, Math.min(p.accuracy_m, JITTER_MAX_M))) {
      measured += d;
      anchor = p;
    }
    const seg = segments[segments.length - 1];
    if (seg.offline !== p.captured_offline) segments.push({ path: [rp(ll(prev)), rp(ll(p))], offline: p.captured_offline });
    else seg.path.push(rp(ll(p)));
  }
  // Paradas: janela contínua (sem lacuna) dentro de STOP_RADIUS_M por ≥ STOP_MIN_S.
  const stops: ObservedStop[] = [];
  let i = 0;
  while (i < pts.length) {
    let j = i;
    while (j + 1 < pts.length && (ts(pts[j + 1].occurred_at) - ts(pts[j].occurred_at)) / 1000 <= SAMPLE_GAP_S &&
           meters(ll(pts[i]), ll(pts[j + 1])) <= STOP_RADIUS_M) j++;
    const dur = (ts(pts[j].occurred_at) - ts(pts[i].occurred_at)) / 1000;
    if (j > i && dur >= STOP_MIN_S) {
      const c: LatLon = [pts.slice(i, j + 1).reduce((s, p) => s + p.latitude, 0) / (j - i + 1),
                         pts.slice(i, j + 1).reduce((s, p) => s + p.longitude, 0) / (j - i + 1)];
      const dest = dests.filter(d => d.point && meters(d.point, c) <= NEAR_DEST_M)
        .sort((a, b) => meters(a.point!, c) - meters(b.point!, c))[0];
      stops.push({ at: rp(c), start: pts[i].occurred_at, end: pts[j].occurred_at, seconds: Math.round(dur),
        near: dest ? "entrega" : meters(STORE, c) <= NEAR_STORE_M ? "casa" : "fora", ...(dest ? { order_ref: dest.order_ref } : {}) });
      i = j + 1;
    } else i++;
  }
  return { pts, segments: segments.filter(s => s.path.length > 0), gaps, stops, measured_m: Math.round(measured), gap_m: Math.round(across) };
}

/**
 * Km de uma viagem encerrada: o que foi andado com sinal e, à parte, a linha reta onde o sinal faltou, inclusive entre a
 * loja e o primeiro ponto e do último ponto à loja. Reta é o mínimo possível: a soma nunca passa do que ele andou.
 */
export function riddenDistance(points: GpsPt[], started: string, closed: string): Pick<Indicator, "measured_m" | "gps_points" | "gap_m"> {
  const { pts, measured_m, gap_m } = readTrail(points, []), first = pts[0], last = pts[pts.length - 1];
  if (pts.length < 2) return { measured_m: null, gps_points: pts.length };
  const edge = (from: string, to: string, p: GpsPt) => (ts(to) - ts(from)) / 1000 > SAMPLE_GAP_S ? meters(STORE, ll(p)) : 0;
  return { measured_m, gps_points: pts.length, gap_m: Math.round(gap_m + edge(started, first.occurred_at, first) + edge(last.occurred_at, closed, last)) };
}

/* ------------------------------------------------------------------ *
 * Indicadores depois do encerramento e referências aprendidas
 * ------------------------------------------------------------------ */
export type Indicator = {
  v: 1; trip_id: string; started_at: string; closed_at: string; hour_band: string; day_kind: string; stops: number;
  ring: string | null; octant: string | null; planned_s: number | null; planned_m: number | null;
  measured_s: number; measured_m: number | null; gps_points: number;
  /** Linha reta nos buracos do sinal. Registro antigo não tem. */
  gap_m?: number;
  /** O termo aceito na saída avisa que os km ficam no relatório com o nome. Sem isso, só servem para as médias. */
  by_name?: true;
};
const OCT = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"];
export function regionOf(points: LatLon[]): { ring: string; octant: string } | null {
  if (!points.length) return null;
  const far = points.reduce((a, b) => (meters(STORE, b) > meters(STORE, a) ? b : a));
  const km = meters(STORE, far) / 1000;
  const ring = km < 1 ? "até 1 km" : km < 2 ? "1–2 km" : km < 3 ? "2–3 km" : "3 km ou mais";
  const ang = (Math.atan2((far[1] - STORE[1]) * Math.cos(STORE[0] * Math.PI / 180), far[0] - STORE[0]) * 180 / Math.PI + 360) % 360;
  return { ring, octant: OCT[Math.round(ang / 45) % 8] };
}
function spParts(iso: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", hour: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(new Date(iso));
  return { h: Number(f.find(x => x.type === "hour")!.value), wd: f.find(x => x.type === "weekday")!.value };
}
export function hourBand(iso: string): string {
  const h = spParts(iso).h;
  return h >= 11 && h < 15 ? "almoço" : h >= 15 && h < 18 ? "tarde" : h >= 18 && h < 23 ? "noite" : "outros";
}
export function dayKind(iso: string) { return ["Sat", "Sun"].includes(spParts(iso).wd) ? "fim de semana" : "dia útil"; }
const stopsBucket = (n: number) => (n >= 3 ? "3 ou mais" : String(n));
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Referências por recorte. Recorte com menos de MIN_REF_N viagens reais não tem número — tem contagem. */
export function references(rows: Indicator[]) {
  const dims: Record<string, (r: Indicator) => string | null> = {
    regiao: r => r.ring, horario: r => r.hour_band, paradas: r => stopsBucket(r.stops), dia: r => r.day_kind,
  };
  const out: Record<string, { bucket: string; n: number; median_s: number | null; ratio: number | null; n_ratio: number }[]> = {};
  for (const [dim, f] of Object.entries(dims)) {
    const g = new Map<string, Indicator[]>();
    for (const r of rows) { const k = f(r); if (k) g.set(k, [...(g.get(k) ?? []), r]); }
    out[dim] = [...g.entries()].map(([bucket, rs]) => {
      const withPlan = rs.filter(r => r.planned_s && r.planned_s > 0);
      return { bucket, n: rs.length,
        median_s: rs.length >= MIN_REF_N ? Math.round(median(rs.map(r => r.measured_s))) : null,
        ratio: withPlan.length >= MIN_REF_N ? Math.round(median(withPlan.map(r => r.measured_s / r.planned_s!)) * 100) / 100 : null,
        n_ratio: withPlan.length };
    }).sort((a, b) => b.n - a.n);
  }
  const withPlan = rows.filter(r => r.planned_s && r.planned_s > 0);
  return { total: rows.length, min_n: MIN_REF_N, geral: { n: withPlan.length,
    ratio: withPlan.length >= MIN_REF_N ? Math.round(median(withPlan.map(r => r.measured_s / r.planned_s!)) * 100) / 100 : null }, por: out };
}
/** Fator aprendido mais específico disponível (região → horário → paradas → geral). */
export function learnedRatio(refs: ReturnType<typeof references>, ctx: { ring: string | null; hour_band: string; stops: number }) {
  const tries: [string, string | null][] = [["regiao", ctx.ring], ["horario", ctx.hour_band], ["paradas", stopsBucket(ctx.stops)]];
  for (const [dim, b] of tries) {
    const hit = b ? refs.por[dim]?.find(x => x.bucket === b && x.ratio !== null) : undefined;
    if (hit) return { ratio: hit.ratio!, n: hit.n_ratio, recorte: dim + ": " + b };
  }
  return refs.geral.ratio !== null ? { ratio: refs.geral.ratio, n: refs.geral.n, recorte: "geral" } : null;
}

/* ------------------------------------------------------------------ *
 * A central
 * ------------------------------------------------------------------ */
function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map(p => [x, ...p]));
}

export function createCentralMapa(deps: CentralDeps) {
  const now = deps.now ?? (() => new Date());
  const file = join(deps.dataDir, "central-indicadores.jsonl");
  const regionCache = new Map<string, { ring: string; octant: string }>();
  const routeCache = new Map<string, { key: string; at: number; value: unknown }>();
  const auditAt = new Map<string, number>();
  const noPlanClosed = new Set<string>();
  const provisional = new Map<string, Indicator>(), triedAt = new Map<string, number>();
  let rowsRead: { stamp: string; rows: Indicator[] } | null = null;
  let streets: { stamp: unknown; all: Streets; layer?: ReturnType<typeof streetLayer> } | null = null;
  const streetsOf = (net: LocalRoadNetwork) => (streets?.stamp === net ? streets : streets = { stamp: net, all: net.drawing() });

  const readIndicators = (): Indicator[] => {
    const at = statSync(file, { throwIfNoEntry: false });
    if (!at) return [];
    const stamp = at.mtimeMs + "/" + at.size;
    if (rowsRead?.stamp !== stamp) rowsRead = { stamp, rows: readFileSync(file, "utf8").split("\n").filter(Boolean)
      .flatMap(l => { try { const r = JSON.parse(l); return r?.v === 1 ? [r] : []; } catch { return []; } }) };
    return rowsRead.rows;
  };

  /** Guarda os números de cada viagem encerrada, uma vez só, mesmo com duas telas pedindo juntas. */
  async function settle(actor: Actor, trips: readonly EndedTrip[]) {
    const at = now().getTime(), limit = at - 7 * 86_400_000, known = new Set(readIndicators().map(r => r.trip_id));
    for (const t of trips) {
      if (t.state !== "encerrada" || known.has(t.trip_id) || noPlanClosed.has(t.trip_id)) continue;
      if (at - (triedAt.get(t.trip_id) ?? -Infinity) < REREAD_MS) continue;
      triedAt.set(t.trip_id, at); // antes de qualquer espera: quem chega junto passa direto
      const ev = await deps.listTripEvents(t.trip_id);
      // D122: encerramento administrativo de teste (motivo começa com "TESTE") fica na auditoria e fora dos indicadores.
      const manual = ev.find(e => e.event_type === "trip_closed_manual");
      if (manual && /^TESTE\b/.test(String(manual.payload?.reason ?? "").trim())) { noPlanClosed.add(t.trip_id); continue; }
      const started = ev.find(e => e.event_type === "trip_started")?.occurred_at;
      const closed = ev.find(e => ["trip_closed_manual", "trip_closed_automatic"].includes(e.event_type))?.occurred_at;
      if (!started || !closed || ts(closed) < limit || ts(closed) <= ts(started)) { noPlanClosed.add(t.trip_id); continue; }
      const sum = deps.routeSummary(ev, t.deliveries.filter(d => d.active).map(d => d.order_ref));
      const plan = sum && !sum.route_changed ? sum.plan : null; // o previsto de uma rota não mede outra
      let gps: ReturnType<typeof riddenDistance> = { measured_m: null, gps_points: 0 };
      if (deps.gpsActive) {
        const g = await deps.readGps(actor, t.trip_id).catch(() => null);
        if (g?.ok) gps = riddenDistance(g.points, started, closed);
        else if (at - ts(closed) < GPS_KEPT_MS) continue;
      }
      const reg = regionCache.get(t.trip_id) ?? null;
      const row: Indicator = { v: 1, trip_id: t.trip_id, started_at: started, closed_at: closed, hour_band: hourBand(started),
        day_kind: dayKind(started), stops: t.deliveries.filter(d => d.active).length, ring: reg?.ring ?? null, octant: reg?.octant ?? null,
        planned_s: plan?.total_seconds ?? null, planned_m: plan?.total_meters ?? null,
        measured_s: Math.round((ts(closed) - ts(started)) / 1000), ...gps,
        ...(gps.measured_m !== null && t.courier_actor_id && deps.distanceByName?.(t.courier_actor_id, started) ? { by_name: true } : {}) };
      if (at - ts(closed) < SETTLE_AFTER_MS) { provisional.set(t.trip_id, row); continue; }
      appendFileSync(file, JSON.stringify(row) + "\n", "utf8");
      known.add(t.trip_id);
      for (const m of [provisional, triedAt, regionCache]) m.delete(t.trip_id);
    }
  }

  async function tripView(actor: Actor, t: Trip, labels: Map<string, string>, refs: ReturnType<typeof references>, net: LocalRoadNetwork | null) {
    const at = now();
    const ev = await deps.listTripEvents(t.trip_id);
    const live = t.deliveries.filter(d => d.active);
    const sum = deps.routeSummary(ev, live.map(d => d.order_ref));
    const startedAt = ev.find(e => e.event_type === "trip_started")?.occurred_at ?? null;
    // A que ficou aberta não tem previsão nem lugar no mapa de agora: ninguém está na rua por ela.
    const made = t.left_open ? null : sum?.plan ?? null;
    const dest = new Map(deps.destinationsFor(t.trip_id).map(d => [d.order_ref, d]));
    const places = new Map(live.map(d => { const to = dest.get(d.order_ref); return [d.order_ref, to && net ? placeOf(net, to) : null]; }));
    const pointOf = (ref: string): LatLon | null => { const place = places.get(ref); return place ? rp(place.point) : null; };
    const stopsAll = [...live].sort((a, b) => (a.planned_stop_order ?? 99) - (b.planned_stop_order ?? 99))
      .map(d => {
        const to = dest.get(d.order_ref), address = to?.neemo?.address || to?.destination || null;
        return { order_ref: d.order_ref, delivery_id: d.delivery_id, state: d.state, label: address && to?.by_rider ? address + " (endereço informado pelo motoboy)" : address, point: t.left_open ? null : pointOf(d.order_ref) };
      });
    // O horário previsto de uma parada vale enquanto o caminho até ela é o planejado; o da volta, só com a rota inteira.
    const turned = made ? stopsAll.findIndex((s, i) => s.order_ref !== made.stops[i]?.order_ref) : 0, kept = turned < 0 ? stopsAll.length : turned;
    const plan = made && kept === made.stops.length && kept === stopsAll.length ? made : null;
    const pend = stopsAll.filter(s => !DONE_DELIVERY.has(s.state));
    const reg = regionOf(stopsAll.flatMap(s => (s.point ? [s.point] : [])));
    if (reg) regionCache.set(t.trip_id, reg);

    // GPS real
    let trail: ReturnType<typeof readTrail> | null = null, gpsErr: string | null = null;
    if (deps.gpsActive && t.state !== "preparando_saida" && !t.left_open) {
      const g = await deps.readGps(actor, t.trip_id).catch(() => ({ ok: false as const, status: 503 }));
      if (g.ok) trail = readTrail(g.points, stopsAll);
      else gpsErr = "Leitura do GPS indisponível agora.";
      const last = auditAt.get(actor.actor_id + t.trip_id) ?? 0;
      if (at.getTime() - last > 10 * 60_000) { deps.audit(actor, t.trip_id, trail?.pts.length ?? 0); auditAt.set(actor.actor_id + t.trip_id, at.getTime()); }
    }
    const lastPt = trail?.pts[trail.pts.length - 1];
    const fresh = deps.freshnessOf(lastPt, trail?.pts.length ?? 0, at);
    const age = lastPt ? Math.max(0, Math.round((at.getTime() - ts(lastPt.occurred_at)) / 1000)) : null;
    const usable = !!lastPt && age! <= SIGNAL_LOST_S && lastPt.accuracy_m <= USABLE_ACC_M;
    const offlineTail = !!lastPt && lastPt.captured_offline;
    const signal = t.left_open ? { estado: "sem_posicao", frase: `Último registro ${t.left_open}.` }
      : !deps.gpsActive ? { estado: "gps_desligado", frase: "GPS de viagem desligado nesta instalação." }
      : t.state === "preparando_saida" ? { estado: "aguardando_saida", frase: "Aguardando a saída do motoboy." }
      : !lastPt ? { estado: "sem_posicao", frase: gpsErr ?? "Nenhum ponto de GPS recebido nesta viagem." }
      : age! <= SAMPLE_GAP_S ? { estado: "ao_vivo", frase: offlineTail ? "Ao vivo — último trecho chegou depois, gravado sem internet." : "Ao vivo." }
      : age! <= SIGNAL_LOST_S ? { estado: "atrasado", frase: `Sem atualização há ${Math.round(age! / 60) || 1} min. Pode ser falta de internet; os pontos chegam quando a conexão voltar.` }
      : { estado: "perdido", frase: `Sinal perdido há ${Math.round(age! / 60)} min. Não é parada: o sistema não sabe onde ele está agora.` };

    // Previsão pelas ruas a partir da posição real (ou do plano, dito como plano)
    const learned = learnedRatio(refs, { ring: reg?.ring ?? null, hour_band: hourBand(startedAt ?? at.toISOString()), stops: live.length });
    const k = learned?.ratio ?? 1;
    const origin: LatLon | null = usable ? ll(lastPt!) : t.state === "preparando_saida" ? STORE : null;
    const pendPts = pend.filter(s => s.point);
    const cacheKey = [origin ? rp(origin).join() : "-", pend.map(s => s.order_ref).join("|"), t.state].join("#");
    let pred = routeCache.get(t.trip_id);
    // Recalcula quando muda o conjunto de paradas ou o estado; posição nova, no máximo a cada 15 s.
    const [originKey, pendKey, stKey] = cacheKey.split("#");
    const was = pred?.key.split("#") ?? [];
    const stale = !pred || was[1] !== pendKey || was[2] !== stKey || (was[0] === "-") !== (originKey === "-") ||
      (pred.key !== cacheKey && at.getTime() - pred.at > 15_000) || at.getTime() - pred.at > 120_000;
    if (net && stale) {
      let value: unknown = null;
      if (origin && pendPts.length === pend.length) {
        const pts = [origin, ...pendPts.map(s => places.get(s.order_ref)!), STORE];
        const m = net.legs(pts, false);
        if (m) {
          const idx = pendPts.map((_, i) => i + 1), back = pts.length - 1;
          const cost = (seq: number[]) => { let c = 0, p = 0; for (const s of seq) { const l = m[p][s]; if (!l) return Infinity; c += l.seconds + HANDLING_S; p = s; }
            const r = m[p][back]; return r ? c + r.seconds : Infinity; };
          const current = cost(idx);
          if (Number.isFinite(current)) {
            let best = idx, bestC = current;
            if (idx.length >= 2 && idx.length <= 5) for (const p of permutations(idx)) { const c = cost(p); if (c < bestC - 1) { best = p; bestC = c; } }
            let clock = 0, prev = 0, dist = 0; const path: LatLon[] = []; const eta: Record<string, number> = {}, way: Record<string, number> = {};
            for (const s of idx) { const l = m[prev][s]!; clock += l.seconds * k; dist += l.meters; path.push(...l.path.map(rp)); eta[pendPts[s - 1].order_ref] = Math.round(clock); way[pendPts[s - 1].order_ref] = Math.round(dist); clock += HANDLING_S; prev = s; }
            const r = m[prev][back]!; clock += r.seconds * k; dist += r.meters; path.push(...r.path.map(rp));
            value = { path, eta, way, return_s: Math.round(clock), remaining_m: Math.round(dist),
              suggestion: current - bestC >= 120 ? { order: best.map(s => pendPts[s - 1].order_ref), saves_s: Math.round((current - bestC) * k) } : null };
          }
        }
      }
      // Rota planejada (casa → paradas na ordem do plano → casa), desenhada só se todos os destinos resolveram.
      let planned: LatLon[] | null = null;
      if (stopsAll.length && stopsAll.every(s => s.point)) {
        const pts = [STORE, ...stopsAll.map(s => places.get(s.order_ref)!), STORE];
        const pm = net.legs(pts, false);
        if (pm) { planned = []; for (let i = 0; i + 1 < pts.length; i++) { const l = pm[i][i + 1]; if (!l) { planned = null; break; } planned.push(...l.path.map(rp)); } }
      }
      pred = { key: cacheKey, at: at.getTime(), value: { gps: value, planned } };
      routeCache.set(t.trip_id, pred);
    }
    const pv = (pred?.value ?? { gps: null, planned: null }) as { gps: null | { path: LatLon[]; eta: Record<string, number>; way: Record<string, number>; return_s: number; remaining_m: number; suggestion: unknown }; planned: LatLon[] | null };
    const ageOfPred = pred ? Math.round((at.getTime() - pred.at) / 1000) : 0;
    const startMs = startedAt ? ts(startedAt) : null;
    const next = stopsAll.map((s, i) => {
      const ps = i < kept ? made?.stops[i] : undefined;
      const plannedAt = startMs !== null && ps ? new Date(startMs + ps.arrival_seconds * 1000).toISOString() : null;
      const etaS = pv.gps?.eta[s.order_ref];
      const done = DONE_DELIVERY.has(s.state);
      // Pelo plano, um horário que já passou não é previsão: vira "passou do previsto", sem hora inventada.
      const overdue = !done && etaS === undefined && !!plannedAt && ts(plannedAt) < at.getTime();
      const predicted = done || overdue ? null
        : etaS !== undefined ? new Date(at.getTime() + (etaS - ageOfPred) * 1000).toISOString()
        : !usable && plannedAt ? plannedAt : null;
      const delay = overdue ? Math.round((at.getTime() - ts(plannedAt!)) / 1000)
        : predicted && plannedAt ? Math.round((ts(predicted) - ts(plannedAt)) / 1000) : null;
      return { order_ref: s.order_ref, state: s.state, done, label: s.label, point: s.point, planned_at: plannedAt, predicted_at: predicted,
        basis: etaS !== undefined ? "gps" : overdue ? "plano_vencido" : predicted ? "plano" : null, delay_s: delay !== null && delay > 300 ? delay : null };
    });
    const planReturn = startMs !== null && plan ? startMs + plan.total_seconds * 1000 : null;
    const returnAt = pv.gps ? new Date(at.getTime() + (pv.gps.return_s - ageOfPred) * 1000).toISOString()
      : planReturn !== null && planReturn >= at.getTime() ? new Date(planReturn).toISOString() : null;
    const returnBasis = pv.gps ? "gps" : returnAt ? "plano" : planReturn !== null ? "plano_vencido" : null;
    const whereabouts = describeWhereabouts({
      state: t.state, now: at, events: ev, stops: next.map((n, i) => ({ ...n, delivery_id: stopsAll[i].delivery_id })), net,
      point: lastPt ? { at: ll(lastPt), occurred_at: lastPt.occurred_at, usable, age_s: age! } : null,
      next_m: pend[0] ? pv.gps?.way[pend[0].order_ref] ?? null : null, return_at: returnAt, return_basis: returnBasis,
      phone: (t.courier_actor_id && deps.phoneState?.(t.courier_actor_id)) || null, notices: t.notices, left_open: t.left_open,
    });
    return {
      trip_id: t.trip_id, state: t.state, whereabouts, left_open: t.left_open ?? null,
      rider: { id: t.courier_actor_id ?? null, label: (t.courier_actor_id && labels.get(t.courier_actor_id)) || "Motoboy da casa" },
      started_at: startedAt, in_transit_s: startMs !== null && !t.left_open ? Math.max(0, Math.round((at.getTime() - startMs) / 1000)) : null,
      signal: { ...signal, freshness: fresh.freshness, age_s: age, accuracy_m: lastPt ? Math.round(lastPt.accuracy_m) : null,
        point_count: trail?.pts.length ?? 0, last_at: lastPt?.occurred_at ?? null },
      position: lastPt ? { at: rp(ll(lastPt)), accuracy_m: Math.round(lastPt.accuracy_m), occurred_at: lastPt.occurred_at, usable } : null,
      trail: trail?.segments ?? [], gaps: trail?.gaps ?? [], stops_observed: trail?.stops ?? [], measured_m: trail?.measured_m ?? 0,
      next, predicted_path: pv.gps?.path ?? null, planned_path: pv.planned,
      remaining_m: pv.gps?.remaining_m ?? null, return_at: returnAt, return_basis: returnBasis,
      suggestion: pv.gps?.suggestion ?? null, learned,
      plan: plan ? { total_s: plan.total_seconds, total_m: plan.total_meters } : null,
      route_changed: sum?.route_changed ?? false,
    };
  }

  async function handle(url: URL, actor: Actor | null): Promise<{ status: number; body: unknown }> {
    if (!actor) return { status: 401, body: { ok: false, human: "Entre com o seu acesso." } };
    if (!deps.canSeeRoute(actor.role)) return { status: 403, body: { ok: false, human: "A central é da Gerência e da Expedição." } };
    let net: LocalRoadNetwork | null = null;
    try { net = deps.openMap(); } catch { net = null; }
    if (url.pathname === "/api/central/ruas") {
      if (!net) return { status: 503, body: { ok: false, human: "Mapa local indisponível." } };
      const drawn = streetsOf(net);
      return { status: 200, body: { ok: true, store: STORE, ...drawn.layer ??= streetLayer(net, drawn.all) } };
    }
    if (url.pathname === "/api/central/mapa") {
      const snap = await deps.snapshot(actor);
      await settle(actor, snap.trips);
      const refs = references(readIndicators());
      const labels = new Map((snap.internal_riders ?? []).map(r => [r.rider_id, r.label]));
      const trips = [];
      // Quem está na rua agora vem antes da viagem que ficou aberta.
      for (const t of snap.trips.filter(t => ACTIVE.has(t.state)).sort((a, b) => +!!a.left_open - +!!b.left_open)) trips.push(await tripView(actor, t, labels, refs, net));
      for (const id of [...routeCache.keys()]) if (!trips.some(t => t.trip_id === id)) routeCache.delete(id);
      return { status: 200, body: { ok: true, now: now().toISOString(), gps_active: deps.gpsActive, store: STORE,
        map_date: net?.mapDate ?? null, policy: { live_s: SAMPLE_GAP_S, lost_s: SIGNAL_LOST_S, stop_min_s: STOP_MIN_S }, trips, references: refs } };
    }
    if (url.pathname === "/api/central/referencias") return { status: 200, body: { ok: true, ...references(readIndicators()) } };
    return { status: 404, body: { ok: false } };
  }
  // Plano exclusivo da viagem ativa do próprio motoboy. Não lê histórico GPS.
  const ownPlanCache=new Map<string,{key:string;at:number;value:unknown}>();
  async function ownPlan(actor:Actor,tripId:string):Promise<unknown>{
    if(actor.role!=="motoboy_interno")return null;
    const snap=await deps.snapshot(actor);
    const t=snap.trips.find(x=>x.trip_id===tripId && x.courier_actor_id===actor.actor_id && ACTIVE.has(x.state));
    if(!t){ownPlanCache.delete(tripId);return null;}
    const nowMs=now().getTime();
    for(const [id,c] of ownPlanCache)if(nowMs-c.at>120_000)ownPlanCache.delete(id);
    let net:LocalRoadNetwork|null=null;try{net=deps.openMap();}catch{}
    const dest=new Map(deps.destinationsFor(tripId).map(d=>[d.order_ref,d]));
    const live=t.deliveries.filter(d=>d.active).slice().sort((a,b)=>(a.planned_stop_order??99)-(b.planned_stop_order??99));
    const key=JSON.stringify([live.map(d=>[d.order_ref,d.state,dest.get(d.order_ref)?.destination,dest.get(d.order_ref)?.point]),net?.mapDate??null]);
    const cached=ownPlanCache.get(tripId);if(cached&&cached.key===key&&nowMs-cached.at<60_000)return cached.value;
    const places=live.map(d=>{const to=dest.get(d.order_ref);return to&&net?placeOf(net,to):null;});
    const next=live.map((d,i)=>{const place=places[i];return {order_ref:d.order_ref,order:i+1,state:d.state,point:place?rp(place.point):null};});
    let planned_path:LatLon[]|null=null;
    if(net&&next.length&&next.every(s=>s.point)){
      const pts=[STORE,...places.map(p=>p!),STORE];const pm=net.legs(pts,false);
      if(pm){planned_path=[];for(let i=0;i+1<pts.length;i++){const l=pm[i][i+1];if(!l){planned_path=null;break;}planned_path.push(...l.path.map(rp));}}
    }
    const lines=net?phoneStreets(streetsOf(net).all,[STORE,...next.flatMap(s=>s.point?[s.point]:[]),...planned_path??[]]):[];
    const value={trip_id:tripId,store:STORE,next,planned_path,lines,map_date:net?.mapDate??null,credit:net?.credit??null,unresolved:next.filter(s=>!s.point).length,kind:"planned_only"};
    ownPlanCache.set(tripId,{key,at:nowMs,value});return value;
  }
  /** Km medidos pelo celular que podem aparecer com o nome do motoboy, inclusive os que ainda esperam ponto atrasado. */
  const distances = (): Map<string, TripDistance> => new Map([...provisional.values(), ...readIndicators()].flatMap(r => {
    if (!r.by_name || r.measured_m === null) return [];
    const gap = r.gap_m ?? 0, meters = r.measured_m + gap;
    return [[r.trip_id, { meters, partial: gap > meters * GAP_TOLERATED }] as const];
  }));
  return { handle, ownPlan, settle, distances };
}