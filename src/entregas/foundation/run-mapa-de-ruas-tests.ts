/**
 * Mapa de ruas: o cálculo de rota contra uma conta independente, o formato da cidade e a busca de endereço.
 * Ruas e números inventados; nenhum pedido ou endereço de cliente.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { LocalRoadNetwork, streetName, type Point } from "./dispatch-local-roads";

let passed = 0, failed = 0;
const test = (name: string, run: () => void) => {
  try { run(); passed++; console.log("  ok   " + name); } catch (e) { failed++; console.log("  XX   " + name + "\n" + (e as Error).stack); }
};
type Data = ConstructorParameters<typeof LocalRoadNetwork>[0];
type City = Extract<Data, { format: 2 }>;
const random = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const deltas = (values: number[]) => values.map((v, i) => v - (i ? values[i - 1] : 0));

const R = Math.PI / 180;
const meters = (a: Point, b: Point) => Math.hypot((b[0] - a[0]) * R, (b[1] - a[1]) * R * Math.cos((a[0] + b[0]) * R / 2)) * 6_371_000;

type Way = { nodes: number[]; oneWay: boolean; name: number; kmh: number };
type Town = { nodes: Point[]; lights: Set<number>; ways: Way[]; turns: [number, number, number][] };

/** Bairro sorteado: grade torta, mãos únicas, semáforos, ruas partidas em várias vias e conversões proibidas. */
function town(seed: number): Town {
  const r = random(seed), side = 4, nodes: Point[] = [], ways: Way[] = [], turns: [number, number, number][] = [];
  for (let i = 0; i < side * side; i++) nodes.push([-23.58 + Math.floor(i / side) * 0.001 + r() * 0.0003, -46.68 + (i % side) * 0.001 + r() * 0.0003]);
  for (let line = 0; line < side; line++) for (const across of [true, false]) {
    const path = Array.from({ length: side }, (_, i) => (across ? line * side + i : i * side + line)), oneWay = r() < 0.3, cut = 1 + Math.floor(r() * (side - 1));
    if (r() < 0.5) path.reverse();
    for (const nodes of [path.slice(0, cut + 1), path.slice(cut)]) if (nodes.length > 1) ways.push({ nodes, oneWay, name: line * 2 + Number(across), kmh: [31, 24, 19][Math.floor(r() * 3)] });
  }
  for (let i = 0; i < 6; i++) {
    const w = Math.floor(r() * ways.length), node = ways[w].nodes[ways[w].nodes.length - 1];
    const others = ways.map((_, k) => k).filter(k => ways[k].nodes[0] === node || ways[k].nodes[ways[k].nodes.length - 1] === node);
    turns.push([node, w, others[Math.floor(r() * others.length)]]);
  }
  return { nodes, lights: new Set(nodes.map((_, i) => i).filter(() => r() < 0.3)), ways, turns };
}
const kinds: Record<number, string> = { 31: "primary", 24: "tertiary", 19: "residential" };
const city = (t: Town, streets: City["streets"] = []): City => ({
  format: 2, map_date: "2026-12-05", credit: "Ruas de teste", bounds: [[-23.7, -46.8, -23.5, -46.6]], roads: Object.values(kinds),
  nodes: deltas(t.nodes.map(n => Math.round(n[0] * 1e6))).flatMap((v, i) => [v, deltas(t.nodes.map(n => Math.round(n[1] * 1e6)))[i]]),
  signals: deltas([...t.lights]), names: t.ways.map((_, i) => "Rua " + i),
  ways: t.ways.map(w => [Object.values(kinds).indexOf(kinds[w.kmh]), 0, Number(w.oneWay), 0, w.name, ...deltas(w.nodes)]),
  turns: t.turns.flat(), streets,
});

