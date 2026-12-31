/**
 * A loja de mentira das provas de mudar a rota: fachada, regras, registro e destinos cifrados de verdade, num mapa de duas
 * ruas. Tudo inventado: nenhum pedido, rua ou coordenada de cliente. Usada pelas provas do servidor e pelas da tela.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ActorContext } from "../operational/auth";
import { DispatchRouting } from "./dispatch-routing";
import type { PilotConfig } from "./pilot-config";
import { PilotApplicationFacade } from "./pilot-facade";
import { createPilotLogger } from "./pilot-log";
import { createRiderTripChange, type TripChange } from "./rider-trip-change";

export const RIDER: ActorContext = { actor_id: "rid-1", role: "motoboy_interno" }, OTHER: ActorContext = { actor_id: "rid-2", role: "motoboy_interno" };
export const LEAD: ActorContext = { actor_id: "lid-1", role: "lider_delivery" }, STORE = [-23.5826319, -46.6784965] as const;
export const request = (n: number) => "ct-" + String(n).padStart(32, "0"), draft = (n: number) => "OPS-DRAFT-" + String(n).padStart(32, "0");

/** Uma rua reta saindo da loja, com um número a cada 222 m, e uma travessa para o outro lado. */
function writeMap(dir: string): void {
  const [y, x] = STORE, node = (i: number): [number, number, boolean] => [y + i * 0.002, x, false];
  writeFileSync(join(dir, "routing-road-network.json"), JSON.stringify({ map_date: "2026-12-04T06:21:52Z", bounds: [[y - 0.05, x - 0.05, y + 0.05, x + 0.05]],
    nodes: { ...Object.fromEntries([0, 1, 2, 3, 4].map(i => ["n" + i, node(i)])), t: [y, x + 0.004, false] },
    ways: [["w", ["n0", "n1", "n2", "n3", "n4"], { highway: "residential", name: "Rua Inventada" }], ["v", ["n0", "t"], { highway: "residential", name: "Travessa Inventada" }]],
    addresses: [...[1, 2, 3, 4].map(i => ["Rua Inventada", String(i * 100), node(i)[0], x]), ["Travessa Inventada", "50", y, x + 0.004]], restrictions: [] }));
}

export interface Order { ref: string; route: string | null; minutes: number; payment?: "online" }
export type Shop = ReturnType<typeof open>;
export async function withShop(orders: Order[], work: (shop: Shop) => Promise<void>, map = true): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "mudar-rota-"));
  try { if (map) writeMap(dir); await work(open(dir, orders)); } finally { rmSync(dir, { recursive: true, force: true }); }
}
function open(dir: string, orders: Order[]) {
  const app = orders.map(o => ({ order_ref: o.ref, label: "Pedido " + o.ref, source: "app" as const, opened_at: new Date(Date.now() - o.minutes * 60_000).toISOString() }));
  const brief = (o: Order) => ({ route: o.route!, address: o.route + " · Ap 7", name: "Cliente Inventado " + o.ref, payment: o.payment ?? null, pagamento_online: o.payment === "online" });
  const cfg = { mode: "pilot", unit_id: "ITAIM", unit_name: "TESTE", timezone: "America/Sao_Paulo", port: 5199, bind: "127.0.0.1", data_dir: dir, max_stops: 5, banner: "TESTE", source_mode: "real",
    users: [], features: { demo_seed: false, demo_controls: false, map_poc: false, gps_production: false, auto_assignment: false, copiloto: false, shell: false } } as unknown as PilotConfig;
  const facade = new PilotApplicationFacade(cfg, createPilotLogger(dir), undefined, undefined, { internalRiders: () => new Set(["rid-1", "rid-2"]), appDispatchOrders: () => ({ available: true, orders: app }) });
  const routing = new DispatchRouting(dir);
  let n = 0;
  const shop = {
    dir, facade, routing,
    change: createRiderTripChange({ unit_id: "ITAIM", max_stops: 5, facade, routing, log: createPilotLogger(dir), appOrders: () => app,
      briefs: refs => new Map(orders.filter(o => o.route && refs.includes(o.ref)).map(o => [o.ref, brief(o)] as const)) }),
    run: (command: Record<string, unknown>, actor = RIDER) => facade.executeAs(actor, { command_id: "c" + ++n, trip_id: "T", occurred_at: new Date().toISOString(), ...command }),
    async make(...refs: string[]) {
      const r = await shop.run({ type: "CreateTrip", courier_actor_id: "rid-1", deliveries: refs.map((order_ref, i) => ({ delivery_id: "d-" + order_ref, order_ref, planned_stop_order: i + 1 })),
        ...((p => (p ? { route_plan: p } : {}))(routing.planInOrder(refs.map(ref => ({ order_ref: ref, destination: orders.find(o => o.ref === ref)?.route ?? undefined }))))) });
      assert.ok(r.ok, r.error);
      routing.saveReadyDestinations("T", refs, new Map(orders.filter(o => o.route).map(o => [o.ref, brief(o)])));
    },
    leave: async () => assert.ok((await shop.run({ type: "ConfirmTripDeparture" })).ok),
    async deliver(ref: string) {
      const delivery_id = (await shop.stops()).find(d => d.order_ref === ref)!.delivery_id;
      for (const type of ["RecordArrivalReported", "ConfirmDelivery"]) { const r = await shop.run({ type, delivery_id }); assert.ok(r.ok, r.error); }
    },
    trip: async () => (await facade.wholeTrip("T"))!,
    stops: async () => (await shop.trip()).deliveries.filter(d => d.active).slice().sort((a, b) => a.planned_stop_order - b.planned_stop_order),
    refs: async () => (await shop.stops()).map(d => d.order_ref),
    plan: async () => (await shop.trip()).plan?.stops.map(s => s.order_ref) ?? null,
    queue: async () => (await facade.withActor(RIDER, () => facade.riderReadyOrders())).map(o => o.order_ref),
    edit: (body: TripChange, actor = RIDER) => facade.withActor(actor, () => shop.change.edit(actor, { trip_id: "T", request_id: request(1), ...body })),
    suggest: (body: TripChange) => facade.withActor(RIDER, () => shop.change.suggest(RIDER, { trip_id: "T", request_id: request(1), ...body })),
    events: async () => (await facade.listTripEvents("T")).filter(e => ["delivery_added", "delivery_removed", "stop_reordered"].includes(e.event_type)),
  };
  return shop;
}
