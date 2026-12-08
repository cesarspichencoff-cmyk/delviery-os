// Teste da central (D120): node <tsc> ... --outDir <tmp> ../central-mapa.ts dispatch-local-roads.ts teste-central.ts; node <tmp>/teste/teste-central.js
// dispatch-local-roads.ts é cópia fiel do arquivo do candidato no caixa (paridade de custo).
// Teste da central com rede sintética (sem dado real, sem caixa). Rodar: compilar com tsc e executar o .js.
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalRoadNetwork } from "./dispatch-local-roads";
import { createCentralMapa, legMatrix, readTrail, references, streetLayer, STORE, meters, type GpsPt, type Indicator } from "../central-mapa";

let ok = 0, falhas = 0;
const prova = (nome: string, cond: boolean, extra?: unknown) => { if (cond) ok++; else { falhas++; console.log("FALHA", nome, extra ?? ""); } };

// Grade 7x7 com passo ~180 m centrada na casa. Linha 3 é avenida (primary), coluna 5 é mão única para o norte.
const dLat = 180 / 111_000, dLon = 180 / (111_000 * Math.cos(STORE[0] * Math.PI / 180));
const nodes: Record<string, [number, number, boolean]> = {};
const id = (r: number, c: number) => `n${r}_${c}`;
for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) nodes[id(r, c)] = [STORE[0] + (r - 3) * dLat, STORE[1] + (c - 3) * dLon, r === 3 && c === 3];
const ways: [string, string[], Record<string, string>][] = [];
for (let r = 0; r < 7; r++) ways.push([`h${r}`, [0, 1, 2, 3, 4, 5, 6].map(c => id(r, c)), { highway: r === 3 ? "primary" : "residential", name: `Rua H${r}` }]);
for (let c = 0; c < 7; c++) ways.push([`v${c}`, [0, 1, 2, 3, 4, 5, 6].map(r => id(r, c)), { highway: "residential", ...(c === 5 ? { oneway: "yes" } : {}), name: `Rua V${c}` }]);
const pt = (r: number, c: number): [number, number] => [nodes[id(r, c)][0], nodes[id(r, c)][1]];
const data = {
  map_date: "2026-12-01", bounds: [[STORE[0] - 0.02, STORE[1] - 0.02, STORE[0] + 0.02, STORE[1] + 0.02]] as [number, number, number, number][],
  nodes, ways,
  addresses: [["Rua Teste", "10", ...pt(0, 0)], ["Rua Teste", "20", ...pt(6, 6)], ["Rua Teste", "30", ...pt(0, 6)], ["Rua Teste", "40", ...pt(6, 0)]] as [string, string, number, number][],
  restrictions: [] as never[],
};
const net = new LocalRoadNetwork(data as never);