/** A mesma regra escrita de outro jeito: percorre todos os trechos até nada mais melhorar, sem fila nem atalho. */
function slow(t: Town, a: { way: number; piece: number; along: number }, b: { way: number; piece: number; along: number }): number {
  const nodes = t.nodes.map((n): Point => [Math.round(n[0] * 1e6) / 1e6, Math.round(n[1] * 1e6) / 1e6]);
  const pieces = t.ways.flatMap((w, way) => w.nodes.slice(1).flatMap((n, i) => {
    const seconds = meters(nodes[w.nodes[i]], nodes[n]) * 3.6 / w.kmh;
    const go = { way, piece: i, from: w.nodes[i], to: n, seconds, forward: true };
    return w.oneWay ? [go] : [go, { ...go, from: n, to: w.nodes[i], forward: false }];
  }));
  const on = (p: typeof a) => pieces.flatMap((x, i) => (x.way === p.way && x.piece === p.piece ? [[i, x.forward ? p.along : 1 - p.along]] : []));
  const light = (i: number) => (t.lights.has(pieces[i].to) ? 9 : 0);
  const cost = pieces.map(() => Infinity);
  let answer = Infinity;
  for (const [i, along] of on(a)) {
    cost[i] = (1 - along) * pieces[i].seconds + light(i);
    for (const [j, end] of on(b)) if (i === j && end >= along) answer = Math.min(answer, (end - along) * pieces[i].seconds);
  }
  for (let changed = true; changed;) {
    changed = false;
    pieces.forEach((x, i) => pieces.forEach((y, j) => {
      if (x.to !== y.from || !Number.isFinite(cost[i])) return;
      const back = y.to === x.from;
      if (t.turns.some(([n, from, to]) => n === x.to && from === x.way && to === y.way && (from !== to || back))) return;
      const entered = cost[i] + (back ? 12 : t.ways[x.way].name !== t.ways[y.way].name ? 2 : 0);
      for (const [k, end] of on(b)) if (k === j) answer = Math.min(answer, entered + end * y.seconds);
      if (entered + y.seconds + light(j) < cost[j] - 1e-9) { cost[j] = entered + y.seconds + light(j); changed = true; }
    }));
  }
  return answer;
}

test("o tempo de cada trajeto bate com a conta independente em 60 bairros sorteados", () => {
  let compared = 0, impossible = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const t = town(seed * 7919), net = new LocalRoadNetwork(city(t)), r = random(seed * 104729);
    const spots = Array.from({ length: 5 }, () => {
      const way = Math.floor(r() * t.ways.length), piece = Math.floor(r() * (t.ways[way].nodes.length - 1)), along = 0.1 + r() * 0.8;
      const [a, b] = [t.nodes[t.ways[way].nodes[piece]], t.nodes[t.ways[way].nodes[piece + 1]]];
      return { way, piece, along, point: [a[0] + (b[0] - a[0]) * along, a[1] + (b[1] - a[1]) * along] as Point };
    });
    const legs = net.legs(spots.map(s => s.point))!;
    spots.forEach((a, i) => spots.forEach((b, j) => {
      if (i === j) return;
      const expected = slow(t, a, b), leg = legs[i][j];
      if (!Number.isFinite(expected)) { impossible++; assert.equal(leg, null, `bairro ${seed}, ${i}→${j}: não existe caminho`); return; }
      compared++;
      assert.ok(leg && Math.abs(leg.seconds - expected) < 0.35, `bairro ${seed}, ${i}→${j}: ${leg?.seconds} contra ${expected}`);
      const drawn = leg!.path.slice(1).reduce((sum, p, k) => sum + meters(leg!.path[k], p), 0);
      assert.ok(Math.abs(drawn - leg!.meters) < 0.5, `bairro ${seed}, ${i}→${j}: desenho ${drawn} m, distância ${leg!.meters} m`);
    }));
  }
  assert.ok(compared > 1000 && impossible > 0, `${compared} comparados, ${impossible} sem caminho`);
});

