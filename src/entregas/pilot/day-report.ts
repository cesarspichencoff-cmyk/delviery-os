/**
 * Quem levou o quê: o dia de trabalho inteiro, por motoboy, com o número que o caixa reconhece.
 *
 * Não pontua nem compara ninguém: diz o que foi registrado e o que não foi. Horário que ninguém registrou aparece
 * como não registrado, e pedido do dia que não está em viagem nenhuma aparece à parte. Sem endereço, cliente,
 * pagamento ou valor: isso vive na ficha temporária da entrega, não no histórico.
 * Os tempos, o previsto e os km de cada viagem vêm de trip-reading.ts.
 */
import type { Delivery } from "../foundation/types";
import { comandaOf, orderName, serviceDay, type OwnOrder, type OwnOrdersRead } from "./day-orders";
import { isOperationalRef, operationalLabel } from "./operational-stops";
import { noticeText, type RiderNotice } from "./rider-notices";
import { ddmm, distanceOf, hhmm, HOUR, howText, isTestTrip, kmText, lastWord, list, many, minutes, NAMELESS_NOTE, readTrip, ROADS_NOTE, type DayTrip, type Distances, type Marked, type Ridden } from "./trip-reading";

/** done = registrado; open = acontecendo; attention = terminou sem entregar; unknown = ninguém registrou. */
export type Mark = "done" | "open" | "attention" | "unknown";
export interface ReportLine {
  at: string | null; text: string; mark: Mark; detail?: string;
  /** "27 min". Na volta, o tempo da viagem inteira. */
  took?: string;
  /** "previsto 19 min". Na volta, "no total, previsto 34 min"; em entregas marcadas de uma vez, "os 2 juntos, previsto 41 min". */
  expected?: string;
  /** Só no fim da viagem: "12,4 km pelo GPS" ou "≈ 14 km pelas ruas". */
  distance?: string;
}
export interface ReportStop extends ReportLine { order_ref: string; label: string }
/** Aviso do motoboy no meio da viagem, na altura em que ele avisou. */
export interface ReportNotice extends ReportLine { order_ref?: undefined; label?: undefined }
export interface ReportTrip { trip_id: string; left: ReportLine; stops: Array<ReportStop | ReportNotice>; back: ReportLine | null }
export interface DayReport {
  day: string; today: boolean; summary: string;
  riders: Array<{ label: string; total: string; distance: { text: string; note: string } | null; trips: ReportTrip[] }>;
  /** Como ler os tempos e os km que aparecem neste dia. */
  notes: string[];
  /** Pedidos próprios do dia que não estão em viagem nenhuma. */
  loose: { title: string; note: string | null; mark: Mark; orders: Array<{ label: string; detail: string }> };
}
/** O registro diz que entregou; a hora é a de quando ele marcou. */
const AFTERWARDS: Record<Marked, string> = { then: "", with_next: ", marcado junto com o próximo", on_return: ", marcado só na volta", on_leaving: ", marcado já na saída" };
/** Antes disso o pedido sem motoboy ainda pode estar na loja: não é assunto. */
const JUST_OPENED = 1.5 * HOUR;

