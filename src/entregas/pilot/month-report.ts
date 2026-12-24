/**
 * O mês das entregas: onde o tempo foi, o que pesou mais e o que ficou sem registro.
 *
 * A folha faz todo mês as mesmas perguntas: quando aperta, por que o pedido espera, o que mudou e se o previsto acerta.
 * Cada uma tem no máximo uma resposta, e só quando a diferença se repete e o acaso não explica (`gap`). Sem prova, ela
 * se cala ou diz o que falta para saber.
 * Tempo típico é a mediana: uma entrega esquecida aberta não puxa o mês.
 *
 * Mede a operação, não a pessoa: por motoboy entra só o que ele fez, em ordem alfabética, sem tempo típico, sem
 * previsto x real e sem comparação. Sem endereço, cliente ou valor. Conta até o último dia fechado: hoje ainda muda.
 */
import { isOperationalRef } from "./operational-stops";
import { serviceDay, shiftDay, type OwnOrder, type OwnOrdersRead } from "./day-orders";
import { distanceOf, isTestTrip, list, many, minutes, NAMELESS_NOTE, OUT_TOO_LONG, readTrip, ROADS_NOTE, type DayTrip, type Distances, type TripReading } from "./trip-reading";

export interface MonthPace { wait_min: number; road_min: number; wait: string; road: string; expected: string | null }
export interface MonthFinding { title: string; detail: string; act?: string; day?: string }
/** Um número e o que ele não inclui. */
export interface Said { text: string; note: string }
export interface MonthReport {
  month: string; current: boolean; title: string; summary: string;
  /** Do pedido à porta: o mês e, embaixo, cada semana. */
  pace: { month: MonthPace | null; covered: string; weeks: Array<{ label: string; pace: MonthPace | null; covered: string }> };
  /** O que o mês mostra: no máximo quatro, sempre nesta ordem de perguntas. */
  findings: MonthFinding[];
  /** O que dizer quando nada pesou, ou quando ainda é pouco para apontar. */
  calm: string | null;
  /** O que cada um fez no mês, em ordem alfabética. */
  riders: Array<{ label: string; total: Said; road: Said; distance: Said | null }>;
  /** Os pedidos que mais demoraram, com o dia para abrir. */
  slowest: Array<{ day: string; when: string; label: string; total: string; detail: string }>;
  loose: { title: string; note: string | null; mark: "attention" | "done" | "unknown"; days: Array<{ day: string; label: string; count: number }> };
  /** "Ainda não dá para dizer…": o que falta para esta folha saber mais. */
  unknown: string | null;
  notes: string[];
}

const MIN = 60;
/** Menos que isso não é típico de nada. */
const FEW = 5;
/** Pedido que ficou mais que isto na loja foi marcado para mais tarde ou esquecido: não mede a espera. */
const WAIT_TOO_LONG = 4 * 3600;
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const WEEK = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const hourOf = (ms: number) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(ms));
const weekday = (day: string) => new Date(day + "T12:00:00Z").getUTCDay();
const dayNumber = (day: string) => String(Number(day.slice(8)));
const dm = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;
const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const monthName = (month: string) => MONTHS[Number(month.slice(5)) - 1]!;

export const validMonth = (month: string): boolean => /^20\d{2}-(0[1-9]|1[0-2])$/.test(month);
export const shiftMonth = (month: string, by: number): string => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 15)).toISOString().slice(0, 7);
/** Do dia 1 ao último dia já fechado. `to` antes de `from`: o mês ainda não tem dia fechado. */
export function monthSpan(month: string, now: number): { from: string; to: string } {
  const last = shiftDay(shiftMonth(month, 1) + "-01", -1), yesterday = shiftDay(serviceDay(now), -1);
  return { from: month + "-01", to: last < yesterday ? last : yesterday };
}

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
/**
 * Quanto `a` está acima de `b` e quão longe isso está do acaso (Mann-Whitney com empates, em desvios-padrão).
 * Medido com 1.500 meses inventados sem padrão nenhum: procurando dia e horário, o corte 2 acusaria um culpado falso
 * em 31% dos meses; o corte 3, em 2%.
 */