const straight: Town = { nodes: [[-23.58, -46.68], [-23.58, -46.678], [-23.58, -46.676], [-23.578, -46.678]], lights: new Set(), turns: [],
  ways: [{ nodes: [0, 1], oneWay: false, name: 0, kmh: 19 }, { nodes: [1, 2], oneWay: false, name: 0, kmh: 19 }, { nodes: [1, 3], oneWay: true, name: 1, kmh: 19 }] };
test("mapa do bairro e mapa da cidade dão o mesmo trajeto", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const t = town(seed * 31337), a = new LocalRoadNetwork(city(t));
    const b = new LocalRoadNetwork({ map_date: "2026-12-05", bounds: city(t).bounds, addresses: [], nodes: Object.fromEntries(t.nodes.map((n, i) => ["n" + i, [Math.round(n[0] * 1e6) / 1e6, Math.round(n[1] * 1e6) / 1e6, t.lights.has(i)]])),
      ways: t.ways.map((w, i) => ["w" + i, w.nodes.map(n => "n" + n), { highway: kinds[w.kmh], name: "Rua " + w.name, ...(w.oneWay ? { oneway: "yes" } : {}) }]),
      restrictions: t.turns.map(([node, from, to]) => [[["way", "w" + from, "from"], ["node", "n" + node, "via"], ["way", "w" + to, "to"]], { restriction: from === to ? "no_u_turn" : "no_left_turn" }]) });
    const points = [t.nodes[0], t.nodes[5], t.nodes[10], t.nodes[15]], round = (m: ReturnType<LocalRoadNetwork["matrix"]>) => m!.map(row => row.map(l => l && [l.seconds.toFixed(3), l.meters.toFixed(3)]));
    assert.deepEqual(round(a.matrix(points)), round(b.matrix(points)));
    assert.equal(b.credit, "Ruas © OpenStreetMap (ODbL)");
  }
});
test("só um sentido, retorno proibido e conversão obrigatória mudam o caminho", () => {
  const at = (extra: Partial<Town>) => new LocalRoadNetwork(city({ ...straight, ...extra })), west: Point = [-23.58, -46.679], east: Point = [-23.58, -46.677], north: Point = [-23.579, -46.678];
  assert.equal(at({}).legs([north, west])![0][1], null, "não volta pela contramão");
  assert.ok(at({}).legs([west, north])![0][1]);
  const detour = at({ turns: [[1, 0, 2]] }).legs([west, north])![0][1]!, direct = at({}).legs([west, north])![0][1]!;
  assert.ok(detour.meters > direct.meters + 300, `proibido virar: vai até a ponta e volta (${detour.meters} m contra ${direct.meters} m)`);
  assert.equal(at({ turns: [[1, 0, 2], [2, 1, 1]] }).legs([west, north])![0][1], null, "sem virar e sem retornar, não há caminho");
});
test("a volta ao primeiro ponto só é calculada quando pedida, e longe da rua não há trajeto", () => {
  const net = new LocalRoadNetwork(city(straight)), a: Point = [-23.58, -46.679], b: Point = [-23.58, -46.677];
  assert.deepEqual([net.legs([a, b], false)![1][0], !!net.legs([a, b], false)![0][1], !!net.legs([a, b])![1][0]], [null, true, true]);
  assert.deepEqual([[-23.583, -46.677], [-23.58152, -46.677]].map(p => net.legs([a, p as [number, number]])), [null, null], "333 m e 169 m da rua");
  assert.equal(net.matrix([a, [-23.8, -46.677]]), null);
  const away = net.legs([a, [-23.5809, -46.677]])![0][1]!, near = net.legs([a, b])![0][1]!;
  assert.ok(Math.abs(away.meters - near.meters - 100) < 1 && Math.abs(away.seconds - near.seconds - 100 / 2.3) < 1, "até a porta, a pé");
});