export function buildDayReport(o: {
  day: string; now: number; trips: readonly DayTrip[]; held: ReadonlySet<string>;
  /** Vazio: a folha sai sem nome nenhum. */
  riders: ReadonlyMap<string, string>;
  orders: OwnOrdersRead; known: ReadonlyMap<string, OwnOrder>;
} & Distances): DayReport {
  const today = o.day === serviceDay(o.now);
  /** Registro feito em outro dia de trabalho não pode passar por horário desta viagem. */
  const when = (iso: string | undefined, text: string, late: string, mark: Mark): ReportLine =>
    !iso ? { at: null, text: `${text}, sem horário registrado`, mark: "unknown" }
      : serviceDay(Date.parse(iso)) === o.day ? { at: hhmm(iso), text, mark }
      : { at: null, text: `${late} só em ${ddmm(iso)}, ${hhmm(iso)}`, mark: "unknown" };

  const notLeft: ReportLine = { at: null, ...(today ? { text: "Ainda não saiu", mark: "open" } : { text: "Saída não registrada", mark: "unknown" }) };

  let timed = false, unplanned = false, computed = false, afterwards = false, doors = false;
  const tripOf = (whole: DayTrip): { report: ReportTrip; ridden: Ridden | null } => {
    const { trip, return_notice_at, not_found_at, added_at } = whole, read = readTrip(whole, o), { closed, returned, asPlanned, ridden } = read;
    const word = closed ? null : lastWord(whole, o.now), out = !!word && o.now < word.until;
    const left: ReportLine = trip.started_at ? when(trip.started_at, "Saiu", "Saída registrada", "done") : notLeft;
    const pace = (d: Delivery, line: ReportLine, door: ReturnType<typeof read.arrived>): Pick<ReportLine, "took" | "expected"> => {
      const toDoor = door?.took ? door : null, took = toDoor ? toDoor.took : read.took(d), expected = toDoor ? toDoor.expected : read.expected(d), n = read.batch(d);
      if (line.mark === "unknown" && !toDoor) return {};
      if (toDoor) doors = true; else if (took) { timed = true; unplanned ||= !expected; }
      const aside = [...(toDoor ? ["até a porta"] : took && n > 1 ? [`os ${n} juntos`] : []), ...(expected ? [`previsto ${minutes(expected)}`] : [])].join(", ");
      return { ...(took ? { took: minutes(took) } : {}), ...(aside ? { expected: aside } : {}) };
    };
    const back = (): ReportLine | null => {
      if (!ridden) return null;
      const distance = ridden.meters ? { distance: `${kmText([ridden])} ${howText(ridden)}` } : {};
      if (returned) {
        const line = when(trip.closed_at, "Voltou", "Volta registrada", "done");
        return { ...line, ...distance, ...(read.total ? { took: minutes(read.total), expected: `no total${asPlanned ? `, previsto ${minutes(asPlanned.total_seconds)}` : ""}` } : {}) };
      }
      if (closed) return { ...when(trip.closed_at, "Encerrada pela operação", "Encerrada pela operação", "unknown"), ...distance, ...(trip.manual_close_reason ? { detail: trip.manual_close_reason } : {}) };
      if (return_notice_at) return out ? { at: hhmm(return_notice_at), text: "Voltando para a loja", mark: "open" }
        : { ...when(return_notice_at, "Avisou a volta; chegada não registrada", "Aviso de volta", "unknown"), mark: "unknown" };
      return out ? { at: null, text: "Na rua", mark: "open" } : { at: null, text: "Volta não registrada", mark: "unknown" };
    };
    const stop = (d: Delivery): ReportStop => {
      const known = o.known.get(d.order_ref), service = isOperationalRef(d.order_ref), comanda = known?.comanda ?? (d.order_ref.startsWith("teknisa:") ? comandaOf(d.order_ref) : "");
      const how = read.ended(d) ? AFTERWARDS[read.marked(d)] : "", late = added_at?.get(d.delivery_id);
      const aside = [...(comanda ? [`comanda ${comanda}`] : []), ...(late ? [`incluído às ${hhmm(late)}, já na rua`] : [])].join(" · ");
      const label = service ? operationalLabel(d.order_ref) : known?.label ?? (comanda ? "Pedido" : orderName(d.order_ref));
      const line: ReportLine = !d.active ? when(d.removed_at, "Retirado da viagem", "Retirado da viagem", "attention")
        : d.state === "entregue_confirmado" ? when(d.confirmed_at, (service ? "Feito" : "Entregue") + how, service ? "Registrado" : "Entrega registrada", "done")
        : d.state === "cliente_nao_encontrado" ? missed(d, (service ? "Ninguém no local" : "Cliente não encontrado") + how)
        : d.state === "retorno_solicitado" ? { at: null, text: "Loja pediu a volta do pedido", mark: "attention" }
        : d.state === "cancelada" ? { at: null, text: "Cancelado", mark: "attention" }
        : !trip.started_at ? { at: null, text: "Separado para esta viagem", mark: "open" }
        : d.state === "chegada_detectada" && out ? { at: d.arrival_reported_at ? hhmm(d.arrival_reported_at) : null, text: "No endereço", mark: "open" }
        : out ? { at: null, text: "Levando agora", mark: "open" }
        : { at: null, text: service ? "Não registrado" : "Entrega não registrada", mark: "unknown" };
      const open = line.mark === "open" || ["retorno_solicitado", "cancelada"].includes(d.state), door = open ? null : read.arrived(d);
      afterwards ||= !!how && !door;
      return { order_ref: d.order_ref, label, ...(aside ? { detail: aside } : {}), ...line,
        ...(door ? { at: hhmm(door.at), text: `Chegou; ${line.text[0]!.toLowerCase()}${line.text.slice(1)}` } : {}),
        ...(["retorno_solicitado", "cancelada"].includes(d.state) ? {} : pace(d, line, door)) };
    };
    const missed = (d: Delivery, text: string): ReportLine => {
      const seen = not_found_at?.get(d.delivery_id);
      return seen ? { ...when(seen, text, text, "attention"), mark: "attention" } : { at: null, text, mark: "attention" };
    };
    const stops: ReportTrip["stops"] = [];
    let waiting = [...whole.notices ?? []];
    const noticesBefore = (until: number) => {
      const due = (n: RiderNotice) => Date.parse(n.at) < until;
      stops.push(...waiting.filter(due).map(n => when(n.at, noticeText(n), noticeText(n), "attention")));
      waiting = waiting.filter(n => !due(n));
    };
    for (const d of read.order) { noticesBefore(Date.parse(read.arrived(d)?.at ?? read.ended(d) ?? "")); stops.push(stop(d)); }
    const last = back(), returning = closed ? NaN : Date.parse(return_notice_at ?? "");
    noticesBefore(returning || Infinity);
    // Avisou depois de dizer que voltava: o aviso é a última notícia, e a linha da volta fica acima dele.
    const news = last && waiting.length > 0;
    if (news) { stops.push(last); noticesBefore(Infinity); }
    return { report: { trip_id: trip.trip_id, left, back: news ? null : last, stops }, ridden };
  };

  // Viagem encerrada sem sair não levou nada: os pedidos dela voltam para a lista e aparecem em "sem motoboy".
  const shown = o.trips.filter(t => !isTestTrip(t.trip) && (t.trip.started_at || t.trip.state !== "encerrada"));
  const byRider = new Map<string, DayTrip[]>(), named = o.riders.size > 0;
  for (const t of shown) { const id = named ? String(t.trip.courier_actor_id) : ""; byRider.set(id, [...(byRider.get(id) ?? []), t]); }
  const said: string[] = [];
  const riders = [...byRider].map(([id, trips]) => ({ label: named ? o.riders.get(id) ?? "Motoboy da casa" : "Motoboys da casa", trips }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR")).map(({ label, trips }) => {
      const gone = trips.filter(t => t.trip.started_at), taken = gone.flatMap(t => t.deliveries.filter(d => d.active));
      const orders = taken.filter(d => !isOperationalRef(d.order_ref)), services = taken.length - orders.length;
      const load = list([...(orders.length || !services ? [many(orders.length, "pedido", "pedidos")] : []), ...(services ? [many(services, "serviço avulso", "serviços avulsos")] : [])]);
      if (gone.length) said.push(`${label} ${named ? "levou" : "levaram"} ${load} em ${many(gone.length, "viagem", "viagens")}.`);
      const done = orders.filter(d => d.state === "entregue_confirmado").length;
      const total = !gone.length ? notLeft.text : `${many(gone.length, "viagem", "viagens")}, ${load}` + (!orders.length ? ""
        : done < orders.length ? `, ${many(done, "entregue", "entregues")}` : done === 1 ? ", entregue" : ", todos entregues");
      const told = [...trips].sort((a, b) => (a.trip.started_at ?? "9").localeCompare(b.trip.started_at ?? "9") ||
        a.trip.created_at.localeCompare(b.trip.created_at)).map(tripOf);
      const ridden = told.flatMap(t => t.ridden ?? []);
      computed ||= ridden.some(k => k.how === "roads");
      return { label, total, distance: distanceOf(ridden, today), trips: told.map(t => t.report) };
    });

  const notes = [
    ...(timed ? ["O tempo de cada entrega conta da saída, ou da última parada registrada, até a confirmação."] : []),
    ...(doors ? ["Até a porta: o tempo vai até o toque em “Cheguei”, porque a entrega não foi marcada na hora."] : []),
    ...(afterwards ? ["Marcado junto, ou só na volta: foi registrado de uma vez, e a hora de cada entrega não é conhecida."] : []),
    ...(timed && unplanned ? ["Sem previsto: aquele trecho não tinha rota calculada."] : []),
    ...(computed ? [ROADS_NOTE] : []),
    ...(named || !shown.length ? [] : [NAMELESS_NOTE]),
  ];
  return { day: o.day, today, riders, notes, loose: looseOf(o, today),
    summary: said.join(" ") || (today ? "Nenhum motoboy saiu até agora." : "Nenhuma viagem registrada neste dia.") };
}

