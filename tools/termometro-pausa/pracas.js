/* Termômetro de Pausa por praça: aprende o limite de cada praça, mede o acerto em noites novas e guarda os precedentes.
     node tools/termometro-pausa/pracas.js            → mede e grava data/generated/termometro-pausa/pracas.json (fora do Git)
       --noites    lista cada aviso       --controle  de onde vem o acerto: praça, cozinha ou as duas
   O aviso passa pelo MESMO código que roda na tela (src/termometro-pausa/pracas.js). */
const fs = require("fs"), path = require("path");
const { lerLote, itensEm, valido, mediana, hhmm } = require("./pedidos.js");
const { passar, coletar, treinar } = require("./treino.js");
const T = require("../../src/termometro-pausa/motor.js"), P = require("../../src/termometro-pausa/pracas.js"), PRACAS = Object.keys(P.LIMITES);
const DE = 1095, ATE = 1365, ALVO = 0.45, MIN_PEDIDOS = 40;               // jantar 18h15–22h45

/* cada pedido da praça, com os itens que ela tinha quando ele entrou */
function amostras(D) {
  const A = {};
  for (const s of PRACAS) A[s] = Object.fromEntries(Object.keys(D).map(d => [d, D[d].pedidos.filter(p => valido(p) && p.ini >= DE && p.ini < ATE && p.pracas.includes(s))
    .map(p => ({ o: itensEm(D[d], Math.floor(p.ini)), T: p.T, ini: p.ini })).filter(x => x.o).map(x => ({ itens: x.o[s] || 0, T: x.T, ini: x.ini }))]));
  return A;
}
/* menor volume em que, dali para cima, 45 de cada 100 pedidos da praça passaram de 45 min */
function limite(A, s, dias) {
  const z = dias.flatMap(d => A[s][d]).sort((a, b) => b.itens - a.itens); let k = 0, achou = null;
  for (let i = 0; i < z.length; i++) {
    if (z[i].T > 45) k++;
    if (i + 1 < z.length && z[i + 1].itens === z[i].itens || i + 1 < MIN_PEDIDOS) continue;
    if (k / (i + 1) >= ALVO) achou = z[i].itens; else if (k / (i + 1) < ALVO - .05) break;
  }
  return achou;
}
const aprender = (A, dias) => { const L = {}; for (const s of PRACAS) { const l = limite(A, s, dias); if (l) L[s] = l; } return L; };

/* o jantar inteiro pelo motor da loja e pelo aviso da praça, minuto a minuto */
function noite(D, d, parametros, limites, aoLer, perdeu) {
  const X = D[d].pedidos.filter(p => p.turno === "jantar"), s = P.novaSessao(limites);
  passar(d, D, "jantar", parametros, (t, r) => {
    const itens = itensEm(D[d], t), ultima = {};
    for (const q of PRACAS) { let u = -Infinity; for (const p of X) if (p.ini <= t && p.pracas.includes(q)) u = p.ini; ultima[q] = t - u; }
    aoLer(t, r, P.observar(s, { dia: d, t, itens, ultima }, r), itens);
  }, perdeu);
}
const depois = (D, d, t, praca, w = 15) => D[d].pedidos.filter(p => p.turno === "jantar" && valido(p) && p.ini > t && p.ini <= t + w && (!praca || p.pracas.includes(praca))).map(p => p.T);

function medir(D, A, C, dias, opcoes) {
  const avisos = []; let testadas = 0;
  for (let i = 7; i < dias.length; i++) {
    const d = dias[i]; if (!C[d]) continue; testadas++;
    const antes = dias.slice(0, i), loja = []; let ligada = false, atual = null;
    noite(D, d, treinar(C, antes), aprender(A, antes), (t, r, a) => {
      const l = ["pausar", "segurar", "acima"].includes(r.estado); if (l && !ligada) loja.push(t); ligada = l;
      if (a && (!atual || a.desde !== atual.t || a.praca !== atual.praca)) { atual = { d, t: a.desde, praca: a.praca, itens: a.itens, limite: a.limite, leitura: r.minutos, junto: l, loja }; avisos.push(atual); }
      if (!a) atual = null;
    });
  }
  for (const a of avisos) { const v = depois(D, a.d, a.t, a.praca), g = depois(D, a.d, a.t); a.med = v.length >= 3 ? mediana(v) : null; a.todos = g.length >= 3 ? mediana(g) : null; const x = a.loja.find(t => t >= a.t && t - a.t <= 60); a.ate_loja = x == null ? null : x - a.t; delete a.loja; }
  return { testadas, avisos };
}

/* precedentes para a frase da tela: em quantas noites a praça ficou assim (mesma regra do aviso) e o que houve com os pedidos dela na meia hora seguinte */
function historico(D, L, dias) {
  const pracas = {};
  for (const s in L) {
    const vezes = [];
    for (const d of dias) {
      let a0 = null; noite(D, d, T.PARAMETROS, { [s]: L[s] }, (t, r, a) => { a0 ||= a; }); if (!a0) continue;
      const v = depois(D, d, a0.desde, s, 30); vezes.push({ dia: d, t: a0.desde, min: v.length >= 3 ? Math.round(mediana(v)) : null });
    }
    const m = vezes.filter(x => x.min !== null);
    pracas[s] = { limite: L[s], noites: vezes.length, medidas: m.length, longas: m.filter(x => x.min > 35).length, ultima: m[m.length - 1] || null };
  }
  const jantares = dias.filter(d => D[d].pedidos.some(p => p.turno === "jantar"));
  return { de: jantares[0], ate: jantares[jantares.length - 1], noites: jantares.length, pracas };
}

