/* Treino do Termômetro de Pausa. Só aritmética simples: uma reta robusta e uma regressão com encolhimento.
   Modelos maiores (árvores, 30+ variáveis) foram testados e acertaram MENOS em noites novas. */
const T = require("../../src/termometro-pausa/motor.js");
const { valido, mediana } = require("./pedidos.js");
const NEUTRO = { versao: "neutro", curva: { base: 0, fila: 0 }, leitura: { base: 0, fila: 0, entrada15: 0, noite: 0 }, limites: Object.assign({}, T.PARAMETROS.limites, { pausar: 1e9 }) };

/* Passa um turno inteiro pelo MESMO motor que roda ao vivo: a cada minuto, a lista "em preparo" com minutos inteiros. */
function passar(dia, D, turno, parametros, aoLer, perdeu) {
  const { pedidos, leituras } = D[dia], X = pedidos.filter(p => p.turno === turno); if (X.length < 20) return null;
  const s = T.novaSessao(parametros), lidos = new Set(leituras.map(Math.floor));
  const [a, b] = turno === "jantar" ? [1080, 1400] : [660, T.fimDeSemana(dia) ? 990 : 900];
  for (let t = a; t < b; t++) {
    let fonte = null; for (let k = 0; k <= 3; k++) if (lidos.has(t - k)) { fonte = t - k; break; }
    if (fonte === null || perdeu && perdeu()) continue;                   // sem leitura: o motor não é chamado, como ao vivo
    const em_preparo = []; X.forEach((p, i) => { if (p.ini <= t && (p.fim === null || p.fim > t) && (p.canc === null || p.canc > t)) em_preparo.push({ id: i, min: Math.floor(t - p.ini) }); });
    aoLer(t, T.observar(s, { dia, t, fonte_t: fonte, em_preparo }), s);
  }
  return { s, X };
}
/* Resposta certa de cada minuto: mediana do preparo de quem entrou nos 15 min seguintes (mínimo 3 pedidos). */
function resposta(X, t) { const v = X.filter(p => valido(p) && p.ini > t && p.ini <= t + 15).map(p => p.T); return { n: v.length, med: v.length ? mediana(v) : null }; }

function retaRobusta(pts) {
  let a = 0, b = 0;
  for (let k = 0; k < 16; k++) {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [x, y] of pts) { const w = k ? 1 / Math.max(3, Math.abs(y - a - b * x)) : 1; sw += w; sx += w * x; sy += w * y; sxx += w * x * x; sxy += w * x * y; }
    b = (sw * sxy - sx * sy) / (sw * sxx - sx * sx); a = (sy - b * sx) / sw;
  }
  return { base: a, fila: b };
}
function regressao(A, y, lam) {
  const n = A.length, k = A[0].length, mu = [], sd = [];
  for (let j = 0; j < k; j++) { mu[j] = A.reduce((s, r) => s + r[j], 0) / n; sd[j] = Math.sqrt(A.reduce((s, r) => s + (r[j] - mu[j]) ** 2, 0) / n) + 1e-9; }
  const M = Array.from({ length: k + 1 }, () => Array(k + 2).fill(0));
  for (let i = 0; i < n; i++) { const z = A[i].map((v, j) => (v - mu[j]) / sd[j]).concat(1); for (let u = 0; u <= k; u++) { for (let v = 0; v <= k; v++) M[u][v] += z[u] * z[v]; M[u][k + 1] += z[u] * y[i]; } }
  for (let j = 0; j < k; j++) M[j][j] += lam;
  for (let i = 0; i <= k; i++) { let p = i; for (let r = i + 1; r <= k; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;[M[i], M[p]] = [M[p], M[i]]; for (let r = 0; r <= k; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= k + 1; c++) M[r][c] -= f * M[i][c]; } }
  const w = M.map((r, i) => r[k + 1] / r[i]), c = w.slice(0, k).map((v, j) => v / sd[j]);
  return { c, base: w[k] - c.reduce((s, v, j) => s + v * mu[j], 0) };
}
/* Guarda, por turno, o que o motor viu: não depende dos pesos, então serve para todas as rodadas de treino. */
function coletar(D, turno) {
  const out = {};
  for (const dia of Object.keys(D)) {
    const L = [], r = passar(dia, D, turno, NEUTRO, (t, x) => { if (x.fila != null) L.push({ t, fila: x.fila, entrada15: x.entrada15 }); });
    if (!r) continue;
    const saidos = [...r.s.pedidos.values()].filter(o => o.fim !== null && o.medido).map(o => ({ fim: o.fim, T: o.fim - o.ini, fila: o.fila }));
    for (const l of L) Object.assign(l, resposta(r.X, l.t));
    out[dia] = { L, saidos, primeiro: r.X[0].ini };
  }
  return out;
}
function treinar(C, dias) {
  const curva = retaRobusta(dias.flatMap(d => C[d] ? C[d].saidos.map(o => [o.fila, o.T]) : []));
  const A = [], y = [];
  for (const d of dias) if (C[d]) for (const l of C[d].L) {
    if (l.n < 3 || l.t < C[d].primeiro + 15 || l.t < 1095 && l.t > 1000 || l.t >= 1365) continue;
    let s = 0, w = 8; for (const o of C[d].saidos) if (o.fim <= l.t) { const k = Math.exp(-(l.t - o.fim) / 60); s += k * Math.max(-20, Math.min(25, o.T - curva.base - curva.fila * o.fila)); w += k; }
    A.push([l.fila, l.entrada15, s / w]); y.push(l.med);
  }
  const r = regressao(A, y, 30), q = v => Math.round(v * 1000) / 1000;
  return { versao: "treino", curva: { base: q(curva.base), fila: q(curva.fila) }, leitura: { base: q(r.base), fila: q(r.c[0]), entrada15: q(r.c[1]), noite: q(r.c[2]) }, limites: T.PARAMETROS.limites };
}
module.exports = { passar, resposta, coletar, treinar, retaRobusta, regressao };
