// CÓPIA FIEL do src/entregas/foundation/dispatch-local-roads.ts instalado no caixa (07/12), só para o teste de paridade.
import { readFileSync, statSync } from "node:fs";
type RoadLeg = { seconds: number; meters: number };

export type Point = readonly [number, number];
type Tags = Record<string, string>;
type Edge = RoadLeg & { to: string; way: string };
type Bounds = [number, number, number, number];
type RoadFile = {
  map_date: string;
  bounds: Bounds[];
  nodes: Record<string, [number, number, boolean]>;
  ways: [string, string[], Tags][];
  addresses: [string, string, number, number][];
  restrictions: [["way" | "node" | "relation", string, "from" | "via" | "to"][], Tags][];
};

const speed: Record<string, number> = {
  motorway: 48, trunk: 39, primary: 31, secondary: 27, tertiary: 24,
  unclassified: 21, residential: 19, living_street: 11, service: 12, road: 16,
};
const blocked = new Set(["no", "private", "agricultural", "forestry", "destination", "delivery", "customers"]);
const clean = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").trim();
const streetName = (s: string) => clean(s).replace(/^r /, "rua ").replace(/^av /, "avenida ").replace(/^al /, "alameda ");
const inBounds = (point: Point, b: Bounds) => point[0] >= b[0] && point[0] <= b[2] && point[1] >= b[1] && point[1] <= b[3];
const supported = (p: Point) => Number.isFinite(p[0]) && Math.abs(p[0]) <= 90 &&
  Number.isFinite(p[1]) && Math.abs(p[1]) <= 180;

function metersBetween(a: Point, b: Point) {
  const radians = Math.PI / 180;
  const dy = (b[0] - a[0]) * radians;
  const dx = (b[1] - a[1]) * radians * Math.cos((a[0] + b[0]) * radians / 2);
  return Math.hypot(dx, dy) * 6_371_000;
}

function estimatedSpeed(road: string, raw: string | undefined) {
  const posted = raw?.trim().match(/^(\d{1,3})(?:\s*km\/h)?$/)?.[1];
  const classEstimate = speed[road] ?? 18;
  return posted ? Math.min(classEstimate, Math.max(5, Number(posted))) : classEstimate;
}

type Candidate = { at: string; enteredFrom: string; via: string; seconds: number; meters: number };
class RoadHeap {
  private heap: Candidate[] = [];
  push(value: Candidate) {
    let i = this.heap.push(value) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heap[parent].seconds <= value.seconds) break;
      this.heap[i] = this.heap[parent];
      i = parent;
    }
    this.heap[i] = value;
  }
  pop(): Candidate | undefined {
    const first = this.heap[0];
    const last = this.heap.pop();
    if (!last || this.heap.length === 0) return first;
    let i = 0;
    while (2 * i + 1 < this.heap.length) {
      let child = 2 * i + 1;
      if (child + 1 < this.heap.length && this.heap[child + 1].seconds < this.heap[child].seconds) child++;
      if (this.heap[child].seconds >= last.seconds) break;
      this.heap[i] = this.heap[child];
      i = child;
    }
    this.heap[i] = last;
    return first;
  }
}

type TurnRules = { no: Set<string>; only: Set<string>; noUTurn: boolean; blockAll: boolean };
type RoadPoint = { id: string; distance: number };
export type ResolvedStop = { point: Point; exact: boolean };

export class LocalRoadNetwork {
  private readonly edges = new Map<string, Edge[]>();
  private readonly points = new Map<string, Point>();
  private readonly addresses = new Map<string, Point[]>();
  private readonly turns = new Map<string, TurnRules>();

