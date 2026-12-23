/* Backtest do Termômetro de Pausa. Cada noite é prevista só com as noites ANTERIORES (mínimo 7), pelo motor de verdade.
   uso: node tools/termometro-pausa/backtest.js
   Lê o lote fora do Git e grava data/generated/termometro-pausa/resultado.json (também fora do Git). */
const fs = require("fs"), path = require("path");
const T = require("../../src/termometro-pausa/motor.js");
const { lerLote, valido, mediana, hhmm, diaSemana, cortes } = require("./pedidos.js");
const { passar, resposta, coletar, treinar } = require("./treino.js");
const pct = (a, b) => b ? Math.round(100 * a / b) + "%" : "—";

const D = lerLote(), dias = Object.keys(D), C = coletar(D, "jantar");
const N = [];                                   // noites testadas
for (let i = 7; i < dias.length; i++) {
  const dia = dias[i]; if (!C[dia]) continue;
  const p = treinar(C, dias.slice(0, i)), L = [], r = passar(dia, D, "jantar", p, (t, x) => { if (x.minutos != null) L.push({ t, x }); });
  const m = new Map(L.map(l => [l.t, l.x])), ok = r.X.filter(valido);
  N.push({ dia, p, L, m, X: r.X, ok, ruim: ok.filter(q => q.T > 45).length / ok.length });
}
const naProva = l => l.t >= 1095 && l.t < 1365;

/* janelas ligadas por uma regra qualquer, com a mesma confirmação de 3 leituras do termômetro */
function janelas(n, liga, desliga) {
  const W = []; let a = null, c = 0, v = 0, ult = null;
  for (const l of n.L) {
    if (!naProva(l)) continue;
    if (ult !== null && l.t - ult > 5) c = v = 0; ult = l.t;
    if (a === null) { c = liga(l.x) ? c + 1 : 0; if (c >= 3) { a = l.t; v = 0; } }
    else { v = desliga(l.x) ? v + 1 : 0; if (v >= 3) { W.push([a, l.t]); a = null; c = 0; } }
  }
  if (a !== null) W.push([a, ult]); return W;
}
function placar(W) {                           // W: Map noite → janelas
  const z = [], dentro = []; let av = 0, noites = 0, min = 0;
  for (const [n, J] of W) { if (J.length) noites++; for (const [a, b] of J) { av++; min += b - a; const r = resposta(n.X, a); if (r.n >= 3) z.push(r.med); }
    for (const p of n.ok) if (J.some(([a, b]) => p.ini > a && p.ini <= b)) dentro.push(p.T); }
  const ruins = N.flatMap(n => n.ok).filter(p => p.T > 45).length, g = (v, c) => v.filter(x => x > c).length;
  return { avisos: av, noites, com_resposta: z.length, acerto35: g(z, 35), acerto45: g(z, 45), pedidos: dentro.length, p35: g(dentro, 35), p45: g(dentro, 45), cobre: g(dentro, 45), ruins, min: min / N.length };
}
const L0 = T.PARAMETROS.limites;
const doMotor = () => new Map(N.map(n => { const W = []; let a = null; for (const l of n.L) { const on = ["pausar", "segurar", "acima"].includes(l.x.estado); if (on && a === null) a = l.t; if (!on && a !== null) { W.push([a, l.t]); a = null; } } if (a !== null) W.push([a, n.L[n.L.length - 1].t]); return [n, W]; }));
const regra = (on, off) => new Map(N.map(n => [n, janelas(n, on, off)]));

