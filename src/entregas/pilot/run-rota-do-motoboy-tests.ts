/**
 * O que o motoboy vê, em que ordem sai, o que ele pode mudar e o que a operação lê sobre onde ele está.
 * Tudo aqui é inventado: nenhum pedido, rua ou coordenada de cliente.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { optimizeDispatchRoute, validDispatchRoute, type DispatchStop } from "../foundation/dispatch-route-plan";
import { orderByWait } from "../foundation/dispatch-priority";
import { InMemoryEventLog } from "../foundation/event-log";
import { reorderStops, RIDER_RETURN_REASON, RIDER_UNDO_REASON, type TripAggregate } from "../foundation/trip-machine";
import { phoneStreets } from "./central-mapa";
import { projectAppDispatch, projectDispatchIntake } from "./dispatch-intake";
import { DispatchRouting, latestPlan } from "./dispatch-routing";
import { readLocationAuthority } from "./location-authority-client";
import { PhoneEnrollment, sendsTripGrant } from "./phone-enrollment";
import { buildTripTimeline } from "./trip-timeline";
import { LocalRoadNetwork } from "../foundation/dispatch-local-roads";
import { hhmm, lastWord, momentText } from "./trip-reading";
import { describeWhereabouts } from "./whereabouts";

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try { await fn(); passed += 1; } catch (e) { failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
}

const NOW = Date.parse("2026-12-22T23:30:00.000Z"); // 20:30 no Itaim
const local = (ms: number) => new Date(ms - 3 * 3600_000).toISOString().slice(0, 19);
const order = (n: number, origem: string, estado: string, minutes: number, over: Record<string, unknown> = {}, now = NOW) => ({
  chave: `0001|01|9|000${n}`, codigo_curto: origem === "DLV_FOS" ? null : String(n % 100), origem, estado_nativo: estado,
  aberto_em_local: local(now - minutes * 60_000), dia: local(now - minutes * 60_000).slice(0, 10),
  observado_em: new Date(now - 30_000).toISOString(), retido: false, ...over,
});
const lido = (pedidos: unknown[], invalidos = 0) => ({ estado: "lido", pedidos, invalidos }) as never;
const since = NOW - 5 * 86400_000;
const refs = (list: ReadonlyArray<{ order_ref: string }>) => list.map(o => Number(o.order_ref.slice(-4)));

const leg = (seconds: number) => ({ seconds, meters: seconds * 5 });
/** Matriz loja + paradas; `t[i][j]` em segundos. */
const matrix = (t: number[][]) => t.map(row => row.map(leg));
const plan = (stops: DispatchStop[], t: number[][], preserve = false) =>
  optimizeDispatchRoute(stops, matrix(t), 180, "2026-12-01", new Date(NOW), preserve);

function trip(states: string[], state = "em_rota"): TripAggregate {
  return { trip: { trip_id: "T", state }, deliveries: new Map(states.map((s, i) => [`d${i + 1}`, {
    delivery_id: `d${i + 1}`, order_ref: `p${i + 1}`, state: s, active: s !== "fora", planned_stop_order: i + 1 }])) } as never;
}

