/* A história hora por hora: quando a loja começou a falhar e por quê.
   uso: node tools/termometro-pausa/historia.js      (lê o lote fora do Git; não grava nada no Git)
   "Falha" aqui = pedido com mais de 45 min em preparo. É um corte de trabalho, a confirmar com o César. */
const fs = require("fs"), path = require("path");
const { lerLote, aberto, valido, mediana, hhmm, diaSemana, cortes } = require("./pedidos.js");
const { retaRobusta } = require("./treino.js");
const pct = (a, b) => b ? Math.round(100 * a / b) + "%" : "—", D = lerLote(), dias = Object.keys(D), R = {};
const F = (X, t) => X.filter(p => aberto(p, t)).length, entre = (X, a, b) => X.filter(p => p.ini >= a && p.ini < b);
for (const d of dias) for (const p of D[d].pedidos) p.fila = D[d].pedidos.filter(o => o !== p && o.turno === p.turno && o.ini <= p.ini && (o.fim === null || o.fim > p.ini) && (o.canc === null || o.canc > p.ini) && p.ini - o.ini < 150).length;
const ok = (d, tr) => D[d].pedidos.filter(p => p.turno === tr && valido(p) && p.T <= 130);

console.log(`Período: ${dias[0]} a ${dias[dias.length - 1]} · ${dias.length} dias · ${dias.reduce((s, d) => s + D[d].pedidos.length, 0)} pedidos vistos chegando · ${dias.reduce((s, d) => s + D[d].pedidos.filter(valido).length, 0)} com preparo medido`);
console.log("\nHORA POR HORA: mediana de preparo / % acima de 45 min (pedidos)");
const G = { "seg–qui": ["seg", "ter", "qua", "qui"], sex: ["sex"], "sáb": ["sáb"], dom: ["dom"] }; R.horas = {};
for (const g in G) { const l = []; R.horas[g] = {}; for (const h of [11, 12, 13, 14, 15, 18, 19, 20, 21, 22]) { const v = dias.filter(d => G[g].includes(diaSemana(d))).flatMap(d => D[d].pedidos.filter(p => valido(p) && p.ini >= h * 60 && p.ini < h * 60 + 60).map(p => p.T)); if (v.length < 15) continue; const r = { n: v.length, med: Math.round(mediana(v)), ruim: v.filter(x => x > 45).length / v.length }; R.horas[g][h] = r; l.push(`${h}h ${r.med}/${Math.round(100 * r.ruim)}% (${r.n})`); } console.log("  " + g.padEnd(8) + l.join(" · ")); }

console.log("\nFILA QUE O PEDIDO ENCONTROU AO CHEGAR (jantar) → preparo");
R.fila = []; for (const [a, b] of [[0, 10], [10, 20], [20, 30], [30, 35], [35, 40], [40, 45], [45, 50], [50, 80]]) { const v = dias.flatMap(d => ok(d, "jantar").filter(p => p.fila >= a && p.fila < b).map(p => p.T)); const r = { de: a, ate: b, n: v.length, med: Math.round(mediana(v)), a35: v.filter(x => x > 35).length / v.length, a45: v.filter(x => x > 45).length / v.length }; R.fila.push(r); console.log(`  ${String(a).padStart(2)}–${b - 1}: ${String(r.n).padStart(4)} pedidos | mediana ${r.med} min | >35 ${Math.round(100 * r.a35)}% | >45 ${Math.round(100 * r.a45)}%`); }

const reta = {}; for (const tr of ["almoco", "jantar"]) reta[tr] = retaRobusta(dias.flatMap(d => ok(d, tr).map(p => [p.fila, p.T])));
console.log("\nDE ONDE VÊM OS PEDIDOS ACIMA DE 45 MIN");
R.origem = {}; for (const tr of ["jantar", "almoco"]) {
  const c = { fila35: 0, fila35_lenta: 0, lenta: 0, isolado: 0 }; let n = 0, tot = 0;
  for (const d of dias) { const X = ok(d, tr); tot += X.length; for (const p of X) { if (p.T <= 45) continue; n++; const v = X.filter(q => q !== p && Math.abs(q.ini - p.ini) <= 20).map(q => q.T - reta[tr].base - reta[tr].fila * q.fila), lenta = v.length >= 4 && mediana(v) >= 8; c[p.fila >= 35 ? (lenta ? "fila35_lenta" : "fila35") : lenta ? "lenta" : "isolado"]++; } }
  R.origem[tr] = { total: tot, ruins: n, ...c }; console.log(`  ${tr}: ${n} de ${tot} | entraram com 35+ na cozinha: ${c.fila35 + c.fila35_lenta} (${pct(c.fila35 + c.fila35_lenta, n)}), dos quais ${c.fila35_lenta} também com cozinha lenta | fila menor, cozinha lenta: ${c.lenta} (${pct(c.lenta, n)}) | isolados: ${c.isolado} (${pct(c.isolado, n)})`);
}