const run = (...points: [number, number, number][]) => [0, 1, 2].map(k => deltas(points.map(p => (k ? Math.round(p[k] * 1e6) : p[k])))).reduce<number[]>((flat, column, k) => { column.forEach((v, i) => { flat[i * 3 + k] = v; }); return flat; }, []);
const addressed = new LocalRoadNetwork(city(straight, [
  ["rua doutor inventado", [run([100, -23.58, -46.68], [200, -23.58, -46.679]), run([101, -23.5802, -46.68], [201, -23.5802, -46.679])]],
  ["rua repetida", [run([10, -23.58, -46.68], [90, -23.58, -46.679]), run([50, -23.55, -46.65], [150, -23.55, -46.649])]],
  ["rua fora do alcance", [run([10, -23.2, -46.68])]],
]));
test("número entre dois conhecidos fica no meio, do lado certo da rua; muito além da ponta, não se inventa", () => {
  const at = (text: string) => addressed.resolve(text)?.point.map(v => Number(v.toFixed(5))) ?? null;
  assert.deepEqual(at("R. Dr. Inventado, 150"), [-23.58, -46.6795]);
  assert.deepEqual(at("Rua Doutor Inventado, 151"), [-23.5802, -46.6795]);
  assert.deepEqual(at("rua dr inventado 200b"), [-23.58, -46.679]);
  assert.deepEqual([at("Rua Dr. Inventado, 216"), at("Rua Dr. Inventado, 90")], [[-23.58, -46.679], [-23.58, -46.68]]);
  assert.deepEqual([at("Rua Dr. Inventado, 230"), at("Rua Dr. Inventado, 60"), at("Rua Dr. Inventado"), at("Rua Que Não Existe, 5")], [null, null, null, null]);
});
test("duas ruas com o mesmo nome: só responde se o número existe em uma delas", () => {
  assert.equal(addressed.resolve("Rua Repetida, 70"), null);
  assert.deepEqual(addressed.resolve("Rua Repetida, 20")?.point.map(v => v.toFixed(2)), ["-23.58", "-46.68"]);
  assert.deepEqual(addressed.resolve("Rua Repetida, 140")?.point.map(v => v.toFixed(2)), ["-23.55", "-46.65"]);
  assert.equal(addressed.resolve("Rua Fora do Alcance, 10"), null);
});
test("endereço do jeito que se escreve: apartamento, bairro, cidade e CEP não escondem a rua; outra cidade, sim", () => {
  const at = (text: string) => addressed.resolve(text)?.point.map(v => Number(v.toFixed(5))) ?? null, here = [-23.58, -46.6795];
  for (const tail of ["", " ap 82", ", ap 82 bl 3, Bairro Inventado", " · Ap 82", " - fundos", ", Bairro Inventado, São Paulo - SP, 04531-000", " sao paulo sp", " (portaria 2)", " casa 200"]) {
    assert.deepEqual(at("R. Dr. Inventado, 150" + tail), here, tail);
  }
  for (const other of [", Osasco", ", Centro, Guarulhos - SP", " ap 3 Santo André", " · Taboão da Serra"]) assert.equal(at("R. Dr. Inventado, 150" + other), null, other);
  assert.equal(at("Rua Repetida, 70 ap 20"), null, "a rua existe e o número é duvidoso: o do apartamento não serve no lugar");
  assert.equal(at("Rua Que Não Existe, 150 ap 20"), null);
});
test("número que faz parte do nome da rua: vale o nome mais comprido que existe, e a data escrita em algarismo", () => {
  const net = new LocalRoadNetwork(city(straight, [["travessa inventada", [run([2, -23.58, -46.68], [40, -23.58, -46.679])]], ["travessa inventada 2", [run([10, -23.57, -46.67], [20, -23.57, -46.669])]],
    ["avenida nove de julho", [run([3000, -23.56, -46.66])]], ["rua vinte e cinco de marco", [run([100, -23.55, -46.65])]], ["rua 13 de maio", [run([50, -23.54, -46.64])]], ["rua osasco", [run([10, -23.53, -46.63])]]]));
  const at = (text: string) => net.resolve(text)?.point.map(v => v.toFixed(2)) ?? null;
  assert.deepEqual([at("Travessa Inventada 2, 10"), at("Travessa Inventada, 2"), at("Travessa Inventada, 2, casa 1"), at("Travessa Inventada 2, 500")], [["-23.57", "-46.67"], ["-23.58", "-46.68"], ["-23.58", "-46.68"], null]);
  assert.deepEqual([at("Av. 9 de Julho, 3000 - ap 12"), at("Av. Nove de Julho, 3000"), at("R. 25 de Março, 100"), at("Rua 13 de Maio, 50"), at("Rua Treze de Maio, 50")],
    [["-23.56", "-46.66"], ["-23.56", "-46.66"], ["-23.55", "-46.65"], ["-23.54", "-46.64"], ["-23.54", "-46.64"]]);
  assert.deepEqual([at("Rua Osasco, 10"), at("Rua Osasco, 10, Osasco"), at("Rua 9 de Julho, 99999")], [["-23.53", "-46.63"], null, null]);
});
test("nome da rua: tipo e título por extenso, sem acento; a última palavra nunca é título", () => {
  assert.deepEqual(["R. Prof. José Inventado", "AV BRIG FARIA", "Al. dos Exemplos", "Rua do Cap", "Rua Sta. Inventada"].map(streetName),
    ["rua professor jose inventado", "avenida brigadeiro faria", "alameda dos exemplos", "rua do cap", "rua santa inventada"]);
});
test("o gerador do mapa e o sistema escrevem o nome da rua do mesmo jeito", () => {
  const file = [join(process.cwd(), "tools", "mapa_de_ruas.py")].find(existsSync), names = ["R. Prof. José Inventado", "AV BRIG FARIA", "Al. dos Exemplos", "Rua do Cap", "Pça. N. Sra. da Conceição",
    "Rua Sta. Inventada", "Travessa São João Del-Rei", "RUA D'ÁVILA", "Estr. do M'Boi", "Lgo. da Sé", "Rua 7 de Abril", "  ", "Vis. do Rio", "Rua Ver. Dep. Sen. X", "Rua Çãõéü ª º", "Trav. Dr"];
  const python = spawnSync("python3", ["-I", "-B", "-c", "import json,sys,importlib.util as u\ns=u.spec_from_file_location('m',sys.argv[1]);m=u.module_from_spec(s);s.loader.exec_module(m)\nprint(json.dumps([m.nome_da_rua(x) for x in json.loads(sys.argv[2])]))", file ?? "", JSON.stringify(names)], { encoding: "utf8" });
  if (python.error || python.status !== 0) { console.log("       PULADO: sem python3 aqui" + (python.stderr ? " · " + python.stderr.slice(-200) : "")); return; }
  assert.deepEqual(JSON.parse(python.stdout), names.map(streetName));
});
test("nome da rua no ponto: a rua mais perto com nome, até 45 m; cópia de via não aparece no desenho", () => {
  const data = city(straight);
  data.ways[2][4] = -1;
  data.ways.push([2, 0, 1, 1, 0, 0, 1]);
  const net = new LocalRoadNetwork(data);
  assert.deepEqual([net.streetAt([-23.5801, -46.679]), net.streetAt([-23.579, -46.678]), net.streetAt([-23.5806, -46.679])], ["Rua 0", null, null]);
  assert.equal(net.streetAt([-23.5797, -46.678]), "Rua 0", "em cima de via sem nome, vale a rua com nome ao lado");
  assert.equal(net.drawing().reduce((sum, line) => sum + line.path.length - 1, 0), 3, "a cópia não é desenhada");
  assert.throws(() => new LocalRoadNetwork({ ...data, format: 3 } as never), /formato_desconhecido/);
  assert.equal(net.credit, "Ruas de teste", "as telas citam a fonte que o próprio mapa diz");
});

