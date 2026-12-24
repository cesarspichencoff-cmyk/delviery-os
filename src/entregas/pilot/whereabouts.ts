/**
 * Onde o motoboy está e para onde vai, em frase, para acompanhar sem abrir o mapa.
 *
 * Cada frase diz de onde veio: ponto real do GPS ou o último toque registrado no app. Sem ponto recente,
 * nunca se escreve "está em": vira "último ponto às…". Nome de rua só quando há via nomeada a até 45 m.
 */
import type { LocalRoadNetwork } from "../foundation/dispatch-local-roads";
import { orderName } from "./day-orders";
import type { PhoneState } from "./phone-enrollment";
import { noticeText, type RiderNotice } from "./rider-notices";
import { hhmm } from "./trip-reading";

type LatLon = readonly [number, number];
/** Por que não há GPS, quando o próprio celular já disse. */
const noGps: Partial<Record<PhoneState, string>> = {
  waiting: "o celular dele ainda não foi autorizado",
  authorized: "falta aceitar o termo no celular dele",
  declined: "o termo de localização não foi aceito no celular dele",
};
type Evt = { event_type: string; occurred_at: string; object_id?: string };
type Stop = { order_ref: string; delivery_id: string; state: string; done: boolean; label: string | null; point: LatLon | null; predicted_at: string | null; basis: string | null };
export interface Whereabouts { now: string; heading: string | null; arrival: string | null; after: string | null; notice: string | null; basis: "gps" | "ultimo_ponto" | "registro_do_app" }

const STORE: LatLon = [-23.5826319, -46.6784965];
export const distanceText = (m: number) => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;

/** "na Rua…", "no Viaduto…"; "em…" quando o nome não diz que tipo de via é. */
const onStreet = (name: string) => (/^(rua|r\.|travessa|avenida|av\.|praça|viela|alameda|passagem|vila|ponte|via|estrada|rodovia|marginal|ladeira) /i.test(name) ? "na "
  : /^(largo|viaduto|acesso|complexo|túnel|parque|beco|elevado) /i.test(name) ? "no " : "em ") + name;

function meters(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  return Math.hypot((b[0] - a[0]) * r, (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) * r / 2)) * 6_371_000;
}

export function describeWhereabouts(o: {
  state: string; now: Date; events: readonly Evt[]; stops: readonly Stop[]; net: Pick<LocalRoadNetwork, "streetAt"> | null;
  point: { at: LatLon; occurred_at: string; usable: boolean; age_s: number } | null;
  next_m: number | null; return_at: string | null; return_basis: string | null; phone: PhoneState | null; notices?: readonly RiderNotice[];
  /** A viagem ficou aberta: quando foi o último registro dele. */
  left_open?: string;
}): Whereabouts {
  if (o.left_open) return { basis: "registro_do_app", heading: null, arrival: null, after: null, notice: null,
    now: `Não se sabe. ${o.state === "retornando" ? "Avisou a volta e não registrou a chegada. " : ""}Último registro ${o.left_open}.` };
  const total = o.stops.length, index = o.stops.findIndex(s => !s.done), next = o.stops[index];
  const name = (s: Stop) => s.label ?? (s.order_ref.startsWith("OPS-") ? "serviço avulso" : `${orderName(s.order_ref).replace(/^./, c => c.toLowerCase())}, sem endereço no sistema`);
  const nth = (i: number) => `parada ${i + 1} de ${total}`;
  const place = (p: LatLon): string => {
    const stop = o.stops.findIndex(s => s.point && meters(s.point, p) <= 60);
    if (stop >= 0) return `no endereço da ${nth(stop)}`;
    const store = meters(STORE, p);
    if (store <= 80) return "na TATÁ";
    const street = o.net?.streetAt(p);
    return street ? `${onStreet(street)}, a ${distanceText(store)} da TATÁ` : `a ${distanceText(store)} da TATÁ, em linha reta`;
  };
  const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

  // Último toque do motoboy: a única evidência quando não há GPS.
  const told: Record<string, (i: number) => string> = {
    trip_started: () => "saiu da loja", arrival_reported: i => `avisou que chegou na ${nth(i)}`,
    arrival_detected: i => `chegada detectada na ${nth(i)}`,
    delivery_confirmed: i => `concluiu a ${nth(i)}`, customer_not_found: i => `não encontrou o cliente da ${nth(i)}`,
    trip_return_started: () => "avisou que está voltando",
  };
  const last = [...o.events].filter(e => told[e.event_type]).sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .find(e => /^trip_/.test(e.event_type) || o.stops.some(s => s.delivery_id === e.object_id));
  const lastText = last ? `${told[last.event_type](o.stops.findIndex(s => s.delivery_id === last.object_id))} às ${hhmm(last.occurred_at)}` : null;

  let now: string, basis: Whereabouts["basis"];
  if (o.state === "preparando_saida") { now = "Viagem montada. A saída ainda não foi confirmada."; basis = "registro_do_app"; }
  else if (o.point?.usable) {
    now = `${upper(place(o.point.at))} (GPS ${o.point.age_s <= 90 ? "agora" : `há ${Math.max(1, Math.round(o.point.age_s / 60))} min`}).`;
    basis = "gps";
  } else if (o.point) {
    now = `Último ponto do GPS às ${hhmm(o.point.occurred_at)}, ${place(o.point.at)}. Onde está agora não se sabe.${lastText ? ` No app: ${lastText}.` : ""}`;
    basis = "ultimo_ponto";
  } else {
    now = `${lastText ? `Pelo app: ${lastText}.` : "Nenhum registro do motoboy nesta viagem."} Sem GPS${o.phone && noGps[o.phone] ? `: ${noGps[o.phone]}` : " nesta viagem"}.`;
    basis = "registro_do_app";
  }

  const notice = o.notices?.map(n => `${noticeText(n)}, às ${hhmm(n.at)}.`).join(" ") || null;

  if (o.state === "retornando" || (!next && o.state !== "preparando_saida")) {
    return { now, basis, notice, after: null,
      heading: o.state === "retornando" ? "Voltando para a TATÁ." : "Paradas concluídas. A volta ainda não foi registrada no app.",
      arrival: o.return_at ? `Volta prevista às ${hhmm(o.return_at)}${o.return_basis === "gps" ? ", pela posição real" : ", pelo plano da saída"}.` : null };
  }
  const here = next && ["chegada_detectada", "entrega_sem_confirmacao"].includes(next.state);
  const rest = next ? o.stops.slice(index + 1).filter(s => !s.done).map(name) : [];
  return {
    now, basis, notice,
    heading: !next ? "Sem parada pendente." : here ? `Atendendo a ${nth(index)}: ${name(next)}.`
      : `${o.state === "preparando_saida" ? "Primeira parada" : `Indo para a ${nth(index)}`}: ${name(next)}.`,
    arrival: !next || here ? null
      : next.predicted_at && o.state !== "preparando_saida" ? `Chegada prevista às ${hhmm(next.predicted_at)}${next.basis === "gps" ? `${o.next_m !== null ? `, faltam ${distanceText(o.next_m)}` : ""}, pela posição real` : ", pelo plano da saída"}.`
      : next.basis === "plano_vencido" ? "Já passou do horário previsto no plano da saída."
      : "Sem previsão de chegada.",
    after: rest.length ? `Depois: ${rest.join(" → ")} → TATÁ.` : next ? "Depois volta para a TATÁ." : null,
  };
}