/* E se a loja tivesse pausado? ESTIMATIVA: tira quem entraria na pausa; quem vem depois acha fila menor e sai `s` min antes por pedido a menos. */
function simular(n, limite, voltar, s) {
  const fimR = p => p.fim !== null ? p.fim : p.canc !== null ? p.canc : p.ini + 30, act = [], cw = n.p.leitura, out = { barrados: 0, barrados45: 0, pausas: 0, min: 0, d45: 0, d60: 0 };
  const F = (V, t) => V.filter(([a, b]) => a <= t && b > t && t - a < 150).length, E = (V, t) => V.filter(([a]) => a > t - 15 && a <= t).length, real = n.X.map(p => [p.ini, fimR(p)]);
  let pausa = null, c = 0, j = 0; const ticks = n.L.filter(naProva);
  const chega = p => {
    if (pausa !== null) { out.barrados++; if (valido(p) && p.T > 45) out.barrados45++; return; }
    if (!valido(p)) { act.push([p.ini, fimR(p)]); return; }
    const t = p.ini - 1e-6, T1 = Math.max(8, p.T - s * (F(real, t) - F(act, t))); act.push([p.ini, p.ini + T1]); if (T1 > 45) out.d45++; if (T1 > 60) out.d60++;
  };
  for (const { t, x } of ticks) {
    while (j < n.X.length && n.X[j].ini < t) chega(n.X[j++]);
    const y = x.minutos - cw.fila * (F(real, t) - F(act, t)) - cw.entrada15 * (E(real, t) - E(act, t));
    if (pausa === null) { c = y >= limite ? c + 1 : 0; if (c >= 3) { pausa = t; c = 0; out.pausas++; } }
    else if (t - pausa >= 10 && y <= voltar || t - pausa >= 30) { out.min += t - pausa; pausa = null; }
  }
  while (j < n.X.length) { pausa = null; chega(n.X[j++]); }
  return out;
}
const soma = V => V.reduce((s, r) => { for (const k in r) s[k] = (s[k] || 0) + r[k]; return s; }, {});

// ---------- saída ----------
const R = { gerado_por: "tools/termometro-pausa/backtest.js", noites: N.length };
const todos = N.flatMap(n => n.ok);
console.log(`Noites testadas: ${N.length} (${N[0].dia} a ${N[N.length - 1].dia}) · pedidos ${todos.length} · >35 min ${pct(todos.filter(p => p.T > 35).length, todos.length)} · >45 min ${pct(todos.filter(p => p.T > 45).length, todos.length)}`);
const pares = N.flatMap(n => n.L.filter(naProva).map(l => ({ x: l.x.minutos, ...resposta(n.X, l.t) })).filter(r => r.n >= 3));
R.erro_medio = pares.reduce((s, r) => s + Math.abs(r.x - r.med), 0) / pares.length;
console.log(`Erro médio da leitura: ${R.erro_medio.toFixed(1)} min em ${pares.length} minutos`);

console.log("\nLEITURA no minuto em que o pedido entrou → o que aconteceu com ele");
R.faixas = [[0, 25], [25, 30], [30, 35], [35, 40], [40, 45], [45, 99]].map(([a, b]) => { const v = N.flatMap(n => n.ok.filter(p => { const x = n.m.get(Math.floor(p.ini)); return x && x.minutos >= a && x.minutos < b && p.ini >= 1095 && p.ini < 1365; }).map(p => p.T)); return { de: a, ate: b, n: v.length, mediana: mediana(v), ate45: v.filter(x => x <= 45).length / v.length, acima35: v.filter(x => x > 35).length / v.length, acima45: v.filter(x => x > 45).length / v.length }; });
for (const f of R.faixas) console.log(`  ${String(f.de).padStart(2)}–${f.ate}: ${String(f.n).padStart(4)} pedidos | mediana ${Math.round(f.mediana)} min | >35 ${Math.round(100 * f.acima35)}% | >45 ${Math.round(100 * f.acima45)}%`);

console.log("\nREGRA                               avisos noites | acerto do aviso (>35)  (>45) | pedidos com sinal ligado >35  >45 | cobre dos >45 | min/noite");
const linhas = [["TERMÔMETRO (motor, limite 40)", doMotor()],
  ...[38, 42, 45].map(k => [`termômetro com limite ${k}`, regra(x => x.minutos >= k, x => x.minutos <= L0.voltar && x.fila <= L0.fila_voltar)]),
  ["fila fixa ≥ 40 (volta ≤ 30)", regra(x => x.fila >= 40, x => x.fila <= 30)],
  ["fila fixa ≥ 45 (volta ≤ 30)", regra(x => x.fila >= 45, x => x.fila <= 30)],
  ["atraso na tela: 3+ acima de 45", regra(x => x.estourados >= 3, x => x.estourados === 0)],
  ["só volume: 20+ em 15 min", regra(x => x.entrada15 >= 20, x => x.entrada15 <= 12)]];
R.regras = linhas.map(([nome, W]) => { const p = placar(W); console.log(`${nome.padEnd(34)} ${String(p.avisos).padStart(4)} ${String(p.noites).padStart(6)}  | ${p.acerto35}/${p.com_resposta} (${pct(p.acerto35, p.com_resposta)})  ${pct(p.acerto45, p.com_resposta).padStart(5)} | ${String(p.pedidos).padStart(5)}  ${pct(p.p35, p.pedidos)}  ${pct(p.p45, p.pedidos)} | ${pct(p.cobre, p.ruins)} | ${Math.round(p.min)}`); return { nome, ...p }; });

