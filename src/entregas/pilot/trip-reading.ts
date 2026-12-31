/**
 * O que o registro de uma viagem permite dizer: tempos, previsto e km. A folha do dia e a do mês leem daqui, para
 * nunca darem números diferentes da mesma viagem.
 *
 * Tempo de uma entrega é da saída, ou da última parada registrada, até a confirmação; faltando um dos dois horários,
 * não há tempo. Quem registra tudo de uma vez, na volta ou na última porta, diz que entregou, não a que horas: ali só há
 * o tempo do conjunto. De 09 a 23/12/2026 foi assim em 10 das 28 viagens, e o "43 min" de uma entrega era o da viagem.
 * O previsto é o plano que ficou gravado na viagem, e só vale para o trecho que ele planejou. Km medido
 * pelo celular e km calculado pelas ruas nunca se confundem: o calculado leva "≈", diz que é cálculo e conta a parada
 * que ficou fora por falta de endereço.
 */
import type { DispatchRoutePlan } from "../foundation/dispatch-route-plan";
import type { Delivery, Trip } from "../foundation/types";
import { serviceDay } from "./day-orders";
import type { RiderNotice } from "./rider-notices";

export interface DayTrip {
  trip: Trip; deliveries: readonly Delivery[]; return_notice_at?: string | null;
  /** Previsão gravada quando a viagem foi montada, ou refeita na última mudança de rota. */
  plan?: DispatchRoutePlan | null;
  /** Quando o motoboy registrou que ninguém atendeu, por entrega. */
  not_found_at?: ReadonlyMap<string, string>;
  /** Quando entrou na viagem o pedido incluído com o motoboy já na rua. */
  added_at?: ReadonlyMap<string, string>;
  /** Última vez em que o próprio motoboy mudou a rota. */
  changed_at?: string | null;
  notices?: readonly RiderNotice[];
}
/** Km que o celular mediu numa viagem encerrada. `partial`: o sinal falhou em parte do caminho. */
export interface TripDistance { meters: number; partial: boolean }
/** Caminho de uma viagem encerrada pelas ruas: loja, paradas na ordem feita, loja. `unplaced`: paradas sem endereço, fora da soma. */
export interface RoadDistance { meters: number; unplaced: number }
/** De onde a leitura tira os km das viagens encerradas. */
export interface Distances { measured?: ReadonlyMap<string, TripDistance>; roads?: ReadonlyMap<string, RoadDistance> }
/** Km de uma viagem e de onde eles vêm. `open`: ainda não terminou; `none`: sem GPS e sem endereço. */
export interface Ridden { how: "gps" | "partial" | "roads" | "none" | "open"; meters: number; unplaced?: number }

/** Registrada na hora, ou de uma vez só: junto com a parada seguinte, com a volta ou com a saída. */
export type Marked = "then" | "with_next" | "on_return" | "on_leaving";

export interface TripReading {
  closed: boolean;
  /** Ele mesmo registrou a volta, ou o celular registrou. Encerrada pela operação não diz a que horas ele voltou. */
  returned: boolean;
  /** Tudo o que saiu com o motoboy, na ordem em que foi registrado. */
  order: Delivery[];
  /** Só o que seguiu na viagem até o fim. */
  route: Delivery[];
  ended: (d: Delivery) => string | undefined;
  marked: (d: Delivery) => Marked;
  /** Quantas paradas ele registrou de uma vez com esta, contando com ela. */
  batch: (d: Delivery) => number;
  /** Segundos desta parada, e os que estavam previstos para este mesmo trecho. De um lote, os do lote inteiro, na última dele. */
  took: (d: Delivery) => number | null;
  expected: (d: Delivery) => number | null;
  /**
   * Tocou em "Cheguei" na hora e só marcou a entrega depois, de uma vez, ou não marcou: a chegada é a única hora conhecida
   * desta parada. Tempo e previsto vão até a porta, e por isso não entram nas contas de quem compara entregas.
   */
  arrived: (d: Delivery) => { at: string; took: number | null; expected: number | null } | null;
  /** O plano, quando o caminho previsto foi o feito: as mesmas paradas, na mesma ordem, todas com registro. */
  asPlanned: DispatchRoutePlan | null;
  /** Segundos da saída à volta. */
  total: number | null;
  ridden: Ridden | null;
}

export const HOUR = 3600_000;
/** Depois disso sem novidade, "está na rua" vira "ninguém registrou a volta". */
export const OUT_TOO_LONG = 3 * HOUR;
/** Avisou que voltava: depois disso sem "cheguei à loja", a chegada não foi registrada. */
export const BACK_TOO_LONG = HOUR;
/**
 * Dois registros mais próximos que isto são um momento só: ele marcou os dois ali, não quando cada um aconteceu.
 * Nas 34 entregas medidas, os registros juntos tinham de 5 a 46 segundos entre eles; todos os outros, mais de 7 minutos.
 */
