/**
 * O mês das entregas: o que ele acha sozinho, o que ele se recusa a dizer e quem pode ler.
 * Tudo aqui é inventado: nenhum pedido, motoboy ou horário da operação.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Delivery, Trip } from "../foundation/types";
import { DayOrders, shiftDay, type OwnOrder, type OwnOrdersRead } from "./day-orders";
import { buildMonthReport, gap, median, monthSpan, shiftMonth, validMonth } from "./month-report";
import type { DayTrip, Distances } from "./trip-reading";

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try { await fn(); passed += 1; } catch (e) { failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
}
const NOW = Date.parse("2027-03-01T10:00:00-03:00"), MIN = 60_000;
const temp = mkdtempSync(join(tmpdir(), "mes-"));
const at = (day: string, h: string) => Date.parse(`${day}T${h}:00-03:00`);
const iso = (ms: number) => new Date(ms).toISOString();
const SERVICE = (i: number) => "OPS-retirada-" + String(i).padStart(32, "0");

/** Um mês que se monta entrega por entrega: abriu, esperou `wait` min, `road` min até a porta e voltou `back` min depois. */
function month(over: { since?: string | null; past?: DayTrip[]; pastKnown?: Map<string, OwnOrder> } = {}) {
  const trips: DayTrip[] = [], known = new Map<string, OwnOrder>(over.pastKnown), orders = new Map<string, OwnOrdersRead>(), held = new Set<string>();
  let n = 0;
  const add = (day: string, h: string, dropped = false) => {
    const order_ref = `teknisa:0001|01|9|${String(++n).padStart(10, "0")}`, o = { order_ref, label: `Pedido ${n} · App`, comanda: String(n), opened_at: iso(at(day, h)), dropped };
    known.set(order_ref, o);
    orders.set(day, { available: true, unreadable: 0, orders: [...(orders.get(day)?.orders ?? []), o] });
    return o;
  };
  const go = (rider: string, day: string, stops: Array<{ h: string; road: number; expected?: number; over?: Partial<Delivery>; ref?: string }>, wait: number, trip: Partial<Trip> = {}, back = 5) => {
    const carried = stops.map(s => ({ ...s, order: s.ref ? null : add(day, s.h) })), left = at(day, stops[0]!.h) + wait * MIN, trip_id = "T" + trips.length, last = Math.max(...stops.map(s => s.road));
    trips.push({ trip: { trip_id, courier_actor_id: rider, state: "encerrada", created_at: iso(left), started_at: iso(left), closed_at: iso(left + (last + back) * MIN), close_mode: "manual", manual_close_actor: rider, manual_close_reason: "Volta", ...trip } as never as Trip,
      plan: stops.every(s => s.expected) ? { handling_seconds: 0, total_seconds: 600, return_seconds: 0, total_meters: 3000 * stops.length,
        stops: carried.map(s => ({ order_ref: s.ref ?? s.order!.order_ref, travel_seconds: s.expected! * 60, handling_seconds: 0, arrival_seconds: 0, travel_meters: 1000 })) } as never : null,
      deliveries: carried.map((s, i) => { const order_ref = s.ref ?? s.order!.order_ref; held.add(order_ref);
        return { delivery_id: `${trip_id}-${i}`, order_ref, state: "entregue_confirmado", confirmed_at: iso(left + s.road * MIN), active: true, planned_stop_order: i + 1, ...s.over } as never as Delivery; }) });
    return trips[trips.length - 1]!;
  };
  const report = (more: Distances & { month?: string; now?: number; since?: string | null; orders?: Map<string, OwnOrdersRead>; riders?: Map<string, string> } = {}) =>
    buildMonthReport({ month: "2027-02", now: NOW, trips, past: over.past ?? [], since: over.since === undefined ? "2027-01-04" : over.since, held, known, orders, riders: new Map([["b", "Bruno"], ["a", "Alex"]]), ...more });
  return { trips, known, orders, held, add, go, report };
}
/** Dias corridos com `n` entregas cada, espera e rua em torno do valor dado, sem padrão nenhum. */
function plain(m: ReturnType<typeof month>, days: number, n: number, wait = 30, road = 20, first = "2027-02-01") {
  for (let d = 0; d < days; d++) for (let i = 0; i < n; i++) m.go(i % 2 ? "a" : "b", shiftDay(first, d), [{ h: `${12 + ((i * 3 + d) % 9)}:00`, road: road + ((d * 3 + i * 5) % 7) - 3 }], wait + ((d * 5 + i * 3) % 9) - 4);
}