console.log("\nCADA AVISO (motor, limite 40)");
R.avisos = [];
for (const [n, W] of doMotor()) for (const [a, b] of W) { const r = resposta(n.X, a), x = n.m.get(a), vis = n.L.find(l => l.t >= a - 60 && l.x.estourados >= 3); R.avisos.push({ dia: n.dia, a, b, leitura: x.minutos, fila: x.fila, n: r.n, med: r.med, motivo: x.motivo, atraso_visivel: vis ? vis.t : null }); console.log(`  ${n.dia.slice(5)} ${diaSemana(n.dia)} ${hhmm(a)}→${hhmm(b)} | leitura ${Math.round(x.minutos)} fila ${x.fila} | próximos ${r.n}: mediana ${r.med === null ? "—" : Math.round(r.med)} min | ${x.motivo} | atraso na tela ${vis ? hhmm(vis.t) + ` (${vis.t - a >= 0 ? "+" : ""}${vis.t - a})` : "—"} | noite: ${pct(n.ok.filter(p => p.T > 45).length, n.ok.length)} acima de 45`); }
const ruins = N.filter(n => n.ruim >= .2), avis = new Set(R.avisos.map(a => a.dia));
console.log(`  noites ruins (20%+ acima de 45): ${ruins.length}, avisadas ${ruins.filter(n => avis.has(n.dia)).length}; sem aviso: ${ruins.filter(n => !avis.has(n.dia)).map(n => n.dia.slice(5)).join(" ") || "nenhuma"} | noites tranquilas (<10%): ${N.filter(n => n.ruim < .1).length}, com aviso ${N.filter(n => n.ruim < .1 && avis.has(n.dia)).length}`);
{ const v = R.avisos.filter(a => a.atraso_visivel !== null).map(a => a.atraso_visivel - a.a); R.antes_da_tela = { n: v.length, mediana: mediana(v) }; console.log(`  o aviso sai ${R.antes_da_tela.mediana} min antes de três pedidos passarem de 45 min na tela (mediana de ${v.length} avisos)`); }
R.noites_det = N.map(n => ({ dia: n.dia, pedidos: n.ok.length, ruim: n.ruim, avisada: avis.has(n.dia) }));

console.log("\nCADA ESTADO: quanto dura e o que aconteceu com quem entrou nos 15 min seguintes");
R.estados = {}; for (const e of ["calmo", "enchendo", "pausar", "acima", "segurar", "voltar"]) { const l = N.flatMap(n => n.L.filter(l => naProva(l) && l.x.estado === e).map(l => resposta(n.X, l.t))), v = l.filter(r => r.n >= 3), s = { min: l.length / N.length, com_resposta: v.length, p35: v.filter(r => r.med > 35).length / v.length, p45: v.filter(r => r.med > 45).length / v.length }; R.estados[e] = s; console.log(`  ${e.padEnd(9)} ${s.min.toFixed(0).padStart(4)} min/noite | seguintes acima de 35: ${Math.round(100 * s.p35)}% | acima de 45: ${Math.round(100 * s.p45)}% dos minutos`); }
R.reabrir = []; for (const n of N) { let a = null; for (const l of n.L) { if (l.x.estado === "voltar" && a !== "voltar") { const r = resposta(n.X, l.t); if (r.n >= 3) R.reabrir.push({ dia: n.dia, t: l.t, fila: l.x.fila, med: r.med }); } a = l.x.estado; } }
console.log(`  "pode reabrir": ${R.reabrir.filter(r => r.med <= 35).length} de ${R.reabrir.length} certos (seguintes até 35 min), mediana ${Math.round(mediana(R.reabrir.map(r => r.med)))} min | erro: ${R.reabrir.filter(r => r.med > 35).map(r => `${r.dia.slice(5)} ${hhmm(r.t)} (${Math.round(r.med)} min)`).join(", ") || "nenhum"}`);