const ONE_MOMENT = 2 * 60_000;
export const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;
export const list = (xs: readonly string[]): string => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " e " + xs[xs.length - 1];
/** "27 min", "1h05". */
export const minutes = (seconds: number): string => {
  const m = Math.max(1, Math.round(seconds / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
};
/** Segundos entre dois registros. Faltou um deles, ou vieram fora de ordem: não há tempo. */
export const span = (from?: string | null, to?: string | null): number | null => {
  const s = (Date.parse(to ?? "") - Date.parse(from ?? "")) / 1000;
  return s > 0 ? s : null;
};
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
export const hhmm = (iso: string): string => clock.format(new Date(iso));
export const ddmm = (iso: string): string => date.format(new Date(iso));
/** "às 19:46"; de outro dia de trabalho, "em 23/12, às 19:46". */
export const momentText = (iso: string, now: number): string => `${serviceDay(Date.parse(iso)) === serviceDay(now) ? "" : `em ${ddmm(iso)}, `}às ${hhmm(iso)}`;

/**
 * O último registro do motoboy nesta viagem e até quando, sem outro, ela segue em andamento. Passou disso, ficou aberta:
 * ninguém mais está na rua por ela. As telas dizem isso em vez de "voltando", e o GPS do celular dele para.
 */
export function lastWord({ trip, deliveries, return_notice_at, not_found_at, changed_at, notices }: DayTrip, now: number): { at: string; until: number } | null {
  if (!trip.started_at) return null;
  const told = [trip.started_at, return_notice_at, changed_at, ...not_found_at?.values() ?? [], ...deliveries.flatMap(d => [d.arrival_reported_at, d.confirmed_at]), ...(notices ?? []).map(n => n.at)];
  // Relógio adiantado no celular não segura a viagem aberta.
  const at = Math.max(...told.map(x => Math.min(Date.parse(x ?? "") || 0, now)));
  return { at: new Date(at).toISOString(), until: at + (return_notice_at ? BACK_TOO_LONG : OUT_TOO_LONG) };
}

/** Encerramento administrativo de teste (motivo começa com TESTE) não é viagem de ninguém. */
export const isTestTrip = (t: Trip): boolean => t.close_mode === "manual" && /^TESTE\b/.test((t.manual_close_reason ?? "").trim());

/** Saiu com o motoboy: estava na viagem na saída, mesmo que tenha sido retirado depois. */
const leftWith = (trip: Trip, d: Delivery): boolean =>
  !!trip.started_at && (d.active || (!!d.removed_at && Date.parse(d.removed_at) > Date.parse(trip.started_at)));

export function readTrip({ trip, deliveries, plan, not_found_at }: DayTrip, { measured, roads }: Distances = {}): TripReading {
  const day = serviceDay(Date.parse(trip.created_at)), closed = trip.state === "encerrada";
  /** Registro feito em outro dia de trabalho não pode passar por horário desta viagem. */
  const same = (iso?: string | null) => iso && serviceDay(Date.parse(iso)) === day ? iso : undefined;
  const returned = closed && (trip.close_mode === "automatic" || trip.manual_close_actor === String(trip.courier_actor_id));
  const ended = (d: Delivery) => d.confirmed_at ?? not_found_at?.get(d.delivery_id);
  const at = (d: Delivery) => Date.parse(ended(d) ?? d.arrival_reported_at ?? "") || Infinity;
  const order = deliveries.filter(d => leftWith(trip, d) || (!trip.started_at && d.active)).sort((a, b) => at(a) - at(b) || a.planned_stop_order - b.planned_stop_order);
  const route = order.filter(d => d.active);
  const asPlanned = plan?.stops.length === route.length && plan.stops.every((s, i) => s.order_ref === route[i]!.order_ref && ended(route[i]!)) ? plan : null;
  const once = (a?: string | null, b?: string | null) => Math.abs(Date.parse(b ?? "") - Date.parse(a ?? "")) < ONE_MOMENT;
  const lot = (d: Delivery): Delivery[] => {
    let from = route.indexOf(d), to = from;
    if (from < 0) return [d];
    while (from > 0 && once(ended(route[from - 1]!), ended(route[from]!))) from--;
    while (to < route.length - 1 && once(ended(route[to]!), ended(route[to + 1]!))) to++;
    return route.slice(from, to + 1);
  };
  const marked = (d: Delivery): Marked => {
    const all = lot(d), last = all[all.length - 1]!;
    return returned && once(ended(last), trip.closed_at) ? "on_return" : once(trip.started_at, ended(all[0]!)) ? "on_leaving" : d === last ? "then" : "with_next";
  };
  const took = (d: Delivery) => {
    if (!route.includes(d) || marked(d) !== "then") return null;
    const before = route[route.indexOf(lot(d)[0]!) - 1];
    return span(before ? ended(before) : trip.started_at, same(ended(d)));
  };
  const planned = (d: Delivery) => {
    const i = route.indexOf(d), at = plan?.stops.findIndex(s => s.order_ref === d.order_ref) ?? -1, stop = plan?.stops[at];
    return i >= 0 && stop && plan!.stops[at - 1]?.order_ref === route[i - 1]?.order_ref ? stop : null;
  };
  const leg = (d: Delivery) => { const stop = planned(d); return stop && stop.travel_seconds + (stop.handling_seconds ?? plan!.handling_seconds); };
  const arrived = (d: Delivery) => {
    const at = same(d.arrival_reported_at), told = ended(d), i = route.indexOf(d), before = route[i - 1], prior = before ? ended(before) : trip.started_at;
    if (!at || i < 0 || once(prior, at) || once(trip.started_at, at) || (told && (once(at, told) || (marked(d) === "then" && same(told))))) return null;
    const took = !before || marked(before) === "then" ? span(prior, at) : null;
    return { at, took, expected: took && (planned(d)?.travel_seconds ?? null) };
  };
  const expected = (d: Delivery) => {
    const how = marked(d), legs = (how === "then" ? lot(d) : [d]).map(leg);
    return how === "with_next" || legs.includes(null) ? null : legs.reduce<number>((sum, s) => sum + s!, 0);
  };
  /** Encerrada pela operação: ninguém sabe a que horas ele voltou, e o celular pode ter seguido ligado. O GPS não vale. */
  const gps = returned ? measured?.get(trip.trip_id) : undefined;
  const road = roads?.get(trip.trip_id) ?? (asPlanned && { meters: asPlanned.total_meters, unplaced: 0 });
  const ridden: Ridden | null = !trip.started_at ? null : !closed ? { how: "open", meters: 0 }
    : gps ? { how: gps.partial ? "partial" : "gps", meters: gps.meters }
    : road ? { how: "roads", ...road } : { how: "none", meters: 0 };
  return { closed, returned, order, route, ended, marked, batch: d => lot(d).length, took, expected, arrived, asPlanned, ridden, total: returned ? span(trip.started_at, same(trip.closed_at)) : null };
}

/** As paradas feitas, na ordem do registro. Só de viagem que saiu, terminou e tem registro de todas. */
export function stopsMade(whole: DayTrip): string[] {
  const { closed, route, ended } = readTrip(whole);
  return closed && whole.trip.started_at && !isTestTrip(whole.trip) && route.every(ended) ? route.map(d => d.order_ref) : [];
}

export const ROADS_NOTE = "Km com ≈ é o caminho pelas ruas, da loja às entregas e de volta. Não é o que o celular mediu.";
/** Quem monta a folha não manda os nomes de um dia que passou do prazo do termo. */
export const NAMELESS_NOTE = "Sem o nome de quem levou: passou do prazo de guarda do termo de localização.";
const unplacedText = (n: number) => many(n, "parada sem endereço", "paradas sem endereço");
/** De onde vêm os km de uma viagem só: "pelo GPS", "pelas ruas, fora 1 parada sem endereço". */
export const howText = (k: Ridden): string => k.how !== "roads" ? "pelo GPS" : "pelas ruas" + (k.unplaced ? `, fora ${unplacedText(k.unplaced)}` : "");

/** "38,2 km", "pelo menos 38,2 km" quando o sinal falhou em parte, "≈ 14 km" quando entra conta pelas ruas. */
export function kmText(parts: readonly Ridden[]): string {
  const total = parts.reduce((sum, k) => sum + k.meters, 0) / 1000;
  if (parts.some(k => k.how === "roads")) return `≈ ${total >= 9.95 ? Math.round(total) : decimal.format(total)} km`;
  return `${parts.some(k => k.how === "partial") ? "pelo menos " : ""}${decimal.format(total)} km`;
}

/** Quanto o motoboy rodou, dizendo de onde vem o número e o que ficou de fora. */
export function distanceOf(trips: readonly Ridden[], today: boolean): { text: string; note: string } | null {
  const known = trips.filter(k => k.meters > 0), roads = known.filter(k => k.how === "roads").length, gps = known.length - roads;
  // Viagem de outro dia que ninguém encerrou não está mais em andamento: é viagem sem medida.
  const open = today ? trips.filter(k => k.how === "open").length : 0, missing = trips.length - known.length - open;
  if (!known.length) return missing ? { text: "Km não medido", note: "sem GPS e sem endereço guardado" } : null;
  const unplaced = known.reduce((sum, k) => sum + (k.unplaced ?? 0), 0);
  const out = [...(missing ? [many(missing, "viagem sem medida", "viagens sem medida")] : []), ...(unplaced ? [unplacedText(unplaced)] : [])];
  const how = !roads ? "medidos pelo GPS" : !gps ? "calculados pelas ruas" : `pelo GPS em ${many(gps, "viagem", "viagens")} e pelas ruas em ${roads}`;
  return { text: kmText(known), note: how + (open ? " até agora" : "") + (out.length ? `, fora ${list(out)}` : "") };
}
