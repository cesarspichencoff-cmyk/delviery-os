import { readFileSync, statSync } from "node:fs";
import type { RoadLeg } from "./dispatch-route-plan";

export type Point = readonly [number, number];
export type Leg = RoadLeg & { path: Point[] };
/** Com a rua, o trajeto chega por ela, e não pela rua de trás que por acaso está mais perto do ponto. */
export type ResolvedStop = { point: Point; exact: boolean; street?: string };
type Tags = Record<string, string>;
type Bounds = [number, number, number, number];
/** Mapa de bairro: vias com as etiquetas do OpenStreetMap e uma lista de endereços. */
type RoadFile = {
  map_date: string;
  bounds: Bounds[];
  nodes: Record<string, [number, number, boolean]>;
  ways: [string, string[], Tags][];
  addresses: [string, string, number, number][];
  restrictions: [["way" | "node" | "relation", string, "from" | "via" | "to"][], Tags][];
};
/** Mapa da cidade, feito por tools/mapa_de_ruas.py. "Diferenças": cada valor é escrito como o que muda do anterior. */
type CityFile = {
  format: 2;
  map_date: string;
  /** Quem as telas citam junto do desenho: a licença dos dados exige. */
  credit: string;
  bounds: Bounds[];
  roads: string[];
  /** lat, lon de cada ponto em milionésimos de grau (diferenças). */
  nodes: number[];
  /** Pontos com semáforo (diferenças). */
  signals: number[];
  names: string[];
  /** Tipo em roads, limite da placa (0 = sem), mão única na ordem dos pontos (1), marcas (1 = cópia para conversão proibida, 2 = túnel), nome (-1 = sem), pontos (diferenças). */
  ways: number[][];
  /** Ponto, via por onde se chega, via em que não se pode entrar; de três em três. */
  turns: number[];
  /** Rua → trechos de um lado só; trecho = número, lat, lon (diferenças), em ordem de número. */
  streets: [string, number[][]][];
};

const speed: Record<string, number> = {
  motorway: 48, trunk: 39, primary: 31, secondary: 27, tertiary: 24,
  unclassified: 21, residential: 19, living_street: 11, service: 12, road: 16,
};
/** Importância no desenho: 0 = via expressa e avenida grande, 1 = avenida, 2 = rua que recolhe o bairro, 3 = rua pequena. */
const rankOf = (road: string): Rank => (["motorway", "trunk", "primary"].includes(road) ? 0 : road === "secondary" ? 1 : road === "tertiary" ? 2 : 3);
const blocked = new Set(["no", "private", "agricultural", "forestry", "destination", "delivery", "customers"]);
const SIGNAL_S = 9, STREET_CHANGE_S = 2, U_TURN_S = 12, WALK_M_PER_S = 2.3;
/** Longe da rua mais que isto, o mapa não sabe por onde se chega. */
const MAX_ACCESS_M = 160;
/** Mesmo número em lugares mais distantes que isto: são ruas diferentes com o mesmo nome. */
const SAME_PLACE_M = 60;
/** Número logo além do último conhecido da rua (em São Paulo o número acompanha os metros). */
const NUMBER_SLACK = 20;
/** Cidade vizinha tem rua com o mesmo nome: escrita depois do número, o mapa de São Paulo não adivinha. */
const OTHER_CITY = / (osasco|guarulhos|taboao|santo andre|sao bernardo|sao caetano|diadema|maua|barueri|alphaville|santana de parnaiba|carapicuiba|cotia|embu|itapecerica|itapevi|jandira|caieiras|cajamar|mairipora|franco da rocha|aruja|ferraz|poa|suzano|mogi|ribeirao pires)( |$)/;

const clean = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").trim();
const kinds: Record<string, string> = { r: "rua", av: "avenida", al: "alameda", pc: "praca", pca: "praca", tv: "travessa", trav: "travessa",
  estr: "estrada", rod: "rodovia", lgo: "largo", lg: "largo" };
const titles: Record<string, string> = { dr: "doutor", dra: "doutora", prof: "professor", profa: "professora", eng: "engenheiro", cel: "coronel",
  cap: "capitao", gen: "general", gal: "general", mal: "marechal", brig: "brigadeiro", alm: "almirante", pres: "presidente", gov: "governador",
  sen: "senador", dep: "deputado", ver: "vereador", des: "desembargador", min: "ministro", cons: "conselheiro", pe: "padre", sta: "santa",
  sto: "santo", ten: "tenente", maj: "major", sgt: "sargento", mons: "monsenhor", visc: "visconde", emb: "embaixador", nsa: "nossa", sra: "senhora" };