// 1. Paridade de custo com o motor instalado
for (const set of [[STORE, pt(0, 0)], [STORE, pt(6, 6), pt(0, 6)], [pt(1, 2), pt(5, 5), STORE, pt(6, 0)]] as [number, number][][]) {
  const a = net.matrix(set)!, b = legMatrix(net, set)!;
  const same = a.every((row, i) => row.every((x, j) => x && b[i][j] && Math.abs(x.seconds - b[i][j]!.seconds) < 1e-6 && Math.abs(x.meters - b[i][j]!.meters) < 1e-6));
  prova("paridade de custo com LocalRoadNetwork.matrix " + set.length, same);
}
// 2. Geometria: começa na origem, termina no destino, segue arestas reais
{
  const m = legMatrix(net, [STORE, pt(0, 6)])!, path = m[0][1]!.path;
  prova("geometria começa na origem", meters(path[0], STORE) < 2);
  prova("geometria termina no destino", meters(path[path.length - 1], pt(0, 6)) < 2);
  const inner = path.slice(1, -1);
  const known = new Set(Object.values(nodes).map(n => n[0].toFixed(5) + "," + n[1].toFixed(5)));
  prova("geometria só passa por nós do mapa", inner.every(p => known.has(p[0].toFixed(5) + "," + p[1].toFixed(5))), inner);
  // mão única: de (0,5) a (6,5) pela coluna 5 é proibido (sentido r crescente é 'forward' = id(0)->id(6)); ida ao contrário tem que desviar
  const up = legMatrix(net, [pt(6, 5), pt(0, 5)])![0][1]!, down = legMatrix(net, [pt(0, 5), pt(6, 5)])![0][1]!;
  prova("mão única respeitada (desvio no sentido proibido)", up.meters > down.meters + 100, { up: up.meters, down: down.meters });
}
// 3. Trilha: lacuna não é parada; parada contínua; perto da entrega; offline
const t0 = Date.parse("2026-12-07T22:00:00Z");
const gp = (s: number, p: [number, number], extra: Partial<GpsPt> = {}): GpsPt => ({ point_id: "p" + s + p.join(), latitude: p[0], longitude: p[1], accuracy_m: 12,
  occurred_at: new Date(t0 + s * 1000).toISOString(), recorded_at: new Date(t0 + s * 1000).toISOString(), captured_offline: false, ...extra });
{
  const pts: GpsPt[] = [gp(0, pt(3, 3)), gp(20, pt(3, 2)), gp(40, pt(3, 1)),
    // lacuna de 10 min, mesmo lugar: NÃO é parada
    gp(640, pt(3, 1)), gp(660, pt(2, 1)),
    // parada contínua de 3 min em (0,0) = destino
    ...[0, 20, 40, 60, 80, 100, 120, 140, 160, 180].map(s => gp(700 + s, [pt(0, 0)[0] + 0.00001 * (s % 3), pt(0, 0)[1]])),
    // trecho gravado sem internet
    gp(900, pt(1, 0), { captured_offline: true }), gp(920, pt(2, 0), { captured_offline: true }),
    // ponto impreciso: ignorado
    gp(930, pt(6, 6), { accuracy_m: 500 })];
  const tr = readTrail(pts, [{ order_ref: "P1", point: pt(0, 0) }]);
  prova("lacuna registrada como lacuna", tr.gaps.length === 1 && tr.gaps[0].seconds === 600, tr.gaps);
  prova("lacuna não vira parada", !tr.stops.some(s => Date.parse(s.start) <= t0 + 40_000 && Date.parse(s.end) >= t0 + 640_000));
  prova("parada contínua na entrega", tr.stops.length === 1 && tr.stops[0].near === "entrega" && tr.stops[0].order_ref === "P1" && tr.stops[0].seconds === 180, tr.stops);
  prova("trecho sem internet marcado", tr.segments.some(s => s.offline));
  prova("ponto impreciso fora da trilha", tr.pts.length === pts.length - 1);
}
// 4–7. A central inteira, com dependências falsas
const dir = mkdtempSync(join(tmpdir(), "central-"));
let clock = new Date(t0 + 120_000);
let gps: GpsPt[] = [];
let gpsOk = true;
const audits: string[] = [];
const trips: any[] = [{ trip_id: "TR-1", state: "em_rota", courier_actor_id: "rid-1", deliveries: [
  { delivery_id: "d1", order_ref: "P1", planned_stop_order: 1, state: "em_rota", active: true },
  { delivery_id: "d2", order_ref: "P2", planned_stop_order: 2, state: "em_rota", active: true }] }];
const plan = { source: "osm_local", total_seconds: 1500, total_meters: 4000, return_seconds: 300, handling_seconds: 180,
  stops: [{ order_ref: "P1", arrival_seconds: 300, travel_seconds: 300, travel_meters: 1000 }, { order_ref: "P2", arrival_seconds: 900, travel_seconds: 400, travel_meters: 1500 }] };
const events: Record<string, any[]> = { "TR-1": [
  { event_type: "trip_created", occurred_at: new Date(t0).toISOString(), payload: { route_plan: plan } },
  { event_type: "trip_started", occurred_at: new Date(t0 + 60_000).toISOString(), payload: {} }] };