async function main() {
  await test("lista mostra app atrasado, retido, liberado no caixa e o lançado pelo celular", () => {
    const list = projectAppDispatch(lido([order(1001, "DLV_NMO", "3", 200), order(1002, "DLV_NMO", "3", 20, { retido: true }),
      order(1003, "DLV_FOS", "4", 60), order(1004, "DLV_NMO", "P", 20), order(1005, "DLV_IFO", "3", 20), order(1006, "DLV_NMO", "X", 20)]), true, since, NOW);
    assert.deepEqual(refs(list), [1001, 1002, 1003, 1004]);
    assert.equal(list[2].label, "Lançado no celular · comanda 1003");
    assert.equal(list[0].opened_at, new Date(NOW - 200 * 60_000).toISOString());
  });
  await test("nenhum estado do caixa esconde pedido próprio, fora o cancelado ou retirado no balcão", () => {
    for (const origem of ["DLV_NMO", "DLV_FOS"]) for (const [estado, aparece] of [["1", 1], ["2", 1], ["3", 1], ["4", 1], ["P", 1], ["X", 0]] as const)
      assert.equal(projectAppDispatch(lido([order(1001, origem, estado, 20)]), true, since, NOW).length, aparece, `${origem} ${estado}`);
  });
  await test("número repetido aparece nos dois, com a comanda", () => {
    const list = projectAppDispatch(lido([order(1001, "DLV_NMO", "3", 20, { codigo_curto: "7" }), order(1002, "DLV_NMO", "3", 30, { codigo_curto: "7" })]), true, since, NOW);
    assert.deepEqual(list.map(o => o.label), ["Pedido 7 · App · comanda 1001", "Pedido 7 · App · comanda 1002"]);
  });
  await test("virada da meia-noite mantém o aberto há pouco e tira o de ontem cedo", () => {
    const night = Date.parse("2026-12-23T03:20:00.000Z");
    const list = projectAppDispatch(lido([order(1001, "DLV_NMO", "3", 60, {}, night), order(1002, "DLV_NMO", "3", 600, {}, night)]), true, since, night);
    assert.deepEqual(refs(list), [1001]);
  });
  await test("leitura parada não vira lista", () =>
    assert.deepEqual(projectAppDispatch(lido([order(1001, "DLV_NMO", "3", 20)]), false, since, NOW), []));
  await test("console também vê o lançado pelo celular", () => {
    const r = projectDispatchIntake(null, lido([order(1003, "DLV_FOS", "4", 20)]), true, new Set(), NOW);
    assert.deepEqual(r.candidates.map(c => c.label), ["Pedido 1003"]);
  });

  const far = [[0, 100, 600], [100, 0, 600], [600, 600, 0]];
  await test("muito atrasado sai antes mesmo quando o caminho curto seria outro", () => {
    const p = plan([{ order_ref: "novo", waited_seconds: 600 }, { order_ref: "atrasado", waited_seconds: 5400 }], [[0, 100, 600], [100, 0, 550], [100, 100, 0]])!;
    assert.deepEqual(p.stops.map(s => s.order_ref), ["atrasado", "novo"]);
    // Controle: sem o atraso, a mesma matriz escolhe a outra ordem; logo quem decidiu foi o atraso.
    const free = plan([{ order_ref: "novo", waited_seconds: 600 }, { order_ref: "atrasado", waited_seconds: 900 }], [[0, 100, 600], [100, 0, 550], [100, 100, 0]])!;
    assert.deepEqual(free.stops.map(s => s.order_ref), ["novo", "atrasado"]);
  });
  await test("on-line no caminho pode ir antes; com cobrança não; com desvio grande também não", () => {
    const t = [[0, 100, 200], [900, 0, 120], [900, 900, 0]];
    const run = (handling: number, matrixOf = t) => plan([{ order_ref: "novo", waited_seconds: 600, handling_seconds: handling },
      { order_ref: "atrasado", waited_seconds: 5400 }], matrixOf)!.stops[0].order_ref;
    assert.equal(run(90), "novo");
    assert.equal(run(240), "atrasado");
    assert.equal(run(90, [[0, 400, 200], [900, 0, 120], [900, 9000, 0]]), "atrasado");
  });
  await test("plano com tempo por parada é válido e o antigo continua válido", () => {
    const p = plan([{ order_ref: "p1", handling_seconds: 90 }, { order_ref: "p2" }], far)!;
    const inOrder = (x: typeof p) => x.stops.map(s => s.order_ref);
    assert.equal(validDispatchRoute(p, inOrder(p)), true);
    const old = plan([{ order_ref: "p1" }, { order_ref: "p2" }], far)!;
    assert.equal(validDispatchRoute(old, inOrder(old)), true);
    assert.equal(old.stops.some(s => "handling_seconds" in s), false);
  });
  await test("ordem escolhida pelo motoboy é respeitada", () =>
    assert.deepEqual(plan([{ order_ref: "novo", waited_seconds: 0 }, { order_ref: "atrasado", waited_seconds: 9000 }], far, true)!.stops.map(s => s.order_ref), ["novo", "atrasado"]));
  await test("sem mapa vale o tempo de espera; sem hora fica por último", () =>
    assert.deepEqual(orderByWait([{ id: "a" }, { id: "b", waited_seconds: 10 }, { id: "c", waited_seconds: 90 }]).map(x => x.id), ["c", "b", "a"]));

  await test("troca a ordem do que falta e registra antes e depois", () => {
    const log = new InMemoryEventLog();
    const r = reorderStops(log, trip(["entregue_confirmado", "em_rota", "em_rota"]), ["d3", "d2"], new Date(NOW).toISOString(), "rid", "c1");
    assert.ok(r.ok);
    assert.deepEqual([...r.state.deliveries.values()].map(d => d.planned_stop_order), [1, 3, 2]);
    assert.deepEqual([r.events[0].event_type, r.events[0].payload.before, r.events[0].payload.after], ["stop_reordered", ["p2", "p3"], ["p3", "p2"]]);
  });
  await test("não move a parada atual, não aceita lista incompleta nem viagem encerrada", () => {
    const go = (a: TripAggregate, ids: string[]) => reorderStops(new InMemoryEventLog(), a, ids, new Date(NOW).toISOString(), "rid", "c1").ok;
    assert.equal(go(trip(["chegada_detectada", "em_rota"]), ["d2", "d1"]), false);
    assert.equal(go(trip(["em_rota", "em_rota"]), ["d2"]), false);
    assert.equal(go(trip(["em_rota", "em_rota"]), ["d2", "d2"]), false);
    assert.equal(go(trip(["em_rota", "em_rota"], "encerrada"), ["d2", "d1"]), false);
  });
  await test("ordem igual não cria evento", () => {
    const r = reorderStops(new InMemoryEventLog(), trip(["em_rota", "em_rota"]), ["d1", "d2"], new Date(NOW).toISOString(), "rid", "c1");
    assert.equal(r.ok && r.events.length, 0);
  });
  await test("mudou a viagem, a previsão muda junto; previsão que não é desta viagem é recusada", () => {
    const go = (ids: string[], route?: ReturnType<typeof plan>) => reorderStops(new InMemoryEventLog(), trip(["entregue_confirmado", "em_rota", "em_rota"]), ids, new Date(NOW).toISOString(), "rid", "c1", route ?? undefined);
    const square = [[0, 60, 60, 60], [60, 0, 60, 60], [60, 60, 0, 60], [60, 60, 60, 0]], of = (...refs: string[]) => plan(refs.map(order_ref => ({ order_ref })), square.slice(0, refs.length + 1).map(r => r.slice(0, refs.length + 1)), true);
    const r = go(["d3", "d2"], of("p1", "p3", "p2"));
    assert.deepEqual(r.ok && r.events.map(e => (e.payload.route_plan as { stops: Array<{ order_ref: string }> }).stops.map(s => s.order_ref)), [["p1", "p3", "p2"]]);
    const same = go(["d2", "d3"], of("p1", "p2", "p3"));
    assert.equal(same.ok && same.events.length, 1, "entrou ou saiu pedido: a ordem é a mesma, a previsão não");
    assert.equal(go(["d3", "d2"], of("p1", "p2", "p3")).ok, false);
    assert.equal(go(["d3", "d2"], of("p3", "p2")).ok, false, "a parada já concluída faz parte da rota");
  });
  await test("vale a última previsão gravada, e a linha do tempo só conta troca de ordem de verdade", () => {
    const first = plan([{ order_ref: "p1" }, { order_ref: "p2" }], far, true)!, last = plan([{ order_ref: "p2" }, { order_ref: "p1" }], far, true)!;
    const e = (event_type: string, payload: Record<string, unknown>, s = 0) => ({ event_id: event_type + s, event_type, payload, occurred_at: new Date(NOW + s * 1000).toISOString(), object_type: "trip", object_id: "T", actor_id: "rid" }) as never;
    const made = e("trip_created", { route_plan: first });
    assert.equal(latestPlan([made]), first);
    assert.equal(latestPlan([made, e("stop_reordered", { before: ["p1", "p2"], after: ["p2", "p1"], route_plan: last }, 9)]), last);
    assert.equal(latestPlan([made, e("stop_reordered", { before: ["p1", "p2"], after: ["p2", "p1"] }, 9)]), first);
    assert.equal(latestPlan([made, e("stop_reordered", { route_plan: { ...last, total_seconds: 1 } }, 9)]), first);
    assert.equal(latestPlan([e("trip_created", {})]), null);
    const said = (before: string[], after: string[]) => buildTripTimeline([made, e("stop_reordered", { before, after }, 9)]).length;
    assert.deepEqual([said(["p1", "p2"], ["p2", "p1"]), said(["p1", "p2"], ["p1", "p2"])], [2, 1]);
  });
  await test("linha do tempo: quem montou, incluiu, tirou, saiu e encerrou é quem está gravado no registro", () => {
    let s = 0;
    const e = (event_type: string, actor_id?: string, payload: Record<string, unknown> = {}) => ({ event_id: event_type, event_type, payload, occurred_at: new Date(NOW + ++s * 1000).toISOString(), object_type: "trip", object_id: "T", actor_id }) as never;
    const who = (...events: never[]) => buildTripTimeline(events).map(t => `${t.label} · ${t.author}`), made = (by: string) => e("trip_created", by, { courier_actor_id: "rid" });
    assert.deepEqual(who(made("rid"), e("delivery_added", "rid"), e("delivery_removed", "rid"), e("trip_started", "rid"), e("trip_closed_manual", "rid", { reason: RIDER_RETURN_REASON })),
      ["Viagem montada · motoboy", "Pedido adicionado à viagem · motoboy", "Pedido retirado da viagem · motoboy", "Saiu para entrega · motoboy", "Chegou à loja, viagem encerrada · motoboy"]);
    assert.deepEqual(who(made("ops-1"), e("trip_started", "ger-1"), e("stop_reordered", "rid", { before: ["a", "b"], after: ["b", "a"] }), e("trip_closed_manual", "ger-1", { reason: "Esqueceu aberta" })),
      ["Viagem montada · operacao", "Saiu para entrega · operacao", "Ordem das paradas alterada · motoboy", "Viagem encerrada pela operação · operacao"]);
    assert.equal(who(made("rid"), e("trip_closed_manual", "rid", { reason: RIDER_UNDO_REASON }))[1], "Viagem desfeita antes da saída · motoboy");
    assert.deepEqual(who(made("rid"), e("return_detected", "rid"), e("trip_started"), e("evento_novo", "rid")).slice(1), ["Retorno detectado pelo GPS · sistema", "Saiu para entrega · motoboy", "evento_novo · desconhecido"]);
    assert.deepEqual(who(e("delivery_added", "rid")), ["Pedido adicionado à viagem · operacao"], "sem saber de quem é a viagem, vale o habitual");
  });
  await test("previsão da viagem montada segue a ordem dela; parada sem endereço no mapa, não há previsão", () => {
    const dir = mkdtempSync(join(tmpdir(), "rota-previsao-"));
    try {
      const [y, x] = [-23.5826319, -46.6784965], node = (i: number): [number, number, boolean] => [y + i * 0.002, x, false];
      const road = { map_date: "2026-12-04T06:21:52Z", bounds: [[y - 0.05, x - 0.05, y + 0.05, x + 0.05]], nodes: Object.fromEntries([0, 1, 2, 3].map(i => ["n" + i, node(i)])),
        ways: [["w", ["n0", "n1", "n2", "n3"], { highway: "residential", name: "Rua Inventada" }]], addresses: [1, 2, 3].map(i => ["Rua Inventada", String(i * 100), node(i)[0], x]), restrictions: [] };
      writeFileSync(join(dir, "routing-road-network.json"), JSON.stringify(road));
      const routing = new DispatchRouting(dir), stop = (n: number) => ({ order_ref: "p" + n, destination: `Rua Inventada, ${n * 100}` });
      const p = routing.planInOrder([stop(3), stop(1)], new Map([["p3", { handling_seconds: 90 }]]), new Date(NOW))!;
      assert.deepEqual(p.stops.map(s => [s.order_ref, s.handling_seconds]), [["p3", 90], ["p1", undefined]]);
      assert.equal(validDispatchRoute(p, ["p3", "p1"]), true);
      assert.ok(Math.abs(p.total_meters - 1335) < 10, `ida até a última e volta: ${p.total_meters}`);
      assert.equal(routing.planInOrder([stop(3), { order_ref: "p9", destination: "Rua Que Não Existe, 5" }]), null);
      assert.equal(routing.planInOrder([stop(3), { order_ref: "celular" }]), null);
      assert.equal(new DispatchRouting(join(dir, "sem-mapa")).planInOrder([stop(3)]), null);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  await test("vale o ponto marcado no app; endereço reescrito à mão vale no lugar dele, e ponto fora do mapa não vira outra rua", () => {
    const dir = mkdtempSync(join(tmpdir(), "rota-ponto-"));
    try {
      const [y, x] = [-23.5826319, -46.6784965], node = (i: number): [number, number, boolean] => [y + i * 0.002, x, false];
      writeFileSync(join(dir, "routing-road-network.json"), JSON.stringify({ map_date: "2026-12-04T06:21:52Z", bounds: [[y - 0.05, x - 0.05, y + 0.05, x + 0.05]], nodes: Object.fromEntries([0, 1, 2, 3].map(i => ["n" + i, node(i)])),
        ways: [["w", ["n0", "n1", "n2", "n3"], { highway: "residential", name: "Rua Inventada" }]], addresses: [["Rua Inventada", "100", node(1)[0], x]], restrictions: [] }));
      const routing = new DispatchRouting(dir), at = (lat: number) => lat.toFixed(5) + "," + x.toFixed(5);
      const brief = (route: string, point: string | null) => ({ route, point, address: route, name: "Cliente Inventado", payment: null }) as never;
      const briefs = new Map([["a", brief("Rua Sem Número no Mapa, 7", at(y + 0.006))], ["b", brief("Rua Inventada, 100", null)], ["longe", brief("Rua Inventada, 100", at(y + 0.3))]]);
      const preview = (refs: string[], over: Record<string, string> = {}, now = new Date(NOW)) => routing.preview({ stops: refs.map(order_ref => ({ order_ref, destination: over[order_ref] ?? (briefs.get(order_ref) as unknown as { route: string }).route, point: at(y) })) },
        "motoboy", refs, 5, now, briefs, true);
      const total = (p: ReturnType<typeof preview>) => (p.ok ? p.route.total_meters : p.status);
      const near = (value: number, expected: number) => assert.ok(Math.abs(value - expected) < 12, `${value} m, esperado ${expected} m`);
      near(total(preview(["a"])), 1335); near(total(preview(["b"])), 445);
      near(total(preview(["a"], { a: "Rua Inventada, 100" })), 445);
      assert.equal(total(preview(["longe"])), 422, "ponto fora do mapa: sem previsão, nunca a rua homônima");
      assert.equal(preview(["a", "b"], { b: "Rua Que Não Existe, 100" }, new Date()).ok, false);
      near(total(preview(["b"], { b: "Rua Inventada, 100 fundos" })), 445);
      const kept = preview(["a", "b"], {}, new Date());
      assert.ok(kept.ok && routing.storeDestination("TR-9", routing.check(kept.proof, "motoboy", ["a", "b"])!.sealed!));
      assert.deepEqual(routing.destinationsFor("TR-9").map(d => [d.destination, d.point]), [["Rua Sem Número no Mapa, 7", at(y + 0.006)], ["Rua Inventada, 100", undefined]]);
      routing.saveReadyDestinations("TR-1", ["a", "b"], briefs);
      assert.deepEqual(routing.destinationsFor("TR-1").map(d => d.point), [at(y + 0.006), undefined]);
      near(routing.planInOrder(routing.destinationsFor("TR-1"), new Map(), new Date(NOW))!.total_meters, 1335);
      assert.deepEqual([...routing.savedBriefs("TR-1")].map(([ref, b]) => [ref, b.route, b.point, b.name]), [["a", "Rua Sem Número no Mapa, 7", at(y + 0.006), "Cliente Inventado"], ["b", "Rua Inventada, 100", undefined, "Cliente Inventado"]]);
      assert.equal(readdirSync(join(dir, "destinos-ativos")).some(f => readFileSync(join(dir, "destinos-ativos", f), "utf8").includes(at(y + 0.006))), false, "o ponto do cliente nunca fica aberto no disco");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  await test("mapa do celular: as avenidas aparecem sempre, cada grupo de ruas entra inteiro, e nada passa do limite de dados", () => {
    // Uma cidade em grade de 12 km: a cada 8 ruas uma avenida grande; no meio, avenidas, ruas de ligação e ruas pequenas.
    const streets = Array.from({ length: 241 }, (_, i) => i).flatMap(i => [false, true].map(turned => ({
      rank: (i % 40 === 0 ? 0 : i % 20 === 0 ? 1 : i % 10 === 0 ? 2 : 3) as 0 | 1 | 2 | 3,
      path: Array.from({ length: 121 }, (_, k): [number, number] => { const [a, b] = [-23.64 + i * 0.0005, -46.74 + k * 0.001]; return turned ? [-23.64 + k * 0.001, -46.74 + i * 0.0005] : [a, b]; }),
    })));
    const store: [number, number] = [-23.58263, -46.6785], seen: string[] = [];
    for (const [trip, budget] of [[[-23.5846, -46.6765], 12_000], [[-23.6126, -46.6485], 12_000], [[-23.63, -46.62], 12_000], [[-23.63, -46.62], 90]] as [[number, number], number][]) {
      const lines = phoneStreets(streets, [store, trip], budget), numbers = lines.reduce((sum, [, line]) => sum + line.length, 0);
      assert.ok(numbers > 0 && numbers <= budget, `${numbers} números de ${budget}`);
      // Toda rua do grupo que cruza a janela tem de estar lá, de ponta a ponta da janela (ou da cidade). A conta da janela é a de rider.js.
      const lat = [store[0], trip[0]].sort((a, b) => a - b), lon = [store[1], trip[1]].sort((a, b) => a - b);
      const scale = Math.min((360 - 36) / ((lon[1] - lon[0] + .004) * .92), (230 - 36) / (lat[1] - lat[0] + .004)), half = 180 / .92 / scale, middle = (lon[0] + lon[1]) / 2;
      const [west, east] = [Math.max(-46.74, middle - half), Math.min(-46.62, middle + half)];
      const across = (row: number) => lines.some(([, l]) => Math.abs(l[0] - row) < 1e-5 && Math.abs(l[l.length - 2] - row) < 1e-5 && Math.min(l[1], l[l.length - 1]) <= west + 1e-9 && Math.max(l[1], l[l.length - 1]) >= east - 1e-9);
      const groups = [0, 1, 2, 3].map(rank => { const rows = streets.filter(s => s.rank === rank && s.path[0][0] === s.path[1][0] && s.path[0][0] >= lat[0] && s.path[0][0] <= lat[1]).map(s => across(s.path[0][0])); return rows.length ? rows.every(Boolean) ? "tudo" : rows.some(Boolean) ? "PEDAÇO" : "nada" : "-"; });
      assert.ok(!groups.includes("PEDAÇO") && !groups.join().includes("nada,tudo"), groups.join());
      assert.equal(lines.some(([kind]) => kind === 2), groups[3] === "tudo");
      seen.push(groups.join("/"));
    }
    assert.deepEqual(seen, ["-/-/-/tudo", "tudo/tudo/tudo/nada", "tudo/tudo/tudo/nada", "tudo/nada/nada/nada"]);
  });
  await test("ponto do pedido: só coordenada perto de São Paulo, com precisão de um metro", () => {
    const { project } = require("./neemo-source.cjs") as { project(f: unknown): { point: string | null } | null };
    const at = (latitude: unknown, longitude: unknown) => project({ street: "Rua Inventada", number: "10", latitude, longitude })?.point;
    assert.deepEqual([at("-23.5912345678", "-46.6712345"), at(" -23.59123", "-46.67123 "), at(-23.591234, -46.671234)], ["-23.59123,-46.67123", "-23.59123,-46.67123", "-23.59123,-46.67123"]);
    assert.deepEqual([at("0", "0"), at("0.0000", "0.0000"), at("-23.5", ""), at(null, undefined), at("-46.67123", "-23.59123"), at("-22.90123", "-43.20123"), at("abc", "-46.67123"), at("-23.5", "-46.6")], Array(8).fill(null));
  });
  await test("viagem editada guarda o destino novo, larga o retirado e nunca grava endereço aberto", () => {
    const dir = mkdtempSync(join(tmpdir(), "rota-motoboy-"));
    try {
      const routing = new DispatchRouting(dir), brief = (route: string) => ({ route, address: route, name: null, payment: null }) as never;
      routing.saveReadyDestinations("TR-1", ["a", "b"], new Map([["a", brief("Rua Inventada A, 1")], ["b", brief("Rua Inventada B, 2")]]));
      routing.syncDestinations("TR-1", ["b", "c"], new Map([["c", brief("Rua Inventada C, 3")]]));
      assert.deepEqual(routing.destinationsFor("TR-1").map(d => d.destination), ["Rua Inventada B, 2", "Rua Inventada C, 3"]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await test("viagem encerrada: fica só quantos km ela teve, na ordem feita, e o destino some até quando a conta falha", () => {
    const dir = mkdtempSync(join(tmpdir(), "rota-km-")), y = -23.5826319, x = -46.6784965, [n0, n1, n2, n3] = [0, 1, 2, 3].map(i => [y + (i === 3 ? 0 : i * 0.002), x + (i === 3 ? 0.003 : 0), false]);
    try {
      // A loja fica na esquina: a rua segue para o norte e a travessa para o leste. Cada parada custa a ida e a volta.
      const map = () => writeFileSync(join(dir, "routing-road-network.json"), JSON.stringify({ map_date: "2026-12-04T06:21:52Z", bounds: [[y - 0.05, x - 0.05, y + 0.05, x + 0.05]], nodes: { n0, n1, n2, n3 },
        ways: [["w", ["n0", "n1", "n2"], { highway: "residential", name: "Rua Inventada" }], ["v", ["n0", "n3"], { highway: "residential", name: "Travessa Inventada" }]],
        addresses: [["Rua Inventada", "100", n1[0], x], ["Rua Inventada", "200", n2[0], x], ["Travessa Inventada", "50", y, n3[1]]], restrictions: [] }));
      const brief = (route: string) => ({ route, address: route + " · Cliente Inventado", name: "Cliente Inventado", payment: null }) as never, none = () => undefined;
      const all: Record<string, never> = { perto: brief("Rua Inventada, 100"), longe: brief("Rua Inventada, 200"), lado: brief("Travessa Inventada, 50"), fora: brief("Rua Que Não Existe, 5") };
      const routing = new DispatchRouting(dir), keep = (id: string, ...refs: string[]) => routing.saveReadyDestinations(id, refs, new Map(refs.map(r => [r, all[r]])));
      const km = (id: string) => routing.roadDistances().get(id), near = (id: string, meters: number, unplaced: number) => { const k = km(id); assert.ok(k && Math.abs(k.meters - meters) < 12 && k.unplaced === unplaced, `${id}: ${JSON.stringify(k)}`); };
      map();
      for (const id of ["A", "B", "C", "D"]) keep(id, "perto", "longe", "lado");
      routing.finishTrip("A", ["perto", "longe", "lado"]); near("A", 890 + 612, 0);
      routing.finishTrip("B", ["perto", "lado", "longe"]); near("B", 445 + 612 + 890, 0);
      routing.finishTrip("C", ["longe", "celular"]); near("C", 890, 1);
      routing.finishTrip("D", []); assert.equal(km("D"), undefined, "sem o registro de todas as paradas, não há km");
      routing.finishTrip("E", ["lado", "fora"], ref => all[ref]); near("E", 612, 1);
      routing.finishTrip("F", ["celular"], none); assert.equal(km("F"), undefined, "nenhum endereço: não há km");
      keep("A", "longe"); routing.finishTrip("A", ["longe"]); near("A", 890 + 612, 0);
      assert.deepEqual(readdirSync(join(dir, "destinos-ativos")), []);
      const file = readFileSync(join(dir, "km-pelas-ruas.jsonl"), "utf8");
      assert.deepEqual(file.trim().split("\n").map(l => Object.keys(JSON.parse(l)).join()), Array(4).fill("v,trip_id,meters,unplaced")); assert.ok(!/Invent|46\.67|23\.58/.test(file));
      assert.equal(new DispatchRouting(dir).roadDistances().size, 4, "continua lá depois de reiniciar");
      rmSync(join(dir, "routing-road-network.json")); keep("G", "perto");
      assert.throws(() => new DispatchRouting(dir).finishTrip("G", ["perto"])); assert.deepEqual(readdirSync(join(dir, "destinos-ativos")), []);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  const net = new LocalRoadNetwork({ map_date: "2026-12-04", bounds: [[-23.6, -46.7, -23.5, -46.6]], addresses: [], restrictions: [],
    nodes: { a: [-23.590, -46.680, false], b: [-23.590, -46.670, false] }, ways: [["w", ["a", "b"], { name: "Rua Inventada", highway: "residential" }]] });
  await test("rua vem do trecho, não só da esquina; longe da via não há nome", () => {
    assert.equal(net.streetAt([-23.5901, -46.675]), "Rua Inventada");
    assert.equal(net.streetAt([-23.592, -46.675]), null);
  });
  const stop = (n: number, done = false, over = {}) => ({ order_ref: `p${n}`, delivery_id: `d${n}`, state: done ? "entregue_confirmado" : "em_rota", done,
    label: `Rua Destino ${n}`, point: null, predicted_at: null, basis: null, ...over });
  const where = (over: Record<string, unknown>) => describeWhereabouts({ state: "em_rota", now: new Date(NOW), events: [], stops: [stop(1, true), stop(2)],
    net, point: null, next_m: null, return_at: null, return_basis: null, phone: null, ...over } as never);
  const at = new Date(NOW - 10 * 60_000).toISOString();
  await test("com GPS recente diz a rua, o destino e quanto falta", () => {
    const w = where({ point: { at: [-23.59, -46.675], occurred_at: at, usable: true, age_s: 20 }, next_m: 1240,
      stops: [stop(1, true), stop(2, false, { predicted_at: new Date(NOW + 300_000).toISOString(), basis: "gps" })] });
    assert.match(w.now, /^Na Rua Inventada, a .+ da TATÁ \(GPS agora\)\.$/);
    assert.equal(w.heading, "Indo para a parada 2 de 2: Rua Destino 2.");
    assert.equal(w.arrival, "Chegada prevista às 20:35, faltam 1,2 km, pela posição real.");
  });
  await test("a rua vem com a palavra certa: na, no ou em", () => {
    const said = (street: string) => where({ net: { streetAt: () => street }, point: { at: [-23.59, -46.675], occurred_at: at, usable: true, age_s: 20 } }).now.split(", a ")[0];
    assert.deepEqual(["Avenida Inventada", "Praça Inventada", "Viaduto Inventado", "Túnel Inventado", "Largo Inventado", "Marginal Inventada", "Ruana Inventada", "Koleta"].map(said),
      ["Na Avenida Inventada", "Na Praça Inventada", "No Viaduto Inventado", "No Túnel Inventado", "No Largo Inventado", "Na Marginal Inventada", "Em Ruana Inventada", "Em Koleta"]);
  });
  await test("ponto velho nunca vira 'está em'", () => {
    const w = where({ point: { at: [-23.59, -46.675], occurred_at: at, usable: false, age_s: 600 } });
    assert.match(w.now, /^Último ponto do GPS às 20:20, .*Onde está agora não se sabe\./);
    assert.equal(w.basis, "ultimo_ponto");
  });
  await test("sem GPS diz só o que o motoboy registrou e por que falta sinal", () => {
    const w = where({ phone: "waiting", events: [{ event_type: "trip_started", occurred_at: new Date(NOW - 1200_000).toISOString() }, { event_type: "delivery_confirmed", occurred_at: at, object_id: "d1" }] });
    assert.equal(w.now, "Pelo app: concluiu a parada 1 de 2 às 20:20. Sem GPS: o celular dele ainda não foi autorizado.");
    assert.equal(w.basis, "registro_do_app");
    assert.equal(w.arrival, "Sem previsão de chegada.");
  });
  await test("o que o motoboy avisou aparece com a hora, parado ou voltando; sem aviso, nada", () => {
    const notices = [{ at, what: "pagamento" }, { at: new Date(NOW).toISOString(), what: null }];
    assert.equal(where({ notices }).notice, "Avisou problema: pagamento, às 20:20. Avisou um problema, sem dizer qual, às 20:30.");
    assert.equal(where({ state: "retornando", notices: notices.slice(0, 1) }).notice, "Avisou problema: pagamento, às 20:20.");
    assert.deepEqual([where({}).notice, where({ notices: [] }).notice], [null, null]);
  });
  await test("voltando e fim das paradas", () => {
    assert.equal(where({ state: "retornando" }).heading, "Voltando para a TATÁ.");
    assert.match(where({ stops: [stop(1, true)] }).heading ?? "", /A volta ainda não foi registrada/);
  });

  await test("viagem em andamento: 3 h desde o último registro dele, 1 h depois de avisar a volta", () => {
    const t = (iso: string) => `2026-12-23T${iso}:00-03:00`, now = Date.parse(t("23:59")), trip = { started_at: t("19:07"), state: "em_rota" };
    const word = (over: Record<string, unknown> = {}, deliveries: unknown[] = [], at = now) => {
      const w = lastWord({ trip, deliveries, ...over } as never, at); return w && [hhmm(w.at), hhmm(new Date(w.until).toISOString())]; };
    assert.equal(word({ trip: { ...trip, started_at: undefined } }), null, "não saiu: não há o que esquecer");
    assert.deepEqual(word(), ["19:07", "22:07"]);
    assert.deepEqual(word({}, [{ confirmed_at: t("19:45") }, { arrival_reported_at: t("20:10") }]), ["20:10", "23:10"], "vale o registro mais novo, de qualquer parada");
    assert.deepEqual(word({ not_found_at: new Map([["d1", t("20:30")]]) }), ["20:30", "23:30"]);
    assert.deepEqual(word({ return_notice_at: t("19:46"), trip: { ...trip, state: "retornando" } }, [{ confirmed_at: t("19:45") }]), ["19:46", "20:46"]);
    assert.deepEqual(word({ return_notice_at: t("19:46"), notices: [{ at: t("20:20"), what: "moto ou acidente" }] }), ["20:20", "21:20"], "avisou que quebrou na volta: continua na rua");
    assert.deepEqual(word({ return_notice_at: t("19:46"), trip: { ...trip, state: "encerrada" } }), ["19:46", "20:46"], "encerrar no dia seguinte não aumenta a janela");
    assert.deepEqual(word({}, [{ confirmed_at: "2026-12-25T12:00:00-03:00" }], Date.parse(t("20:00"))), ["20:00", "23:00"], "relógio adiantado no celular não segura a viagem");
    assert.deepEqual([now, now + 3 * 3600_000, now + 6 * 3600_000].map(n => momentText(t("19:46"), n)), ["às 19:46", "às 19:46", "em 23/12, às 19:46"], "a noite vai até as 4h");
  });
  await test("viagem esquecida aberta: diz que não se sabe e quando foi o último registro, sem previsão nem aviso velho", () => {
    const left = (over = {}) => where({ left_open: "em 23/12, às 19:46", return_at: at, return_basis: "plano", notices: [{ at, what: "pagamento" }],
      point: { at: [-23.59, -46.675], occurred_at: at, usable: true, age_s: 20 }, ...over });
    assert.deepEqual(left({ state: "retornando" }), { now: "Não se sabe. Avisou a volta e não registrou a chegada. Último registro em 23/12, às 19:46.", basis: "registro_do_app", notice: null, heading: null, arrival: null, after: null });
    assert.equal(left().now, "Não se sabe. Último registro em 23/12, às 19:46.");
  });

  await test("celular: cada situação aparece, o que precisa de alguém vem primeiro, expira e não cresce sem limite", () => {
    const p = new PhoneEnrollment(), at = (s: number) => new Date(NOW + s * 1000), t = at(0), proof = "a".repeat(64);
    assert.equal(p.current("rid", t), null, "quem não abriu o app não tem situação");
    p.note("rid", "dev-1", "waiting", { proof, app_version: "1.0.0-20261219-r54-pilot" }, t); p.note("rid", "dev-1", "waiting", {}, at(60));
    const [w] = p.list(t);
    assert.deepEqual([w.device_id, w.proof, w.app_version, w.first_seen, w.last_seen], ["dev-1", proof, "1.0.0-20261219-r54-pilot", t.toISOString(), at(60).toISOString()]);
    p.note("rid", "<script>", "waiting", { proof }, t);
    p.note("rid", "dev-2", "waiting", { proof: "não é código", app_version: "<b>" }, at(30));
    assert.deepEqual(p.list(t).map(x => x.device_id), ["dev-1", "dev-2"], "id estranho não entra; quem espera há mais tempo vem antes");
    assert.deepEqual([p.list(t)[1].proof, p.list(t)[1].app_version], [null, null]);
    p.note("rid", "dev-1", "accepted", {}, at(120)); p.note("outro", "dev-3", "authorized", {}, at(90));
    assert.deepEqual(p.list(t).map(x => x.state), ["waiting", "authorized", "accepted"]);
    assert.equal(p.current("rid", t)?.state, "accepted", "vale o celular usado por último, não o antigo parado");
    assert.equal(p.current("rid", t)?.proof, proof);
    const fresh = new PhoneEnrollment(); fresh.note("rid", "a", "authorized", {}, t); fresh.note("rid", "b", "accepted", {}, t);
    assert.deepEqual(fresh.list(new Date(NOW + 25 * 3600_000)).map(x => x.device_id), ["a"], "quem ainda não aceitou continua à vista no dia seguinte");
    p.released("rid", "dev-2", at(200)); p.released("outro", "dev-3", at(200)); p.released("rid", "dev-1", at(200)); p.released("rid", "nunca-visto", at(200));
    const late = p.list(t).find(x => x.device_id === "dev-2")!;
    assert.deepEqual([late.state, late.first_seen, late.last_seen], ["authorized", at(200).toISOString(), at(30).toISOString()], "autorizado sem reabrir o app: muda a situação, nunca a hora em que foi visto");
    assert.deepEqual([p.list(t).length, p.current("rid", t)?.state, p.list(t).find(x => x.device_id === "dev-3")!.first_seen], [3, "accepted", at(90).toISOString()], "só muda quem esperava");
    for (let i = 0; i < 60; i++) p.note("rid", "d" + i, "waiting", {}, t);
    assert.equal(p.list(t).length, 40);
    p.note("rid", "ligado", "accepted", {}, t);
    assert.deepEqual([p.list(new Date(NOW + 25 * 3600_000)).length, p.list(new Date(NOW + 8 * 86400_000)).length], [39, 0], "quem espera autorização fica uma semana; o ligado, um dia");
  });
  await test("religar o sistema não apaga quem espera autorização; arquivo estragado não derruba nada", () => {
    const dir = mkdtempSync(join(tmpdir(), "celulares-")), file = join(dir, "celulares.json"), t = new Date(NOW), later = new Date(NOW + 10 * 3600_000), proof = "b".repeat(64);
    try {
      const before = new PhoneEnrollment(file);
      before.note("rid", "dev-1", "waiting", { proof, app_version: "1.0.0-20261219-r54-pilot" }, t);
      const after = new PhoneEnrollment(file);
      assert.deepEqual(after.list(later), before.list(later));
      assert.equal(after.list(later)[0].proof, proof, "sem o código do aparelho não dá para autorizar");
      after.note("rid", "dev-1", "accepted", {}, later);
      assert.equal(new PhoneEnrollment(file).current("rid", later)?.state, "accepted", "a situação nova não foi ao disco");
      const seen = () => (JSON.parse(readFileSync(file, "utf8")) as { last_seen: string }[])[0].last_seen, min = (n: number) => new Date(later.getTime() + n * 60_000);
      after.note("rid", "dev-1", "accepted", {}, min(1));
      assert.equal(seen(), later.toISOString(), "gravou de novo sem nada mudar");
      after.note("rid", "dev-1", "accepted", {}, min(10));
      assert.equal(seen(), min(10).toISOString());
      const other = new PhoneEnrollment(join(dir, "outra.json"));
      other.note("rid", "dev-1", "waiting", {}, t); other.released("rid", "dev-1", min(1));
      assert.equal(new PhoneEnrollment(join(dir, "outra.json")).current("rid", min(2))?.state, "authorized", "religou e voltou a dizer sem autorização");
      after.note("rid", "dev-1", "declined", {}, min(11));
      assert.equal(seen(), min(11).toISOString(), "mudou de situação: vai ao disco na hora");
      const [good] = before.list(t);
      for (const [text, n] of [["{cortado", 0], ["{}", 0], [JSON.stringify([null, 7, { ...good, device_id: "<script>" }, { ...good, state: "liberado" }, { ...good, last_seen: "ontem" }, { ...good, device_id: "dev-9", proof: "x", app_version: "<b>" }]), 1]] as const) {
        writeFileSync(file, text);
        const read = new PhoneEnrollment(file).list(t);
        assert.equal(read.length, n, text.slice(0, 20));
        if (n) assert.deepEqual([read[0].device_id, read[0].proof, read[0].app_version], ["dev-9", null, null]);
      }
      const noDisk = new PhoneEnrollment(join(dir, "nao-existe", "x.json"));
      noDisk.note("rid", "dev-1", "waiting", { proof }, t);
      assert.equal(noDisk.list(t).length, 1, "sem disco, a lista em memória vale");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  await test("sem GPS, a frase diz o que falta no celular; app antigo é reconhecido", () => {
    for (const [phone, expected] of [["waiting", /ainda não foi autorizado/], ["authorized", /falta aceitar o termo/], ["declined", /não foi aceito/], ["accepted", /Sem GPS nesta viagem/], [null, /Sem GPS nesta viagem/]] as const)
      assert.match(where({ phone }).now, expected, String(phone));
    assert.deepEqual(["1.0.0-20261219-r54-pilot", "1.0.0-20261217-r53-pilot", "1.0.0-debug", null].map(sendsTripGrant), [true, false, null, null]);
  });
  await test("só o 403 de aparelho sem vínculo vira 'não autorizado'; o resto segue desconhecido", async () => {
    let answer: [number, unknown] = [403, { code: "web_consent_device_not_bound" }];
    const server = createServer((_q, s) => { s.writeHead(answer[0], { "content-type": "application/json" }); s.end(JSON.stringify(answer[1])); });
    await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
    const ask = (purpose: "web_consent" | "device") => readLocationAuthority({ platformBaseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      authorization: "Bearer x", identity: { unit_id: "ITAIM", actor_id: "rid", device_id: "dev" }, purpose });
    try {
      assert.equal(await ask("web_consent"), "device_not_authorized");
      assert.equal(await ask("device"), "unknown");
      answer = [403, { code: "outro" }]; assert.equal(await ask("web_consent"), "unknown");
      answer = [503, {}]; assert.equal(await ask("web_consent"), "unknown");
    } finally { server.close(); }
  });
  await test("página espera entre tentativas do termo", () => {
    const js = readFileSync("src/entregas/ui/rider-mobile/rider.js", "utf8");
    assert.match(js, /Date\.now\(\) >= cap\.retryAt\) void initCapture/);
  });

  if (failures.length) { console.error(`ROTA_DO_MOTOBOY_RED ${passed} ok, ${failures.length} falhas\n` + failures.join("\n")); process.exit(1); }
  console.log(`ROTA_DO_MOTOBOY_GREEN ${passed}/${passed}`);
}
void main();
