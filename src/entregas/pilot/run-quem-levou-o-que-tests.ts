/**
 * O dia inteiro no caixa: quem levou o quê, o que ninguém registrou e quem pode ler.
 * Tudo aqui é inventado: nenhum pedido, motoboy ou horário da operação.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { hashTerm, isMaterialChange, TERM_ITAIM_V1 } from "../consent/term";
import type { DispatchRoutePlan } from "../foundation/dispatch-route-plan";
import type { Delivery, Trip } from "../foundation/types";
import { PgEntregasUnitOfWork } from "../persistence/pg-uow";
import { createCentralMapa, riddenDistance, STORE, type CentralDeps, type EndedTrip, type GpsPt } from "./central-mapa";
import { DayOrders, orderName, serviceDay, shiftDay, validDay, withinDays, type OwnOrder, type OwnOrdersRead } from "./day-orders";
import { buildDayReport } from "./day-report";
import { noticesOf } from "./rider-notices";
import { hhmm, isTestTrip, readTrip, stopsMade, type DayTrip, type Distances, type TripDistance } from "./trip-reading";

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try { await fn(); passed += 1; } catch (e) { failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
}
const DAY = "2026-12-22", NOW = Date.parse(`${DAY}T22:40:00-03:00`);
const at = (h: string, day = DAY) => new Date(Date.parse(`${day}T${h}:00-03:00`)).toISOString();
const temp = mkdtempSync(join(tmpdir(), "quem-levou-"));

/* ---- pasta do leitor ---- */
let folders = 0;
function reader() {
  const root = join(temp, "leitor-" + ++folders), dir = join(root, "state", "reader-events-v1");
  mkdirSync(dir, { recursive: true });
  const put = (n: number, opened: string, over: { origin?: string; state?: string; short?: string | null; seen?: string; store?: string; raw?: string } = {}) => {
    const cmd = String(n).padStart(10, "0"), key = `${over.store ?? "0001"}|01|9${cmd.slice(3)}|${cmd}`, state = over.state ?? "3";
    const name = `${cmd}_${createHash("sha256").update(key + state + (over.seen ?? "")).digest("hex")}.json`;
    writeFileSync(join(dir, name), over.raw ?? JSON.stringify({ schema: "deliveryos.tata-reader-stable-order-event.v1", order_key: key,
      observed_at: over.seen ?? new Date(Date.parse(opened + "-03:00") + 60_000).toISOString(),
      order: { NRCOMANDAEXT: over.short === undefined ? String(n % 1000) : over.short, IDORGCMDVENDA: over.origin ?? "DLV_NMO", DTHRABERMESA: opened, IDSTCOMANDA: state } }));
    return { name, ref: "teknisa:" + key };
  };
  return { root, dir, put };
}
const numbers = (r: OwnOrdersRead) => r.orders.map(o => Number(o.comanda));

/* ---- viagens ---- */
const ref = (n: number) => `teknisa:0001|01|9|${String(n).padStart(10, "0")}`;
type Stop = [ref: string, state: string, over?: Partial<Delivery>];
let trips = 0;
function trip(rider: string, over: Partial<Trip>, stops: Stop[], return_notice_at?: string): DayTrip {
  const trip_id = "T" + ++trips;
  return { return_notice_at, trip: { trip_id, unit_id: "ITAIM", courier_actor_id: rider, state: "encerrada", created_at: over.started_at ?? at("19:00"), ...over } as never as Trip,
    deliveries: stops.map(([order_ref, state, d], i) => ({ delivery_id: `${trip_id}-${i}`, trip_id, order_ref, state, active: true, planned_stop_order: i + 1, ...d }) as never as Delivery) };
}
const home = (rider: string, h: string) => ({ closed_at: at(h), close_mode: "manual", manual_close_actor: rider, manual_close_reason: "Retorno declarado" }) as Partial<Trip>;
const own = (n: number, opened = "19:00", over: Partial<OwnOrder> = {}): OwnOrder => ({ order_ref: ref(n), label: `Pedido ${n} · App`, comanda: String(n), opened_at: at(opened), dropped: false, ...over });
const riders = new Map([["m", "Marcelo"], ["p", "Paulo"]]);
const report = (list: DayTrip[], over: { orders?: OwnOrder[]; unreadable?: number; available?: boolean; now?: number; day?: string; measured?: Record<string, TripDistance>; roads?: Distances["roads"] } = {}) => {
  const orders = over.orders ?? [];
  return buildDayReport({ day: over.day ?? DAY, now: over.now ?? NOW, trips: list, riders, held: new Set(list.flatMap(t => t.deliveries.filter(d => d.active).map(d => d.order_ref))),
    orders: { available: over.available ?? true, unreadable: over.unreadable ?? 0, orders }, known: new Map(orders.map(o => [o.order_ref, o])),
    measured: new Map(Object.entries(over.measured ?? {})), roads: over.roads });
};
const lines = (r: ReturnType<typeof report>, rider = 0, t = 0) => { const x = r.riders[rider].trips[t]; return [x.left, ...x.stops, x.back].map(l => l && `${l.at ?? "--"} ${l.text} [${l.mark}]`); };
/** Previsão inventada: [pedido, segundos de trajeto, metros] e a volta. Três minutos na porta, como no plano real. */
const plan = (stops: Array<[number, number, number]>, back: [number, number]): DispatchRoutePlan => {
  let clock = 0;
  const legs = stops.map(([n, travel_seconds, travel_meters]) => { const arrival_seconds = clock + travel_seconds; clock = arrival_seconds + 180; return { order_ref: ref(n), arrival_seconds, travel_seconds, travel_meters, late_seconds: null }; });
  return { source: "osm_local", map_date: at("06:00"), created_at: at("19:59"), handling_seconds: 180, total_seconds: clock + back[0], return_seconds: back[0],
    total_meters: back[1] + stops.reduce((m, s) => m + s[2], 0), stops: legs };
};
const paces = (r: ReturnType<typeof report>, rider = 0, t = 0) => { const x = r.riders[rider].trips[t]; return [...x.stops, x.back].map(l => l && [l.took, l.expected, l.distance].map(v => v ?? "").join(" | ")); };
const done = (n: number, h: string): Stop => [ref(n), "entregue_confirmado", { confirmed_at: at(h) }];

