import { DESVIO_TOLERADO_S, goesBefore, quickDrop } from "./dispatch-priority";

/**
 * Estimate a round trip using directed road legs. Coordinates and address
 * strings are deliberately absent from the plan carried by the trip journal.
 */
export interface RoadLeg {
  seconds: number;
  meters: number;
}

export interface DispatchStop {
  order_ref: string;
  due_in_seconds?: number;
  /** Há quanto tempo o pedido foi aberto. Manda na ordem quando o atraso é grande. */
  waited_seconds?: number;
  /** Tempo na porta desta parada (só deixar × cobrar). Ausente = o padrão do plano. */
  handling_seconds?: number;
}

export interface DispatchRoutePlan {
  source: "osm_local";
  map_date: string;
  created_at: string;
  handling_seconds: number;
  total_seconds: number;
  total_meters: number;
  return_seconds: number;
  stops: Array<{
    order_ref: string;
    arrival_seconds: number;
    travel_seconds: number;
    travel_meters: number;
    late_seconds: number | null;
    /** Só quando difere do padrão do plano; planos antigos não têm. */
    handling_seconds?: number;
  }>;
}

const compare = (a: number[], b: number[]) =>
  (a.map((value, i) => value - b[i]).find(delta => delta !== 0) ?? 0) < 0;

export function optimizeDispatchRoute(
  orders: readonly DispatchStop[],
  legs: readonly (readonly (RoadLeg | null)[])[],
  handlingSeconds: number,
  mapDate: string,
  now: Date,
  preserveOrder = false,
): DispatchRoutePlan | null {
  const count = orders.length;
  if (count < 1 || count > 5 || legs.length !== count + 1 ||
      legs.some(row => row.length !== count + 1) ||
      new Set(orders.map(order => order.order_ref)).size !== count ||
      !Number.isInteger(handlingSeconds) || handlingSeconds < 0 || handlingSeconds > 900) return null;

  const legAt = (from: number, to: number): RoadLeg | null => {
    const leg = legs[from]?.[to];
    return leg && Number.isFinite(leg.seconds) && leg.seconds >= 0 &&
      Number.isFinite(leg.meters) && leg.meters >= 0 ? leg : null;
  };
  const handlingOf = (index: number) => orders[index - 1].handling_seconds ?? handlingSeconds;
  if (orders.some(o => o.handling_seconds !== undefined &&
      (!Number.isInteger(o.handling_seconds) || o.handling_seconds < 0 || o.handling_seconds > 900))) return null;
  const arrivalAt = (sequence: number[], target: number): number => {
    let clock = 0, at = 0;
    for (const stop of sequence) {
      const road = legAt(at, stop);
      if (!road) return Infinity;
      clock += Math.ceil(road.seconds);
      if (stop === target) return clock;
      clock += handlingOf(stop);
      at = stop;
    }
    return Infinity;
  };
  /** Quem está muito atrasado só espera por parada de só deixar, e só se ela quase não custar nada. */
  const respectsDelay = (sequence: number[]) => sequence.every((stop, i) => {
    const ahead = sequence.slice(0, i).filter(other => goesBefore(orders[stop - 1], orders[other - 1]));
    if (!ahead.length) return true;
    if (!ahead.every(other => quickDrop(orders[other - 1]))) return false;
    return arrivalAt(sequence, stop) - arrivalAt(sequence.filter(x => !ahead.includes(x)), stop) <= DESVIO_TOLERADO_S;
  });
  const path: number[] = [];
  const selected: DispatchRoutePlan["stops"] = [];
  let best: { score: number[]; plan: DispatchRoutePlan } | null = null;

  function visit(from: number, remaining: number[], elapsed: number, meters: number) {
    if (remaining.length === 0) {
      if (!preserveOrder && !respectsDelay(path)) return;
      const back = legAt(from, 0);
      if (!back) return;
      const returnSeconds = Math.ceil(back.seconds);
      const totalSeconds = elapsed + returnSeconds;
      const totalMeters = meters + back.meters;
      const late = selected.map(stop => stop.late_seconds ?? 0);
      const score = [
        late.filter(seconds => seconds > 0).length,
        late.reduce((sum, seconds) => sum + seconds, 0),
        totalSeconds,
        selected.reduce((sum, stop) => sum + stop.arrival_seconds, 0),
        totalMeters,
      ];
      if (best && !compare(score, best.score)) return;
      best = {
        score,
        plan: {
          source: "osm_local", map_date: mapDate, created_at: now.toISOString(),
          handling_seconds: handlingSeconds, total_seconds: totalSeconds,
          total_meters: Math.round(totalMeters), return_seconds: returnSeconds,
          stops: selected.slice(),
        },
      };
      return;
    }

    for (const next of preserveOrder ? remaining.slice(0, 1) : remaining) {
      const road = legAt(from, next);
      if (!road) continue;
      const order = orders[next - 1];
      const handling = handlingOf(next);
      const travelSeconds = Math.ceil(road.seconds);
      const arrival = elapsed + travelSeconds;
      selected.push({
        order_ref: order.order_ref, arrival_seconds: arrival,
        travel_seconds: travelSeconds, travel_meters: Math.round(road.meters),
        late_seconds: order.due_in_seconds === undefined ? null :
          Math.max(arrival + handling - order.due_in_seconds, 0),
        ...(handling !== handlingSeconds ? { handling_seconds: handling } : {}),
      });
      path.push(next);
      visit(next, remaining.filter(other => other !== next), arrival + handling, meters + road.meters);
      path.pop();
      selected.pop();
    }
  }

  visit(0, orders.map((_, i) => i + 1), 0, 0);
  return (best as { plan: DispatchRoutePlan } | null)?.plan ?? null;
}

export function validDispatchRoute(plan: unknown, orders: readonly string[]): plan is DispatchRoutePlan {
  if (!plan || typeof plan !== "object") return false;
  const route = plan as DispatchRoutePlan;
  const bounded = (x: unknown, max: number) => Number.isSafeInteger(x) && Number(x) >= 0 && Number(x) <= max;
  if (route.source !== "osm_local" || !Number.isFinite(Date.parse(route.map_date)) ||
      !Number.isFinite(Date.parse(route.created_at)) || !bounded(route.handling_seconds, 900) ||
      !bounded(route.total_seconds, 28_800) || !bounded(route.total_meters, 200_000) ||
      !bounded(route.return_seconds, route.total_seconds) || !Array.isArray(route.stops) ||
      route.stops.length !== orders.length || orders.length < 1 || orders.length > 5) return false;
  let elapsed = 0;
  for (const [i, stop] of route.stops.entries()) {
    if (!stop || stop.order_ref !== orders[i] || !bounded(stop.travel_seconds, route.total_seconds) ||
        !bounded(stop.travel_meters, 200_000) ||
        (stop.handling_seconds !== undefined && !bounded(stop.handling_seconds, 900)) ||
        (stop.late_seconds !== null && !bounded(stop.late_seconds, route.total_seconds)) ||
        stop.arrival_seconds !== elapsed + stop.travel_seconds) return false;
    elapsed = stop.arrival_seconds + (stop.handling_seconds ?? route.handling_seconds);
  }
  return elapsed + route.return_seconds === route.total_seconds;
}