/** Nome comparável: sem acento, com tipo e título por extenso ("R. Dr. X" = "Rua Doutor X"). */
export const streetName = (s: string) => clean(s).split(" ").map((word, i, all) =>
  (i === 0 ? kinds[word] : i < all.length - 1 ? titles[word] : undefined) ?? word).join(" ");
const inBounds = (point: Point, b: Bounds) => point[0] >= b[0] && point[0] <= b[2] && point[1] >= b[1] && point[1] <= b[3];
const supported = (p: Point) => Number.isFinite(p[0]) && Math.abs(p[0]) <= 90 &&
  Number.isFinite(p[1]) && Math.abs(p[1]) <= 180;

const RADIANS = Math.PI / 180, EARTH_M = 6_371_000;
function metersBetween(a: Point, b: Point) {
  const dy = (b[0] - a[0]) * RADIANS;
  const dx = (b[1] - a[1]) * RADIANS * Math.cos((a[0] + b[0]) * RADIANS / 2);
  return Math.hypot(dx, dy) * EARTH_M;
}

function estimatedSpeed(road: string, raw: string | undefined) {
  const posted = raw?.trim().match(/^(\d{1,3})(?:\s*km\/h)?$/)?.[1];
  const classEstimate = speed[road] ?? 18;
  return posted ? Math.min(classEstimate, Math.max(5, Number(posted))) : classEstimate;
}

/** Data no nome da rua, por extenso: "9 de julho" e "nove de julho" são a mesma. */
const DAYS = " primeiro dois tres quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove vinte".split(" ");
const spelled = (name: string) => name.replace(/\b(\d{1,2}) (?=de (?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b)/, (typed, day) => {
  const n = Number(day), tens = n < 30 ? "vinte" : "trinta";
  return n < 1 || n > 31 ? typed : (DAYS[n] ?? tens + (n % 10 ? " e " + DAYS[n % 10] : "")) + " ";
});

/** O nome como se fala, sem tipo, título nem ligação: "Av. Brig. Faria Lima", "Faria Lima" e "Rua Mello"/"Melo" se encontram. */
const kindWords = new Set(Object.values(kinds)), titleWords = new Set(Object.values(titles).filter(t => !["santa", "santo", "nossa", "senhora"].includes(t)));
const sound = (name: string) => {
  const [first, ...rest] = spelled(name).split(" "), words = kindWords.has(first) && rest.length ? rest : [first, ...rest];
  const kept = words.filter((w, i) => !["de", "da", "do", "das", "dos", "e", "d"].includes(w) && !(titleWords.has(w) && i < words.length - 1));
  return kept.join("").replace(/ph/g, "f").replace(/th/g, "t").replace(/y/g, "i").replace(/w/g, "v").replace(/k/g, "c").replace(/z/g, "s").replace(/(.)\1+/g, "$1");
};

type TurnRules = { no: Set<number>; only: Set<number>; noUTurn: boolean; blockAll: boolean };
export type Rank = 0 | 1 | 2 | 3;
type Way = { name: string | null; sound: number; rank: Rank; draw: boolean; tunnel: boolean; street: number; nodes: number[]; forward: number; backward: number };
/** Lugar na rua: o trecho mais perto, quanto dele já ficou para trás (0 a 1) e a distância até a rua. */
type Place = { edge: number; along: number; away: number };
type Run = { numbers: number[]; points: Point[] };

/** Fila do menor tempo, em vetores: a rota pela cidade passa por centenas de milhares de trechos. */
class CostHeap {
  private costs: number[] = [];
  private edges: number[] = [];
  get size() { return this.edges.length; }
  push(cost: number, edge: number) {
    const { costs, edges } = this;
    let i = edges.length;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (costs[parent] <= cost) break;
      costs[i] = costs[parent]; edges[i] = edges[parent];
      i = parent;
    }
    costs[i] = cost; edges[i] = edge;
  }
  pop(): [number, number] {
    const { costs, edges } = this, first: [number, number] = [costs[0], edges[0]];
    const cost = costs.pop()!, edge = edges.pop()!, size = edges.length;
    if (size) {
      let i = 0;
      for (let child = 1; child < size; child = 2 * i + 1) {
        if (child + 1 < size && costs[child + 1] < costs[child]) child++;
        if (costs[child] >= cost) break;
        costs[i] = costs[child]; edges[i] = edges[child];
        i = child;
      }
      costs[i] = cost; edges[i] = edge;
    }
    return first;
  }
}