test("o desenho junta trechos seguidos sem perder nem repetir nenhum", () => {
  const piece = (a: Point, b: Point) => [a, b].map(p => p.map(v => v.toFixed(6)).join()).sort().join(" ");
  let lines = 0, ways = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const t = town(seed * 104_729), at = (n: number): Point => [Math.round(t.nodes[n][0] * 1e6) / 1e6, Math.round(t.nodes[n][1] * 1e6) / 1e6];
    const drawn = new LocalRoadNetwork(city(t)).drawing();
    const expected = t.ways.flatMap(w => w.nodes.slice(1).map((n, i) => `${{ 31: 0, 24: 2, 19: 3 }[w.kmh]} ${piece(at(w.nodes[i]), at(n))}`)).sort();
    assert.deepEqual(drawn.flatMap(l => l.path.slice(1).map((p, i) => `${l.rank} ${piece(l.path[i], p)}`)).sort(), expected, `bairro ${seed}`);
    lines += drawn.length; ways += t.ways.length;
  }
  assert.ok(lines < ways * 0.7, `${lines} linhas para ${ways} trechos`);
});

test("chega-se pela rua do endereço, não pela que está mais perto; e nunca pelo túnel", () => {
  // Duas ruas paralelas a 22 m; o ponto fica mais perto da de trás. Embaixo dele passa um túnel.
  const data = city({ nodes: [[-23.58, -46.68], [-23.58, -46.676], [-23.5798, -46.68], [-23.5798, -46.676], [-23.57985, -46.6785], [-23.578, -46.6785]], lights: new Set(), turns: [],
    ways: [{ nodes: [0, 1], oneWay: false, name: 0, kmh: 19 }, { nodes: [2, 3], oneWay: false, name: 1, kmh: 19 }, { nodes: [0, 2], oneWay: false, name: 2, kmh: 19 }, { nodes: [4, 5], oneWay: false, name: 3, kmh: 19 }] });
  data.names = ["Rua Mello Inventado", "Rua de Trás", "Travessa", "Túnel Inventado"];
  data.ways[3][3] = 2;
  const net = new LocalRoadNetwork(data), point: Point = [-23.57985, -46.6785], from: Point = [-23.58, -46.679];
  const to = (street?: string) => net.legs([from, street ? { point, exact: true, street } : point])![0][1]!.meters;
  assert.ok(Math.abs(to("Rua Doutor Melo Inventado") - 51 - 17) < 3, `pela rua certa: ${to("Rua Doutor Melo Inventado")} m`);
  assert.ok(to("Rua de Trás") > 270 && to() > 270 && to("Rua Desconhecida") === to(), "pela de trás dá a volta");
  assert.equal(net.streetAt(point), "Rua de Trás");
  data.ways[3][3] = 0;
  assert.equal(new LocalRoadNetwork(data).streetAt(point), "Túnel Inventado");
});
test("nome escrito como se fala acha a rua; dois nomes que soam igual não se misturam", () => {
  const net = new LocalRoadNetwork(city(straight, [["avenida brigadeiro souza inventado", [run([10, -23.58, -46.68], [90, -23.58, -46.679])]],
    ["rua mello repetido", [run([10, -23.58, -46.68])]], ["rua melo repetido", [run([10, -23.57, -46.67])]], ["praca melo repetido", [run([30, -23.56, -46.66])]]]));
  const at = (text: string) => net.resolve(text)?.point.map(v => v.toFixed(2)) ?? null;
  assert.deepEqual(["Av. Sousa Inventado, 10", "Sousa Inventado 10", "Rua Souza de Inventado, 10"].map(at), Array(3).fill(["-23.58", "-46.68"]));
  assert.deepEqual([at("Rua Mello Repetido, 10"), at("Rua Melo Repetido, 10"), at("Al. Melo Repetido, 10"), at("Alameda Mello Repetido, 45")], [["-23.58", "-46.68"], ["-23.57", "-46.67"], null, ["-23.56", "-46.66"]]);
});

console.log(failed ? `MAPA_DE_RUAS_RED ${passed}/${passed + failed}` : `MAPA_DE_RUAS_GREEN ${passed}/${passed}`);
process.exitCode = failed ? 1 : 0;