/* A praça pesa além da fila? Compara pedidos da MESMA noite, já descontada a fila que cada um encontrou. É associação, não causa. */
{ const Z = dias.flatMap(d => { const X = ok(d, "jantar").map(p => ({ p, r: p.T - reta.jantar.base - reta.jantar.fila * p.fila })); if (X.length < 40) return []; const m = X.reduce((s, x) => s + x.r, 0) / X.length; return X.map(x => ({ pr: x.p.pracas, r: x.r - m })); });
  const md = v => v.reduce((s, x) => s + x.r, 0) / v.length, NOME = { enrolados: "enrolados", combinados: "combinados", cozinha_quentes: "cozinha quente", duplas: "duplas", enrolados_quentes: "sushi quente" };
  R.pracas = Object.keys(NOME).map(k => { const a = Z.filter(z => z.pr.includes(k)), b = Z.filter(z => !z.pr.includes(k)); return { praca: k, nome: NOME[k], parte: a.length / Z.length, efeito: md(a) - md(b) }; }).sort((a, b) => b.efeito - a.efeito);
  R.por_praca_extra = [1, 2, 3, 4, 5].map(k => { const v = Z.filter(z => z.pr.length === k); return { pracas: k, n: v.length, dif: v.length ? md(v) : null }; });
  console.log("\nPRAÇA NO PEDIDO (jantar), minutos a mais que os pedidos sem ela, já descontada a fila: " + R.pracas.map(p => `${p.nome} ${p.efeito >= 0 ? "+" : ""}${p.efeito.toFixed(1)}`).join(" · "));
  console.log("  por número de praças no pedido: " + R.por_praca_extra.map(p => `${p.pracas}: ${p.dif >= 0 ? "+" : ""}${p.dif.toFixed(1)} (${p.n})`).join(" · ")); }

console.log("\nQUANDO COMEÇOU A FALHAR (metade ou mais dos pedidos que entravam nos 15 min seguintes passou de 45)");
R.blocos = []; const dif = [];
for (const d of dias) for (const [tr, u, v] of [["almoco", 660, 960], ["jantar", 1080, 1380]]) {
  const X = D[d].pedidos.filter(p => p.turno === tr); if (X.length < 30) continue; const z = [];
  for (let t = u; t < v; t += 5) { const y = entre(X, t, t + 15).filter(valido); if (y.length >= 4 && y.filter(p => p.T > 45).length / y.length >= .5) z.push(t); }
  if (!z.length) continue; const B = []; let i = z[0], ult = z[0]; for (const t of z.slice(1)) { if (t - ult > 15) { B.push([i, ult + 15]); i = t; } ult = t; } B.push([i, ult + 15]);
  for (const [a, b] of B) {
    const nas = entre(X, a, b).filter(valido), fila = F(X, a), ent = entre(X, a - 20, a).length, sai = X.filter(p => p.fim !== null && p.fim >= a - 20 && p.fim < a).length, exc = mediana(nas.map(p => p.T - reta[tr].base - reta[tr].fila * p.fila)) || 0;
    let vis = null; for (let m = a; m < b + 90 && vis === null; m++) if (X.filter(p => aberto(p, m) && m - p.ini > 45).length >= 3) vis = m; if (vis !== null) dif.push(vis - a);
    const mot = []; if (fila >= 35 || ent >= 20 && ent >= 1.5 * Math.max(1, sai)) mot.push("onda de pedidos"); if (exc >= 8) mot.push("cozinha mais lenta que o normal"); if (tr === "almoco" && a < 705) mot.push("abertura"); if (!mot.length) mot.push("sem motivo claro no dado");
    R.blocos.push({ d, tr, a, b, fila, ent, sai, exc, ruins: nas.filter(p => p.T > 45).length, n: nas.length, vis, mot });
    console.log(`  ${d.slice(5)} ${diaSemana(d)} ${hhmm(a)}–${hhmm(b)} | na cozinha ${String(fila).padStart(2)} | 20 min antes entraram ${String(ent).padStart(2)}, saíram ${String(sai).padStart(2)} | ${String(nas.filter(p => p.T > 45).length).padStart(3)} de ${nas.length} acima de 45 | visível na tela ${vis === null ? "não" : hhmm(vis) + ` (+${vis - a})`} | ${mot.join(" + ")}`);
  }
}
const sd = dif.sort((a, b) => a - b); R.invisivel = { n: sd.length, mediana: mediana(sd), p25: sd[Math.floor(sd.length * .25)], p75: sd[Math.floor(sd.length * .75)] };
console.log(`  ${R.blocos.length} blocos de falha em ${new Set(R.blocos.map(b => b.d + b.tr)).size} turnos | do começo da falha até 3 pedidos passarem de 45 na tela: mediana ${R.invisivel.mediana} min (n ${sd.length})`);

console.log("\nCORTES DE ENTRADA PROVÁVEIS no jantar, com 28+ na cozinha (inferência: parecem pausas)");
R.cortes = cortes(D);
for (const c of R.cortes) console.log(`  ${c.d.slice(5)} ${hhmm(c.a)}→${hhmm(c.b)} (${Math.round(c.b - c.a)} min) | cozinha ${c.f0} → ${c.f1} | quem entrou nos 15 min antes: ${Math.round(c.antes)} min | logo depois de voltar: ${c.depois !== null ? Math.round(c.depois) + " min" : "poucos"}`);
R.vazao_no_corte = mediana(R.cortes.map(c => (c.f0 - c.f1) / (c.b - c.a))); console.log(`  com a entrada cortada, a cozinha esvazia ${R.vazao_no_corte.toFixed(2)} pedido por minuto (mediana)`);
for (const [a, b] of [[0, 33], [33, 99]]) { const v = R.cortes.filter(c => c.depois !== null && c.f1 >= a && c.f1 < b).map(c => c.depois); console.log(`  voltou com ${a === 0 ? "menos de 33" : "33 ou mais"} na cozinha: ${v.length} vezes, pedidos seguintes com mediana de ${Math.round(mediana(v))} min`); }

console.log("\nSE O CORTE FOSSE OUTRO (jantar)"); for (const c of [35, 40, 45, 50, 60]) { const v = dias.flatMap(d => ok(d, "jantar").map(p => p.T)); console.log(`  acima de ${c} min: ${pct(v.filter(x => x > c).length, v.length)} dos pedidos`); }
const saida = path.join(__dirname, "../../data/generated/termometro-pausa"); fs.mkdirSync(saida, { recursive: true }); fs.writeFileSync(path.join(saida, "historia.json"), JSON.stringify(R, null, 1));