  constructor(private readonly data: RoadFile) {
    const availableWays = new Map<string, Set<string>>();
    for (const [way, ids, tags] of data.ways) {
      const road = (tags.highway ?? "").replace(/_link$/, "");
      if (!(road in speed) || blocked.has(tags.motorcycle ?? tags.motor_vehicle ?? tags.vehicle ?? tags.access ?? "") ||
          tags.area === "yes" || tags.highway === "construction") continue;
      const oneWay = tags["oneway:motorcycle"] ?? tags.oneway ??
        (tags.junction === "roundabout" || road === "motorway" ? "yes" : "no");
      if (["reversible", "alternating"].includes(oneWay)) continue;
      const forward = oneWay !== "-1";
      const reverse = !["yes", "true", "1"].includes(oneWay);
      const represented = new Set<string>();
      for (let i = 1; i < ids.length; i++) {
        const from = ids[i - 1], to = ids[i], origin = data.nodes[from], destination = data.nodes[to];
        if (!origin || !destination || !supported([origin[0], origin[1]]) || !supported([destination[0], destination[1]])) continue;
        const originPoint: Point = [origin[0], origin[1]], destinationPoint: Point = [destination[0], destination[1]];
        const meters = metersBetween(originPoint, destinationPoint);
        if (meters <= 0 || meters > 3_000) continue;
        this.points.set(from, originPoint);
        this.points.set(to, destinationPoint);
        represented.add(from); represented.add(to);
        const install = (a: string, b: string, direction: string, signal: boolean) => {
          const cap = estimatedSpeed(road, tags["maxspeed:" + direction] ?? tags.maxspeed);
          const seconds = meters * 3.6 / cap + (signal ? 9 : 0);
          const list = this.edges.get(a) ?? [];
          list.push({ to: b, way, seconds, meters });
          this.edges.set(a, list);
        };
        if (forward) install(from, to, "forward", destination[2]);
        if (reverse) install(to, from, "backward", origin[2]);
      }
      if (represented.size) availableWays.set(way, represented);
    }
    for (const [members, tags] of data.restrictions) {
      if ((tags.except ?? "").split(/[;,]/).map(x => x.trim()).some(x => ["motorcycle", "motor_vehicle", "vehicle"].includes(x))) continue;
      const kind = tags["restriction:motorcycle"] ?? tags["restriction:motor_vehicle"] ??
        tags.restriction ?? tags["restriction:conditional"]?.split("@")[0].trim();
      if (!kind?.match(/^(no|only)_/)) continue;
      const from = members.filter(m => m[2] === "from" && m[0] === "way").map(m => m[1]);
      const to = members.filter(m => m[2] === "to" && m[0] === "way").map(m => m[1]);
      const viaNode = members.find(m => m[2] === "via" && m[0] === "node")?.[1];
      const viaWay = members.find(m => m[2] === "via" && m[0] === "way")?.[1];
      for (const entered of from) {
        if (viaNode) {
          const rule = this.turnAt(viaNode, entered);
          if (kind === "no_u_turn" && to.includes(entered)) rule.noUTurn = true;
          else for (const exit of to) (kind.startsWith("only_") ? rule.only : rule.no).add(exit);
        } else if (viaWay) {
          for (const id of availableWays.get(viaWay) ?? []) {
            if (!availableWays.get(entered)?.has(id)) continue;
            const rule = this.turnAt(id, entered);
            if (kind.startsWith("only_")) rule.blockAll = true;
            else rule.no.add(viaWay);
          }
        }
      }
    }
    for (const [street, number, lat, lon] of data.addresses) {
      if (!supported([lat, lon])) continue;
      const key = streetName(street) + "|" + clean(number);
      const matches = this.addresses.get(key) ?? [];
      matches.push([lat, lon]);
      this.addresses.set(key, matches);
    }
  }

  private turnAt(node: string, way: string): TurnRules {
    const key = node + "/" + way;
    const rule = this.turns.get(key) ?? { no: new Set<string>(), only: new Set<string>(), noUTurn: false, blockAll: false };
    this.turns.set(key, rule);
    return rule;
  }

  get mapDate() { return this.data.map_date; }
  get roadNodes() { return this.points.size; }

