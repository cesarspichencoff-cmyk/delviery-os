/* A mesma pergunta em outro período: fila grande anda junto com preparo longo?
   uso: node tools/termometro-pausa/nove_meses.js
   Lê os agregados por dia que já estão no Git, na branch research/proposta-b-claude (precisa dela baixada). Só agregado: serve para conferir a relação, não para treinar. */
const { execFileSync } = require("child_process"), BLOB = "6ce8e5f9208c29629b6ab5e9466041f230fafcb8";
let j; try { j = JSON.parse(execFileSync("git", ["cat-file", "blob", BLOB], { cwd: __dirname, maxBuffer: 1 << 28 })); } catch (e) { console.error("Falta a branch: git fetch origin research/proposta-b-claude"); process.exit(1); }
const V = j.dias.slice().sort((a, b) => a.data < b.data ? -1 : 1), media = v => v.reduce((s, x) => s + x, 0) / v.length, ruim = r => /problematico/.test(r.classe);
const x = V.map(r => r.pico_ativos), y = V.map(r => r.ready_medio_min), mx = media(x), my = media(y);
const corr = x.reduce((s, a, i) => s + (a - mx) * (y[i] - my), 0) / Math.sqrt(x.reduce((s, a) => s + (a - mx) ** 2, 0) * y.reduce((s, b) => s + (b - my) ** 2, 0));
console.log(`${V.length} dias, ${V[0].data} a ${V[V.length - 1].data}, ${V.reduce((s, r) => s + r.pedidos, 0)} pedidos | pico da fila × preparo médio do dia: correlação ${corr.toFixed(2)}`);
console.log("dias problemáticos (definição do estudo original) por pico da fila:"); for (const [a, b] of [[0, 35], [35, 40], [40, 45], [45, 50], [50, 60], [60, 999]]) { const v = V.filter(r => r.pico_ativos >= a && r.pico_ativos < b); console.log(`  ${b > 900 ? a + "+" : a + "–" + (b - 1)}: ${v.filter(ruim).length} de ${v.length} (${Math.round(100 * v.filter(ruim).length / v.length)}%) | preparo médio ${media(v.map(r => r.ready_medio_min)).toFixed(1)} min`); }
console.log("por dia da semana:"); for (let k = 0; k < 7; k++) { const v = V.filter(r => new Date(r.data + "T12:00:00Z").getUTCDay() === k); console.log(`  ${["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][k]}: ${Math.round(100 * v.filter(ruim).length / v.length)}% de ${v.length} | preparo médio ${media(v.map(r => r.ready_medio_min)).toFixed(1)} min`); }