export function gap(a: readonly number[], b: readonly number[]): { by: number; sure: number } {
  const all = [...a.map(v => ({ v, a: true })), ...b.map(v => ({ v, a: false }))].sort((x, y) => x.v - y.v);
  let ranks = 0, ties = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j < all.length && all[j]!.v === all[i]!.v) j++;
    ties += (j - i) ** 3 - (j - i);
    for (let k = i; k < j; k++) if (all[k]!.a) ranks += (i + j + 1) / 2;
    i = j;
  }
  const n = a.length, m = b.length, sum = n + m, spread = Math.sqrt(n * m / 12 * (sum + 1 - ties / (sum * (sum - 1))));
  return { by: median(a) - median(b), sure: spread ? (ranks - n * (n + 1) / 2 - n * m / 2) / spread : 0 };
}

/** Um pedido que saiu com motoboy. Segundos em tudo; nulo é o que ninguém registrou. */
interface Ride {
  day: string; ref: string; opened: number | null;
  wait: number | null;
  /** Quanto dessa espera quem levou passou em outra viagem. */
  away: number;
  /** Da saída até a porta deste cliente. `afterwards`: marcada depois, de uma vez, sem a hora da porta. */
  road: number | null; late: boolean; afterwards: boolean;
  stop: number; took: number | null; expected: number | null; missed: boolean;
}
type Read = { t: DayTrip; r: TripReading; day: string };

function ridesOf(reads: readonly Read[], known: ReadonlyMap<string, OwnOrder>): Ride[] {
  const busy = new Map<string, Array<{ from: number; to: number }>>();
  for (const { t: { trip }, r } of reads) if (r.total && r.total * 1000 <= OUT_TOO_LONG) {
    const id = String(trip.courier_actor_id);
    busy.set(id, [...(busy.get(id) ?? []), { from: Date.parse(trip.started_at!), to: Date.parse(trip.closed_at!) }]);
  }
  return reads.flatMap(({ t: { trip }, r, day }) => r.route.filter(d => !isOperationalRef(d.order_ref)).map((d): Ride => {
    const left = Date.parse(trip.started_at!), opened = Date.parse(known.get(d.order_ref)?.opened_at ?? ""), wait = (left - opened) / 1000;
    const away = (busy.get(String(trip.courier_actor_id)) ?? []).reduce((sum, x) => sum + Math.max(0, Math.min(left, x.to) - Math.max(opened, x.from)) / 1000, 0);
    const road = d.state === "entregue_confirmado" ? (Date.parse(d.confirmed_at ?? "") - left) / 1000 : NaN, late = road * 1000 > OUT_TOO_LONG;
    const afterwards = r.marked(d) !== "then", alone = !late && r.batch(d) === 1;
    return { day, ref: d.order_ref, opened: Number.isFinite(opened) ? opened : null, wait: wait > 0 && wait <= WAIT_TOO_LONG ? wait : null, away: away || 0,
      road: road > 0 && !late && !afterwards ? road : null, late, afterwards: afterwards && !late, stop: r.route.indexOf(d), took: alone ? r.took(d) : null, expected: r.expected(d), missed: d.state === "cliente_nao_encontrado" };
  }));
}

const waits = (rows: readonly Ride[]) => rows.flatMap(r => r.wait ?? []);
const roads = (rows: readonly Ride[]) => rows.flatMap(r => r.road ?? []);
const both = (rows: readonly Ride[]) => rows.filter(r => r.took && r.expected);

/** Só há tempo típico com amostra dos dois lados. O previsto entra quando vale para quase todas as entregas medidas. */
function paceOf(rows: readonly Ride[]): MonthPace | null {
  const wait = waits(rows), road = roads(rows);
  if (wait.length < FEW || road.length < FEW) return null;
  return { wait_min: Math.max(1, Math.round(median(wait) / MIN)), road_min: Math.max(1, Math.round(median(road) / MIN)), wait: minutes(median(wait)), road: minutes(median(road)), expected: null };
}

/** `weight` em minutos x pedidos: só desempata respostas da mesma pergunta. */
type Weighed = MonthFinding & { weight: number };