function looseOf(o: { now: number; held: ReadonlySet<string>; orders: OwnOrdersRead }, today: boolean): DayReport["loose"] {
  if (!o.orders.available) return { title: "Não consegui ler os pedidos do sistema deste dia.", mark: "unknown", orders: [],
    note: "Pode haver pedido próprio sem motoboy registrado que não está aparecendo aqui." };
  const all = o.orders.orders.filter(x => !o.held.has(x.order_ref)), kept = all.filter(x => !x.dropped), dropped = all.length - kept.length;
  const loose = kept.filter(x => o.now - Date.parse(x.opened_at) >= JUST_OPENED), fresh = kept.length - loose.length;
  const note = [
    ...(loose.length ? ["Pode ter sido retirado no balcão, cancelado ou levado sem montar a viagem no app. O sistema não sabe qual."] : []),
    ...(fresh ? [`${many(fresh, "pedido aberto", "pedidos abertos")} há menos de 1h30 ainda ${fresh === 1 ? "pode" : "podem"} estar na loja.`] : []),
    ...(dropped ? [`${many(dropped, "pedido aparece", "pedidos aparecem")} no caixa como cancelado ou retirado no balcão.`] : []),
    ...(o.orders.unreadable ? [`${many(o.orders.unreadable, "registro do sistema não pôde ser lido", "registros do sistema não puderam ser lidos")}: pode faltar pedido aqui.`] : []),
  ];
  return { note: note.join(" ") || null, mark: loose.length ? "attention" : o.orders.unreadable ? "unknown" : "done",
    title: loose.length ? `${many(loose.length, "pedido próprio", "pedidos próprios")} sem motoboy registrado`
      : (fresh ? "Nenhum pedido próprio com mais de 1h30 sem motoboy" : o.orders.orders.length ? "Nenhum pedido próprio sem motoboy registrado" : today ? "Nenhum pedido próprio até agora" : "Nenhum pedido próprio neste dia") +
        (o.orders.unreadable ? ", entre os que consegui ler" : ""),
    orders: loose.map(x => ({ label: x.label, detail: `comanda ${x.comanda} · aberto às ${hhmm(x.opened_at)}` })) };
}