async function main() {
  await test("o mês conta até ontem, e no dia 1 ainda não tem dia fechado", () => {
    assert.deepEqual(monthSpan("2027-02", NOW), { from: "2027-02-01", to: "2027-02-28" });
    assert.deepEqual(monthSpan("2027-03", NOW), { from: "2027-03-01", to: "2027-02-28" });
    assert.deepEqual(monthSpan("2027-02", Date.parse("2027-02-10T03:00:00-03:00")), { from: "2027-02-01", to: "2027-02-08" }, "3h da manhã do dia 10 ainda é a noite do dia 9");
    assert.deepEqual([shiftMonth("2027-01", -1), shiftMonth("2026-12", 1)], ["2026-12", "2027-01"]);
    assert.deepEqual(["2027-02", "2027-13", "2027-2", "", "1999-01"].map(validMonth), [true, false, false, false, false]);
    assert.equal(month().report({ month: "2027-03" }).summary, "Março ainda não tem dia fechado.");
  });

  await test("a frase de abertura diz quanto esperou na loja e quanto levou na rua, pelo valor do meio", () => {
    const m = month(); plain(m, 10, 2);
    // Uma entrega esquecida aberta e um pedido marcado para mais tarde não puxam o mês.
    m.go("a", "2027-02-12", [{ h: "19:00", road: 400 }], 31); m.go("a", "2027-02-13", [{ h: "12:00", road: 20 }], 400);
    const r = m.report();
    assert.equal(r.summary, "O pedido típico esperou 30 min para sair e levou 20 min na rua. A maior parte do tempo foi dentro da loja.");
    assert.ok(r.notes.some(n => /^1 entrega confirmada mais de 3 horas depois da saída ficou fora/.test(n)), r.notes.join(" "));
    assert.deepEqual(r.slowest, [], "nem na lista dos que mais demoraram");
    assert.equal(r.title, "Fevereiro de 2027");
    const slow = month(); plain(slow, 10, 2, 15, 35);
    assert.match(slow.report().summary, /A maior parte do tempo foi no caminho\.$/);
    const even = month(); plain(even, 10, 2, 22, 21);
    assert.ok(!/maior parte/.test(even.report().summary));
  });

  await test("poucas entregas: diz que é pouco e não aponta nada", () => {
    const m = month(); plain(m, 2, 2);
    const r = m.report();
    assert.equal(r.summary, "Só 4 entregas têm os horários completos em fevereiro: é pouco para dizer quanto o pedido costuma demorar.");
    assert.deepEqual([r.pace.month, r.findings, r.slowest], [null, [], []]);
    assert.match(r.unknown!, /se o previsto acerta \(nenhuma entrega com rota calculada\), qual dia e horário aperta sempre \(poucas entregas para comparar\) e o que mudou desde janeiro \(sem registro lá\)\.$/);
    assert.equal(month().report().summary, "Nenhuma entrega registrada em fevereiro de 2027.");
    assert.equal(month({ since: null }).report().summary, "Nenhuma entrega registrada em fevereiro de 2027. O app ainda não registrou nenhuma entrega.");
    assert.equal(month({ since: "2027-03-02" }).report().summary, "Nenhuma entrega registrada em fevereiro de 2027. O app começou a registrar as entregas em 2 de março de 2027.");
  });

  await test("as semanas vão de segunda a domingo, e semana com pouca entrega não ganha barra", () => {
    const m = month({ since: "2027-02-03" }); plain(m, 5, 2, 30, 20, "2027-02-03"); m.go("a", "2027-02-09", [{ h: "19:00", road: 20 }], 30); m.add("2027-02-09", "20:00");
    const r = m.report({ now: Date.parse("2027-02-16T10:00:00-03:00") });
    assert.deepEqual(r.pace.weeks.map(w => [w.label, w.pace && [w.pace.wait_min, w.pace.road_min], w.covered]),
      [["3 a 7", [30, 20], "10 de 10 com motoboy"], ["8 a 14", null, "1 de 2 com motoboy"], ["dia 15", null, "0 pedidos"]]);
    assert.equal(r.title, "Fevereiro de 2027, até segunda, dia 15");
    assert.equal(r.pace.covered, "11 de 12 com motoboy");
  });

  await test("pedido próprio sem motoboy: conta só depois do primeiro registro, sem os cancelados, e diz o que não sabe", () => {
    const m = month({ since: "2027-02-05" });
    m.add("2027-02-02", "19:00"); m.add("2027-02-05", "19:00"); m.add("2027-02-05", "20:00"); m.add("2027-02-06", "20:00", true); m.go("a", "2027-02-06", [{ h: "19:00", road: 20 }], 30);
    const loose = m.report().loose;
    assert.equal(loose.title, "2 de 3 pedidos próprios ficaram sem motoboy registrado");
    assert.deepEqual([loose.mark, loose.days], ["attention", [{ day: "2027-02-05", label: "05/02", count: 2 }]]);
    assert.match(loose.note!, /o sistema não sabe qual\. Conta desde 05\/02, o primeiro dia com viagem registrada\.$/);
    const blind = m.report({ orders: new Map([["2027-02-06", { available: false, unreadable: 0, orders: [] }]]) }).loose;
    assert.deepEqual([blind.title, blind.mark], ["Não consegui ler os pedidos do sistema deste mês.", "unknown"]);
    const full = month(); full.go("a", "2027-02-06", [{ h: "19:00", road: 20 }], 30);
    assert.deepEqual([full.report().loose.title, full.report().loose.mark], ["Todo pedido próprio tem motoboy registrado", "done"]);
  });

  await test("acha o dia da semana e a hora em que mais demora, quando isso se repete", () => {
    const m = month(); plain(m, 28, 2);
    for (const day of ["2027-02-05", "2027-02-12", "2027-02-19"]) for (const h of ["20:05", "20:20", "20:40"]) m.go("b", day, [{ h, road: 20 }], 58);
    const first = m.report().findings[0]!;
    assert.equal(first.title, "Sexta das 20h às 21h é quando mais demora para sair");
    assert.equal(first.detail, "9 pedidos esperaram 58 min; no resto do mês, 30 min.");
  });
  await test("um dia ruim sozinho é um dia, não um padrão", () => {
    const m = month(); plain(m, 28, 2);
    // Todos na mesma hora, que não tem mais nenhum pedido no mês: ainda assim é um dia, não um horário.
    for (const h of ["23:05", "23:10", "23:20", "23:30", "23:40", "23:50"]) m.go("b", "2027-02-16", [{ h, road: 20 }], 60);
    const first = m.report().findings[0]!;
    assert.deepEqual([first.title, first.day], ["Terça, dia 16, foi o mais apertado", "2027-02-16"]);
    assert.match(first.detail, /^8 pedidos esperaram .* para sair; nos outros dias, 30 min\.$/);
  });
  await test("mês sem padrão não ganha culpado", () => {
    const m = month(); plain(m, 28, 6);
    const r = m.report();
    assert.deepEqual([r.findings, r.calm], [[], "Nada destoou: nenhum dia, horário ou motivo pesou mais que os outros."]);
    const little = month(); plain(little, 6, 2);
    assert.equal(little.report().calm, "Ainda são poucas entregas para apontar o que pesou.");
  });

  await test("separa o pedido que esperou o motoboy voltar, com a hora em que isso mais acontece", () => {
    const m = month(); plain(m, 12, 2);
    // Alex sai às 19h para uma entrega longa; o pedido das 19h10 só sai quando ele volta.
    for (let d = 1; d <= 7; d++) { const day = `2027-02-${String(d + 12)}`; m.go("a", day, [{ h: "18:30", road: 40 }], 30); m.go("a", day, [{ h: "19:10", road: 20 }], 48); }
    const f = m.report().findings.find(x => /motoboy voltar/.test(x.title))!;
    assert.equal(f.title, "7 pedidos esperaram o motoboy voltar");
    assert.match(f.detail, /^Quem levou ainda estava em outra viagem\. 48 min até sair; os outros 31 pedidos, 30 min\.$/);
    assert.equal(f.act, "7 dos 7 abriram entre 19h e 20h: se for reforçar um horário, comece por esse.");
    // Espalhado pelo dia, não há horário para reforçar.
    const spread = month(); plain(spread, 12, 2);
    for (let d = 1; d <= 7; d++) { const day = `2027-02-${String(d + 12)}`; spread.go("a", day, [{ h: `${11 + d}:30`, road: 40 }], 30); spread.go("a", day, [{ h: `${12 + d}:10`, road: 20 }], 48); }
    const even = spread.report().findings.find(x => /motoboy voltar/.test(x.title))!;
    assert.deepEqual([even.title, even.act], ["7 pedidos esperaram o motoboy voltar", undefined]);
    // A viagem de outro motoboy, ou a que ninguém fechou direito, não explica a espera.
    const other = month(); plain(other, 12, 2);
    for (let d = 1; d <= 7; d++) { const day = `2027-02-${String(d + 12)}`; other.go("b", day, [{ h: "18:30", road: 40 }], 30); other.go("a", day, [{ h: "19:10", road: 20 }], 48); }
    assert.ok(!other.report().findings.some(x => /motoboy voltar/.test(x.title)));
    const open = month(); plain(open, 12, 2);
    for (let d = 1; d <= 7; d++) { const day = `2027-02-${String(d + 12)}`; open.go("a", day, [{ h: "18:30", road: 40 }], 30, { manual_close_actor: "gerente" }); open.go("a", day, [{ h: "19:10", road: 20 }], 48); }
    assert.ok(!open.report().findings.some(x => /motoboy voltar/.test(x.title)));
  });

  await test("o previsto contra o real vira proposta, e quem aprova é gente", () => {
    const m = month(); for (let d = 1; d <= 12; d++) m.go("a", `2027-02-${String(d).padStart(2, "0")}`, [{ h: "19:00", road: 26, expected: 20 }], 30);
    const r = m.report(), f = r.findings.find(x => /previsto/.test(x.title))!;
    assert.deepEqual([f.title, f.detail, f.act], ["As entregas levaram 6 min a mais que o previsto", "26 min por parada contra 20 min previstos, em 12 entregas com rota calculada.",
      "Proposta: somar 6 min a cada parada no cálculo. Só muda com a sua aprovação."]);
    assert.equal(r.pace.month!.expected, "previsto 20 min por parada; levou 26 min");
    assert.ok(!/previsto/.test(r.unknown ?? ""));
    const close = month(); for (let d = 1; d <= 12; d++) close.go("a", `2027-02-${String(d).padStart(2, "0")}`, [{ h: "19:00", road: 21, expected: 20 }], 30);
    assert.ok(!close.report().findings.some(x => /previsto/.test(x.title)));
    const few = month(); plain(few, 6, 2); for (let d = 1; d <= 9; d++) few.go("a", `2027-02-${String(d + 9)}`, [{ h: "19:00", road: 26, expected: 20 }], 30);
    assert.ok(!few.report().findings.some(x => /previsto/.test(x.title)));
    assert.match(few.report().unknown!, /se o previsto acerta \(9 entregas com rota calculada\)/);
  });

  await test("compara com o mês anterior quando ele tem medida; sem ele, com o começo do próprio mês", () => {
    const jan = month(); plain(jan, 12, 2, 22, 20, "2027-01-05");
    const past = jan.trips.map(t => ({ ...t, deliveries: t.deliveries.map(d => ({ ...d, order_ref: "J" + d.order_ref })) }));
    const now = month({ past, pastKnown: new Map([...jan.known].map(([k, v]) => ["J" + k, v])) }); plain(now, 12, 2, 30, 20);
    const f = now.report().findings.find(x => /^Sair ficou/.test(x.title))!;
    assert.equal(f.title, "Sair ficou 8 min mais demorado que em janeiro");
    assert.equal(f.detail, "30 min para sair em 24 pedidos; em janeiro, 22 min em 24.");
    assert.ok(!/desde janeiro/.test(now.report().unknown ?? ""));
    const alone = month(); plain(alone, 14, 2, 40, 20);
    for (let d = 22; d <= 28; d++) for (const h of ["13:00", "20:00"]) alone.go("a", `2027-02-${d}`, [{ h, road: 20 }], 28);
    assert.equal(alone.report().findings.find(x => /^Sair ficou/.test(x.title))!.title, "Sair ficou 12 min mais rápido na última semana do mês");
    assert.equal(alone.report({ now: Date.parse("2027-02-28T23:00:00-03:00") }).findings.find(x => /^Sair ficou/.test(x.title))!.title, "Sair ficou 12 min mais rápido nos últimos 7 dias");
  });

  await test("diz o que custa ao cliente ir na segunda parada, e em quantas entregas ninguém atendeu", () => {
    const m = month(); for (let d = 1; d <= 9; d++) m.go("a", `2027-02-0${d}`, [{ h: "19:00", road: 18 }, { h: "19:00", road: 33 }], 30);
    const f = m.report().findings.find(x => /segunda parada/.test(x.title))!;
    assert.deepEqual([f.title, f.detail], ["Ir na segunda parada custa 15 min ao cliente", "33 min da saída à porta em 9 entregas; quem foi na primeira, 18 min."]);
    const none = { state: "cliente_nao_encontrado", confirmed_at: undefined } as never as Partial<Delivery>;
    for (const day of ["2027-02-11", "2027-02-14"]) m.go("b", day, [{ h: "19:00", road: 20, over: none }], 30);
    assert.deepEqual(m.report().findings.find(x => /atendeu/.test(x.title)), { title: "Em 2 entregas ninguém atendeu", detail: "Dias 11 e 14." });
  });

  await test("por motoboy: o que fez, em ordem alfabética, sem tempo típico nem comparação", () => {
    const m = month(); m.go("b", "2027-02-02", [{ h: "19:00", road: 20 }, { h: "19:00", road: 30 }], 30); m.go("b", "2027-02-02", [{ h: "21:00", road: 20 }], 30, { closed_at: iso(at("2027-02-03", "13:00")) });
    m.go("a", "2027-02-03", [{ h: "19:00", road: 20, expected: 20 }, { h: "19:00", road: 25, ref: SERVICE(1) }], 30); m.go("b", "2027-02-04", [{ h: "19:00", road: 40 }], 30);
    const r = m.report({ measured: new Map([["T0", { meters: 12_400, partial: false }]]), roads: new Map([["T2", { meters: 9_100, unplaced: 1 }]]) });
    assert.deepEqual(r.riders, [
      { label: "Alex", total: { text: "1 pedido e 1 serviço avulso em 1 viagem", note: "em 1 dia" }, road: { text: "30 min na rua", note: "" }, distance: { text: "≈ 9,1 km", note: "calculados pelas ruas, fora 1 parada sem endereço" } },
      { label: "Bruno", total: { text: "4 pedidos em 3 viagens", note: "em 2 dias" }, road: { text: "1h20 na rua", note: "fora 1 viagem sem hora certa de volta" }, distance: { text: "12,4 km", note: "medidos pelo GPS, fora 2 viagens sem medida" } },
    ]);
    assert.ok(r.notes.some(n => /^Km com ≈ é o caminho pelas ruas/.test(n)));
    assert.ok(!/Alex|Bruno/.test(JSON.stringify([r.summary, r.findings, r.slowest, r.pace, r.loose, r.unknown])), "nome só no bloco de cada um");
  });

  await test("mês que passou do prazo do termo: os números ficam, os nomes não", () => {
    const m = month(); plain(m, 10, 2); const named = m.report({ roads: new Map([["T0", { meters: 5_000, unplaced: 0 }]]) }), r = m.report({ riders: new Map() });
    assert.deepEqual([r.summary, r.pace, r.riders], [named.summary, named.pace, []]);
    assert.ok(r.notes.some(n => /^Sem o nome de quem levou/.test(n)) && !named.notes.some(n => /^Sem o nome/.test(n)));
  });

  await test("os que mais demoraram levam ao dia, sem o nome de quem levou", () => {
    const m = month(); plain(m, 10, 2); m.go("a", "2027-02-20", [{ h: "20:00", road: 40 }], 62); m.go("b", "2027-02-21", [{ h: "20:00", road: 25 }], 61); m.go("b", "2027-02-22", [{ h: "20:00", road: 20 }], 39);
    assert.deepEqual(m.report().slowest.map(x => [x.day, x.when, x.total, x.detail]), [["2027-02-20", "20/02", "1h42", "1h02 na loja e 40 min na rua"], ["2027-02-21", "21/02", "1h26", "1h01 na loja e 25 min na rua"]]);
  });

  await test("entrega marcada só na volta, ou junto com outra, não entra no tempo de rua nem na conta do previsto", () => {
    const m = month(); plain(m, 10, 2);
    // Oito viagens de 45 min em que ele só marcou ao chegar na loja, e oito com as duas entregas marcadas no mesmo minuto.
    for (let i = 0; i < 8; i++) m.go("a", shiftDay("2027-02-11", i), [{ h: "19:00", road: 45, expected: 20 }], 30, {}, 0.1);
    m.go("a", "2027-02-20", [{ h: "13:00", road: 400 }], 30, {}, 0.1); // Esquecida aberta: já é dita à parte, não conta duas vezes.
    const before = m.report();
    assert.deepEqual([before.pace.month!.road_min, before.pace.month!.expected], [20, null], "45 min é a viagem, não a rua");
    assert.ok(before.notes.includes("8 entregas marcadas de uma vez, só na volta ou junto com outra, ficaram fora do tempo de rua: a hora certa não é conhecida."), before.notes.join(" "));
    for (let i = 0; i < 12; i++) m.go("b", shiftDay("2027-02-11", i), [{ h: "13:00", road: 40, expected: 10 }, { h: "13:01", road: 40.5, expected: 10 }], 30);
    const r = m.report();
    assert.ok(r.notes.some(n => /^20 entregas marcadas de uma vez/.test(n)), "da dupla, só a segunda tem hora");
    assert.ok(!r.findings.some(f => /que o previsto/.test(f.title)), "o tempo do lote não vira tempo por parada");
    assert.deepEqual([r.pace.month!.expected, r.slowest], [null, []]);
    assert.ok(!month().report().notes.some(n => /de uma vez/.test(n)));
  });

  await test("viagem de teste, viagem que não saiu e serviço avulso não entram nos tempos", () => {
    const m = month(); plain(m, 10, 2); const before = m.report();
    m.go("a", "2027-02-15", [{ h: "19:00", road: 170 }], 200, { manual_close_reason: "TESTE do gerente" }); m.go("a", "2027-02-15", [{ h: "19:00", road: 170 }], 200, { started_at: undefined });
    for (let i = 0; i < 40; i++) m.go("a", "2027-02-15", [{ h: "19:00", road: 170, ref: SERVICE(i) }], 200);
    const after = m.report();
    assert.deepEqual([after.summary, after.slowest], [before.summary, before.slowest]);
  });

  await test("a régua do acaso: grupos iguais dão zero, separados dão muito, e a ordem dos grupos dá o sinal", () => {
    assert.deepEqual([median([3, 1, 2]), median([4, 1, 2, 3])], [2, 2.5]);
    assert.deepEqual(gap([5, 5, 5], [5, 5, 5]), { by: 0, sure: 0 });
    const high = gap([10, 11, 12, 13, 14], [1, 2, 3, 4, 5, 6]), low = gap([1, 2, 3, 4, 5, 6], [10, 11, 12, 13, 14]);
    assert.ok(Math.abs(high.sure - 2.739) < 0.001 && Math.abs(high.sure + low.sure) < 1e-9, String(high.sure));
    // Com empates, conta feita à mão: postos 1 + 3,5 + 3,5 + 7 = 15, U = 5 contra 10 esperado, desvio 3,837.
    assert.ok(Math.abs(gap([1, 2, 2, 3], [2, 2, 3, 3, 4]).sure + 1.3031) < 0.0001, String(gap([1, 2, 2, 3], [2, 2, 3, 3, 4]).sure));
  });

  await test("dia fechado é lido uma vez, e pedido que muda depois volta a ser lido", async () => {
    const root = join(temp, "leitor"), dir = join(root, "state", "reader-events-v1"); mkdirSync(dir, { recursive: true });
    const put = (n: number, opened: string, state = "3", seen = opened) => { const cmd = String(n).padStart(10, "0"), key = `0001|01|9${cmd.slice(3)}|${cmd}`;
      writeFileSync(join(dir, `${cmd}_${createHash("sha256").update(key + state).digest("hex")}.json`), JSON.stringify({ schema: "deliveryos.tata-reader-stable-order-event.v1", order_key: key, observed_at: seen + "-03:00",
        order: { NRCOMANDAEXT: String(n), IDORGCMDVENDA: "DLV_NMO", DTHRABERMESA: opened, IDSTCOMANDA: state } })); };
    for (let d = 1; d <= 5; d++) for (let i = 0; i < 3; i++) put(d * 100 + i, `2027-02-0${d}T19:0${i}:00`);
    let now = Date.parse("2027-02-06T10:00:00-03:00"); const all = new DayOrders(root, () => now), shape = (x: Map<string, OwnOrdersRead>) => [...x].map(([d, r]) => [d.slice(8), r.orders.length, r.orders.filter(o => o.dropped).length]);
    assert.deepEqual(shape(await all.ofDays("2027-02-02", "2027-02-04")), [["02", 3, 0], ["03", 3, 0], ["04", 3, 0]]);
    put(302, "2027-02-03T19:02:00", "X", "2027-02-04T09:00:00"); now += 16_000;
    assert.deepEqual(shape(await all.ofDays("2027-02-01", "2027-02-04")), [["01", 3, 0], ["02", 3, 0], ["03", 3, 1], ["04", 3, 0]]);
    for (const f of readdirSync(dir)) unlinkSync(join(dir, f));
    assert.deepEqual(shape(await all.ofDays("2027-02-01", "2027-02-04")), [["01", 3, 0], ["02", 3, 0], ["03", 3, 1], ["04", 3, 0]], "sem os arquivos, a memória responde");
    assert.deepEqual([...await all.ofDays("2027-01-01", "2027-01-02")], []);
  });

  rmSync(temp, { recursive: true, force: true });
  for (const f of failures) console.log(f);
  console.log(failures.length ? `MES_RED ${passed}/${passed + failures.length}` : `MES_GREEN ${passed}/${passed}`);
  process.exitCode = failures.length ? 1 : 0;
}
void main();