/** Soma acumulada: desfaz a escrita por diferenças. */
const running = (values: readonly number[]) => { let sum = 0; return values.map(v => (sum += v)); };

export class LocalRoadNetwork {
  readonly mapDate: string;
  readonly credit: string;
  readonly bounds: readonly Bounds[];
  private readonly lat: number[] = [];
  private readonly lon: number[] = [];
  private readonly signal: boolean[] = [];
  private readonly ways: Way[] = [];
  private readonly turns = new Map<number, TurnRules>();
  private readonly exact = new Map<string, Point[]>();
  private readonly streets = new Map<string, Run[]>();
  private readonly spoken = new Map<string, Run[]>();
  private readonly sounds = new Map<string, number>();
  /** Trechos com sentido. Os que saem do ponto n são first[n] até first[n + 1]. */
  private first = new Int32Array(0);
  private from = new Int32Array(0);
  private to = new Int32Array(0);
  private way = new Int32Array(0);
  private meters = new Float64Array(0);
  private seconds = new Float64Array(0);
  private reverse = new Int32Array(0);
  private best = new Float64Array(0);
  private came = new Int32Array(0);
  private readonly known = new Map<string, Map<string, Leg | null>>();

  constructor(data: RoadFile | CityFile) {
    this.mapDate = data.map_date;
    this.credit = "credit" in data ? data.credit : "Ruas © OpenStreetMap (ODbL)";
    this.bounds = data.bounds;
    if ("format" in data) this.readCity(data);
    else this.readNeighbourhood(data);
    this.link();
  }

  private readCity(data: CityFile) {
    if (data.format !== 2) throw new Error("mapa_de_formato_desconhecido");
    let lat = 0, lon = 0;
    for (let i = 0; i < data.nodes.length; i += 2) {
      this.lat.push((lat += data.nodes[i]) / 1e6);
      this.lon.push((lon += data.nodes[i + 1]) / 1e6);
      this.signal.push(false);
    }
    for (const node of running(data.signals)) this.signal[node] = true;
    const spoken = data.names.map(name => this.soundOf(name));
    data.ways.forEach(([kind, posted, oneWay, marks, name, ...steps], i) => {
      const road = data.roads[kind], cap = estimatedSpeed(road, posted ? String(posted) : undefined);
      this.ways.push({ name: data.names[name] ?? null, sound: spoken[name] ?? -1, rank: rankOf(road), draw: !(marks & 1), tunnel: (marks & 2) > 0, street: name >= 0 ? name : data.names.length + i,
        nodes: running(steps), forward: cap, backward: oneWay ? 0 : cap });
    });
    for (let i = 0; i < data.turns.length; i += 3) {
      const [node, entered, exit] = data.turns.slice(i, i + 3), rule = this.turnAt(node, entered);
      if (entered === exit) rule.noUTurn = true; else rule.no.add(exit);
    }
    for (const [street, flats] of data.streets) {
      const runs = flats.map(flat => {
        const [numbers, lats, lons] = [0, 1, 2].map(k => running(flat.filter((_, i) => i % 3 === k)));
        return { numbers, points: numbers.map((_, i): Point => [lats[i] / 1e6, lons[i] / 1e6]) };
      }), name = streetName(street);
      this.streets.set(name, runs);
      this.spoken.set(sound(name), [...this.spoken.get(sound(name)) ?? [], ...runs]);
    }
  }

