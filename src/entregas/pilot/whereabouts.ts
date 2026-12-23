/**
 * Onde o motoboy está e para onde vai, em frase, para acompanhar sem abrir o mapa.
 *
 * Cada frase diz de onde veio: ponto real do GPS ou o último toque registrado no app. Sem ponto recente,
 * nunca se escreve "está em": vira "último ponto às…". Nome de rua só quando há via nomeada a até 45 m.
 */
type LatLon = readonly [number, number];
type Evt = { event_type: string; occurred_at: string; object_id?: string };
type Stop = { order_ref: string; delivery_id: string; state: string; done: boolean; label: string | null; point: LatLon | null; predicted_at: string | null; basis: string | null };
export interface Whereabouts { now: string; heading: string; arrival: string | null; after: string | null; basis: "gps" | "ultimo_ponto" | "registro_do_app" }

const STORE: LatLon = [-23.5826319, -46.6784965];
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const hhmm = (iso: string) => clock.format(new Date(iso));
export const distanceText = (m: number) => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;

function meters(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  return Math.hypot((b[0] - a[0]) * r, (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) * r / 2)) * 6_371_000;
}
/** Distância do ponto ao trecho de rua (não só às esquinas: quadra longa tem esquina longe). */
function toSegment(p: LatLon, a: LatLon, b: LatLon): number {
  const k = Math.cos(p[0] * Math.PI / 180), M = 111_195;
  const ax = (a[1] - p[1]) * k * M, ay = (a[0] - p[0]) * M, bx = (b[1] - p[1]) * k * M, by = (b[0] - p[0]) * M;
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Sem endereço, a comanda é o que a equipe reconhece; a referência técnica não diz nada a ninguém. */
const comanda = (ref: string) => { const m = /^teknisa:.*\|0*([A-Za-z0-9_-]+)$/.exec(ref); return m ? `comanda ${m[1].slice(-6)}` : null; };

type RoadData = { nodes: Record<string, [number, number, boolean]>; ways: [string, string[], Record<string, string>][] };
const named = new WeakMap<object, [string, LatLon, LatLon][]>();
export function streetAt(net: unknown, p: LatLon, maxM = 45): string | null {
  const data = (net as { data?: RoadData } | null)?.data;
  if (!data) return null;
  let segments = named.get(data);
  if (!segments) {
    segments = [];
    for (const [, ids, tags] of data.ways) {
      if (!tags.name || !tags.highway) continue;
      for (let i = 1; i < ids.length; i++) {
        const a = data.nodes[ids[i - 1]], b = data.nodes[ids[i]];
        if (a && b) segments.push([tags.name, [a[0], a[1]], [b[0], b[1]]]);
      }
    }
    named.set(data, segments);
  }
  let best = maxM, name: string | null = null;
  for (const [street, a, b] of segments) {
    if (Math.min(a[0], b[0]) - p[0] > .0006 || p[0] - Math.max(a[0], b[0]) > .0006 ||
        Math.min(a[1], b[1]) - p[1] > .0006 || p[1] - Math.max(a[1], b[1]) > .0006) continue;
    const d = toSegment(p, a, b);
    if (d <= best) { best = d; name = street; }
  }
  return name;
}

export function describeWhereabouts(o: {
  state: string; now: Date; events: readonly Evt[]; stops: readonly Stop[]; net: unknown;
  point: { at: LatLon; occurred_at: string; usable: boolean; age_s: number } | null;
  next_m: number | null; return_at: string | null; return_basis: string | null; phoneWaiting: boolean;
}): Whereabouts {
  const total = o.stops.length, index = o.stops.findIndex(s => !s.done), next = o.stops[index];
  const name = (s: Stop) => s.label ?? (s.order_ref.startsWith("OPS-") ? "serviço avulso" : `${comanda(s.order_ref) ?? "pedido"}, sem endereço no sistema`);
  const nth = (i: number) => `parada ${i + 1} de ${total}`;
  const place = (p: LatLon): string => {
    const stop = o.stops.findIndex(s => s.point && meters(s.point, p) <= 60);
    if (stop >= 0) return `no endereço da ${nth(stop)}`;
    const store = meters(STORE, p);
    if (store <= 80) return "na TATÁ";
    const street = streetAt(o.net, p);
    return street ? `em ${street}, a ${distanceText(store)} da TATÁ` : `a ${distanceText(store)} da TATÁ, em linha reta`;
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
    now = `${lastText ? `Pelo app: ${lastText}.` : "Nenhum registro do motoboy nesta viagem."} Sem GPS${o.phoneWaiting ? ": o celular dele ainda não foi autorizado" : " nesta viagem"}.`;
    basis = "registro_do_app";
  }

  if (o.state === "retornando" || (!next && o.state !== "preparando_saida")) {
    return { now, basis, after: null,
      heading: o.state === "retornando" ? "Voltando para a TATÁ." : "Paradas concluídas. A volta ainda não foi registrada no app.",
      arrival: o.return_at ? `Volta prevista às ${hhmm(o.return_at)}${o.return_basis === "gps" ? ", pela posição real" : ", pelo plano da saída"}.` : null };
  }
  const here = next && ["chegada_detectada", "entrega_sem_confirmacao"].includes(next.state);
  const rest = next ? o.stops.slice(index + 1).filter(s => !s.done).map(name) : [];
  return {
    now, basis,
    heading: !next ? "Sem parada pendente." : here ? `Atendendo a ${nth(index)}: ${name(next)}.`
      : `${o.state === "preparando_saida" ? "Primeira parada" : `Indo para a ${nth(index)}`}: ${name(next)}.`,
    arrival: !next || here ? null
      : next.predicted_at && o.state !== "preparando_saida" ? `Chegada prevista às ${hhmm(next.predicted_at)}${next.basis === "gps" ? `${o.next_m !== null ? `, faltam ${distanceText(o.next_m)}` : ""}, pela posição real` : ", pelo plano da saída"}.`
      : next.basis === "plano_vencido" ? "Já passou do horário previsto no plano da saída."
      : "Sem previsão de chegada.",
    after: rest.length ? `Depois: ${rest.join(" → ")} → TATÁ.` : next ? "Depois volta para a TATÁ." : null,
  };
}
