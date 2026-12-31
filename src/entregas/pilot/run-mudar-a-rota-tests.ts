/**
 * O motoboy muda a própria rota: com uma parada só, antes e depois de sair, com o sistema de verdade por baixo (fachada,
 * regras, registro e destinos cifrados). Tudo aqui é inventado: nenhum pedido, rua ou coordenada de cliente.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { RIDER_RETURN_REASON, RIDER_UNDO_REASON } from "../foundation/trip-machine";
import { DispatchRouting, latestPlan } from "./dispatch-routing";
import { LEAD, OTHER, RIDER, draft, request, withShop, type Order } from "./mudar-a-rota-bancada";
import { createPilotLogger } from "./pilot-log";
import { createRiderTripChange, type TripChange } from "./rider-trip-change";

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => Promise<void>): Promise<void> {
  try { await fn(); passed += 1; } catch (e) { failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
}

const said = (r: { status: number; body: Record<string, unknown> }) => [r.status, r.body.error ?? null];
const DONE = [200, null];
const A: Order = { ref: "A", route: "Rua Inventada, 100", minutes: 20 }, B: Order = { ref: "B", route: "Rua Inventada, 300", minutes: 15 }, C: Order = { ref: "C", route: "Travessa Inventada, 50", minutes: 5 };
const late: Order = { ref: "TARDE", route: "Rua Inventada, 400", minutes: 95 }, blind: Order = { ref: "SEM", route: null, minutes: 40 };

async function main() {
  await test("com uma parada só dá para incluir outro pedido, e o previsto passa a ser o da rota nova", () => withShop([A, B], async shop => {
    await shop.make("A");
    assert.deepEqual(await shop.queue(), ["B"]);
    assert.deepEqual(said(await shop.edit({ base_refs: ["A"], order_refs: ["B", "A"] })), DONE);
    assert.deepEqual([await shop.refs(), await shop.plan(), await shop.queue()], [["B", "A"], ["B", "A"], []]);
    assert.deepEqual(shop.routing.destinationsFor("T").map(d => [d.order_ref, d.destination]).sort(), [["A", "Rua Inventada, 100"], ["B", "Rua Inventada, 300"]]);
  }));

  await test("depois da saída o pedido entra, com motivo e hora no registro, e nenhum previsto é inventado", () => withShop([A, B], async shop => {
    await shop.make("A"); await shop.leave();
    assert.deepEqual(said(await shop.edit({ base_refs: ["A"], order_refs: ["A", "B"] })), DONE);
    const trip = await shop.trip(), [added] = (await shop.events()).filter(e => e.event_type === "delivery_added" && e.payload.order_ref === "B");
    assert.deepEqual([added!.payload.reason, added!.actor_id, added!.payload.state], ["Incluído na viagem pelo próprio motoboy", "rid-1", "em_rota"]);
    assert.deepEqual([...trip.added_at!].map(([id, at]) => [trip.deliveries.find(d => d.delivery_id === id)!.order_ref, at]), [["B", added!.occurred_at]]);
    assert.deepEqual([await shop.refs(), await shop.plan()], [["A", "B"], ["A"]], "o previsto continua sendo o da saída");
    await shop.deliver("A"); await shop.deliver("B");
    assert.deepEqual([(await shop.run({ type: "StartTripReturn" })).ok, (await shop.run({ type: "CloseTripManually", reason: RIDER_RETURN_REASON })).ok], [true, true], "a viagem com pedido incluído fecha como as outras");
  }));

  await test("trocar a única parada: em nenhum momento a viagem fica vazia, e o pedido tirado volta para a lista", () => withShop([A, B], async shop => {
    for (const [out, ref, other] of [[false, "A", "B"], [true, "B", "A"]] as const) {
      if (!out) await shop.make("A"); else await shop.leave();
      const seen: number[] = [], real = shop.facade.executeAs.bind(shop.facade);
      shop.facade.executeAs = async (...args) => { const r = await real(...args); seen.push((await shop.stops()).length); return r; };
      assert.deepEqual(said(await shop.edit({ base_refs: [ref], order_refs: [other], request_id: request(out ? 2 : 1) })), DONE);
      shop.facade.executeAs = real;
      assert.ok(seen.every(n => n >= 1), `paradas depois de cada passo: ${seen}`);
      assert.deepEqual([await shop.refs(), await shop.queue()], [[other], [ref]]);
    }
  }));

  await test("parada nova escrita por ele entra com o endereço, antes e depois de sair; quem opera não cria parada em viagem de ninguém", () => withShop([A], async shop => {
    await shop.make("A");
    const manual = (n: number, over = {}) => ({ client_ref: draft(n), purpose: "retirada", address: "Travessa Inventada, 50 - fundos", note: "falar com a Ana", ...over });
    assert.deepEqual(said(await shop.edit({ base_refs: ["A"], order_refs: ["A", draft(1)], manual_stops: [manual(1)] })), DONE);
    const [, first] = await shop.refs();
    assert.match(first!, /^OPS-retirada-[a-f0-9]{32}$/);
    assert.deepEqual([await shop.plan()], [["A", first]], "endereço com complemento também tem lugar no mapa");
    await shop.leave();
    assert.deepEqual(said(await shop.edit({ base_refs: ["A", first], order_refs: [draft(2), "A", first!], manual_stops: [manual(2, { purpose: "transferencia", address: undefined, preset: "poke", note: "" })], request_id: request(2) })), DONE);
    const [second] = await shop.refs(), kept = new Map(shop.routing.destinationsFor("T").map(d => [d.order_ref, d]));
    assert.deepEqual([kept.get(first!)?.operational, kept.get(second!)?.operational?.label, kept.size], [{ purpose: "retirada", label: "Retirada", note: "falar com a Ana" }, "TATÁ Poke", 3]);
    for (const actor of [OTHER, LEAD]) {
      const r = await shop.facade.executeAs(actor, { type: "AddDeliveryToTrip", command_id: "x-" + actor.actor_id, trip_id: "T", occurred_at: new Date().toISOString(), delivery_id: "z", order_ref: "OPS-retirada-" + "a".repeat(32), planned_stop_order: 9 }, undefined, ["OPS-retirada-" + "a".repeat(32)]);
      assert.equal(r.ok, false, actor.role);
    }
    assert.equal((await shop.refs()).length, 3);
  }));

  await test("endereço corrigido vale no mapa, no previsto e na ficha; nome e pagamento continuam", () => withShop([{ ...A, payment: "online" }, B], async shop => {
    await shop.make("A", "B");
    const before = (await shop.trip()).plan!.total_meters;
    assert.deepEqual(said(await shop.edit({ base_refs: ["A", "B"], order_refs: ["A", "B"], addresses: { B: "  Rua Inventada, 200   ap 3 " } })), DONE);
    const kept = shop.routing.destinationsFor("T").find(d => d.order_ref === "B")!;
    assert.deepEqual([kept.destination, kept.neemo?.address, kept.neemo?.name, kept.point, kept.by_rider], ["Rua Inventada, 200 ap 3", "Rua Inventada, 200 ap 3", "Cliente Inventado B", undefined, true]);
    assert.ok(Math.abs(before - (await shop.trip()).plan!.total_meters - 445) < 15, "a volta ficou 445 m menor");
    await shop.leave();
    assert.deepEqual(said(await shop.edit({ base_refs: ["A", "B"], order_refs: ["A", "B"], addresses: { A: "Travessa Inventada, 50" }, request_id: request(2) })), DONE);
    assert.equal(await shop.plan(), null, "mudou com ele na rua: o previsto da saída não vale mais");
    assert.equal(latestPlan(await shop.facade.listTripEvents("T") as never), null);
    const disk = readdirSync(shop.dir, { recursive: true, encoding: "utf8" }).map(f => join(shop.dir, f)).filter(f => statSync(f).isFile() && !f.endsWith("routing-road-network.json"));
    assert.deepEqual(disk.filter(f => /ap 3|Travessa Inventada|Cliente Inventado/.test(readFileSync(f, "utf8"))), [], "endereço de cliente aberto no disco");
  }));

  await test("tirar o que falta só quando já houve parada concluída; e aí ele pode incluir outra ou voltar", () => withShop([A, B, C], async shop => {
    await shop.make("A", "B"); await shop.leave();
    assert.deepEqual(said(await shop.edit({ base_refs: ["A", "B"], order_refs: [] })), [400, "A viagem precisa de pelo menos uma parada."]);
    await shop.deliver("A");
    assert.deepEqual(said(await shop.edit({ base_refs: ["B"], order_refs: [], request_id: request(2) })), DONE);
    assert.deepEqual(await shop.refs(), ["A"]);
    assert.deepEqual(said(await shop.edit({ base_refs: [], order_refs: ["C"], request_id: request(3) })), DONE);
    assert.deepEqual(await shop.refs(), ["A", "C"], "a concluída continua na frente");
    await shop.deliver("C"); assert.ok((await shop.run({ type: "StartTripReturn" })).ok);
    assert.deepEqual(said(await shop.edit({ base_refs: [], order_refs: ["B"], request_id: request(4) })), [409, "Você já avisou a volta. O que falta entra na próxima viagem."]);
    const direct = await shop.run({ type: "AddDeliveryToTrip", delivery_id: "z", order_ref: "B", planned_stop_order: 9 });
    assert.deepEqual([direct.ok, direct.error], [false, "Você já avisou a volta. Este pedido entra na próxima viagem."]);
  }));

  await test("sem resposta no meio, tocar de novo termina a mudança sem repetir nada", () => withShop([A, B, C], async shop => {
    await shop.make("A", "B");
    const body = { base_refs: ["A", "B"], order_refs: ["C", draft(1), "A"], manual_stops: [{ client_ref: draft(1), purpose: "servico", address: "Rua Inventada, 200" }], addresses: { A: "Rua Inventada, 400" } };
    const real = shop.facade.executeAs.bind(shop.facade);
    // A rede cai antes do primeiro passo e depois de cada um deles: incluir C, incluir a nova, tirar B.
    for (const [cut, expected] of [[1, ["A", "B"]], [2, ["A", "B", "C"]], [2, ["A", "B", "C", "nova"]], [2, ["A", "C", "nova"]]] as const) {
      let calls = 0;
      shop.facade.executeAs = async (...args) => { if (++calls === cut) throw new Error("rede caiu"); return real(...args); };
      await assert.rejects(() => shop.edit(body), /rede caiu/);
      assert.deepEqual((await shop.refs()).map(ref => ref.startsWith("OPS-") ? "nova" : ref).sort(), [...expected]);
    }
    shop.facade.executeAs = real;
    assert.deepEqual([said(await shop.edit(body)), said(await shop.edit(body))], [DONE, DONE]);
    const refs = await shop.refs(), events = await shop.events();
    assert.deepEqual([refs.length, refs[0], refs[2]], [3, "C", "A"]);
    assert.deepEqual(["delivery_added", "delivery_removed", "stop_reordered"].map(t => events.filter(e => e.event_type === t).length), [4, 1, 1]);
    assert.deepEqual(await shop.plan(), refs);
  }));

  await test("o que não pode é recusado com a razão, e nada muda", () => withShop([A, B, C, late, blind, { ...A, ref: "F" }], async shop => {
    await shop.make("A", "B");
    const no = async (body: TripChange, status: number, reason: RegExp, actor = RIDER) => {
      const r = await shop.edit(body, actor);
      assert.equal(r.status, status, `${reason}: ${r.body.error}`); assert.match(String(r.body.error), reason);
      assert.deepEqual(await shop.refs(), ["A", "B"], String(reason));
    };
    const base = { base_refs: ["A", "B"] };
    await no({ ...base, order_refs: ["B", "A"] }, 409, /não pode mais ser alterada/, OTHER);
    await no({ base_refs: ["A"], order_refs: ["A"] }, 409, /paradas desta viagem mudaram/);
    await no({ ...base, order_refs: ["A", "B", "NAO-EXISTE"] }, 409, /saiu da lista/);
    await no({ ...base, order_refs: ["A", "B", "C", "TARDE", "SEM", "F"] }, 400, /Confira as paradas/);
    await no({ ...base, order_refs: ["A", "A"] }, 400, /Confira as paradas/);
    await no({ ...base, order_refs: ["A", "B", "OPS-retirada-" + "a".repeat(32)] }, 409, /saiu da lista/);
    await no({ ...base, order_refs: ["A", "B", draft(1)] }, 400, /reservada/);
    await no({ ...base, order_refs: ["A", "B"], manual_stops: [{ client_ref: draft(1), purpose: "servico", address: "Rua Inventada, 200" }] }, 400, /Confira/);
    await no({ ...base, order_refs: ["A", "B"], addresses: { C: "Rua Inventada, 200" } }, 400, /Confira os endereços/);
    await no({ ...base, order_refs: ["A", "B"], addresses: { A: "Rua" } }, 400, /Confira o texto/);
    await no({ ...base, order_refs: ["A", "B"], addresses: { A: "Rua Inventada\n200" } }, 400, /Texto inválido/);
    await no({ ...base, order_refs: ["B", "A"], request_id: "x" }, 400, /Abra a edição/);
    shop.routing.syncDestinations = () => { throw new Error("disco cheio"); };
    await no({ ...base, order_refs: ["B", "A"], addresses: { A: "Rua Inventada, 200" } }, 503, /guardar o endereço/);
    delete (shop.routing as Partial<DispatchRouting>).syncDestinations;
    await shop.leave();
    await shop.run({ type: "RecordArrivalReported", delivery_id: "d-A" });
    await no({ ...base, order_refs: ["B", "A"] }, 409, /Conclua a parada em que você está/);
    await no({ ...base, order_refs: ["B"] }, 409, /Conclua a parada em que você está/);
    assert.deepEqual(said(await shop.edit({ ...base, order_refs: ["A", "C", "B"], request_id: request(5) })), DONE, "parado na porta, ainda muda o resto");
  }));

  await test("sugestão: o muito atrasado primeiro, contando com o que ele mudou e não salvou, da loja ou de onde ele está", () => withShop([A, B, C, late, blind], async shop => {
    const order = async (body: TripChange) => { const r = await shop.suggest(body); assert.equal(r.status, 200, String(r.body.error)); return [r.body.by, r.body.order]; };
    await shop.make("A", "C");
    assert.deepEqual(await order({ order_refs: ["A", "C", "TARDE"] }), ["roads", ["TARDE", "A", "C"]], "saindo da loja");
    assert.deepEqual(await order({ order_refs: ["C", "A", "B"] }), ["roads", ["A", "B", "C"]]);
    const typed = await order({ order_refs: ["A", "C", "B"], addresses: { B: "Travessa Inventada, 50 casa 2" } });
    assert.deepEqual([typed[0], (typed[1] as string[]).at(-1)], ["roads", "A"], "vale o endereço que ele acabou de escrever: dois clientes na mesma porta saem antes de um");
    assert.deepEqual(await order({ order_refs: [draft(1), "C", "A"], manual_stops: [{ client_ref: draft(1), purpose: "servico", address: "Rua Inventada, 200" }] }), ["roads", ["A", draft(1), "C"]], "a tela recebe a parada nova pelo nome que ela deu");
    assert.deepEqual(await order({ order_refs: ["C", "SEM", "A"] }), ["wait", ["SEM", "A", "C"]], "sem endereço no mapa, vale a espera");
    assert.deepEqual(said(await shop.suggest({ order_refs: ["A", "NAO-EXISTE"] })), [409, "As paradas mudaram. Confira a lista."]);
    await shop.edit({ base_refs: ["A", "C"], order_refs: ["B", "A", "C"] }); await shop.leave(); await shop.deliver("B");
    assert.deepEqual(await order({ order_refs: ["C", "A"] }), ["roads", ["A", "C"]], "da parada 300 da rua, a 100 fica no caminho da travessa");
    await shop.run({ type: "RecordArrivalReported", delivery_id: "d-A" });
    assert.deepEqual(await order({ order_refs: ["A", "C", "TARDE"] }), ["roads", ["A", "TARDE", "C"]], "a parada em que ele está continua a primeira");
    assert.deepEqual(said(await shop.suggest({ order_refs: ["C", "A"] })), [409, "Conclua a parada em que você está antes de mudar a ordem dela."]);
  }));
  await test("sugestão sem mapa e sem hora de abertura: não inventa", () => withShop([{ ...A, minutes: Number.NaN }, B].map(o => ({ ...o, minutes: o.minutes || 0 })), async shop => {
    await shop.make("A", "B");
    const r = await shop.suggest({ order_refs: ["B", "A"] });
    assert.equal(r.body.by, "wait", "sem mapa vale a espera");
    const none = createRiderTripChange({ unit_id: "ITAIM", max_stops: 5, facade: { ...shop.facade, snapshot: () => shop.facade.snapshot(), riderReadyOrders: async () => [], executeAs: shop.facade.executeAs, wholeTrip: shop.facade.wholeTrip } as never, routing: shop.routing, log: createPilotLogger(shop.dir), appOrders: () => [], briefs: () => new Map() });
    assert.deepEqual((await shop.facade.withActor(RIDER, () => none.suggest(RIDER, { trip_id: "T", order_refs: ["B", "A"] }))).body, { ok: true, by: null, order: null });
  }, false));

  await test("montou errado: desfaz antes de sair, os pedidos voltam para a lista e ele monta outra; depois da saída, não", () => withShop([A, B], async shop => {
    await shop.make("A");
    const undo = { type: "CloseTripManually", reason: RIDER_UNDO_REASON };
    assert.equal((await shop.run(undo, OTHER)).ok, false, "viagem de outro motoboy");
    assert.equal((await shop.run({ ...undo, reason: "quero desfazer" })).error, "Confirme todas as paradas e o retorno à loja antes de encerrar.");
    assert.equal((await shop.run({ ...undo, reason: RIDER_RETURN_REASON })).ok, false);
    assert.ok((await shop.run(undo)).ok);
    const trip = await shop.trip();
    assert.deepEqual([trip.trip.state, trip.trip.started_at ?? null, trip.trip.manual_close_reason, await shop.queue()], ["encerrada", null, RIDER_UNDO_REASON, ["A", "B"]]);
    const again = await shop.run({ type: "CreateTrip", trip_id: "T2", courier_actor_id: "rid-1", deliveries: [{ delivery_id: "e1", order_ref: "A", planned_stop_order: 1 }, { delivery_id: "e2", order_ref: "B", planned_stop_order: 2 }] });
    assert.ok(again.ok, again.error);
    assert.ok((await shop.run({ type: "ConfirmTripDeparture", trip_id: "T2" })).ok);
    const late = await shop.run({ ...undo, trip_id: "T2" });
    assert.deepEqual([late.ok, late.error], [false, "Esta viagem já saiu. Não dá mais para desfazer."]);
  }));
  await test("a liderança também desfaz a viagem que não saiu, dizendo por quê; sem motivo, não", () => withShop([A], async shop => {
    await shop.make("A");
    assert.equal((await shop.run({ type: "CloseTripManually", reason: "  " }, LEAD)).ok, false);
    assert.equal((await shop.run({ type: "CloseTripManually", reason: "montada por engano" }, { actor_id: "ops", role: "operador_expedicao" })).ok, false);
    assert.ok((await shop.run({ type: "CloseTripManually", reason: "montada por engano" }, LEAD)).ok);
    assert.deepEqual(await shop.queue(), ["A"]);
  }));

  await test("a loja tirou a única parada de quem está na rua: ele volta, termina e pode pegar outra", () => withShop([A, B], async shop => {
    await shop.make("A"); await shop.leave();
    assert.ok((await shop.run({ type: "RemoveDeliveryFromTrip", delivery_id: "d-A", reason: "cliente cancelou" }, LEAD)).ok);
    assert.equal((await shop.run({ type: "CloseTripManually", reason: RIDER_RETURN_REASON })).ok, false, "antes de avisar a volta, não");
    assert.deepEqual([(await shop.run({ type: "StartTripReturn" })).ok, (await shop.run({ type: "CloseTripManually", reason: RIDER_RETURN_REASON })).ok], [true, true]);
    assert.ok((await shop.run({ type: "CreateTrip", trip_id: "T2", courier_actor_id: "rid-1", deliveries: [{ delivery_id: "e1", order_ref: "B", planned_stop_order: 1 }] })).ok);
  }));
  await test("pedido entregue não sai mais da viagem; o que não foi achado sai, para poder ir de novo", () => withShop([A, B], async shop => {
    await shop.make("A", "B"); await shop.leave(); await shop.deliver("A");
    const out = (delivery_id: string, actor = LEAD) => shop.run({ type: "RemoveDeliveryFromTrip", delivery_id, reason: "Remoção pelo console" }, actor);
    for (const actor of [LEAD, RIDER]) assert.equal((await out("d-A", actor)).error, "Este pedido já foi entregue e fica na viagem.");
    assert.deepEqual([await shop.refs(), await shop.queue()], [["A", "B"], []]);
    for (const type of ["RecordArrivalReported", "RecordCustomerNotFound"]) { const r = await shop.run({ type, delivery_id: "d-B" }); assert.ok(r.ok, r.error); }
    assert.deepEqual([(await out("d-B")).ok, await shop.queue()], [true, ["B"]]);
  }));

  if (failures.length) { console.error(`MUDAR_A_ROTA_RED ${passed} ok, ${failures.length} falhas\n` + failures.join("\n")); process.exit(1); }
  console.log(`MUDAR_A_ROTA_GREEN ${passed}/${passed}`);
}
void main();