  private readNeighbourhood(data: RoadFile) {
    const index = new Map<string, number>(), byId = new Map<string, number>(), names = new Map<string, number>();
    const nodeOf = (id: string): number | null => {
      const n = data.nodes[id];
      if (!n || !supported([n[0], n[1]])) return null;
      let i = index.get(id);
      if (i === undefined) {
        index.set(id, i = this.lat.length);
        this.lat.push(n[0]); this.lon.push(n[1]); this.signal.push(n[2]);
      }
      return i;
    };
    for (const [id, ids, tags] of data.ways) {
      const road = (tags.highway ?? "").replace(/_link$/, "");
      if (!(road in speed) || blocked.has(tags.motorcycle ?? tags.motor_vehicle ?? tags.vehicle ?? tags.access ?? "") ||
          tags.area === "yes" || tags.highway === "construction") continue;
      const oneWay = tags["oneway:motorcycle"] ?? tags.oneway ??
        (tags.junction === "roundabout" || road === "motorway" ? "yes" : "no");
      if (["reversible", "alternating"].includes(oneWay)) continue;
      const nodes = ids.flatMap(node => nodeOf(node) ?? []);
      if (nodes.length < 2) continue;
      const street = tags.name ?? "via " + id;
      if (!names.has(street)) names.set(street, names.size);
      byId.set(id, this.ways.length);
      this.ways.push({ name: tags.name ?? null, sound: tags.name ? this.soundOf(tags.name) : -1, rank: rankOf(road), draw: true, tunnel: tags.tunnel === "yes", street: names.get(street)!, nodes,
        forward: oneWay === "-1" ? 0 : estimatedSpeed(road, tags["maxspeed:forward"] ?? tags.maxspeed),
        backward: ["yes", "true", "1"].includes(oneWay) ? 0 : estimatedSpeed(road, tags["maxspeed:backward"] ?? tags.maxspeed) });
    }
    for (const [members, tags] of data.restrictions) {
      if ((tags.except ?? "").split(/[;,]/).map(x => x.trim()).some(x => ["motorcycle", "motor_vehicle", "vehicle"].includes(x))) continue;
      const kind = tags["restriction:motorcycle"] ?? tags["restriction:motor_vehicle"] ??
        tags.restriction ?? tags["restriction:conditional"]?.split("@")[0].trim();
      if (!kind?.match(/^(no|only)_/)) continue;
      const waysAs = (role: string) => members.flatMap(m => (m[0] === "way" && m[2] === role ? byId.get(m[1]) ?? [] : []));
      const from = waysAs("from"), to = waysAs("to"), viaWay = waysAs("via")[0];
      const viaNode = index.get(members.find(m => m[2] === "via" && m[0] === "node")?.[1] ?? "");
      for (const entered of from) {
        if (viaNode !== undefined) {
          const rule = this.turnAt(viaNode, entered);
          if (kind === "no_u_turn" && to.includes(entered)) rule.noUTurn = true;
          else for (const exit of to) (kind.startsWith("only_") ? rule.only : rule.no).add(exit);
        } else if (viaWay !== undefined) {
          // Via-way restrictions are handled conservatively at their entry.
          for (const node of new Set(this.ways[viaWay].nodes)) {
            if (!this.ways[entered].nodes.includes(node)) continue;
            const rule = this.turnAt(node, entered);
            if (kind.startsWith("only_")) rule.blockAll = true;
            else rule.no.add(viaWay);
          }
        }
      }
    }
    for (const [street, number, lat, lon] of data.addresses) {
      if (!supported([lat, lon])) continue;
      const key = streetName(street) + "|" + clean(number);
      this.exact.set(key, [...this.exact.get(key) ?? [], [lat, lon]]);
    }
  }

  private soundOf(street: string): number {
    const key = sound(streetName(street));
    if (!this.sounds.has(key)) this.sounds.set(key, this.sounds.size);
    return this.sounds.get(key)!;
  }

  private turnAt(node: number, way: number): TurnRules {
    const key = node * 1e6 + way;
    const rule = this.turns.get(key) ?? { no: new Set<number>(), only: new Set<number>(), noUTurn: false, blockAll: false };
    this.turns.set(key, rule);
    return rule;
  }

  private at(node: number): Point { return [this.lat[node], this.lon[node]]; }

