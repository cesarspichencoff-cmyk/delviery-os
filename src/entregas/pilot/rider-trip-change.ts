/**
 * O motoboy muda a própria viagem: a ordem, o que entra, o que sai e o endereço, antes e depois de sair da loja.
 *
 * A tela manda a lista INTEIRA do que falta, na ordem desejada, e o servidor calcula a diferença. Reenviar o mesmo pedido
 * leva ao mesmo resultado: resposta perdida na rua não duplica nada. Regras que valem sempre: a parada em que ele já
 * chegou continua sendo a primeira, parada concluída não muda, e o endereço é guardado antes de a parada entrar.
 */
import { createHash } from "node:crypto";
import { handlingFor, orderByWait } from "../foundation/dispatch-priority";
import { DELIVERY_RESOLVED_STATES } from "../foundation/enums";
import type { ActorContext } from "../operational/auth";
import type { DispatchRouting, StopFacts } from "./dispatch-routing";
import { clean, prepareOperationalSelection } from "./operational-stops";
import type { PilotApplicationFacade } from "./pilot-facade";
import type { PilotLogger } from "./pilot-log";

export interface TripChange { trip_id?: unknown; order_refs?: unknown; base_refs?: unknown; request_id?: unknown; manual_stops?: unknown; addresses?: unknown }
export interface Answer { status: number; body: Record<string, unknown> }
type Opened = { order_ref: string; opened_at?: string };

export interface RiderTripChangeDeps {
  unit_id: string;
  max_stops: number;
  facade: Pick<PilotApplicationFacade, "snapshot" | "riderReadyOrders" | "executeAs" | "wholeTrip">;
  routing: Pick<DispatchRouting, "syncDestinations" | "destinationsFor" | "savedBriefs" | "planInOrder" | "bestOrder">;
  /** Rua, nome e pagamento do pedido, lidos do programa do app. */
  briefs: (refs: readonly string[]) => Parameters<DispatchRouting["syncDestinations"]>[2];
  /** Todos os pedidos do app com a hora em que foram abertos, inclusive os que já estão numa viagem. */
  appOrders: () => readonly Opened[];
  log: Pick<PilotLogger, "info" | "warn">;
}

/** Espera e tempo na porta de cada pedido, só do que a fonte informou. */
export function stopFacts(refs: readonly string[], queue: readonly Opened[],
  briefs: ReadonlyMap<string, { payment?: string | null; pagamento_online?: boolean | null }>): StopFacts {
  const opened = new Map(queue.map(o => [o.order_ref, o.opened_at]));
  return new Map(refs.map(ref => {
    const at = Date.parse(opened.get(ref) ?? "");
    return [ref, { handling_seconds: handlingFor(briefs.get(ref)),
      ...(Number.isFinite(at) ? { waited_seconds: Math.max(0, Math.round((Date.now() - at) / 1000)) } : {}) }] as const;
  }));
}

/** Endereço fora do mapa não pode deixar o atrasado para trás: sem trajeto, vale o tempo de espera. Sem hora nenhuma, não há o que sugerir. */
export function byWait(refs: readonly string[], facts: StopFacts): string[] | null {
  return refs.some(ref => facts.get(ref)?.waited_seconds !== undefined) ? orderByWait(refs.map(ref => ({ ref, ...facts.get(ref) }))).map(s => s.ref) : null;
}

type Stop = { active: boolean; state: string };
/** Parada que ainda falta: a sem confirmação também, porque ele ainda pode dizer o que houve. */
const isPending = (d: Stop) => d.active && (d.state === "entrega_sem_confirmacao" || !(DELIVERY_RESOLVED_STATES as string[]).includes(d.state));
const isHere = (d: Stop) => ["chegada_detectada", "entrega_sem_confirmacao"].includes(d.state);
const refused = (status: number, error: string): Answer => ({ status, body: { ok: false, error } });
const said = (e: unknown) => refused(400, e instanceof TypeError ? e.message : "Confira as paradas desta viagem.");
const TRIP_OVER = "Esta viagem não pode mais ser alterada.";
const FINISH_HERE = "Conclua a parada em que você está antes de mudar a ordem dela.";

