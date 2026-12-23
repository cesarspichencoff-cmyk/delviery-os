/**
 * O que o motoboy vê, em que ordem sai, o que ele pode mudar e o que a operação lê sobre onde ele está.
 * Tudo aqui é inventado: nenhum pedido, rua ou coordenada de cliente.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { optimizeDispatchRoute, validDispatchRoute, type DispatchStop } from "../foundation/dispatch-route-plan";
import { orderByWait } from "../foundation/dispatch-priority";
import { InMemoryEventLog } from "../foundation/event-log";
import { reorderStops, type TripAggregate } from "../foundation/trip-machine";
import { projectAppDispatch, projectDispatchIntake } from "./dispatch-intake";
import { DispatchRouting } from "./dispatch-routing";
import { readLocationAuthority } from "./location-authority-client";
import { PhoneEnrollment } from "./phone-enrollment";
import { describeWhereabouts, streetAt } from "./whereabouts";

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
  await test("lista mostra app atrasado, retido e o lançado pelo celular", () => {
    const list = projectAppDispatch(lido([order(1001, "DLV_NMO", "3", 200), order(1002, "DLV_NMO", "3", 20, { retido: true }),
      order(1003, "DLV_FOS", "4", 60), order(1004, "DLV_NMO", "P", 20), order(1005, "DLV_IFO", "3", 20), order(1006, "DLV_NMO", "X", 20)]), true, since, NOW);
    assert.deepEqual(refs(list), [1001, 1002, 1003]);
    assert.equal(list[2].label, "Lançado no celular · comanda 1003");
    assert.equal(list[0].opened_at, new Date(NOW - 200 * 60_000).toISOString());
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
  await test("viagem editada guarda o destino novo, larga o retirado e nunca grava endereço aberto", () => {
    const dir = mkdtempSync(join(tmpdir(), "rota-motoboy-"));
    try {
      const routing = new DispatchRouting(dir), brief = (route: string) => ({ route, address: route, name: null, payment: null }) as never;
      routing.saveReadyDestinations("TR-1", ["a", "b"], new Map([["a", brief("Rua Inventada A, 1")], ["b", brief("Rua Inventada B, 2")]]));
      routing.syncDestinations("TR-1", ["b", "c"], new Map([["c", brief("Rua Inventada C, 3")]]));
      assert.deepEqual(routing.destinationsFor("TR-1").map(d => d.destination), ["Rua Inventada B, 2", "Rua Inventada C, 3"]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  const net = { data: { nodes: { a: [-23.590, -46.680, false], b: [-23.590, -46.670, false] }, ways: [["w", ["a", "b"], { name: "Rua Inventada", highway: "residential" }]] } };
  await test("rua vem do trecho, não só da esquina; longe da via não há nome", () => {
    assert.equal(streetAt(net, [-23.5901, -46.675]), "Rua Inventada");
    assert.equal(streetAt(net, [-23.592, -46.675]), null);
    assert.equal(streetAt(null, [-23.59, -46.675]), null);
  });
  const stop = (n: number, done = false, over = {}) => ({ order_ref: `p${n}`, delivery_id: `d${n}`, state: done ? "entregue_confirmado" : "em_rota", done,
    label: `Rua Destino ${n}`, point: null, predicted_at: null, basis: null, ...over });
  const where = (over: Record<string, unknown>) => describeWhereabouts({ state: "em_rota", now: new Date(NOW), events: [], stops: [stop(1, true), stop(2)],
    net, point: null, next_m: null, return_at: null, return_basis: null, phoneWaiting: false, ...over } as never);
  const at = new Date(NOW - 10 * 60_000).toISOString();
  await test("com GPS recente diz a rua, o destino e quanto falta", () => {
    const w = where({ point: { at: [-23.59, -46.675], occurred_at: at, usable: true, age_s: 20 }, next_m: 1240,
      stops: [stop(1, true), stop(2, false, { predicted_at: new Date(NOW + 300_000).toISOString(), basis: "gps" })] });
    assert.match(w.now, /^Em Rua Inventada, a .+ da TATÁ \(GPS agora\)\.$/);
    assert.equal(w.heading, "Indo para a parada 2 de 2: Rua Destino 2.");
    assert.equal(w.arrival, "Chegada prevista às 20:35, faltam 1,2 km, pela posição real.");
  });
  await test("ponto velho nunca vira 'está em'", () => {
    const w = where({ point: { at: [-23.59, -46.675], occurred_at: at, usable: false, age_s: 600 } });
    assert.match(w.now, /^Último ponto do GPS às 20:20, .*Onde está agora não se sabe\./);
    assert.equal(w.basis, "ultimo_ponto");
  });
  await test("sem GPS diz só o que o motoboy registrou e por que falta sinal", () => {
    const w = where({ phoneWaiting: true, events: [{ event_type: "trip_started", occurred_at: new Date(NOW - 1200_000).toISOString() }, { event_type: "delivery_confirmed", occurred_at: at, object_id: "d1" }] });
    assert.equal(w.now, "Pelo app: concluiu a parada 1 de 2 às 20:20. Sem GPS: o celular dele ainda não foi autorizado.");
    assert.equal(w.basis, "registro_do_app");
    assert.equal(w.arrival, "Sem previsão de chegada.");
  });
  await test("voltando e fim das paradas", () => {
    assert.equal(where({ state: "retornando" }).heading, "Voltando para a TATÁ.");
    assert.match(where({ stops: [stop(1, true)] }).heading, /A volta ainda não foi registrada/);
  });

  await test("celular pendente aparece, some quando autorizado, expira e não cresce sem limite", () => {
    const p = new PhoneEnrollment(), t = new Date(NOW), proof = "a".repeat(64);
    p.note("rid", "dev-1", proof, t); p.note("rid", "dev-1", null, t);
    assert.deepEqual(p.list(t).map(x => [x.device_id, x.proof]), [["dev-1", proof]]);
    p.note("rid", "<script>", proof, t);
    assert.equal(p.list(t).length, 1);
    p.authorized("rid", "dev-1");
    assert.equal(p.waiting("rid", t), false);
    for (let i = 0; i < 60; i++) p.note("rid", "d" + i, null, t);
    assert.equal(p.list(t).length, 40);
    assert.equal(p.list(new Date(NOW + 25 * 3600_000)).length, 0);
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