/** Quem levou ainda estava na rua com outra viagem quando o pedido abriu. */
function heldByRider(rows: readonly Ride[]): Weighed | null {
  const timed = rows.filter(r => r.wait), held = timed.filter(r => r.away >= 5 * MIN), free = timed.filter(r => r.away < 5 * MIN);
  if (held.length < FEW || free.length < FEW) return null;
  const { by, sure } = gap(waits(held), waits(free));
  if (by < 5 * MIN || sure < 2) return null;
  const hours = new Map<number, number>();
  for (const r of held) { const h = hourOf(r.opened!); hours.set(h, (hours.get(h) ?? 0) + 1); }
  const [hour, n] = [...hours].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
  return { weight: by * held.length, title: `${many(held.length, "pedido esperou", "pedidos esperaram")} o motoboy voltar`,
    detail: `Quem levou ainda estava em outra viagem. ${upper(minutes(median(waits(held))))} até sair; os outros ${free.length} pedidos, ${minutes(median(waits(free)))}.`,
    ...(n >= 3 && n * 2 >= held.length ? { act: `${n} dos ${held.length} abriram entre ${hour}h e ${hour + 1}h: se for reforçar um horário, comece por esse.` } : {}) };
}

/** O dia da semana e a hora em que mais demora para sair, quando isso se repete. */
function tightHour(rows: readonly Ride[]): Weighed | null {
  const timed = rows.filter(r => r.wait), cells = new Map<string, { title: string; rows: Ride[] }>();
  for (const r of timed) {
    const h = hourOf(r.opened!), w = WEEK[weekday(r.day)]!, hours = `das ${h}h às ${h + 1}h`;
    for (const title of [`${upper(hours)} é quando`, `${upper(w)} é o dia em que`, `${upper(w)} ${hours} é quando`])
      (cells.get(title) ?? cells.set(title, { title, rows: [] }).get(title)!).rows.push(r);
  }
  return [...cells.values()].flatMap((c): Weighed[] => {
    const rest = timed.filter(r => !c.rows.includes(r));
    if (c.rows.length < FEW || rest.length < 2 * FEW || new Set(c.rows.map(r => r.day)).size < 2) return [];
    const { by, sure } = gap(waits(c.rows), waits(rest));
    return by < 8 * MIN || sure < 3 ? [] : [{ weight: by * c.rows.length, title: `${c.title} mais demora para sair`,
      detail: `${c.rows.length} pedidos esperaram ${minutes(median(waits(c.rows)))}; no resto do mês, ${minutes(median(waits(rest)))}.` }];
  }).sort((a, b) => b.weight - a.weight)[0] ?? null;
}

/** Um dia só que destoou do mês inteiro. */
function heavyDay(rows: readonly Ride[]): Weighed | null {
  const timed = rows.filter(r => r.wait);
  return [...new Set(timed.map(r => r.day))].flatMap((day): Weighed[] => {
    const on = timed.filter(r => r.day === day), off = timed.filter(r => r.day !== day);
    if (on.length < FEW || off.length < 2 * FEW) return [];
    const { by, sure } = gap(waits(on), waits(off));
    return by < 8 * MIN || sure < 3 ? [] : [{ weight: by * on.length, day, title: `${upper(WEEK[weekday(day)]!)}, dia ${dayNumber(day)}, foi o mais apertado`,
      detail: `${on.length} pedidos esperaram ${minutes(median(waits(on)))} para sair; nos outros dias, ${minutes(median(waits(off)))}.` }];
  }).sort((a, b) => b.weight - a.weight)[0] ?? null;
}

/** O previsto contra o que aconteceu. Mudar a conta é decisão de gente: aqui só a proposta. */
function forecast(rows: readonly Ride[]): Weighed | null {
  const pairs = both(rows), over = pairs.map(r => r.took! - r.expected!);
  if (pairs.length < 2 * FEW) return null;
  const by = median(over), sure = Math.abs(over.filter(x => x > 0).length - pairs.length / 2) / Math.sqrt(pairs.length / 4);
  if (Math.abs(by) < 3 * MIN || sure < 2) return null;
  const more = by > 0, change = minutes(Math.abs(by));
  return { weight: Math.abs(by) * pairs.length, title: `As entregas levaram ${change} a ${more ? "mais" : "menos"} que o previsto`,
    detail: `${upper(minutes(median(pairs.map(r => r.took!))))} por parada contra ${minutes(median(pairs.map(r => r.expected!)))} previstos, em ${pairs.length} entregas com rota calculada.`,
    act: `Proposta: ${more ? `somar ${change} a` : `tirar ${change} de`} cada parada no cálculo. Só muda com a sua aprovação.` };
}