  resolve(text: string): ResolvedStop | null {
    const coords = text.match(/^\s*(-?\d{1,3}\.\d{4,12})\s*[, ]\s*(-?\d{1,3}\.\d{4,12})\s*$/);
    if (coords) {
      const point: Point = [Number(coords[1]), Number(coords[2])];
      return supported(point) && this.data.bounds.some(b => inBounds(point, b)) ? { point, exact: true } : null;
    }
    const match = clean(text).match(/^(.+?) (\d+[a-z]?)(?: sao paulo(?: sp)?| sp)?$/);
    if (!match) return null;
    const candidates = this.addresses.get(streetName(match[1]) + "|" + match[2]) ?? [];
    const [first] = candidates;
    if (!first || !candidates.every(p => metersBetween(p, first) <= 38) ||
        !this.data.bounds.some(b => inBounds(first, b))) return null;
    return { point: first, exact: false };
  }

  matrix(points: readonly Point[]): (RoadLeg | null)[][] | null {
    if (points.length < 2 || points.length > 6) return null;
    const snaps = points.map(point => this.snap(point));
    if (snaps.some(node => !node)) return null;
    const usable = snaps as RoadPoint[];
    const unique = new Set(usable.map(s => s.id));
    const computed = new Map([...unique].map(id => [id, this.routesFrom(id, unique)]));
    return usable.map((from, i) => usable.map((to, j) => {
      if (i === j) return { seconds: 0, meters: 0 };
      const path = computed.get(from.id)?.get(to.id);
      if (!path) return null;
      const access = from.distance + to.distance;
      return { seconds: path.seconds + access / 2.3, meters: path.meters + access };
    }));
  }

  private snap(point: Point): RoadPoint | null {
    if (!this.data.bounds.some(b => inBounds(point, b))) return null;
    let nearest: RoadPoint | null = null;
    for (const [id, p] of this.points) {
      if (Math.abs(p[0] - point[0]) > .002 || Math.abs(p[1] - point[1]) > .002) continue;
      const distance = metersBetween(point, p);
      if (distance <= 160 && (!nearest || nearest.distance > distance)) nearest = { id, distance };
    }
    return nearest;
  }

  private routesFrom(start: string, targets: Set<string>): Map<string, RoadLeg> {
    const done = new Map<string, RoadLeg>();
    const distances = new Map<string, number>();
    const queue = new RoadHeap();
    const startNode = { at: start, enteredFrom: "", via: "", seconds: 0, meters: 0 };
    const id = (p: Candidate) => p.at + "/" + p.via + "/" + p.enteredFrom;
    distances.set(id(startNode), 0);
    queue.push(startNode);
    let work = 0;
    for (let current = queue.pop(); current && work < 320_000; current = queue.pop()) {
      if (current.seconds !== distances.get(id(current))) continue;
      work++;
      if (targets.has(current.at) && !done.has(current.at)) {
        done.set(current.at, { seconds: current.seconds, meters: current.meters });
        if (done.size === targets.size) break;
      }
      const rule = this.turns.get(current.at + "/" + current.via);
      const roads = this.edges.get(current.at) ?? [];
      for (const edge of roads) {
        if (rule && (rule.blockAll || rule.no.has(edge.way) || (rule.only.size > 0 && !rule.only.has(edge.way)) ||
                    (rule.noUTurn && edge.to === current.enteredFrom))) continue;
        const extra = edge.to === current.enteredFrom ? 12 : current.via && edge.way !== current.via ? 2 : 0;
        const next = { at: edge.to, enteredFrom: current.at, via: edge.way,
          seconds: current.seconds + edge.seconds + extra, meters: current.meters + edge.meters };
        const key = id(next);
        if (next.seconds >= (distances.get(key) ?? Infinity)) continue;
        distances.set(key, next.seconds);
        queue.push(next);
      }
    }
    return done;
  }
}

export function readLocalRoadNetwork(file: string): LocalRoadNetwork {
  if (statSync(file).size > 48 * 1024 * 1024) throw new Error("mapa_grande_demais");
  const data: RoadFile = JSON.parse(readFileSync(file, "utf8"));
  if (!Number.isFinite(Date.parse(data.map_date)) || !data.bounds.length || !data.ways.length) throw new Error("mapa_invalido");
  return new LocalRoadNetwork(data);
}