const dests: Record<string, any[]> = { "TR-1": [{ order_ref: "P1", destination: "Rua Teste 10" }, { order_ref: "P2", destination: "Rua Teste 20" }] };
const central = createCentralMapa({
  dataDir: dir, gpsActive: true, now: () => clock,
  snapshot: async () => ({ trips, internal_riders: [{ rider_id: "rid-1", label: "Filho" }] }),
  listTripEvents: async id => events[id] ?? [],
  routeSummary: (ev: any[], cur: string[]) => { const c = ev.find(e => e.event_type === "trip_created"); if (!c?.payload.route_plan) return null;
    const st = ev.find(e => e.event_type === "trip_started")?.occurred_at ?? null, cl = ev.find(e => e.event_type.startsWith("trip_closed"))?.occurred_at ?? null;
    return { plan: c.payload.route_plan, started_at: st, closed_at: cl, route_changed: false, elapsed_seconds: st && cl ? (Date.parse(cl) - Date.parse(st)) / 1000 : null }; },
  destinationsFor: id => dests[id] ?? [],
  openMap: () => net,
  canSeeRoute: r => ["gerente", "lider_delivery", "operador_expedicao"].includes(r ?? ""),
  freshnessOf: (last, n) => ({ freshness: last ? "current" : "unknown", label: "", point_count: n, usable: !!last }),
  readGps: async () => (gpsOk ? { ok: true as const, points: gps } : { ok: false as const, status: 503 }),
  audit: (a, t) => audits.push(a.actor_id + ":" + t),
});
const U = (p: string) => new URL("http://x" + p);
const op = { actor_id: "op", role: "operador_expedicao" };
(async () => {
  prova("sem sessão → 401", (await central.handle(U("/api/central/mapa"), null)).status === 401);
  prova("motoboy → 403", (await central.handle(U("/api/central/mapa"), { actor_id: "rid-1", role: "motoboy_interno" })).status === 403);
  // sem nenhum ponto: previsão só pelo plano, dita como plano; nenhum trajeto pelo GPS
  let r: any = (await central.handle(U("/api/central/mapa"), op)).body;
  let v = r.trips[0];
  prova("sem GPS: estado sem_posicao", v.signal.estado === "sem_posicao", v.signal);
  prova("sem GPS: sem posição inventada", v.position === null && v.predicted_path === null && v.trail.length === 0);
  prova("sem GPS: previsão pelo plano e rotulada", v.next[0].basis === "plano" && v.return_basis === "plano" && v.next[0].predicted_at === new Date(t0 + 60_000 + 300_000).toISOString(), v.next[0]);
  prova("rota planejada pelas ruas", Array.isArray(v.planned_path) && v.planned_path.length > 4);
  prova("rótulo do motoboy", v.rider.label === "Filho");
  // ponto ao vivo
  gps = [gp(1700, pt(3, 2)), gp(1780, pt(2, 2)), gp(1795, pt(2, 1))];
  clock = new Date(t0 + 1800_000);
  r = (await central.handle(U("/api/central/mapa"), op)).body; v = r.trips[0];
  prova("ao vivo", v.signal.estado === "ao_vivo", v.signal);
  prova("previsão pelo GPS", v.next.every((n: any) => n.basis === "gps") && v.return_basis === "gps" && v.remaining_m > 0 && v.predicted_path.length > 2);
  prova("previsão começa na posição real", meters(v.predicted_path[0], pt(2, 1)) < 2);
  prova("previsão termina na casa", meters(v.predicted_path[v.predicted_path.length - 1], STORE) < 2);
  prova("ETA em ordem", Date.parse(v.next[0].predicted_at) < Date.parse(v.next[1].predicted_at) && Date.parse(v.next[1].predicted_at) < Date.parse(v.return_at));
  prova("atraso apontado contra o plano", v.next[0].delay_s !== null && v.next[0].delay_s > 300, v.next[0]);
  prova("tempo em trânsito", v.in_transit_s === 1740);
  prova("auditoria de leitura, no máximo 1 por 10 min", audits.length === 2, audits);
  // sem atualização 3 min: atrasado, não parado; posição continua a última conhecida
  clock = new Date(t0 + 1795_000 + 180_000);
  r = (await central.handle(U("/api/central/mapa"), op)).body; v = r.trips[0];
  prova("3 min sem ponto → atrasado (não parada)", v.signal.estado === "atrasado" && v.stops_observed.length === 0, v.signal);
  // 8 min: perdido; previsão volta ao plano (sem posição útil)
  clock = new Date(t0 + 1795_000 + 480_000);
  r = (await central.handle(U("/api/central/mapa"), op)).body; v = r.trips[0];
  prova("8 min → sinal perdido, dito como não-parada", v.signal.estado === "perdido" && /Não é parada/.test(v.signal.frase), v.signal);
  prova("sinal perdido: posição marcada não utilizável", v.position && v.position.usable === false);
  prova("sinal perdido: sem caminho previsto pelo GPS", v.predicted_path === null && v.next[0].basis === "plano_vencido" && v.next[0].predicted_at === null && v.next[0].delay_s > 300, v.next[0]);
  prova("volta pelo plano vencido não inventa hora", v.return_at === null && v.return_basis === "plano_vencido", [v.return_at, v.return_basis]);
  // destino sem endereço no mapa: nada inventado
  dests["TR-1"] = [{ order_ref: "P1", destination: "Rua Inexistente 999" }, { order_ref: "P2", destination: "Rua Teste 20" }];
  gps = [...gps, gp(2300, pt(2, 1))]; clock = new Date(t0 + 2310_000);
  r = (await central.handle(U("/api/central/mapa"), op)).body; v = r.trips[0];
  prova("destino não localizado: sem ponto e sem caminho", v.next[0].point === null && v.predicted_path === null && v.planned_path === null);
  dests["TR-1"] = [{ order_ref: "P1", destination: "Rua Teste 40" }, { order_ref: "P2", destination: "Rua Teste 30" }];
  // ordem ruim do plano: P1 em (6,0) e P2 em (0,6) a partir de perto de (0,6) → sugere inverter
  gps = [...gps, gp(2330, pt(0, 5))]; clock = new Date(t0 + 2335_000);
  r = (await central.handle(U("/api/central/mapa"), op)).body; v = r.trips[0];
  prova("sequência inteligente sugerida quando economiza", v.suggestion && v.suggestion.order[0] === "P2" && v.suggestion.saves_s >= 120, v.suggestion);
  // ruas
  const ruas: any = (await central.handle(U("/api/central/ruas"), op)).body;
  prova("camada de ruas local", ruas.ok && ruas.lines.length === 14 && ruas.lines.some((l: any) => l[0] === 1));
  // encerramento: indicadores sem coordenada, endereço, cliente ou motoboy
  events["TR-1"].push({ event_type: "trip_closed_manual", occurred_at: new Date(t0 + 2400_000).toISOString(), payload: {} });
  trips[0].state = "encerrada";
  r = (await central.handle(U("/api/central/mapa"), op)).body;
  const f = join(dir, "central-indicadores.jsonl");
  const linhas = existsSync(f) ? readFileSync(f, "utf8").trim().split("\n") : [];
  const row = linhas.length ? JSON.parse(linhas[0]) : {};
  prova("indicador gravado no encerramento", linhas.length === 1 && row.measured_s === 2340 && row.planned_s === 1500 && row.stops === 2, row);
  prova("indicador sem coordenada/endereço/cliente/motoboy", !/latitude|longitude|-23\.|-46\.|Rua|Filho|rid-1|address/.test(linhas[0] ?? ""), linhas[0]);
  prova("região guardada só como anel e octante", typeof row.ring === "string" && typeof row.octant === "string", row);
  prova("viagem encerrada some da central", r.trips.length === 0);
  // relê não duplica
  await central.handle(U("/api/central/mapa"), op);
  prova("indicador não duplica", readFileSync(f, "utf8").trim().split("\n").length === 1);
  // referências: n < 5 sem número; n ≥ 5 com fator
  prova("referência não inventada com n=1", r.references.geral.ratio === null && r.references.por.horario[0].median_s === null && r.references.por.horario[0].n === 1, r.references);
  // D122: encerramento administrativo de TESTE (motivo começa com "TESTE") não vira indicador; o controle com motivo comum vira.
  const enc = (id: string, reason: string) => { trips.push({ trip_id: id, state: "encerrada", courier_actor_id: "rid-1", deliveries: [{ delivery_id: id + "d", order_ref: id + "P", planned_stop_order: 1, state: "em_rota", active: true }] });
    events[id] = [{ event_type: "trip_started", occurred_at: new Date(t0).toISOString(), payload: {} }, { event_type: "trip_closed_manual", occurred_at: new Date(t0 + 600_000).toISOString(), payload: { reason, close_mode: "manual" } }]; };
  enc("TR-T", "TESTE do César em 04/12, sem entrega real"); await central.handle(U("/api/central/mapa"), op);
  prova("viagem de TESTE encerrada não vira indicador", readFileSync(f, "utf8").trim().split("\n").length === 1);
  enc("TR-C", "cliente ausente, voltou com o pedido"); await central.handle(U("/api/central/mapa"), op);
  const ult = readFileSync(f, "utf8").trim().split("\n");
  prova("controle: encerramento manual comum vira indicador", ult.length === 2 && JSON.parse(ult[1]).trip_id === "TR-C");
  trips.splice(1); delete events["TR-T"]; delete events["TR-C"];
  const fake = (i: number): Indicator => ({ v: 1, trip_id: "T" + i, started_at: "", closed_at: "", hour_band: "noite", day_kind: "dia útil", stops: 2, ring: "1–2 km", octant: "N",
    planned_s: 1000, planned_m: 3000, measured_s: 1200 + i * 10, measured_m: 3100, gps_points: 50 });
  const ref5 = references([0, 1, 2, 3, 4].map(fake));
  prova("referência com n=5", ref5.geral.ratio === 1.22 && ref5.por.regiao[0].median_s === 1220, ref5.geral);
  const ref4 = references([0, 1, 2, 3].map(fake));
  prova("n=4 continua sem número", ref4.geral.ratio === null && ref4.por.regiao[0].ratio === null);
  // leitura do GPS falha: não derruba a central e diz o motivo
  trips[0].state = "em_rota"; events["TR-1"].pop(); gpsOk = false;
  r = (await central.handle(U("/api/central/mapa"), op)).body; v = r.trips[0];
  prova("GPS indisponível declarado", v.signal.estado === "sem_posicao" && /indisponível/.test(v.signal.frase), v.signal);
  rmSync(dir, { recursive: true, force: true });
  console.log(`${ok}/${ok + falhas}`);
  process.exitCode = falhas ? 1 : 0;
})();