/* de onde vem o acerto: a praça cheia sozinha, a cozinha enchendo sozinha, as duas juntas e um pedido qualquer */
function controle(D, A, C, dias, avisos) {
  const so = [], cheia = [], todo = [], R = P.REGRAS, corte = T.PARAMETROS.limites;
  for (let i = 7; i < dias.length; i++) {
    const d = dias[i]; if (!C[d]) continue;
    const L = aprender(A, dias.slice(0, i)), desde = {}, fim = {}, em = {};
    const olhar = (k, liga, t, f) => {                                     // mesma confirmação e mesmo descanso do aviso de verdade
      desde[k] = liga ? desde[k] ?? t : null; if (desde[k] === null) { if (em[k]) fim[k] = t; em[k] = false; }
      else if (!em[k] && t - desde[k] >= R.confirmar_min && !(t - fim[k] < R.descanso_min)) { em[k] = true; f(); }
    };
    noite(D, d, treinar(C, dias.slice(0, i)), L, (t, r, _, itens) => {
      if (r.minutos === null) return; const enchendo = r.minutos >= R.leitura_min;
      olhar("cozinha", r.medivel && enchendo, t, () => so.push(depois(D, d, t)));
      for (const s in L) olhar(s, r.medivel && !enchendo && itens && itens[s] >= L[s], t, () => cheia.push(depois(D, d, t, s)));
    });
    todo.push(...D[d].pedidos.filter(p => p.turno === "jantar" && valido(p) && p.ini >= DE && p.ini < ATE).map(p => p.T));
  }
  const med = v => v.filter(x => x.length >= 3).map(mediana), dela = avisos.map(a => ({ a, sem: D[a.d].pedidos.filter(p => p.turno === "jantar" && valido(p) && p.ini > a.t && p.ini <= a.t + 15 && !p.pracas.includes(a.praca)).map(p => p.T) })).filter(x => x.a.med !== null && x.sem.length >= 3);
  const diz = (n, v) => console.log("  " + n.padEnd(44), v.filter(x => x > 35).length + "/" + v.length, "(" + Math.round(100 * v.filter(x => x > 35).length / v.length) + "%) acima de 35 min");
  console.log("de onde vem o acerto (limite da loja: " + corte.pausar + "):");
  diz("praça cheia, cozinha ainda leve", med(cheia)); diz("cozinha enchendo, sem olhar praça", med(so)); diz("as duas juntas (o aviso)", avisos.filter(a => a.med !== null).map(a => a.med)); diz("um pedido qualquer do jantar", todo);
  console.log("  no aviso, quem levava a praça demorou mais que quem não levava em " + dela.filter(x => x.a.med > mediana(x.sem)).length + " de " + dela.length + " · diferença mediana " + mediana(dela.map(x => x.a.med - mediana(x.sem))).toFixed(1) + " min");
}

module.exports = { PRACAS, amostras, aprender, medir, noite, historico, depois };

if (require.main === module) {
  const D = lerLote(), dias = Object.keys(D), A = amostras(D), C = coletar(D, "jantar"), L = aprender(A, dias), H = historico(D, L, dias), m = medir(D, A, C, dias);
  const v = m.avisos.filter(a => a.med !== null), ok = v.filter(a => a.med > 35), ate = m.avisos.filter(a => a.ate_loja !== null).map(a => a.ate_loja), pc = (a, b) => a + "/" + b + " (" + Math.round(100 * a / b) + "%)";
  console.log("limites:", JSON.stringify(L), JSON.stringify(L) === JSON.stringify(P.LIMITES) ? "(iguais aos do código)" : "(DIFERENTES do código)");
  console.log(`${m.testadas} noites novas: ${m.avisos.length} avisos em ${new Set(m.avisos.map(a => a.d)).size} noites, no máximo ${Math.max(...dias.map(d => m.avisos.filter(a => a.d === d).length))} por noite`);
  console.log("pedidos seguintes da praça acima de 35 min:", pc(ok.length, v.length), "· acima de 45:", pc(v.filter(a => a.med > 45).length, v.length));
  console.log("aviso da loja em até 1 h:", pc(ate.length, m.avisos.length), "· mediana", mediana(ate), "min depois");
  if (process.argv.includes("--noites")) for (const a of m.avisos) console.log(a.d, hhmm(a.t), a.praca.padEnd(17), `${a.itens} itens (limite ${a.limite})`, `cozinha ${a.leitura.toFixed(0)} min`, a.med === null ? "sem 3 pedidos" : `levaram ${a.med.toFixed(0)} min`, a.ate_loja === null ? "" : `loja ${a.ate_loja} min depois`);
  if (process.argv.includes("--controle")) controle(D, A, C, dias, m.avisos);
  const f = path.join(__dirname, "../../data/generated/termometro-pausa/pracas.json"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(H));
  console.log("precedentes →", path.relative(process.cwd(), f), fs.statSync(f).size, "bytes");
}