/** Contra o mês anterior; sem ele, a última semana contra o começo do mês. */
function change(rows: readonly Ride[], past: readonly Ride[], month: string, to: string, current: boolean): Weighed | null {
  const recent = shiftDay(to, -6), months = waits(past).length >= 2 * FEW, name = monthName(shiftMonth(month, -1)), lately = current ? "nos últimos 7 dias" : "na última semana do mês";
  const now = months ? rows : rows.filter(r => r.day >= recent), then = months ? past : rows.filter(r => r.day < recent);
  return ([["Sair ficou", "para sair", waits], ["O caminho ficou", "da saída à porta", roads]] as const).flatMap(([title, what, of]): Weighed[] => {
    const a = of(now), b = of(then);
    if (a.length < 8 || b.length < 8) return [];
    const { by, sure } = gap(a, b);
    return Math.abs(by) < 5 * MIN || Math.abs(sure) < 2 ? [] : [{ weight: Math.abs(by) * a.length,
      title: `${title} ${minutes(Math.abs(by))} mais ${by > 0 ? "demorado" : "rápido"} ${months ? `que em ${name}` : lately}`,
      detail: `${upper(minutes(median(a)))} ${what} em ${a.length} pedidos; ${months ? `em ${name}` : "antes"}, ${minutes(median(b))} em ${b.length}.` }];
  }).sort((x, y) => y.weight - x.weight)[0] ?? null;
}

/** O que custa ao cliente ir junto na mesma viagem. */
function secondStop(rows: readonly Ride[]): Weighed | null {
  const first = roads(rows.filter(r => r.stop === 0)), next = roads(rows.filter(r => r.stop > 0));
  if (first.length < FEW || next.length < FEW) return null;
  const { by, sure } = gap(next, first);
  return by < 5 * MIN || sure < 2 ? null : { weight: by * next.length / 2, title: `Ir na segunda parada custa ${minutes(by)} ao cliente`,
    detail: `${upper(minutes(median(next)))} da saída à porta em ${next.length} entregas; quem foi na primeira, ${minutes(median(first))}.` };
}

function nobodyHome(rows: readonly Ride[]): Weighed | null {
  const missed = rows.filter(r => r.missed), days = [...new Set(missed.map(r => r.day))];
  return missed.length < 2 ? null : { weight: missed.length * 20 * MIN, title: `Em ${missed.length} entregas ninguém atendeu`,
    detail: `${days.length > 1 ? "Dias" : "Dia"} ${list(days.map(dayNumber))}.`, ...(days.length === 1 ? { day: days[0]! } : {}) };
}

/** As semanas do mês, de segunda a domingo, cortadas no primeiro e no último dia contado. */
function weeksOf(from: string, to: string): Array<{ from: string; to: string; label: string }> {
  const weeks: Array<{ from: string; to: string; label: string }> = [];
  for (let start = from; start <= to;) {
    const sunday = shiftDay(start, (7 - weekday(start)) % 7), end = sunday < to ? sunday : to, a = dayNumber(start), b = dayNumber(end);
    weeks.push({ from: start, to: end, label: start === end ? `dia ${a}` : shiftDay(start, 1) === end ? `${a} e ${b}` : `${a} a ${b}` });
    start = shiftDay(end, 1);
  }
  return weeks;
}