  private link() {
    const pieces: [number, number, number, number, number, number][] = [];
    this.ways.forEach((way, w) => {
      for (let i = 1; i < way.nodes.length; i++) {
        const a = way.nodes[i - 1], b = way.nodes[i], meters = metersBetween(this.at(a), this.at(b));
        if (meters <= 0 || meters > 3_000) continue;
        const go = way.forward ? pieces.push([a, b, w, meters, meters * 3.6 / way.forward, -1]) - 1 : -1;
        const back = way.backward ? pieces.push([b, a, w, meters, meters * 3.6 / way.backward, go]) - 1 : -1;
        if (go >= 0) pieces[go][5] = back;
      }
    });
    const order = pieces.map((_, i) => i).sort((x, y) => pieces[x][0] - pieces[y][0] || x - y), place = new Int32Array(pieces.length);
    order.forEach((piece, i) => { place[piece] = i; });
    const column = (k: number) => order.map(i => pieces[i][k]);
    [this.from, this.to, this.way] = [0, 1, 2].map(k => Int32Array.from(column(k)));
    [this.meters, this.seconds] = [3, 4].map(k => Float64Array.from(column(k)));
    this.reverse = Int32Array.from(column(5), i => (i < 0 ? -1 : place[i]));
    this.first = new Int32Array(this.lat.length + 1);
    for (const node of this.from) this.first[node + 1]++;
    for (let i = 0; i < this.lat.length; i++) this.first[i + 1] += this.first[i];
    this.best = new Float64Array(pieces.length);
    this.came = new Int32Array(pieces.length);
  }

  resolve(text: string): ResolvedStop | null {
    const coords = text.match(/^\s*(-?\d{1,3}\.\d{4,12})\s*[, ]\s*(-?\d{1,3}\.\d{4,12})\s*$/);
    if (coords) {
      const point: Point = [Number(coords[1]), Number(coords[2])];
      return supported(point) && this.bounds.some(b => inBounds(point, b)) ? { point, exact: true } : null;
    }
    // Do jeito que se escreve: "Av. 9 de Julho, 3000, ap 12, Itaim". Vale o maior nome de rua que existe antes de um número: há rua chamada "Travessa da Alba 2".
    const words = clean(text);
    for (const m of [...words.matchAll(/ (\d+)([a-z]?)(?= |$)/g)].reverse()) {
      const place = OTHER_CITY.test(words.slice(m.index + m[0].length)) ? undefined : this.house(streetName(words.slice(0, m.index)), m[1], m[2]);
      if (place !== undefined) return place;
    }
    return null;
  }

  /** Sem rua com esse nome, `undefined`. Rua que existe, mas sem lugar certo para o número: `null`, e não se tenta outra. */
  private house(street: string, digits: string, letter: string): ResolvedStop | null | undefined {
    const number = Number(digits), listed = this.exact.get(street + "|" + digits + letter), name = spelled(street);
    if (listed) return this.onePlace(listed, 38, street);
    const named = [...new Set([street, name])].flatMap(s => this.streets.get(s) ?? []), runs = named.length ? named : this.spoken.get(sound(street));
    if (!runs) return undefined;
    // Nome igual; se não existe, o que soa igual. Do lado certo da rua; se desse lado não há número perto, vale o outro.
    const places = [0, 1].map(side =>
      runs.filter(run => ((run.numbers[0] - number) % 2 === 0) === (side === 0)).map(run => numberOn(run, number)).filter((p): p is Point => !!p));
    return this.onePlace(places[0].length ? places[0] : places[1], SAME_PLACE_M, street);
  }

  private onePlace(candidates: readonly Point[], within: number, street: string): ResolvedStop | null {
    const [first] = candidates;
    return first && candidates.every(p => metersBetween(p, first) <= within) && this.bounds.some(b => inBounds(first, b))
      ? { point: first, exact: false, street } : null;
  }

  matrix(points: readonly (Point | ResolvedStop)[]): (RoadLeg | null)[][] | null {
    if (points.length < 2 || points.length > 6) return null;
    return this.legs(points)?.map(row => row.map(leg => leg && { seconds: leg.seconds, meters: leg.meters })) ?? null;
  }