console.log("\nO AVISO CHEGOU ANTES DO CORTE DA EQUIPE? (o corte é inferência: parece pausa)");
{ const K = cortes(D), V = []; for (const a of R.avisos) { const n = N.find(n => n.dia === a.dia), c = K.find(c => c.d === a.dia && c.a >= a.a - 3 && c.a <= a.a + 75); if (!c) continue; const e = n.ok.filter(p => p.ini > a.a && p.ini <= c.a); V.push({ dia: a.dia, aviso: a.a, corte: c.a, antes: Math.floor(c.a) - a.a, entraram: e.length, p35: e.filter(p => p.T > 35).length, p45: e.filter(p => p.T > 45).length }); }
  const s = k => V.reduce((x, v) => x + v[k], 0); R.antecedencia = { avisos: R.avisos.length, com_corte: V.length, mediana: mediana(V.map(v => v.antes)), entraram: s("entraram"), p35: s("p35"), p45: s("p45"), lista: V };
  for (const v of V) console.log(`  ${v.dia.slice(5)} aviso ${hhmm(v.aviso)}, corte ${hhmm(v.corte)} (${v.antes >= 0 ? "+" : ""}${v.antes} min) | entraram no meio ${v.entraram}, ${v.p45} acima de 45`);
  console.log(`  ${V.length} de ${R.avisos.length} avisos têm corte em até 75 min: mediana ${R.antecedencia.mediana} min depois do aviso | no meio entraram ${s("entraram")} pedidos: ${s("p35")} acima de 35, ${s("p45")} acima de 45`); }

// incerteza: sorteia noites inteiras (pedidos da mesma noite não são independentes)
{ let sem = 7; const rnd = () => (sem = (sem * 16807) % 2147483647) / 2147483647, W = [...doMotor()], q = [];
  for (let k = 0; k < 2000; k++) { let h = 0, c = 0; for (let i = 0; i < W.length; i++) { const [n, J] = W[Math.floor(rnd() * W.length)]; for (const [a] of J) { const r = resposta(n.X, a); if (r.n >= 3) { c++; if (r.med > 35) h++; } } } if (c) q.push(h / c); }
  q.sort((a, b) => a - b); R.ic90 = [q[Math.floor(q.length * .05)], q[Math.floor(q.length * .95)]]; console.log(`  acerto do aviso, faixa provável (90%, sorteando noites): ${Math.round(100 * R.ic90[0])}% a ${Math.round(100 * R.ic90[1])}%`); }

console.log("\nE SE TIVESSE PAUSADO NO AVISO? (estimativa, 21 noites somadas)");
const b45 = todos.filter(p => p.T > 45).length, b60 = todos.filter(p => p.T > 60).length; let ant = null; R.simulacao = { base45: b45, base60: b60, linhas: [] };
for (const [L, V] of [[48, 37], [45, 35], [42, 33], [40, 33], [38, 32], [35, 30], [32, 28]]) { const s = soma(N.map(n => simular(n, L, V, .66))), marg = ant ? (ant.d45 - s.d45) / (s.barrados - ant.barrados) : null; R.simulacao.linhas.push({ limite: L, ...s, marginal: marg }); console.log(`  limite ${L}: ${s.pausas} pausas, ${(s.min / N.length).toFixed(0)} min/noite | barrados ${s.barrados} (${(s.barrados / N.length).toFixed(1)}/noite) | acima de 45: ${b45} → ${s.d45} | acima de 60: ${b60} → ${s.d60} | atrasos evitados por pedido barrado ${((b45 - s.d45) / s.barrados).toFixed(2)}${marg !== null ? ` | no degrau: ${marg.toFixed(2)}` : ""}`); ant = s; }
R.simulacao.sensibilidade = [.4, .66, .8].map(k => { const s = soma(N.map(n => simular(n, 40, 33, k))); return { efeito: k, d45: s.d45, barrados: s.barrados }; });
console.log("  se cada pedido a menos na fila valer 0,4 / 0,66 / 0,8 min: " + R.simulacao.sensibilidade.map(s => `${b45} → ${s.d45}`).join(" · "));

R.pesos_finais = treinar(C, dias); console.log("\nPESOS PARA PRODUÇÃO (" + dias.filter(d => C[d]).length + " jantares):", JSON.stringify({ curva: R.pesos_finais.curva, leitura: R.pesos_finais.leitura }));
const saida = path.join(__dirname, "../../data/generated/termometro-pausa"); fs.mkdirSync(saida, { recursive: true }); fs.writeFileSync(path.join(saida, "resultado.json"), JSON.stringify(R, null, 1));
module.exports = { N, R };
