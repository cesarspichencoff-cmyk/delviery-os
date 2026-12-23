/* E se a tela perder leituras no pico? Refaz os jantares do lote tirando leituras ao acaso e compara os avisos.
     node tools/termometro-pausa/perda.js      (lê o lote fora do Git; não grava nada)
   A tela pergunta a cada 15 s: um minuto só se perde quando as 4 perguntas dele falham. */
const { lerLote } = require("./pedidos.js"), { noite } = require("./pracas.js");
const { PARAMETROS } = require("../../src/termometro-pausa/motor.js"), { LIMITES } = require("../../src/termometro-pausa/pracas.js");
const D = lerLote(), VOLTAS = 30, PERTO = 10; let semente = 7;
const acaso = () => (semente = (semente * 1664525 + 1013904223) >>> 0) / 4294967296;                       // sempre a mesma sequência

/* o que apareceu na noite: pausar, pode reabrir e cada aviso de praça, com o minuto em que começou */
function avisos(d, perda) {
  const v = []; let loja = "", praca = "";
  noite(D, d, PARAMETROS, LIMITES, (t, r, a) => {
    const l = ["pausar", "voltar"].includes(r.estado) ? r.estado : "", p = a ? a.praca + a.desde : "";
    if (l && l !== loja) v.push({ t, o: l }); if (p && p !== praca) v.push({ t, o: a.praca });
    loja = l; praca = p;
  }, perda ? () => acaso() < perda ** 4 : null);
  return v;
}
const certo = Object.fromEntries(Object.keys(D).map(d => [d, avisos(d, 0)])), total = Object.values(certo).flat().length;
console.log(`${total} avisos sem perder nenhuma leitura`);
for (const perda of [.22, .5, .7]) {
  let igual = 0, perto = 0, sumiu = 0, extra = 0, pior = 0;
  for (let k = 0; k < VOLTAS; k++) for (const d in certo) {
    const v = avisos(d, perda), usados = new Set();
    for (const a of certo[d]) {
      const i = v.map((b, j) => [Math.abs(b.t - a.t), j]).filter(([x, j]) => v[j].o === a.o && !usados.has(j) && x <= PERTO).sort((x, y) => x[0] - y[0])[0];
      if (!i) { sumiu++; continue; }
      usados.add(i[1]); igual += i[0] === 0; perto += i[0] <= 1; pior = Math.max(pior, i[0]);
    }
    extra += v.length - usados.size;
  }
  const n = total * VOLTAS, pc = x => (100 * x / n).toFixed(1) + "%";
  console.log(`perdendo ${Math.round(100 * perda)}%: no mesmo minuto ${pc(igual)} · até 1 min ${pc(perto)} · sumiram ${pc(sumiu)} · a mais ${pc(extra)} · maior diferença ${pior} min`);
}