  /** Tempo, distância e desenho de cada ponto a cada outro. Sem volta ao primeiro, a coluna dele fica vazia. */
  legs(stops: readonly (Point | ResolvedStop)[], backToFirst = true): (Leg | null)[][] | null {
    if (stops.length < 2 || stops.length > 8) return null;
    const places: Place[] = [], points = stops.map(stop => ("point" in stop ? stop.point : stop));
    for (const [i, point] of points.entries()) {
      const stop = stops[i], street = "point" in stop && stop.street ? this.sounds.get(sound(streetName(stop.street))) : undefined;
      const place = this.bounds.some(b => inBounds(point, b)) ? this.nearest(point, MAX_ACCESS_M, w => w.sound === street) : null;
      if (!place) return null;
      places.push(place);
    }
    const id = (p: Place) => p.edge + ":" + p.along;
    if (this.known.size > 120) this.known.clear();
    return places.map((from, i) => {
      const wanted = places.map((_, j) => j !== i && (j > 0 || backToFirst));
      const legs = this.known.get(id(from)) ?? new Map<string, Leg | null>();
      this.known.set(id(from), legs);
      const missing = places.filter((to, j) => wanted[j] && !legs.has(id(to)));
      if (missing.length) this.routes(from, missing).forEach((leg, k) => legs.set(id(missing[k]), leg));
      return places.map((to, j) => {
        if (i === j) return { seconds: 0, meters: 0, path: [points[i]] };
        const leg = wanted[j] ? legs.get(id(to)) : null, access = from.away + to.away;
        return leg ? { seconds: leg.seconds + access / WALK_M_PER_S, meters: leg.meters + access, path: [points[i], ...leg.path, points[j]] } : null;
      });
    });
  }

  /** Nome da rua onde o ponto está. Longe de rua com nome, não há nome. */
  streetAt(point: Point, within = 45): string | null {
    const place = this.nearest(point, within, way => way.name !== null), way = place && this.ways[this.way[place.edge]];
    return way?.name ?? null;
  }

  /** O traçado das vias, para desenhar: trechos seguidos da mesma importância viram uma linha só. */
  drawing(): { rank: Rank; path: Point[] }[] {
    const left = new Set<number>(), touching = new Map<string, number[]>(), lines: { rank: Rank; path: Point[] }[] = [];
    const key = (way: Way, node: number) => way.rank + ":" + node;
    this.ways.forEach((way, i) => {
      if (!way.draw) return;
      left.add(i);
      for (const node of [way.nodes[0], way.nodes[way.nodes.length - 1]]) touching.set(key(way, node), [...touching.get(key(way, node)) ?? [], i]);
    });
    for (const first of left) {
      left.delete(first);
      const way = this.ways[first], nodes = [...way.nodes];
      for (const _side of [0, 1]) {
        for (let next: number | undefined; (next = touching.get(key(way, nodes[nodes.length - 1]))!.find(i => left.has(i))) !== undefined;) {
          left.delete(next);
          const more = this.ways[next].nodes;
          nodes.push(...(more[0] === nodes[nodes.length - 1] ? more : [...more].reverse()).slice(1));
        }
        nodes.reverse();
      }
      lines.push({ rank: way.rank, path: nodes.map(n => this.at(n)) });
    }
    return lines;
  }

  /** O trecho mais perto. Havendo algum do jeito preferido ao alcance, é o mais perto desses. Túnel passa embaixo: ninguém chega à rua por ele. */
  private nearest(point: Point, within: number, prefer: (way: Way) => boolean): Place | null {
    const { lat, lon, from, to } = this, reach = within / 100_000, cos = Math.cos(point[0] * RADIANS);
    let any: Place | null = null, preferred: Place | null = null;
    for (let edge = 0; edge < from.length; edge++) {
      const a = from[edge], b = to[edge], ay = lat[a] - point[0], by = lat[b] - point[0];
      if ((ay > reach && by > reach) || (ay < -reach && by < -reach)) continue;
      const ax = (lon[a] - point[1]) * cos, bx = (lon[b] - point[1]) * cos, way = this.ways[this.way[edge]];
      if ((ax > reach && bx > reach) || (ax < -reach && bx < -reach) || way.tunnel) continue;
      const dx = bx - ax, dy = by - ay, along = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
      const away = Math.hypot(ax + dx * along, ay + dy * along) * RADIANS * EARTH_M;
      if (away > within) continue;
      if (!any || away < any.away) any = { edge, along, away };
      if (prefer(way) && (!preferred || away < preferred.away)) preferred = { edge, along, away };
    }
    return preferred ?? any;
  }