async function main() {
  await test("o dia de trabalho vira às 4h e só aceita data que existe", () => {
    assert.equal(serviceDay(Date.parse("2026-12-23T03:59:00-03:00")), DAY);
    assert.equal(serviceDay(Date.parse("2026-12-23T04:00:00-03:00")), "2026-12-23");
    assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
    assert.deepEqual(["2026-12-22", "2026-02-30", "22/12/2026", "", "2026-12-22T00"].map(validDay), [true, false, false, false, false]);
  });
  await test("o dia traz app e lançado pelo celular, pela última revisão; iFood e outra filial ficam fora", async () => {
    const r = reader();
    r.put(90, `2026-12-21T21:00:00`);
    r.put(100, `${DAY}T12:10:00`, { short: "593" });
    r.put(101, `${DAY}T12:20:00`, { origin: "DLV_FOS", short: null });
    r.put(102, `${DAY}T12:30:00`, { origin: "DLV_IFO" });
    r.put(103, `${DAY}T12:40:00`, { store: "0002" });
    r.put(104, `${DAY}T12:50:00`, { state: "X", seen: at("13:30") }); r.put(104, `${DAY}T12:50:00`, { state: "3", seen: at("12:51") });
    r.put(105, `${DAY}T13:00:00`, { state: "3", seen: at("13:01") }); r.put(105, `${DAY}T13:00:00`, { state: "P", seen: at("13:09") });
    const day = await new DayOrders(r.root, () => NOW).ofDay(DAY);
    assert.deepEqual([day.available, day.unreadable], [true, 0]);
    assert.deepEqual(day.orders.map(o => [o.label, o.comanda, o.dropped]), [["Pedido 593 · App", "100", false], ["Lançado no celular", "101", false], ["Pedido 104 · App", "104", true], ["Pedido 105 · App", "105", false]]);
    assert.equal(day.orders[0].opened_at, at("12:10"));
  });
  await test("virada: 1h da manhã é da véspera, e comanda fora de ordem por um minuto não se perde nem repete", async () => {
    const r = reader();
    for (let i = 0; i < 40; i++) r.put(100 + i, `2026-12-21T19:${String(i).padStart(2, "0")}:00`);
    r.put(200, `${DAY}T01:10:00`);
    // 201 abriu depois de 202: a comanda não garante a ordem no minuto da virada.
    r.put(201, `${DAY}T04:01:00`); r.put(202, `${DAY}T03:59:00`);
    for (let i = 0; i < 40; i++) r.put(300 + i, `${DAY}T19:${String(i).padStart(2, "0")}:00`);
    r.put(400, `2026-12-23T11:00:00`);
    const all = new DayOrders(r.root, () => NOW), eve = numbers(await all.ofDay("2026-12-21")), today = numbers(await all.ofDay(DAY));
    assert.equal(eve.length, 42); assert.ok(eve.includes(200) && eve.includes(202) && !eve.includes(201));
    assert.equal(today.length, 41); assert.ok(today.includes(201) && !today.includes(202));
    assert.deepEqual(numbers(await all.ofDay("2026-12-23")), [400]);
  });
  await test("sem pasta, ou dia anterior ao leitor, diz que não leu; dia vazio depois dele é dia sem pedido", async () => {
    assert.equal((await new DayOrders(join(temp, "nao-existe"), () => NOW).ofDay(DAY)).available, false);
    const r = reader();
    assert.equal((await new DayOrders(r.root, () => NOW).ofDay(DAY)).available, false);
    r.put(100, `2026-12-20T19:00:00`);
    const all = new DayOrders(r.root, () => NOW);
    assert.equal((await all.ofDay("2026-12-19")).available, false);
    assert.deepEqual(await all.ofDay(DAY), { available: true, unreadable: 0, orders: [] });
  });
  await test("arquivo ilegível é contado e lido de novo; o que já foi lido não volta ao disco", async () => {
    const r = reader(); r.put(100, `${DAY}T12:00:00`); const broken = r.put(101, `${DAY}T12:01:00`, { raw: '{"schema":' });
    const all = new DayOrders(r.root, () => NOW), first = await all.ofDay(DAY);
    assert.deepEqual([first.unreadable, numbers(first)], [1, [100]]);
    unlinkSync(join(r.dir, broken.name)); writeFileSync(join(r.dir, broken.name), "\uFEFF" + JSON.stringify({ schema: "deliveryos.tata-reader-stable-order-event.v1", order_key: broken.ref.slice(8), observed_at: at("12:02"),
      order: { NRCOMANDAEXT: "101", IDORGCMDVENDA: "DLV_NMO", DTHRABERMESA: `${DAY}T12:01:00`, IDSTCOMANDA: "3" } }));
    assert.deepEqual([(await all.ofDay(DAY)).unreadable, numbers(await all.ofDay(DAY))], [0, [100, 101]]);
    for (const f of readdirSync(r.dir)) unlinkSync(join(r.dir, f));
    assert.deepEqual(numbers(await all.ofDay(DAY)), [100, 101], "a lista de nomes vale 15 s e o conteúdo fica na memória");
  });
  await test("pedido novo aparece na releitura seguinte e a referência antiga diz o número de qualquer dia", async () => {
    const r = reader(); let now = NOW; const old = r.put(100, `2026-12-10T19:00:00`, { short: "77" }); r.put(200, `${DAY}T19:00:00`);
    const all = new DayOrders(r.root, () => now);
    assert.deepEqual(numbers(await all.ofDay(DAY)), [200]);
    r.put(201, `${DAY}T19:01:00`); now += 16_000;
    assert.deepEqual(numbers(await all.ofDay(DAY)), [200, 201]);
    const known = await all.describe([old.ref, "P-1", "gestor:" + "a".repeat(64), ref(999)]);
    assert.deepEqual([...known].map(([k, v]) => [k, v.label, v.comanda]), [[old.ref, "Pedido 77 · App", "100"]]);
  });

  await test("viagem completa: saída, entregas na ordem em que aconteceram e volta", () => {
    const r = report([trip("m", { started_at: at("20:05"), ...home("m", "20:55") }, [[ref(2), "entregue_confirmado", { confirmed_at: at("20:38") }], [ref(1), "entregue_confirmado", { confirmed_at: at("20:24") }]])], { orders: [own(1), own(2)] });
    assert.deepEqual(lines(r), ["20:05 Saiu [done]", "20:24 Entregue [done]", "20:38 Entregue [done]", "20:55 Voltou [done]"]);
    assert.deepEqual(r.riders[0].trips[0].stops.map(s => [s.label, s.detail]), [["Pedido 1 · App", "comanda 1"], ["Pedido 2 · App", "comanda 2"]]);
    assert.equal(r.summary, "Marcelo levou 2 pedidos em 1 viagem.");
    assert.equal(r.riders[0].total, "1 viagem, 2 pedidos, todos entregues");
  });
  await test("o que ninguém registrou aparece como não registrado, nunca como entregue", () => {
    const old = { started_at: at("18:00"), state: "em_rota" } as Partial<Trip>;
    assert.deepEqual(lines(report([trip("m", old, [[ref(1), "em_rota"]])])), ["18:00 Saiu [done]", "-- Entrega não registrada [unknown]", "-- Volta não registrada [unknown]"]);
    assert.deepEqual(lines(report([trip("m", { ...old, started_at: at("22:00") }, [[ref(1), "em_rota"], [ref(2), "chegada_detectada", { arrival_reported_at: at("22:30") }]])])),
      ["22:00 Saiu [done]", "22:30 No endereço [open]", "-- Levando agora [open]", "-- Na rua [open]"]);
    assert.deepEqual(lines(report([trip("m", { state: "preparando_saida" }, [[ref(1), "aguardando_saida"]])])), ["-- Ainda não saiu [open]", "-- Separado para esta viagem [open]", null]);
    assert.deepEqual(lines(report([trip("m", { state: "preparando_saida" }, [[ref(1), "aguardando_saida"]])], { now: NOW + 86_400_000 }))[0], "-- Saída não registrada [unknown]");
    assert.deepEqual(lines(report([trip("m", { started_at: at("20:00"), ...home("m", "20:40") }, [[ref(1), "entregue_confirmado"]])]))[1], "-- Entregue, sem horário registrado [unknown]");
  });
  await test("cada jeito de terminar tem a sua frase", () => {
    const out = { started_at: at("20:00") };
    const ends = (over: Partial<Trip>, notice?: string) => lines(report([trip("m", { ...out, ...over }, [], notice)]))[1];
    assert.equal(ends({ closed_at: at("20:50"), close_mode: "automatic" }), "20:50 Voltou [done]");
    assert.equal(ends({ ...home("ger-1", "20:50"), manual_close_reason: "Esqueceu aberta" }), "20:50 Encerrada pela operação [unknown]");
    assert.equal(ends({ state: "retornando" }, at("22:20")), "22:20 Voltando para a loja [open]");
    assert.equal(ends({ state: "retornando" }, at("21:00")), "21:00 Avisou a volta; chegada não registrada [unknown]");
    assert.equal(ends({ ...home("m", "20:50"), closed_at: at("09:10", "2026-12-23") }), "-- Volta registrada só em 23/12, 09:10 [unknown]", "encerrar no dia seguinte não é horário de volta");
    const stop = (state: string, d?: Partial<Delivery>, order = ref(1)) => lines(report([trip("m", { ...out, ...home("m", "20:50") }, [[order, state, d]])]))[1];
    assert.equal(stop("cliente_nao_encontrado"), "-- Cliente não encontrado [attention]");
    assert.equal(stop("retorno_solicitado"), "-- Loja pediu a volta do pedido [attention]");
    assert.equal(stop("cancelada"), "-- Cancelado [attention]");
    const service = "OPS-transferencia-" + "a".repeat(32);
    assert.equal(stop("entregue_confirmado", { confirmed_at: at("20:20") }, service), "20:20 Feito [done]");
    assert.equal(stop("cliente_nao_encontrado", {}, service), "-- Ninguém no local [attention]");
    assert.equal(stop("em_rota", {}, service), "-- Não registrado [unknown]");
  });
  await test("aviso do motoboy: só o dele, na viagem dele; toque repetido é um só; o app antigo não dizia qual", () => {
    const occ = (h: string, report: string, over = {}) => ({ related_trip_id: "T", opened_by: "p", opened_at: at(h), report, ...over }) as never;
    const his = { trip_id: "T", courier_actor_id: "p" } as never, old = "Problema registrado pelo motoboy (demo)";
    assert.deepEqual(noticesOf(his, [occ("19:58", "Faltou item ou veio errado"), occ("19:46", "Pagamento"), occ("19:47", "Pagamento"), occ("19:46", "Endereço", { related_trip_id: "OUTRA" }),
      occ("19:46", "Relato da casa", { opened_by: "gerente" })]), [{ at: at("19:46"), what: "pagamento" }, { at: at("19:58"), what: "faltou item ou veio errado" }]);
    assert.deepEqual(noticesOf(his, [occ("19:46", old), occ("19:46", old), occ("20:10", old)]).map(n => [n.at, n.what]), [[at("19:46"), null], [at("20:10"), null]], "meia hora depois já é outro aviso");
    assert.deepEqual(noticesOf(his, [occ("19:46", " ")]), [{ at: at("19:46"), what: null }]);
  });
  await test("o aviso entra na folha na altura em que foi dado, e não conta como parada", () => {
    const whole = (notices: DayTrip["notices"]) => report([{ ...trip("p", { started_at: at("19:07"), ...home("p", "20:05") }, [done(1, "19:30"), [ref(2), "entregue_confirmado"], done(3, "19:50")]), notices }]);
    const r = whole([{ at: at("19:20"), what: "endereço" }, { at: at("19:31"), what: "pagamento" }, { at: at("19:58"), what: null }]);
    assert.deepEqual(lines(r).slice(1, -1), ["19:20 Avisou problema: endereço [attention]", "19:30 Entregue [done]", "19:31 Avisou problema: pagamento [attention]", "19:50 Entregue [done]",
      "-- Entregue, sem horário registrado [unknown]", "19:58 Avisou um problema, sem dizer qual [attention]"]);
    const { riders: [a] } = r, { riders: [b] } = whole([]);
    assert.deepEqual([a.total, r.summary], [b.total, "Paulo levou 3 pedidos em 1 viagem."]);
    assert.deepEqual(lines(whole(undefined)), lines(whole([])));
    const returning = (h: string, now = "20:10") => lines(report([{ ...trip("p", { state: "retornando", started_at: at("19:07") }, [done(1, "19:45")]), return_notice_at: at("19:46"), notices: [{ at: at(h), what: "moto ou acidente" }] }], { now: Date.parse(at(now)) })).slice(1);
    assert.deepEqual(returning("20:05"), ["19:45 Entregue [done]", "19:46 Voltando para a loja [open]", "20:05 Avisou problema: moto ou acidente [attention]", null]);
    assert.deepEqual(returning("19:30"), ["19:30 Avisou problema: moto ou acidente [attention]", "19:45 Entregue [done]", "19:46 Voltando para a loja [open]"]);
    // Quebrou na volta: enquanto não faz uma hora do aviso, ele ainda está na rua. Depois, ninguém sabe.
    assert.equal(returning("20:05", "20:50")[1], "19:46 Voltando para a loja [open]");
    assert.deepEqual(returning("20:05", "21:06").slice(1), ["19:46 Avisou a volta; chegada não registrada [unknown]", "20:05 Avisou problema: moto ou acidente [attention]", null]);
    assert.equal(returning("19:30", "20:47")[2], "19:46 Avisou a volta; chegada não registrada [unknown]");
  });
  await test("pedido tirado antes de sair não foi levado; tirado na rua foi, e está dito", () => {
    const t = (removed: string) => report([trip("m", { started_at: at("20:00"), ...home("m", "20:50") }, [[ref(1), "entregue_confirmado", { confirmed_at: at("20:20") }], [ref(2), "removido_da_viagem", { active: false, removed_at: at(removed) }]])]);
    assert.equal(t("19:55").riders[0].trips[0].stops.length, 1);
    assert.ok(lines(t("20:10")).includes("20:10 Retirado da viagem [attention]"));
    assert.equal(t("20:10").summary, "Marcelo levou 1 pedido em 1 viagem.", "retirado na rua não conta como levado");
  });
  await test("viagem de teste e viagem encerrada sem sair não são de ninguém", () => {
    const fake = trip("m", { started_at: at("20:00"), ...home("ger-1", "20:10"), manual_close_reason: "TESTE do César" }, [[ref(1), "em_rota"]]);
    assert.equal(isTestTrip(fake.trip), true);
    assert.equal(isTestTrip(trip("m", { ...home("m", "20:10"), manual_close_reason: "Testei o portão e voltei" }, []).trip), false);
    const r = report([fake, trip("p", { ...home("ger-1", "20:10"), started_at: undefined }, [[ref(2), "aguardando_saida"]])]);
    assert.deepEqual([r.riders, r.summary], [[], "Nenhum motoboy saiu até agora."]);
    assert.equal(report([], { day: "2026-12-20" }).summary, "Nenhuma viagem registrada neste dia.");
  });
  await test("pedido próprio fora de viagem é dito sem inventar motivo; recém-aberto não é assunto", () => {
    const orders = [own(1, "19:00"), own(2, "20:17"), own(3, "22:30"), own(4, "19:30", { dropped: true })];
    const r = report([trip("m", { started_at: at("19:20"), ...home("m", "20:00") }, [[ref(1), "entregue_confirmado", { confirmed_at: at("19:40") }]])], { orders });
    assert.equal(r.loose.title, "1 pedido próprio sem motoboy registrado");
    assert.deepEqual(r.loose.orders, [{ label: "Pedido 2 · App", detail: "comanda 2 · aberto às 20:17" }]);
    assert.match(r.loose.note!, /O sistema não sabe qual\. 1 pedido aberto há menos de 1h30 ainda pode estar na loja\. 1 pedido aparece no caixa como cancelado ou retirado no balcão\./);
    assert.deepEqual([r.loose.mark, report([], { orders: [own(3, "22:30")] }).loose.mark], ["attention", "done"]);
    assert.equal(report([], { orders: [] }).loose.title, "Nenhum pedido próprio até agora");
    assert.equal(report([], { unreadable: 2, orders: [own(4, "19:30", { dropped: true })] }).loose.title, "Nenhum pedido próprio sem motoboy registrado, entre os que consegui ler");
    assert.deepEqual([report([], { available: false }).loose.title, report([], { available: false }).loose.mark], ["Não consegui ler os pedidos do sistema deste dia.", "unknown"]);
  });
  await test("o pedido tem o mesmo nome no servidor e nas telas, e código técnico não aparece", async () => {
    const load = new Function("s", "return import(s)") as (s: string) => Promise<{ orderName(ref: string): string }>;
    const copy = join(temp, "client.mjs"); copyFileSync("src/entregas/ui/shared/client.js", copy);
    const screen = (await load(pathToFileURL(copy).href)).orderName;
    const expected: Array<[string, string]> = [[ref(45034), "Comanda 45034"], ["gestor:" + "a".repeat(64), "Pedido do iFood"], ["P-301", "Pedido P-301"], ["<b>", "Pedido"], ["x".repeat(60), "Pedido"]];
    for (const [r, name] of expected) assert.deepEqual([orderName(r), screen(r)], [name, name]);
    assert.equal(report([trip("m", { started_at: at("20:00") }, [["P-301", "em_rota"]])]).riders[0].trips[0].stops[0].label, "Pedido P-301");
  });

  await test("cada entrega diz quanto levou, contando da parada anterior, e o que era previsto para aquele trecho", () => {
    const t = trip("m", { started_at: at("20:00"), ...home("m", "20:58") }, [done(1, "20:27"), done(2, "20:39")]);
    const r = report([{ ...t, plan: plan([[1, 960, 4000], [2, 420, 1500]], [900, 4200]) }]);
    assert.deepEqual(paces(r), ["27 min | previsto 19 min | ", "12 min | previsto 10 min | ", "58 min | no total, previsto 44 min | ≈ 9,7 km pelas ruas"]);
    assert.deepEqual(r.riders[0].distance, { text: "≈ 9,7 km", note: "calculados pelas ruas" });
    assert.equal(r.notes.length, 2); assert.match(r.notes[0], /última parada registrada, até a confirmação/); assert.match(r.notes[1], /≈/);
    const long = report([trip("m", { started_at: at("19:00"), ...home("m", "20:58") }, [done(1, "20:05")])]);
    assert.deepEqual(paces(long), ["1h05 |  | ", "1h58 | no total | "]);
    assert.ok(long.notes.some(n => /^Sem previsto/.test(n)), "sem rota calculada, a folha explica por que não há previsto");
  });
  await test("previsto só vale para o trecho planejado: entregou em outra ordem, não se compara", () => {
    const t = trip("m", { started_at: at("20:00"), ...home("m", "21:00") }, [done(1, "20:20"), done(2, "20:45"), done(3, "20:30")]);
    const r = report([{ ...t, plan: plan([[1, 900, 3000], [2, 300, 1000], [3, 300, 1000]], [600, 3000]) }]);
    assert.deepEqual(paces(r), ["20 min | previsto 18 min | ", "10 min |  | ", "15 min |  | ", "1h00 | no total | "]);
    assert.deepEqual(r.riders[0].distance, { text: "Km não medido", note: "sem GPS e sem endereço guardado" });
  });
  await test("faltou um horário, não há tempo; na rua aparece só o previsto", () => {
    const ending = { started_at: at("20:00"), ...home("m", "20:50") }, route = plan([[1, 900, 3000], [2, 300, 1000]], [600, 3000]);
    assert.deepEqual(paces(report([{ ...trip("m", ending, [[ref(1), "entregue_confirmado"], done(2, "20:30")]), plan: route }])), ["30 min |  | ", " |  | ", "50 min | no total | "]);
    assert.deepEqual(paces(report([{ ...trip("m", ending, [[ref(1), "chegada_detectada", { arrival_reported_at: at("20:15") }], done(2, "20:30")]), plan: route }])), ["15 min | até a porta, previsto 15 min | ", " | previsto 8 min | ", "50 min | no total | "]);
    assert.deepEqual(paces(report([{ ...trip("m", { started_at: at("22:10"), state: "em_rota" }, [done(1, "22:30"), [ref(2), "em_rota"]]), plan: route }])), ["20 min | previsto 18 min | ", " | previsto 8 min | ", " |  | "]);
    assert.deepEqual(paces(report([trip("m", { started_at: at("20:30"), ...home("m", "20:50") }, [done(1, "20:20")])]))[0], " |  | ", "confirmação antes da saída não vira tempo negativo");
  });
  await test("marcou de uma vez: junto com a outra entrega só há o tempo das duas; na volta ou na saída, nenhum", () => {
    const sec = (h: string, s: number) => new Date(Date.parse(at(h)) + s * 1000).toISOString();
    const stop = (n: number, h: string, s: number): Stop => [ref(n), "entregue_confirmado", { confirmed_at: sec(h, s) }];
    const route = plan([[1, 840, 3000], [2, 240, 1000], [3, 1860, 9000]], [600, 3000]), notes = (r: ReturnType<typeof report>) => r.notes.some(n => /^Marcado junto, ou só na volta: .*não é conhecida\.$/.test(n));
    const pair = report([{ ...trip("m", { started_at: at("21:33"), ...home("m", "22:35") }, [done(1, "21:57"), stop(2, "22:29", 43), stop(3, "22:29", 53)]), plan: route }]);
    assert.deepEqual(lines(pair).slice(1, 4), ["21:57 Entregue [done]", "22:29 Entregue, marcado junto com o próximo [done]", "22:29 Entregue [done]"]);
    assert.deepEqual(paces(pair).slice(0, 3), ["24 min | previsto 17 min | ", " |  | ", "33 min | os 2 juntos, previsto 41 min | "]);
    assert.ok(notes(pair));
    const added = report([{ ...trip("m", { started_at: at("21:33"), ...home("m", "22:35") }, [done(1, "21:57"), stop(2, "22:29", 43), stop(3, "22:29", 53)]), plan: plan([[1, 840, 3000], [2, 240, 1000]], [600, 3000]) }]);
    assert.equal(paces(added)[2], "33 min | os 2 juntos | ", "um trecho sem previsto: o das duas não se sabe");

    const back = report([{ ...trip("m", { started_at: at("20:00"), closed_at: sec("20:43", 6), close_mode: "manual", manual_close_actor: "m" }, [done(1, "20:15"), done(2, "20:43")]), plan: plan([[1, 840, 3000], [2, 240, 1000]], [600, 3000]) }]);
    assert.deepEqual(lines(back), ["20:00 Saiu [done]", "20:15 Entregue [done]", "20:43 Entregue, marcado só na volta [done]", "20:43 Voltou [done]"]);
    assert.deepEqual(paces(back).map(x => x!.split(" | ").slice(0, 2).join(" | ")), ["15 min | previsto 17 min", " | previsto 7 min", "43 min | no total, previsto 34 min"], "o tempo da viagem não passa por tempo da entrega");
    assert.ok(notes(back));

    const closed = (over: Partial<Trip>, stops: Stop[]) => report([trip("m", { started_at: at("20:00"), ...over }, stops)]);
    assert.match(lines(closed(home("m", "20:40"), [stop(1, "20:00", 50)]))[1]!, /Entregue, marcado já na saída/);
    assert.match(lines(closed(home("m", "20:40"), [[ref(1), "cliente_nao_encontrado"], done(2, "20:20")]))[2]!, /Cliente não encontrado \[attention\]/, "sem hora nenhuma não se diz como foi marcado");
    // Dois minutos já são dois momentos. E quem encerra é a operação: aí a volta não é registro dele.
    assert.deepEqual(paces(closed(home("m", "20:40"), [done(1, "20:20"), done(2, "20:22")])).slice(0, 2), ["20 min |  | ", "2 min |  | "]);
    assert.deepEqual(paces(closed({ ...home("gerente", "20:31") }, [done(1, "20:30")]))[0], "30 min |  | ");
    assert.ok(!notes(closed(home("m", "20:40"), [done(1, "20:20")])), "sem lote, sem nota");
  });
  await test("tocou em Cheguei na hora e só marcou a entrega depois: vale a hora da chegada, com o tempo até a porta", () => {
    const came = (n: number, h: string, end?: string, state = "entregue_confirmado"): Stop => [ref(n), state, { arrival_reported_at: at(h), ...(end ? { confirmed_at: at(end) } : {}) }];
    const see = (stops: Stop[], over: Partial<DayTrip> = {}, ending: Partial<Trip> = home("m", "20:43")) => {
      const t = { ...trip("m", { started_at: at("20:00"), ...ending }, stops), plan: plan([[1, 840, 3000], [2, 240, 1000]], [600, 3000]), ...over }, r = report([t]);
      return { t, r, said: lines(r).slice(1, -1), pace: paces(r).slice(0, -1), notes: r.notes.map(n => n.split(":")[0]) };
    };
    const one = see([came(1, "20:16", "20:42")]);
    assert.deepEqual([one.said, one.pace], [["20:16 Chegou; entregue, marcado só na volta [done]"], ["16 min | até a porta, previsto 14 min | "]]);
    assert.deepEqual([one.notes.includes("Até a porta"), one.notes.includes("Marcado junto, ou só na volta")], [true, false], "a única entrega tem hora conhecida");
    const { took, expected } = readTrip(one.t), d = one.t.deliveries[0]!;
    assert.deepEqual([took(d), expected(d)], [null, 1020], "as médias do mês comparam entrega com entrega, não com chegada");
    const next = see([done(1, "20:20"), came(2, "20:26", "20:42")]);
    assert.deepEqual([next.said[1], next.pace[1]], ["20:26 Chegou; entregue, marcado só na volta [done]", "6 min | até a porta, previsto 4 min | "]);
    const both = see([came(1, "20:16", "20:41"), came(2, "20:26", "20:42")]);
    assert.deepEqual([both.said[1], both.pace], ["20:26 Chegou; entregue, marcado só na volta [done]", ["16 min | até a porta, previsto 14 min | ", " | previsto 7 min | "]], "sem saber quando saiu da primeira, a segunda não tem tempo");
    const early = see([done(1, "20:01"), came(2, "20:26", "20:42")]);
    assert.deepEqual([early.said[1], early.pace[1]], ["20:26 Chegou; entregue, marcado só na volta [done]", " | previsto 7 min | "], "a primeira foi marcada na saída: ninguém sabe quando ele saiu dela");
    const together = see([came(1, "20:16", "20:30"), came(2, "20:29", "20:31")]);
    assert.deepEqual([together.said, together.pace], [["20:16 Chegou; entregue, marcado junto com o próximo [done]", "20:31 Entregue [done]"], ["16 min | até a porta, previsto 14 min | ", "31 min | os 2 juntos, previsto 24 min | "]]);
    for (const [why, stops, line] of [["chegada e entrega no mesmo toque", [came(1, "20:41", "20:42")], 0], ["chegada marcada na saída", [came(1, "20:01", "20:42")], 0], ["chegada marcada junto com a entrega anterior", [done(1, "20:20"), came(2, "20:21", "20:42")], 1]] as Array<[string, Stop[], number]>) {
      assert.equal(see(stops).said[line], "20:42 Entregue, marcado só na volta [done]", why);
    }
    assert.deepEqual([see([came(1, "20:16", "20:19")]).said, see([came(1, "20:16", "20:19")]).pace], [["20:19 Entregue [done]"], ["19 min | previsto 17 min | "]], "marcada na hora: nada muda");
    const never = see([came(1, "20:16", undefined, "chegada_detectada")]);
    assert.deepEqual([never.said, never.pace], [["20:16 Chegou; entrega não registrada [unknown]"], ["16 min | até a porta, previsto 14 min | "]]);
    for (const back of ["09:11", "09:40"]) assert.deepEqual(see([[ref(1), "entregue_confirmado", { arrival_reported_at: at("20:16"), confirmed_at: at("09:10", "2026-12-23") }]], {}, { ...home("m", "20:43"), closed_at: at(back, "2026-12-23") }).said,
      ["20:16 Chegou; entrega registrada só em 23/12, 09:10 [unknown]"], "marcada no dia seguinte, com a volta às " + back);
    assert.deepEqual(see([[ref(1), "entregue_confirmado", { arrival_reported_at: at("09:05", "2026-12-23"), confirmed_at: at("09:10", "2026-12-23") }]], {}, { ...home("m", "20:43"), closed_at: at("09:11", "2026-12-23") }).said,
      ["-- Entrega registrada só em 23/12, 09:10 [unknown]"], "chegada marcada no dia seguinte também não é hora de nada");
    const lost = trip("m", {}, [came(1, "20:16", undefined, "cliente_nao_encontrado")]);
    assert.deepEqual(see([], { deliveries: lost.deliveries, not_found_at: new Map([[lost.deliveries[0]!.delivery_id, at("20:42")]]) }).said, ["20:16 Chegou; cliente não encontrado, marcado só na volta [attention]"]);
    assert.deepEqual(see([came(1, "20:16", "20:42")], { notices: [{ at: at("20:18"), what: "endereço" }] }).said, ["20:16 Chegou; entregue, marcado só na volta [done]", "20:18 Avisou problema: endereço [attention]"], "o aviso veio depois da chegada");
  });
  await test("pedido que entrou com a viagem na rua diz a que horas entrou", () => {
    const service = "OPS-transferencia-" + "b".repeat(32), t = trip("m", { started_at: at("20:00"), ...home("m", "20:58") }, [done(1, "20:20"), done(2, "20:40"), [service, "entregue_confirmado", { confirmed_at: at("20:50") }]]);
    const late = new Map([1, 2].map(i => [t.deliveries[i]!.delivery_id, at("20:21")]));
    assert.deepEqual(report([{ ...t, added_at: late }], { orders: [own(1), own(2)] }).riders[0].trips[0].stops.map(s => s.detail), ["comanda 1", "comanda 2 · incluído às 20:21, já na rua", "incluído às 20:21, já na rua"]);
  });
  await test("cliente não encontrado marcado só na volta também não tem tempo", () => {
    const t = { ...trip("m", { started_at: at("20:00"), ...home("m", "20:41") }, [[ref(1), "cliente_nao_encontrado"]]) } as DayTrip & { not_found_at: Map<string, string> };
    t.not_found_at = new Map([[t.deliveries[0]!.delivery_id, at("20:40")]]);
    const r = report([t]);
    assert.equal(lines(r)[1], "20:40 Cliente não encontrado, marcado só na volta [attention]"); assert.equal(paces(r)[0], " |  | ");
  });
  await test("cliente não encontrado tem hora e tempo quando o motoboy registrou", () => {
    const t = trip("p", { started_at: at("19:58"), ...home("p", "20:44") }, [[ref(1), "cliente_nao_encontrado"], done(2, "20:30")]);
    const r = report([{ ...t, plan: plan([[1, 1020, 6300], [2, 300, 900]], [960, 6100]), not_found_at: new Map([[t.deliveries[0].delivery_id, at("20:19")]]) }]);
    assert.deepEqual(lines(r).slice(1, 3), ["20:19 Cliente não encontrado [attention]", "20:30 Entregue [done]"]);
    assert.deepEqual(paces(r).slice(0, 2), ["21 min | previsto 20 min | ", "11 min | previsto 8 min | "]);
  });
  await test("km do dia: medido, estimado e o que falta nunca se confundem", () => {
    const ran = (h: string, back: string, by = "m") => trip("m", { started_at: at(h), ...home(by, back) }, [done(trips + 1, h.slice(0, 3) + "20")]);
    const planned = (t: DayTrip): DayTrip => ({ ...t, plan: { ...plan([[1, 600, 5000]], [600, 6000]), stops: [{ ...plan([[1, 600, 5000]], [600, 6000]).stops[0], order_ref: t.deliveries[0].order_ref }] } });
    const gps = (...x: Array<[DayTrip, number, boolean?]>) => Object.fromEntries(x.map(([t, meters, partial = false]) => [t.trip.trip_id, { meters, partial }]));
    const a = ran("19:00", "19:40"), b = ran("20:00", "20:40"), c = planned(ran("21:00", "21:40")), lost = ran("22:00", "22:30"), admin = ran("18:00", "19:50", "ger-1");
    const of = (list: DayTrip[], measured = {}, over = {}) => report(list, { measured, ...over }).riders[0].distance;
    assert.deepEqual(of([a, b], gps([a, 12_340], [b, 5_010])), { text: "17,4 km", note: "medidos pelo GPS" });
    assert.deepEqual(of([a, b], gps([a, 12_340], [b, 5_010, true])), { text: "pelo menos 17,4 km", note: "medidos pelo GPS" });
    assert.deepEqual(of([a, c], gps([a, 12_340])), { text: "≈ 23 km", note: "pelo GPS em 1 viagem e pelas ruas em 1" });
    assert.deepEqual(of([c, lost]), { text: "≈ 11 km", note: "calculados pelas ruas, fora 1 viagem sem medida" });
    assert.deepEqual(of([lost]), { text: "Km não medido", note: "sem GPS e sem endereço guardado" });
    const open = trip("m", { started_at: at("22:20"), state: "em_rota" }, [[ref(90), "em_rota"]]);
    assert.equal(of([open]), null, "viagem em andamento ainda não tem km");
    assert.deepEqual(of([c, open]), { text: "≈ 11 km", note: "calculados pelas ruas até agora" });
    assert.deepEqual(of([c, open], {}, { now: NOW + 86_400_000 }), { text: "≈ 11 km", note: "calculados pelas ruas, fora 1 viagem sem medida" });
    assert.equal(of([trip("m", { state: "preparando_saida" }, [[ref(91), "aguardando_saida"]])]), null);
    assert.equal(report([a], { measured: gps([a, 12_340]) }).riders[0].trips[0].back!.distance, "12,3 km pelo GPS");
    assert.deepEqual(of([admin], gps([admin, 40_000])), { text: "Km não medido", note: "sem GPS e sem endereço guardado" }, "encerrada pela operação: o celular pode ter seguido ligado fora da entrega");
    assert.deepEqual(of([planned(admin)], gps([admin, 40_000])), { text: "≈ 11 km", note: "calculados pelas ruas" });
  });

  await test("km pelas ruas guardado no fim da viagem: vale na ordem feita, perde para o GPS e conta a parada sem endereço", () => {
    const ran = (h: string, by = "m") => trip("m", { started_at: at(h + ":00"), ...home(by, h + ":50") }, [done(trips + 1, h + ":20"), done(trips + 60, h + ":30")]);
    const a = ran("19"), b = ran("20"), c = ran("21", "ger-1"), roads = (...x: Array<[DayTrip, number, number]>) => new Map(x.map(([t, meters, unplaced]) => [t.trip.trip_id, { meters, unplaced }]));
    const of = (list: DayTrip[], over = {}) => report(list, over).riders[0];
    assert.deepEqual(of([a, b], { roads: roads([a, 6_400, 0], [b, 13_300, 0]) }).distance, { text: "≈ 20 km", note: "calculados pelas ruas" });
    assert.deepEqual(of([a, b, c], { roads: roads([a, 6_400, 1], [b, 13_300, 0]) }).distance, { text: "≈ 20 km", note: "calculados pelas ruas, fora 1 viagem sem medida e 1 parada sem endereço" });
    assert.equal(of([a], { roads: roads([a, 6_400, 2]) }).trips[0].back!.distance, "≈ 6,4 km pelas ruas, fora 2 paradas sem endereço");
    assert.deepEqual(of([a], { roads: roads([a, 6_400, 0]), measured: { [a.trip.trip_id]: { meters: 7_100, partial: false } } }).distance, { text: "7,1 km", note: "medidos pelo GPS" });
    assert.deepEqual(of([c], { roads: roads([c, 6_400, 0]) }).distance, { text: "≈ 6,4 km", note: "calculados pelas ruas" }, "encerrada pela operação: o caminho das entregas continua valendo");
    assert.ok(report([a], { roads: roads([a, 6_400, 0]) }).notes.some(n => /^Km com ≈ é o caminho pelas ruas/.test(n)));
  });
  await test("só a viagem que saiu, terminou e tem registro de todas as paradas tem caminho feito", () => {
    const ending = { started_at: at("20:00"), ...home("m", "20:50") }, both = trip("m", ending, [done(1, "20:40"), done(2, "20:20")]);
    assert.deepEqual(stopsMade(both), [ref(2), ref(1)]);
    const missed = trip("m", ending, [[ref(1), "cliente_nao_encontrado"], done(2, "20:30")]);
    assert.deepEqual(stopsMade({ ...missed, not_found_at: new Map([[missed.deliveries[0].delivery_id, at("20:10")]]) }), [ref(1), ref(2)]);
    for (const [why, t] of [["em andamento", trip("m", { ...ending, state: "em_rota" }, [done(1, "20:20")])], ["não saiu", trip("m", { ...ending, started_at: undefined }, [done(1, "20:20")])],
      ["parada sem registro", trip("m", ending, [done(1, "20:20"), [ref(2), "em_rota"]])], ["teste", trip("m", { ...ending, manual_close_reason: "TESTE do gerente" }, [done(1, "20:20")])]] as const) assert.deepEqual(stopsMade(t), [], why);
  });

  await test("dia que passou do prazo do termo: a folha continua inteira, sem o nome de ninguém", () => {
    const list = [trip("m", { started_at: at("19:00"), ...home("m", "19:40") }, [done(1, "19:20")]), trip("p", { started_at: at("20:00"), ...home("p", "20:40") }, [done(2, "20:20")])];
    const r = buildDayReport({ day: DAY, now: NOW, trips: list, riders: new Map(), held: new Set(), known: new Map(), orders: { available: true, unreadable: 0, orders: [] } });
    assert.deepEqual([r.riders.map(x => [x.label, x.trips.length]), r.summary], [[["Motoboys da casa", 2]], "Motoboys da casa levaram 2 pedidos em 2 viagens."]);
    assert.ok(r.notes.some(n => /^Sem o nome de quem levou/.test(n)));
    assert.ok(!report(list).notes.some(n => /^Sem o nome/.test(n)));
    assert.deepEqual([withinDays("2026-09-23", NOW, 90), withinDays("2026-09-22", NOW, 90), withinDays("2020-01-01", NOW, 0)], [true, false, true]);
  });

  /* ---- km medidos pelo celular ---- */
  const T0 = Date.parse(at("20:00")), KM = 1 / 111.195;
  const p = (s: number, north: number, over: Partial<GpsPt> = {}): GpsPt => ({ point_id: `g${s}`, occurred_at: new Date(T0 + s * 1000).toISOString(), latitude: STORE[0] + north * KM, longitude: STORE[1], accuracy_m: 8, captured_offline: false, ...over } as GpsPt);
  const span = (n: number, f: (i: number) => GpsPt) => Array.from({ length: n }, (_, i) => f(i));
  const iso = (s: number) => new Date(T0 + s * 1000).toISOString();
  const near = (a: number | null | undefined, b: number, tolerance: number) => assert.ok(a !== null && a !== undefined && Math.abs(a - b) <= tolerance, `${a} deveria ser perto de ${b}`);
  await test("GPS: soma o caminho andado; parado, tremor e salto não viram km", () => {
    const ride = span(31, i => p(i * 10, i * 0.1));
    near(riddenDistance(ride, iso(0), iso(300)).measured_m, 3000, 5);
    assert.equal(riddenDistance(ride, iso(0), iso(300)).gap_m, 0);
    const still = span(60, i => p(300 + i * 10, 3 + (i % 2) * 0.012));
    near(riddenDistance([...ride, ...still], iso(0), iso(890)).measured_m, 3000, 20);
    near(riddenDistance([...ride, ...still.slice(0, 20), p(505, 9), ...still.slice(21)], iso(0), iso(890)).measured_m, 3000, 20);
    near(riddenDistance([...ride, p(305, 40, { accuracy_m: 900 })], iso(0), iso(305)).measured_m, 3000, 5);
    assert.deepEqual(riddenDistance([p(0, 0)], iso(0), iso(60)), { measured_m: null, gps_points: 1 });
  });
  await test("GPS: onde o sinal faltou entra só a linha reta, à parte, inclusive na saída e na volta", () => {
    const hole = [...span(11, i => p(i * 10, i * 0.1)), ...span(11, i => p(400 + i * 10, 2 + i * 0.1))], r = riddenDistance(hole, iso(0), iso(500));
    near(r.measured_m, 2000, 5); near(r.gap_m, 1000, 5);
    const late = riddenDistance(span(11, i => p(300 + i * 10, 2 + i * 0.1)), iso(0), iso(900));
    near(late.measured_m, 1000, 5); near(late.gap_m, 5000, 10);
  });

  let boxes = 0;
  const ended = (id: string): EndedTrip => ({ trip_id: id, state: "encerrada", courier_actor_id: "m", deliveries: [{ order_ref: ref(1), active: true }] });
  /** Viagem de 20:00 a 20:30, 3 km de GPS. O relógio anda na mão. */
  function phone(over: Partial<CentralDeps> = {}) {
    const dataDir = join(temp, "central-" + ++boxes); mkdirSync(dataDir);
    const box = { minute: 32, reads: 0, up: true, points: span(181, i => p(i * 10, i < 90 ? i / 60 : (180 - i) / 60)) };
    const deps = { dataDir, gpsActive: true, now: () => new Date(T0 + box.minute * 60_000), listTripEvents: async () => [{ event_type: "trip_started", occurred_at: iso(0), payload: {} }, { event_type: "trip_closed_manual", occurred_at: iso(1800), payload: { reason: "Retorno" } }],
      routeSummary: () => null, readGps: async () => { box.reads++; await new Promise(r => setTimeout(r, 5)); return box.up ? { ok: true, points: box.points } : { ok: false, status: 503 }; }, distanceByName: () => true, ...over } as never as CentralDeps;
    const rows = () => { try { return readFileSync(join(dataDir, "central-indicadores.jsonl"), "utf8").trim().split("\n").map(l => JSON.parse(l)); } catch { return []; } };
    const map = createCentralMapa(deps);
    return { box, rows, map, settle: () => map.settle({ actor_id: "ops-1", role: "operador_expedicao" }, [ended("V1")]), km: () => map.distances().get("V1") };
  }
  await test("km de viagem recém-encerrada já aparece, espera ponto atrasado e só depois é gravado, uma vez", async () => {
    const x = phone(); const all = x.box.points; x.box.points = all.slice(0, 120);
    await x.settle();
    assert.deepEqual([x.rows().length, x.km()?.partial], [0, true]);
    x.box.points = all; await x.settle(); assert.equal(x.box.reads, 1, "não relê a cada tela aberta");
    x.box.minute = 34; await x.settle(); near(x.km()?.meters, 3000, 40); assert.equal(x.km()?.partial, false);
    x.box.minute = 41; await Promise.all([x.settle(), x.settle(), x.settle()]);
    assert.equal(x.rows().length, 1); assert.equal(x.rows()[0].by_name, true); near(x.km()?.meters, 3000, 40);
    x.box.minute = 60; await x.settle(); assert.deepEqual([x.rows().length, x.box.reads], [1, 3]);
  });
  await test("plataforma fora do ar não vira viagem sem GPS: tenta de novo enquanto os pontos existem", async () => {
    const x = phone(); x.box.up = false; x.box.minute = 60;
    await x.settle(); assert.deepEqual([x.rows().length, x.km()], [0, undefined]);
    x.box.up = true; x.box.minute = 62; await x.settle(); near(x.km()?.meters, 3000, 40);
    const gone = phone(); gone.box.up = false; gone.box.minute = 30 + 24 * 60 + 1;
    await gone.settle(); assert.deepEqual([gone.rows().length, gone.rows()[0].measured_m, gone.km()], [1, null, undefined]);
  });
  await test("Central: a viagem esquecida aberta não lê GPS, não prevê nada e vem depois de quem está na rua", async () => {
    const live = (id: string, over = {}) => ({ trip_id: id, state: "retornando", courier_actor_id: "m", deliveries: [{ delivery_id: "D-" + id, order_ref: ref(1), state: "em_rota", active: true }], ...over });
    const see = async (over: object) => {
      const x = phone({ snapshot: async () => ({ trips: [live("ONTEM", over), live("AGORA")] }), canSeeRoute: () => true, audit: () => {}, destinationsFor: () => [], openMap: () => { throw new Error("sem mapa"); },
        freshnessOf: () => ({ freshness: "live" }), listTripEvents: async () => [{ event_type: "trip_started", occurred_at: iso(0), payload: {} }],
        routeSummary: () => ({ plan: plan([[1, 840, 3000]], [600, 3000]), route_changed: false }) } as never);
      const { body } = await x.map.handle(new URL("http://x/api/central/mapa"), { actor_id: "ops-1", role: "operador_expedicao" });
      const { trips } = body as { trips: Array<{ trip_id: string; position: unknown; in_transit_s: number | null; plan: unknown; return_at: string | null; left_open: string | null; signal: { frase: string }; next: Array<{ planned_at: string | null }> }> };
      return { reads: x.box.reads, ids: trips.map(t => t.trip_id), old: trips.find(t => t.trip_id === "ONTEM")! };
    };
    const { reads, ids, old } = await see({ left_open: "às 20:01" });
    assert.deepEqual([reads, ids], [1, ["AGORA", "ONTEM"]], "leu a posição de quem já não está em viagem");
    assert.deepEqual([old.position, old.in_transit_s, old.plan, old.return_at, old.next[0].planned_at, old.signal.frase, old.left_open], [null, null, null, null, null, "Último registro às 20:01.", "às 20:01"]);
    const both = await see({});
    assert.deepEqual([both.reads, both.ids, !!both.old.position, !!both.old.plan, both.old.in_transit_s], [2, ["ONTEM", "AGORA"], true, true, 32 * 60], "a de agora continua com tudo");
  });
  await test("Central: rota mudada na rua não guarda horário da rota antiga, e diz quando o endereço é do motoboy", async () => {
    const route = plan([[1, 840, 3000], [2, 240, 1000]], [600, 3000]), planned = route.stops.map(s => s.order_ref).join();
    const see = async (...stops: number[]) => {
      const x = phone({ snapshot: async () => ({ trips: [{ trip_id: "V", state: "em_rota", courier_actor_id: "m", deliveries: stops.map((n, i) => ({ delivery_id: "D" + n, order_ref: ref(n), planned_stop_order: i + 1, state: "em_rota", active: true })).reverse() }] }),
        canSeeRoute: () => true, audit: () => {}, openMap: () => { throw new Error("sem mapa"); }, freshnessOf: () => ({ freshness: "unknown" }), readGps: async () => ({ ok: true, points: [] }),
        destinationsFor: () => [{ order_ref: ref(1), destination: "Rua Inventada, 1" }, { order_ref: ref(2), destination: "Rua Inventada, 2", by_rider: true }], listTripEvents: async () => [{ event_type: "trip_started", occurred_at: iso(0), payload: {} }],
        routeSummary: () => ({ plan: route, route_changed: stops.map(ref).join() !== planned }) } as never);
      x.box.minute = 2;
      const { body } = await x.map.handle(new URL("http://x/api/central/mapa"), { actor_id: "ops-1", role: "operador_expedicao" });
      const [t] = (body as { trips: Array<{ return_at: string | null; plan: unknown; whereabouts: { heading: string }; next: Array<{ planned_at: string | null; label: string | null }> }> }).trips;
      return { hours: t.next.map(n => n.planned_at && hhmm(n.planned_at)), back: t.return_at && hhmm(t.return_at), plan: !!t.plan, labels: t.next.map(n => n.label), heading: t.whereabouts.heading };
    };
    const same = await see(1, 2);
    assert.deepEqual([same.hours, same.back, same.plan, same.labels], [["20:14", "20:21"], "20:34", true, ["Rua Inventada, 1", "Rua Inventada, 2 (endereço informado pelo motoboy)"]]);
    const facts = async (...stops: number[]) => { const { hours, back, plan } = await see(...stops); return [hours, back, plan]; };
    assert.deepEqual(await facts(1, 3, 2), [["20:14", null, null], null, false], "o que vem antes da mudança continua valendo");
    assert.deepEqual(await facts(2, 1), [[null, null], null, false]);
    assert.deepEqual(await facts(1), [["20:14"], null, false], "saiu a última: a volta já não é a planejada");
    assert.equal((await see(2)).heading, "Indo para a parada 1 de 1: Rua Inventada, 2 (endereço informado pelo motoboy).");
  });
  await test("o previsto de uma rota não entra na média quando a rota foi outra", async () => {
    for (const [route_changed, expected] of [[false, [34 * 60, 7000]], [true, [null, null]]] as const) {
      const x = phone({ routeSummary: () => ({ plan: plan([[1, 840, 3000], [2, 240, 1000]], [600, 3000]), route_changed }) } as never); x.box.minute = 60; await x.settle();
      assert.deepEqual([x.rows()[0].planned_s, x.rows()[0].planned_m], expected);
    }
  });
  await test("sem o termo que avisa, os km do GPS ficam só nas médias, sem nome", async () => {
    const x = phone({ distanceByName: () => false }); x.box.minute = 60; await x.settle();
    near(x.rows()[0].measured_m, 3000, 40);
    assert.equal("by_name" in x.rows()[0], false); assert.equal(x.km(), undefined);
  });
  await test("avisar dos km com nome é termo novo; o termo já aceito continua com o mesmo código", () => {
    const { trip_distance_by_name: _, ...old } = { ...TERM_ITAIM_V1, trip_distance_by_name: undefined }, told = { ...old, trip_distance_by_name: true };
    assert.equal(hashTerm({ ...old, trip_distance_by_name: false }), hashTerm(old));
    assert.notEqual(hashTerm(told), hashTerm(old));
    assert.deepEqual([isMaterialChange(old, told), isMaterialChange(told, told), isMaterialChange(old, old)], [true, false, false]);
  });

  await test("a lista de viagens custa duas consultas com qualquer histórico e é igual à leitura uma a uma", async () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ trip_id: `T${i}`, unit_id: "ITAIM", courier_actor_id: "m", created_by: "m", state: "encerrada", created_at: at("19:00"), delivery_ids: [`T${i}-0`, `T${i}-1`], version: i }));
    const stops = rows.flatMap(t => [2, 1].map((n, i) => ({ delivery_id: `${t.trip_id}-${i}`, trip_id: t.trip_id, order_ref: ref(i), channel: "app", planned_stop_order: n, state: "em_rota", active: true })))
      .sort((a, b) => a.planned_stop_order - b.planned_stop_order);
    let asked = 0;
    const query = async (sql: string, params: unknown[]) => { asked++; return /JOIN entregas\.trip/.test(sql) ? stops : /FROM entregas\.delivery/.test(sql) ? stops.filter(d => d.trip_id === params[0])
      : /trip_id=\$1/.test(sql) ? rows.filter(t => t.trip_id === params[0]) : rows; };
    const uow = new PgEntregasUnitOfWork({ query } as never, "ITAIM"), all = await uow.trips.list();
    assert.equal(asked, 2);
    for (const t of all) assert.deepEqual(t, await uow.trips.get(t.trip.trip_id));
    const changed = { ...all[3], trip: { ...all[3].trip, state: "em_rota" as const } };
    await uow.trips.save(changed, all[3].version);
    assert.equal((await uow.trips.list())[3].trip.state, "em_rota", "o que ainda vai ser gravado nesta transação vale na lista");
  });

  await test("rota: só a operação lê, só até hoje, sem endereço, cliente ou valor", async () => {
    const port = await new Promise<number>(r => { const s = createServer().listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => r(p)); }); });
    const env: NodeJS.ProcessEnv = { ...process.env, ENTREGAS_UI_PORT: String(port), ENTREGAS_PILOT_CONFIG: "config/entregas-pilot.example.json", ENTREGAS_DATA_DIR: join(temp, "piloto") };
    for (const k of ["ENTREGAS_BIND", "ENTREGAS_HTTPS", "ENTREGAS_USERS", "ENTREGAS_STORAGE_BACKEND", "ENTREGAS_UNIT_CONFIG", "ENTREGAS_PLATFORM_URL"]) delete env[k];
    const pilot = spawn(process.execPath, ["dist/tools/entregas_pilot_server.js"], { env, stdio: "ignore", windowsHide: true }), gone = new Promise(r => pilot.once("exit", r));
    const call = async (path: string, token?: string, body?: unknown) => fetch(`http://127.0.0.1:${port}${path}`, { method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
      headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) } });
    const OPS = "CHANGE_ME_OPS_TOKEN", RIDER = "CHANGE_ME_RIDER_TOKEN";
    try {
      for (let i = 0; i < 100 && !(await call("/api/health").then(r => r.ok, () => false)); i++) await new Promise(r => setTimeout(r, 100));
      await call("/api/ready-order", OPS, { order_ref: "P-9", label: "Pedido 9 · Rua Inventada, 77", channel: "proprio" });
      const made = await call("/api/command", OPS, { type: "CreateTrip", command_id: "ct-dia-1", occurred_at: new Date().toISOString(), unit_id: "ITAIM", trip_id: "T-DIA-1", courier_actor_id: "rid-1", deliveries: [{ delivery_id: "D-9", order_ref: "P-9" }] });
      assert.equal(made.status, 200, await made.text());
      const today = serviceDay(Date.now());
      const status = async (path: string, token?: string) => (await call("/api/day-report" + path, token)).status;
      assert.deepEqual([await status(""), await status("", RIDER), await status("?day=2026-02-30", OPS), await status("?day=" + shiftDay(today, 1), OPS), await status("?day=" + today, OPS)], [401, 403, 400, 400, 200]);
      const res = await call("/api/day-report", OPS), body = await res.json() as { riders: Array<{ label: string; trips: Array<{ stops: Array<Record<string, unknown>> }> }> };
      assert.match(res.headers.get("cache-control") ?? "", /no-store/);
      const month = async (query: string, token?: string) => call("/api/month-report" + query, token), codes = await Promise.all([month(""), month("", RIDER), month("?month=2026-13", OPS), month("?month=" + shiftDay(today, 32).slice(0, 7), OPS), month("?month=" + today.slice(0, 7), OPS)]);
      assert.deepEqual(codes.map(r => r.status), [401, 403, 400, 400, 200]);
      assert.match(codes[4].headers.get("cache-control") ?? "", /no-store/);
      assert.equal((await codes[4].json() as { month: string }).month, today.slice(0, 7));
      assert.equal((await (await month("", OPS)).json() as { month: string }).month, shiftDay(today, -1).slice(0, 7), "sem escolher, abre o mês do último dia fechado");
      assert.deepEqual([body.riders[0].label, body.riders[0].trips[0].stops[0].label], ["Motoboy interno 1", "Pedido P-9"]);
      assert.deepEqual(Object.keys(body.riders[0].trips[0].stops[0]).sort(), ["at", "label", "mark", "order_ref", "text"]);
      assert.doesNotMatch(JSON.stringify(body), /Rua Inventada|cliente|pagamento|valor|endereco|token/i);
    } finally { pilot.kill(); await gone; }
  });

  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  if (failures.length) { console.error(`QUEM_LEVOU_RED ${passed} ok, ${failures.length} falhas\n` + failures.join("\n")); process.exit(1); }
  console.log(`QUEM_LEVOU_GREEN ${passed}/${passed}`);
}
void main();