export function buildMonthReport(o: {
  month: string; now: number;
  trips: readonly DayTrip[]; past: readonly DayTrip[];
  /** Primeiro dia com viagem registrada, de qualquer mês. Antes dele, pedido sem motoboy não é falta de ninguém. */
  since: string | null;
  held: ReadonlySet<string>;
  /** Vazio: a folha sai sem nome nenhum. */
  riders: ReadonlyMap<string, string>;
  orders: ReadonlyMap<string, OwnOrdersRead>; known: ReadonlyMap<string, OwnOrder>;
} & Distances): MonthReport {
  const { from: first, to } = monthSpan(o.month, o.now), current = o.month === serviceDay(o.now).slice(0, 7), name = monthName(o.month), year = o.month.slice(0, 4);
  const from = o.since && o.since > first ? o.since : first;
  const read = (trips: readonly DayTrip[]): Read[] => trips.filter(t => !isTestTrip(t.trip) && t.trip.started_at)
    .map(t => ({ t, r: readTrip(t, o), day: serviceDay(Date.parse(t.trip.created_at)) }));
  const reads = read(o.trips).filter(x => x.day >= first && x.day <= to), rows = ridesOf(reads, o.known), past = ridesOf(read(o.past), o.known);

  /* Pedidos próprios do sistema: com e sem motoboy registrado. Só a partir do dia em que o app começou a registrar. */
  const own = [...o.orders].filter(([day]) => o.since && day >= from && day <= to).map(([day, x]) => {
    const orders = x.orders.filter(k => o.held.has(k.order_ref) || !k.dropped);
    return { day, read: x.available, all: orders.length, loose: orders.filter(k => !o.held.has(k.order_ref)).length };
  }).sort((a, b) => a.day.localeCompare(b.day));
  const seen = own.filter(x => x.read), total = seen.reduce((n, x) => n + x.all, 0), loose = seen.reduce((n, x) => n + x.loose, 0);
  const cover = (a: string, b: string) => {
    const days = seen.filter(x => x.day >= a && x.day <= b), all = days.reduce((n, x) => n + x.all, 0), free = days.reduce((n, x) => n + x.loose, 0);
    return days.length ? all ? `${all - free} de ${all} com motoboy` : "nenhum pedido próprio" : many(rows.filter(r => r.day >= a && r.day <= b).length, "pedido", "pedidos");
  };

  const pace = paceOf(rows), pairs = both(rows);
  if (pace && pairs.length >= 2 * FEW) pace.expected = `previsto ${minutes(median(pairs.map(r => r.expected!)))} por parada; levou ${minutes(median(pairs.map(r => r.took!)))}`;
  const weeks = o.since && from <= to ? weeksOf(from, to).map(w => ({ label: w.label, covered: cover(w.from, w.to), pace: paceOf(rows.filter(r => r.day >= w.from && r.day <= w.to)) })) : [];

  const measured = rows.filter(r => r.wait && r.road).length;
  const findings = [[tightHour(rows) ?? heavyDay(rows)], [heldByRider(rows), secondStop(rows)], [change(rows, past, o.month, to, current)], [forecast(rows)], [nobodyHome(rows)]]
    .flatMap(answers => answers.flatMap(f => f ?? []).sort((a, b) => b.weight - a.weight).slice(0, 1)).slice(0, 4).map(({ weight: _, ...f }) => f);

  const typical = pace ? pace.wait_min + pace.road_min : 0;
  const slowest = rows.filter(r => r.wait && r.road && (r.wait + r.road) / MIN >= Math.max(60, typical * 1.5)).sort((a, b) => b.wait! + b.road! - a.wait! - a.road!).slice(0, pace ? 3 : 0)
    .map(r => ({ day: r.day, when: dm(r.day), label: o.known.get(r.ref)?.label ?? "Pedido", total: minutes(r.wait! + r.road!), detail: `${minutes(r.wait!)} na loja e ${minutes(r.road!)} na rua` }));

  const byRider = new Map<string, Read[]>();
  if (o.riders.size) for (const x of reads) { const id = String(x.t.trip.courier_actor_id); byRider.set(id, [...(byRider.get(id) ?? []), x]); }
  const riders = [...byRider].map(([id, mine]) => {
    const taken = mine.flatMap(x => x.r.route), orders = taken.filter(d => !isOperationalRef(d.order_ref)).length, services = taken.length - orders;
    const times = mine.flatMap(x => x.r.total && x.r.total * 1000 <= OUT_TOO_LONG ? x.r.total : []), lost = mine.length - times.length;
    return { label: o.riders.get(id) ?? "Motoboy da casa", distance: distanceOf(mine.flatMap(x => x.r.ridden ?? []), false),
      total: { text: `${list([many(orders, "pedido", "pedidos"), ...(services ? [many(services, "serviço avulso", "serviços avulsos")] : [])])} em ${many(mine.length, "viagem", "viagens")}`,
        note: `em ${many(new Set(mine.map(x => x.day)).size, "dia", "dias")}` },
      road: { text: times.length ? `${minutes(times.reduce((a, b) => a + b, 0))} na rua` : "Tempo não medido", note: lost ? `fora ${many(lost, "viagem", "viagens")} sem hora certa de volta` : "" } };
  }).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

  const began = o.since ? `O app começou a registrar as entregas em ${Number(o.since.slice(8))} de ${monthName(o.since.slice(0, 7))} de ${o.since.slice(0, 4)}.` : "O app ainda não registrou nenhuma entrega.";
  const said = to < first ? `${upper(name)} ainda não tem dia fechado.`
    : !rows.length ? `Nenhuma entrega registrada em ${name} de ${year}.${!o.since || o.since > to ? " " + began : ""}`
    : !pace ? `Só ${many(measured, "entrega tem", "entregas têm")} os horários completos em ${name}: é pouco para dizer quanto o pedido costuma demorar.`
    : `O pedido típico esperou ${pace.wait} para sair e levou ${pace.road} na rua.${Math.abs(pace.wait_min - pace.road_min) >= 5 ? ` A maior parte do tempo foi ${pace.wait_min > pace.road_min ? "dentro da loja" : "no caminho"}.` : ""}`;

  const blind = own.length - seen.length, late = rows.filter(r => r.late).length, afterwards = rows.filter(r => r.afterwards).length;
  const missing = [
    ...(rows.length && pairs.length < 2 * FEW ? [`se o previsto acerta (${pairs.length ? many(pairs.length, "entrega", "entregas") + " com rota calculada" : "nenhuma entrega com rota calculada"})`] : []),
    ...(rows.length && waits(rows).length < 40 ? ["qual dia e horário aperta sempre (poucas entregas para comparar)"] : []),
    ...(rows.length && waits(past).length < 2 * FEW ? [`o que mudou desde ${monthName(shiftMonth(o.month, -1))} (${past.length ? "poucas entregas medidas lá" : "sem registro lá"})`] : []),
  ];
  return {
    month: o.month, current, summary: said,
    title: `${upper(name)} de ${year}${current && to >= first ? `, até ${WEEK[weekday(to)]}, dia ${dayNumber(to)}` : ""}`,
    pace: { month: pace, covered: rows.length ? cover(from, to) : "", weeks },
    findings, calm: findings.length || !pace ? null : measured >= 20 ? "Nada destoou: nenhum dia, horário ou motivo pesou mais que os outros." : "Ainda são poucas entregas para apontar o que pesou.",
    riders, slowest,
    loose: !o.since || from > to ? { title: "", note: null, mark: "done", days: [] }
      : !seen.length ? { title: "Não consegui ler os pedidos do sistema deste mês.", mark: "unknown", days: [], note: "Pode haver pedido próprio sem motoboy registrado que não está aparecendo aqui." }
      : { title: loose ? `${loose} de ${total} pedidos próprios ${loose === 1 ? "ficou" : "ficaram"} sem motoboy registrado` : total ? "Todo pedido próprio tem motoboy registrado" : "Nenhum pedido próprio neste mês", mark: loose ? "attention" : blind ? "unknown" : "done",
        days: seen.filter(x => x.loose).map(x => ({ day: x.day, label: dm(x.day), count: x.loose })),
        note: [...(loose ? ["Esta folha só mede o que saiu por uma viagem no app. Os outros podem ter sido retirados no balcão, cancelados ou levados sem montar a viagem: o sistema não sabe qual."] : []),
          ...(from > first ? [`Conta desde ${dm(from)}, o primeiro dia com viagem registrada.`] : []),
          ...(blind ? [`${many(blind, "dia não pôde ser lido", "dias não puderam ser lidos")} no sistema.`] : [])].join(" ") || null },
    unknown: missing.length ? `Ainda não dá para dizer ${list(missing)}.` : null,
    notes: [
      ...(pace ? ["Típico é o do meio: metade dos pedidos levou menos, metade levou mais."] : []),
      ...(late ? [`${many(late, "entrega confirmada", "entregas confirmadas")} mais de 3 horas depois da saída ${late === 1 ? "ficou" : "ficaram"} fora dos tempos.`] : []),
      ...(afterwards ? [`${many(afterwards, "entrega marcada", "entregas marcadas")} de uma vez, só na volta ou junto com outra, ${afterwards === 1 ? "ficou" : "ficaram"} fora do tempo de rua: a hora certa não é conhecida.`] : []),
      ...(riders.length && reads.some(x => x.r.ridden?.how === "roads") ? [ROADS_NOTE] : []),
      ...(reads.length && !riders.length ? [NAMELESS_NOTE] : []),
    ],
  };
}