  /** Dijkstra por trecho com sentido: é o trecho por onde se chega que decide conversão proibida e retorno. */
  private routes(source: Place, targets: readonly Place[]): (Leg | null)[] {
    const { best, came, from, to, way, seconds, first, reverse, ways, turns } = this;
    best.fill(Infinity);
    const lights = (edge: number) => (this.signal[to[edge]] ? SIGNAL_S : 0);
    const sides = (p: Place) => [[p.edge, p.along], [reverse[p.edge], 1 - p.along]].filter(([edge]) => edge >= 0);
    const ends = new Map<number, [number, number][]>();
    targets.forEach((target, k) => { for (const [edge, along] of sides(target)) ends.set(edge, [...ends.get(edge) ?? [], [k, along]]); });
    const arrival = targets.map(() => ({ cost: Infinity, via: -1, edge: -1, along: 0 }));
    const start = new Map(sides(source) as [number, number][]), heap = new CostHeap();
    let pending = Infinity;
    /** Entrou no trecho com este custo: quem mora nele já tem como ser alcançado. */
    const reach = (edge: number, cost: number, via: number, after: number) => {
      for (const [k, along] of ends.get(edge) ?? []) {
        const total = cost + (along - after) * seconds[edge];
        if (along >= after && total < arrival[k].cost) arrival[k] = { cost: total, via, edge, along };
      }
      pending = Math.max(...arrival.map(a => a.cost));
    };
    for (const [edge, along] of start) {
      reach(edge, 0, -1, along);
      best[edge] = (1 - along) * seconds[edge] + lights(edge);
      came[edge] = -1;
      heap.push(best[edge], edge);
    }
    while (heap.size) {
      const [cost, edge] = heap.pop();
      if (cost >= pending) break;
      if (cost !== best[edge]) continue;
      const node = to[edge], rule = turns.get(node * 1e6 + way[edge]), street = ways[way[edge]].street;
      if (rule?.blockAll) continue;
      for (let next = first[node]; next < first[node + 1]; next++) {
        const back = to[next] === from[edge];
        if (rule && (rule.no.has(way[next]) || (rule.only.size > 0 && !rule.only.has(way[next])) || (rule.noUTurn && back))) continue;
        const entered = cost + (back ? U_TURN_S : ways[way[next]].street !== street ? STREET_CHANGE_S : 0);
        if (ends.has(next)) reach(next, entered, edge, 0);
        const total = entered + seconds[next] + lights(next);
        if (total >= best[next]) continue;
        best[next] = total;
        came[next] = edge;
        heap.push(total, next);
      }
    }
    return arrival.map(({ cost, via, edge, along }) => {
      if (!Number.isFinite(cost)) return null;
      const inside = (e: number, t: number): Point => [this.lat[from[e]] + (this.lat[to[e]] - this.lat[from[e]]) * t, this.lon[from[e]] + (this.lon[to[e]] - this.lon[from[e]]) * t];
      let meters = along * this.meters[edge];
      const path: Point[] = [inside(edge, along)];
      if (via < 0) meters -= start.get(edge)! * this.meters[edge];
      else path.push(this.at(from[edge]));
      for (let e = via; e >= 0; e = came[e]) {
        const partial = came[e] < 0;
        meters += this.meters[e] * (partial ? 1 - start.get(e)! : 1);
        path.push(partial ? inside(e, start.get(e)!) : this.at(from[e]));
      }
      if (via < 0) path.push(inside(edge, start.get(edge)!));
      return { seconds: cost, meters, path: path.reverse() };
    });
  }
}

/** Onde fica o número no trecho: entre dois conhecidos, em proporção; fora da ponta por pouco, na ponta. */
function numberOn({ numbers, points }: Run, number: number): Point | null {
  const last = numbers.length - 1;
  if (number < numbers[0] - NUMBER_SLACK || number > numbers[last] + NUMBER_SLACK) return null;
  const after = numbers.findIndex(n => n >= number);
  if (after <= 0) return points[after < 0 ? last : 0];
  const [a, b] = [points[after - 1], points[after]], part = (number - numbers[after - 1]) / (numbers[after] - numbers[after - 1]);
  return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
}

export function readLocalRoadNetwork(file: string): LocalRoadNetwork {
  if (statSync(file).size > 48 * 1024 * 1024) throw new Error("mapa_grande_demais");
  const data: RoadFile | CityFile = JSON.parse(readFileSync(file, "utf8"));
  if (!Number.isFinite(Date.parse(data.map_date)) || !data.bounds.length || !data.ways.length) throw new Error("mapa_invalido");
  return new LocalRoadNetwork(data);
}