export function createRiderTripChange({ unit_id, max_stops, facade, routing, briefs: briefsOf, appOrders, log }: RiderTripChangeDeps) {
  const own = async (actor: ActorContext, id: unknown) => (await facade.snapshot()).trips.find(t => t.trip_id === id && t.courier_actor_id === actor.actor_id);

  /** O que ele pediu, conferido: a ordem do que falta, as paradas avulsas novas e os endereços que escreveu. */
  function asked(actor: ActorContext, body: TripChange) {
    const refs = body.order_refs as string[];
    if (!Array.isArray(refs) || refs.length > max_stops || refs.some(ref => typeof ref !== "string" || !/^[A-Za-z0-9:_|.-]{1,128}$/.test(ref)) || new Set(refs).size !== refs.length) {
      throw new TypeError("Confira as paradas desta viagem.");
    }
    const drafts = refs.filter(ref => ref.startsWith("OPS-DRAFT-"));
    const made = drafts.length || (body.manual_stops as unknown[] | undefined)?.length
      ? prepareOperationalSelection({ actor, unit: unit_id, requestId: body.request_id, refs: drafts, manual: body.manual_stops, maxStops: max_stops }) : null;
    const real = new Map(made?.stops.map(s => [s.client_ref, s.order_ref]));
    const written = Object.entries(body.addresses ?? {}).map(([ref, text]) => {
      if (!refs.includes(ref) || real.has(ref)) throw new TypeError("Confira os endereços informados.");
      return [ref, clean(text, 6, 180)] as const;
    });
    return { wanted: refs.map(ref => real.get(ref) ?? ref), services: made?.stops ?? [], written: new Map(written), shown: (ref: string) => made?.uiByRef.get(ref) ?? ref };
  }

  async function edit(actor: ActorContext, body: TripChange): Promise<Answer> {
    const { request_id: request, base_refs: base } = body;
    if (typeof request !== "string" || !/^ct-[A-Za-z0-9-]{32,36}$/.test(request) || !Array.isArray(base)) return refused(400, "Abra a edição da viagem novamente.");
    let ask: ReturnType<typeof asked>;
    try { ask = asked(actor, body); } catch (e) { return said(e); }
    const { wanted, services, written } = ask;
    let trip = await own(actor, body.trip_id);
    if (trip?.state === "retornando") return refused(409, "Você já avisou a volta. O que falta entra na próxima viagem.");
    if (!trip || !["preparando_saida", "em_rota"].includes(trip.state)) return refused(409, TRIP_OVER);
    const tripId = trip.trip_id, onBoard = trip.deliveries.filter(d => d.active), left = onBoard.filter(isPending), now = left.map(d => d.order_ref);
    // Vale a viagem que ele estava vendo; ou a que já ficou como ele pediu, ou no meio do caminho (reenvio).
    const expected = new Set([...base, ...wanted]);
    if (now.some(ref => !expected.has(ref)) || base.some(ref => typeof ref !== "string" || (!now.includes(ref) && wanted.includes(ref)))) {
      return refused(409, "As paradas desta viagem mudaram. Confira a lista e tente de novo.");
    }
    if (!wanted.length && onBoard.length === left.length) return refused(400, "A viagem precisa de pelo menos uma parada.");
    const removed = left.filter(d => !wanted.includes(d.order_ref)), added = wanted.filter(ref => !now.includes(ref));
    const here = left.find(isHere);
    if (here && wanted[0] !== here.order_ref) return refused(409, FINISH_HERE);
    const service = new Set(services.map(s => s.order_ref)), fromQueue = added.filter(ref => !service.has(ref));
    if (fromQueue.length) {
      const ready = new Set((await facade.riderReadyOrders()).map(o => o.order_ref));
      if (fromQueue.some(ref => !ready.has(ref))) return refused(409, "Um pedido saiu da lista. Atualize os pedidos.");
    }
    if (onBoard.length - removed.length + added.length > max_stops) return refused(409, `No máximo ${max_stops} paradas por viagem.`);

    const held = onBoard.map(d => d.order_ref), briefs = briefsOf([...held, ...wanted]);
    const keep = (refs: readonly string[]) => routing.syncDestinations(tripId, refs, briefs, services, written);
    const places = () => new Map(routing.destinationsFor(tripId).map(d => [d.order_ref, d]));
    const noBrief = () => log.warn("command_failed", "Ficha temporária da entrega indisponível.");
    if (added.length || removed.length || written.size) {
      try { keep([...new Set([...held, ...wanted])]); } catch { noBrief(); }
      const kept = places();
      if (services.some(s => kept.get(s.order_ref)?.destination !== s.destination) || [...written].some(([ref, address]) => kept.get(ref)?.destination !== address)) {
        return refused(503, "Não foi possível guardar o endereço. Tente de novo.");
      }
    }

    const id = (...parts: string[]) => createHash("sha256").update(JSON.stringify([tripId, request, ...parts])).digest("hex").slice(0, 32);
    const run = async (kind: string, ref: string, command: Record<string, unknown>, operational: readonly string[] = []) => {
      const r = await facade.executeAs(actor, { ...command, command_id: `edit-${kind}-${id(kind, ref)}`, trip_id: tripId, occurred_at: new Date().toISOString() }, undefined, operational);
      return r.ok || r.code === "DUPLICATE_COMMAND" ? null : r.error ?? "Não foi possível alterar a viagem.";
    };
    // Primeiro entra, depois sai: trocar a única parada não pode deixar a viagem vazia no meio.
    const leaving = [...removed], coming = [...added.entries()];
    for (let count = onBoard.length; leaving.length || coming.length;) {
      let failed: string | null;
      if (coming.length && (count < max_stops || !leaving.length)) {
        const [i, ref] = coming.shift()!;
        failed = await run("add", ref, { type: "AddDeliveryToTrip", delivery_id: "DL-" + id("delivery", ref), order_ref: ref, planned_stop_order: trip.deliveries.length + i + 1,
          reason: "Incluído na viagem pelo próprio motoboy" }, service.has(ref) ? [ref] : []);
        count++;
      } else {
        const d = leaving.shift()!;
        failed = await run("rm", d.order_ref, { type: "RemoveDeliveryFromTrip", delivery_id: d.delivery_id, reason: "Retirado da viagem pelo próprio motoboy" });
        count--;
      }
      if (failed) return refused(409, failed);
    }
    trip = await own(actor, tripId);
    if (!trip) return refused(409, TRIP_OVER);
    const active = trip.deliveries.filter(d => d.active);
    if (added.length || removed.length) try { keep(active.map(d => d.order_ref)); } catch { noBrief(); }
    // Só o fato: o endereço fica com o destino da viagem, que some quando ela acaba.
    if (written.size) log.info("command_ok", "Endereço de parada informado pelo motoboy.", tripId, { actor_id: actor.actor_id, meta: { paradas: written.size } });

    // Rota nova, previsão nova: o previsto que fica no registro é o do caminho que ele vai mesmo fazer, saindo da loja.
    // O que entrou ou mudou de endereço com ele já na rua não estava nesse caminho: fica sem previsto, nunca com um inventado.
    const known = places(), late = (await facade.wholeTrip(tripId))?.added_at;
    const onTheWay = trip.state === "em_rota" && active.some(d => late?.has(d.delivery_id) || known.get(d.order_ref)?.by_rider);
    const inOrder = [...active.filter(d => !isPending(d)).map(d => d.order_ref), ...wanted];
    const plan = onTheWay ? null : routing.planInOrder(inOrder.map(order_ref => ({ ...known.get(order_ref), order_ref })),
      new Map([...known].map(([ref, d]) => [ref, { handling_seconds: handlingFor(d.neemo) }])));
    const route_plan = plan ?? (written.size ? null : undefined), byRef = new Map(active.map(d => [d.order_ref, d.delivery_id]));
    const failed = await run("order", JSON.stringify([wanted, [...written]]), { type: "ReorderStops", delivery_ids: wanted.map(ref => byRef.get(ref) ?? ""), ...(route_plan === undefined ? {} : { route_plan }) });
    return failed ? refused(409, failed) : { status: 200, body: { ok: true, trip_id: tripId } };
  }

  /**
   * A melhor ordem do que falta, contando com o que ele mudou na tela e ainda não salvou. Parte da loja ou, com a viagem
   * na rua, da última parada em que ele esteve; a parada em que ele está agora continua sendo a primeira.
   */
  async function suggest(actor: ActorContext, body: TripChange): Promise<Answer> {
    let ask: ReturnType<typeof asked>;
    try { ask = asked(actor, body); } catch (e) { return said(e); }
    const { wanted, services, written, shown } = ask, trip = await own(actor, body.trip_id);
    if (!trip || !["preparando_saida", "em_rota"].includes(trip.state)) return refused(409, TRIP_OVER);
    const queue = await facade.riderReadyOrders(), onBoard = trip.deliveries.filter(d => d.active), left = onBoard.filter(isPending);
    const allowed = new Set([...left, ...queue, ...services].map(o => o.order_ref));
    if (wanted.some(ref => !allowed.has(ref))) return refused(409, "As paradas mudaram. Confira a lista.");
    const here = left.find(isHere), last = here ?? onBoard.filter(d => !isPending(d)).pop();
    if (here && wanted[0] !== here.order_ref) return refused(409, FINISH_HERE);
    const rest = wanted.filter(ref => ref !== here?.order_ref), briefs = new Map([...briefsOf(wanted), ...routing.savedBriefs(trip.trip_id)]);
    const made = new Map(services.map(s => [s.order_ref, s.destination]));
    const place = (ref: string) => {
      const typed = written.get(ref) ?? made.get(ref), brief = briefs.get(ref);
      return typed ? { destination: typed } : { destination: brief?.route, point: brief?.point };
    };
    const facts = stopFacts(rest, [...queue, ...appOrders()], briefs);
    const roads = routing.bestOrder(rest.map(order_ref => ({ order_ref, ...place(order_ref) })), facts, last && place(last.order_ref)), order = roads ?? byWait(rest, facts);
    return { status: 200, body: { ok: true, by: roads ? "roads" : order ? "wait" : null, order: order && [...(here ? [here.order_ref] : []), ...order].map(shown) } };
  }

  return { edit, suggest };
}
