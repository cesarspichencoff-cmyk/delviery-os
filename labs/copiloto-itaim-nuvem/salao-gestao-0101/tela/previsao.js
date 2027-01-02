// O que a casa costuma fazer, medido mesa por mesa nos dias já fechados. Nada aqui é palpite de fora: cada conta foi provada
// em dias que ela não tinha visto (testes/previsao-casa.test.mjs). O que não passou na prova não entrou, como prever o aperto
// de cada praça da cozinha meia hora antes.
// Uma linha por mesa paga: [mesa, pessoas, abriu, pediu a conta, pagou, lançamentos, bebidas que premiam, sobremesa, café, quem].
const VIRA = 1020, turnoDoMin = m => m < VIRA ? 'a' : 'j';

// ── quem está perto de sair ────────────────────────────────────────────────────────────────────────────────────────
/** Fotografa cada mesa antiga de 5 em 5 minutos: em que etapa estava e quanto faltava para ela pagar. */
function memoriaDaCasa(dias) {
  const g = new Map(), poe = (k, v) => {if (!g.has(k)) g.set(k, []); g.get(k).push(v);};
  for (const {t} of dias) for (const [, pes, ab, pede, paga, lanc, , sob, cafe] of t) {
    const dur = paga - ab, conta = pede === null ? null : pede - ab;
    for (let m = 5; m < Math.min(dur, 300); m += 5) {
      let ult = 0; for (const x of lanc) if (x <= m && x > ult) ult = x;
      const e = conta !== null && conta <= m ? 3 : sob !== null && sob <= m ? 2 : cafe !== null && cafe <= m ? 1 : 0;
      poe(e === 3 ? '3' : e + turnoDoMin(ab), [Math.log(m), Math.min(pes, 6), m - ult, e === 3 ? m - conta : e === 2 ? m - sob : e === 1 ? m - cafe : 0, dur - m]);
    }
  }
  return new Map([...g].map(([k, v]) => [k, Float32Array.from(v.flat())]));
}
/** Chance de a mesa pagar em até 15 e 30 min: o que aconteceu com as 60 mesas antigas mais parecidas com ela neste ponto. */
function chanceDeSair(x, memoria, k = 60) {
  const e = x.conta !== null ? 3 : x.sob !== null ? 2 : x.cafe !== null ? 1 : 0, b = memoria.get(e === 3 ? '3' : e + x.turno); if (!b || b.length < 5 * k) return null;
  const n = b.length / 5, la = Math.log(Math.max(1, x.ha)), pes = Math.min(x.pes || 2, 6), marca = e === 3 ? x.conta : e === 2 ? x.sob : e === 1 ? x.cafe : 0, div = e === 2 ? 8 : 10;
  // Guarda só as k mais parecidas (a pior delas fica no topo), para caber no celular sem ordenar milhares de linhas.
  const d = new Float32Array(k).fill(Infinity), r = new Float32Array(k);
  for (let i = 0, j = 0; i < n; i++, j += 5) {
    let v = e === 3 ? Math.abs(b[j + 3] - marca) : Math.abs(b[j] - la) * 2.2; if (v >= d[0]) continue;
    if (e !== 3) v += Math.abs(b[j + 1] - pes) * .5 + Math.abs(b[j + 2] - x.parado) / 12 + (e ? Math.abs(b[j + 3] - marca) / div : 0);
    if (v >= d[0]) continue;
    let h = 0; for (;;) {let f = 2 * h + 1; if (f >= k) break; if (f + 1 < k && d[f + 1] > d[f]) f++; if (d[f] <= v) break; d[h] = d[f]; r[h] = r[f]; h = f;} d[h] = v; r[h] = b[j + 4];
  }
  let a = 0, c = 0; for (let i = 0; i < k; i++) {if (r[i] <= 15) a++; if (r[i] <= 30) c++;}
  return {em15: a / k, em30: c / k};
}
function vaoLiberar(mesas, memoria) {
  const xs = mesas.map(x => ({n: x.n, ...(chanceDeSair(x, memoria) ?? {})})).filter(x => Number.isFinite(x.em30)); if (xs.length < mesas.length * .8 || !xs.length) return null;
  return {em15: xs.reduce((s, x) => s + x.em15, 0), em30: xs.reduce((s, x) => s + x.em30, 0), perto: xs.filter(x => x.em30 >= .6).sort((a, b) => b.em30 - a.em30 || b.em15 - a.em15).slice(0, 3)};
}

// ── com quantas pessoas o turno fecha ──────────────────────────────────────────────────────────────────────────────
const chegouAte = (t, turno, m) => t.reduce((s, x) => s + (turnoDoMin(x[2]) === turno && x[2] <= m ? x[1] : 0), 0);
const meio = xs => {const s = [...xs].sort((a, b) => a - b), k = s.length >> 1; return s.length ? s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2 : null;};
/** Quem já veio, mais o que costuma vir depois desta hora num dia igual, puxado um pouco pelo ritmo de hoje. */
function preverTurno(antes, d, turno, m, ja) {
  const w = diaSemana(d), fim = w % 6 === 0, iguais = antes.filter(x => diaSemana(x.d) === w).slice(-5); if (iguais.length < 2) return null;
  const normal = meio(iguais.map(x => chegouAte(x.t, turno, 1e9))), tipo = antes.filter(x => (diaSemana(x.d) % 6 === 0) === fim).slice(-15);
  let veio = 0, todo = 0; for (const x of tipo) {veio += chegouAte(x.t, turno, m); todo += chegouAte(x.t, turno, 1e9);} if (!todo) return null;
  const parte = veio / todo; return ja + normal * (1 - parte) * Math.sqrt((ja + 25) / (normal * parte + 25));
}
const diaSemana = d => new Date(d + 'T12:00:00Z').getUTCDay();
/** Só fala a partir das 20h15 no jantar e das 13h no almoço, quando já errava pouco, e diz quanto costuma errar a esta hora. */
function fechaCom(dias, d, m, ja) {
  const turno = m < VIRA ? 'a' : 'j'; if (turno === 'a' ? m < 780 || m > 870 : m < 1215 || m > 1350) return null;
  const antes = dias.filter(x => x.d < d), p = preverTurno(antes, d, turno, m, ja); if (p === null || ja < 10) return null;
  const erros = []; for (let i = antes.length - 1; i >= 8 && erros.length < 20; i--) {const x = antes[i], real = chegouAte(x.t, turno, 1e9), q = preverTurno(antes.slice(0, i), x.d, turno, m, chegouAte(x.t, turno, m)); if (q !== null && real >= 10) erros.push(Math.abs(q - real));}
  return erros.length < 8 ? null : {turno, total: Math.round(p), erro: Math.max(1, Math.round(erros.reduce((s, v) => s + v, 0) / erros.length))};
}

// ── a hora boa de passar na mesa ───────────────────────────────────────────────────────────────────────────────────
// Tempos medidos nas mesas de jantar da casa: a sobremesa sai bem depois do último prato, e quem repete bebida repete um pouco antes disso.
const PASSAR = {prato: 25, bebida: 30, quieto: 10, silencio: 45};
/** marcos da mesa, em minutos desde agora para trás: {ultimo, prato, bebida, sobremesa, cafe, conta}. null = não teve. */
function horaDePassar(k) {
  if (k.conta !== null || k.ultimo === null || k.ultimo < PASSAR.quieto || k.ultimo >= PASSAR.silencio || k.sobremesa !== null || k.cafe !== null) return null;
  if (k.prato !== null && k.prato >= PASSAR.prato) return {tipo: 'sobremesa', min: k.prato};
  if (k.bebida !== null && k.bebida >= PASSAR.bebida) return {tipo: 'bebida', min: k.bebida};
  return null;
}

// ── dividir o salão entre os garçons ───────────────────────────────────────────────────────────────────────────────
const APERTO = {a: [750, 810], j: [1200, 1290]}, OLHO = {a: [700, 900], j: [1160, 1380]};
/** Pessoas que cada mesa carrega, em média, na hora do aperto. */
function pesoDasMesas(dias, turno) {
  const [de, ate] = APERTO[turno], p = new Map();
  for (const {t} of dias) for (const [mesa, pes, ab, , paga] of t) {const o = Math.max(0, Math.min(ate, paga) - Math.max(de, ab)) / (ate - de); if (o) p.set(mesa, (p.get(mesa) ?? 0) + o * pes / dias.length);}
  return p;
}
/** No momento mais cheio de cada dia, quantas pessoas e mesas ficariam com cada grupo. Devolve a média do mais cheio e do mais vazio. */
function provaDaDivisao(dias, grupos, turno) {
  const [de, ate] = OLHO[turno], dono = new Map(grupos.flatMap((g, i) => g.map(m => [m, i]))), r = [];
  for (const {t} of dias) {
    let melhor = null;
    for (let m = de; m < ate; m += 5) {const p = grupos.map(() => 0), q = grupos.map(() => 0); let s = 0; for (const x of t) if (x[2] <= m && m < x[4] && dono.has(x[0])) {p[dono.get(x[0])] += x[1]; q[dono.get(x[0])]++; s += x[1];} if (!melhor || s > melhor.s) melhor = {s, p, q};}
    if (melhor?.s) r.push([Math.max(...melhor.p), Math.min(...melhor.p), Math.max(...melhor.q)]);
  }
  const md = k => r.reduce((s, x) => s + x[k], 0) / Math.max(1, r.length); return {cheio: md(0), vazio: md(1), mesas: md(2), dias: r.length};
}
/** Procura, sempre do mesmo jeito (sorteio com semente fixa), uma divisão em que ninguém carregue muito mais que os outros e em que
 *  cada um fique com mesas perto umas das outras. Com este peso para a distância, a resposta foi a mesma em 12 dias seguidos.
 *  nos = mesas que andam juntas (a varanda, o balcão do bar e o do sushi vão inteiros); liga = quem é vizinho de quem. */
function dividirSalao(peso, nos, liga, lugar, k) {
  let s = 20270101; const acaso = () => {s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296;};
  const n = nos.length, w = nos.map(g => g.reduce((a, m) => a + (peso.get(m) ?? 0), 0)), c = nos.map(g => [0, 1].map(e => g.reduce((a, m) => a + lugar.get(m)[e], 0) / g.length)), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const custo = a => {
    const ls = Array(k).fill(0), cx = Array.from({length: k}, () => [0, 0, 0]); for (let i = 0; i < n; i++) {ls[a[i]] += w[i]; cx[a[i]][0] += c[i][0] * nos[i].length; cx[a[i]][1] += c[i][1] * nos[i].length; cx[a[i]][2] += nos[i].length;}
    if (cx.some(x => !x[2])) return 1e9; let esp = 0; for (let i = 0; i < n; i++) esp += dist(c[i], [cx[a[i]][0] / cx[a[i]][2], cx[a[i]][1] / cx[a[i]][2]]) * nos[i].length;
    let solto = 0; for (let g = 0; g < k; g++) {const ini = a.indexOf(g), vis = new Set([ini]), f = [ini]; while (f.length) for (const y of liga[f.pop()]) if (a[y] === g && !vis.has(y)) {vis.add(y); f.push(y);} if (vis.size < a.filter(x => x === g).length) solto++;}
    const mx = Math.max(...ls); return 6 * (mx - Math.min(...ls)) + 3 * mx + .02 * esp + 40 * solto;
  };
  let melhor = [Infinity, null];
  for (let r = 0; r < 8; r++) {
    const sem = [...Array(n).keys()].map(i => [acaso(), i]).sort((a, b) => a[0] - b[0]).slice(0, k).map(x => x[1]), a = nos.map((_, i) => sem.reduce((b, y, g) => dist(c[i], c[y]) < dist(c[i], c[sem[b]]) ? g : b, 0)); let cu = custo(a), T = 8;
    for (let it = 0; it < 2200; it++) {
      const i = Math.floor(acaso() * n), op = [...new Set(liga[i].map(y => a[y]))].filter(g => g !== a[i]); T *= .9975; if (!op.length) continue;
      const velho = a[i]; a[i] = op[Math.floor(acaso() * op.length)]; const novo = custo(a); if (novo < cu || acaso() < Math.exp((cu - novo) / T)) cu = novo; else a[i] = velho;
      if (cu < melhor[0]) melhor = [cu, [...a]];
    }
  }
  return Array.from({length: k}, (_, g) => nos.flatMap((m, i) => melhor[1][i] === g ? m : []).sort((x, y) => x - y)).sort((x, y) => x[0] - y[0]);
}
/** Desenha quem é vizinho de quem. juntas = grupos que andam inteiros; pontes = passagens que a planta não mostra. */
function malhaDoSalao(mesas, juntas, pontes) {
  const lugar = new Map(mesas.map(m => [m.n, [m.x, m.y]])), viz = new Map(mesas.map(m => [m.n, new Set((m.vizinhas ?? []).filter(x => lugar.has(x)))]));
  for (const m of mesas) if (!viz.get(m.n).size) for (const o of mesas.filter(o => o.n !== m.n).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y)).slice(0, 3)) viz.get(m.n).add(o.n);
  for (const [a, b] of pontes) viz.get(a)?.add(b); for (const [a, xs] of viz) for (const b of xs) viz.get(b)?.add(a);
  const fixas = juntas.map(g => g.filter(n => lugar.has(n))), nos = [...mesas.map(m => m.n).filter(n => !fixas.flat().includes(n)).map(n => [n]), ...fixas], dono = new Map(nos.flatMap((g, i) => g.map(n => [n, i])));
  return {nos, lugar, liga: nos.map((g, i) => [...new Set(g.flatMap(n => [...viz.get(n)].map(x => dono.get(x))))].filter(x => x !== i))};
}

// ── onde sentar quem chega ─────────────────────────────────────────────────────────────────────────────────────────
// Provado em almoços e jantares que a conta não tinha visto, com a mesma chegada e a mesma permanência: no jantar com 3 garçons,
// cai muito o tempo em que um tem o dobro de gente do outro, e menos casal fica em mesa de grupo.
/** Quantas pessoas cada mesa costuma levar: 9 de cada 10 grupos que sentaram nela cabem neste número. Ninguém precisa cadastrar. */
function lugaresDasMesas(dias) {
  const por = new Map(); for (const {t} of dias) for (const x of t) {if (!por.has(x[0])) por.set(x[0], []); por.get(x[0]).push(x[1]);}
  return new Map([...por].map(([n, xs]) => {const s = xs.sort((a, b) => a - b); return [n, s.length < 20 ? 2 : Math.max(2, s[Math.min(s.length - 1, Math.floor(s.length * .9))])];}));
}
/** livres = [{n, praca}] · lugar = lugaresDasMesas · dono = praça → garçom · carga = garçom → pessoas agora.
 *  Recebe quem está mais leve; cada lugar que sobraria na mesa pesa como 2,5 pessoas, para a mesa grande esperar o grupo. */
function ondeSentar(pes, livres, lugar, dono, carga) {
  const meio = carga.size ? [...carga.values()].reduce((s, v) => s + v, 0) / carga.size : 0, cabe = n => lugar.get(n) ?? 2;
  const o = livres.filter(m => cabe(m.n) >= pes).map(m => ({...m, lugares: cabe(m.n), quem: dono.get(m.praca) ?? null, custo: (carga.get(dono.get(m.praca)) ?? meio) + 2.5 * Math.max(0, cabe(m.n) - Math.max(2, pes))})).sort((a, b) => a.custo - b.custo || a.n - b.n);
  return o.length ? {mesa: o[0], outra: o.find(m => m.praca !== o[0].praca) ?? o[1] ?? null} : null;
}
/** Duas mesas livres e encostadas que, juntas, levam o grupo. Prefere a dupla com menos lugar sobrando. */
function juntarMesas(pes, livres, lugar) {
  const cabe = n => lugar.get(n) ?? 2, r = []; for (const a of livres) for (const b of livres) if (a.n < b.n && Math.abs(a.x - b.x) < 45 && Math.abs(a.y - b.y) - (a.h + b.h) / 2 < 30 && cabe(a.n) + cabe(b.n) >= pes) r.push([a.n, b.n, cabe(a.n) + cabe(b.n)]);
  return r.sort((a, b) => a[2] - b[2] || a[0] - b[0])[0]?.slice(0, 2) ?? null;
}

// ── quanto o dia vende ─────────────────────────────────────────────────────────────────────────────────────────────
/** serie = [{d, p: pessoas do dia, v: venda do dia}] · dias = ritmo. Gente que já veio, mais a prevista, vezes o gasto de dias iguais.
 *  Diz quanto costuma errar a esta hora, medido nos próprios dias anteriores. */
function vendaDoDia(serie, dias, d, m, ja, almoco) {
  if (m < 1215 || m > 1350) return null; const R = new Map(dias.map(x => [x.d, x.t]));
  const conta = (ate, dd, jaa, alm) => {const ig = serie.filter(x => x.d < ate && x.p > 0 && diaSemana(x.d) === diaSemana(dd)).slice(-5), f = ig.length < 2 ? null : preverTurno(dias.filter(x => x.d < ate), dd, 'j', m, jaa); return f === null ? null : (alm + f) * meio(ig.map(x => x.v / x.p));};
  const total = conta(d, d, ja, almoco); if (total === null || ja < 10) return null;
  const erros = []; for (const x of serie.filter(y => y.d < d && y.p > 0).slice(-20)) {const t = R.get(x.d), q = t ? conta(x.d, x.d, chegouAte(t, 'j', m), chegouAte(t, 'a', 1e9)) : null; if (q !== null) erros.push(Math.abs(q - x.v));}
  return erros.length < 8 ? null : {total, erro: erros.reduce((s, v) => s + v, 0) / erros.length};
}

// ── a escala contra o movimento ────────────────────────────────────────────────────────────────────────────────────
const naCasa = (t, m) => t.reduce((s, x) => s + (x[2] <= m && m < x[4] ? x[1] : 0), 0), emMin = h => {const m = Number(h.slice(0, 2)) * 60 + Number(h.slice(3)); return m < 300 ? m + 1440 : m;};
/** Quem está de serviço no minuto m. gente = [[nome, função, [[de, até]...]]...] */
const deServico = (gente, m, re) => gente.filter(p => re.test(p[1]) && p[2].some(([a, b]) => emMin(a) <= m && m < emMin(b))).length;
/** Um dia da escala, de 15 em 15 minutos: pessoas que costumam estar na casa (o meio dos últimos cinco dias iguais) e quem trabalha. */
function escalaNoDia(dias, gente, d) {
  const ig = dias.filter(x => x.d < d && diaSemana(x.d) === diaSemana(d)).slice(-5); if (ig.length < 3) return null;
  const l = []; for (let m = 690; m < 1455; m += 15) l.push({m, p: meio(ig.map(x => naCasa(x.t, m))), g: deServico(gente, m, /gar[cç]|respons|ma[iî]tre/i), c: deServico(gente, m, /cumi/i)});
  const pior = (a, b) => l.filter(x => x.m >= a && x.m < b && x.p >= 8).map(x => ({...x, r: x.g ? x.p / x.g : Infinity})).sort((a, b) => b.r - a.r)[0] ?? null;
  return {almoco: pior(690, 1020), jantar: pior(1140, 1380), fim: pior(1380, 1455), n: ig.length};
}

// ── quanto vale vender mais ────────────────────────────────────────────────────────────────────────────────────────
const SINAL_MESA = {bebida: m => m[6].length > 0, sobremesa: m => m[7] !== null, rodada: m => m[6].length > 1};
/** valor = {a|j: {bebida, sobremesa, rodada}} em R$ por mesa que pede (rodada = por rodada). Responde: se 1 em cada 10 mesas que hoje não
 *  pedem passasse a pedir, quanto entraria por mês. Não é promessa; serve para escolher por onde começar. */
function ondeEstaODinheiro(dias, valor) {
  const r = []; for (const t of ['a', 'j']) {
    const ms = dias.flatMap(x => x.t.filter(m => turnoDoMin(m[2]) === t)); if (ms.length < 200) continue;
    for (const k of ['bebida', 'sobremesa', 'rodada']) {const base = k === 'rodada' ? ms.filter(m => m[6].length > 0) : ms, sem = base.filter(m => !SINAL_MESA[k](m)).length, v = valor[t]?.[k]; r.push({k, t, taxa: ms.filter(SINAL_MESA[k]).length / ms.length, mes: Number.isFinite(v) ? sem / dias.length * 30 * .1 * v : null});}
  }
  return r.sort((a, b) => (b.mes ?? 0) - (a.mes ?? 0));
}
/** Os últimos 7 dias contra os anteriores, no mesmo turno. Só diz que mudou quando não dá para ser sorte. */
function mudou(dias, k, t) {
  const c = ds => {const ms = ds.flatMap(x => x.t.filter(m => turnoDoMin(m[2]) === t)); return [ms.filter(SINAL_MESA[k]).length, ms.length];}, [a, n] = c(dias.slice(-7)), [b, q] = c(dias.slice(0, -7)); if (n < 40 || q < 100) return null;
  const p = (a + b) / (n + q), z = p > 0 && p < 1 ? (a / n - b / q) / Math.sqrt(p * (1 - p) * (1 / n + 1 / q)) : 0; return {agora: a / n, antes: b / q, z, certo: Math.abs(z) >= 2};
}
/** O momento do drinque: de cada 100 que saem, quantos vêm no primeiro pedido; e de cada 100 mesas que passam de 5 min sem, quantas ainda pedem. */
function horaDoDrinque(dias, t) {
  const ms = dias.flatMap(x => x.t.filter(m => turnoDoMin(m[2]) === t && m[4] - m[2] >= 25)), com = ms.filter(m => m[6].length), seco = ms.filter(m => !m[6].some(b => b <= 5)); if (com.length < 60 || seco.length < 60) return null;
  return {primeiro: com.filter(m => m[6][0] <= m[5][0]).length / com.length, depois: seco.filter(m => m[6].length).length / seco.length};
}

// ── o filme do dia ─────────────────────────────────────────────────────────────────────────────────────────────────
/** As mesas como estavam no minuto m de um dia já lido: [mesa, pessoas, abriu, conta pedida|null, último pedido|null, itens, quem]. */
function mesasNoMinuto(op, m, atende) {
  const por = new Map(); for (const x of op.lanc) if (x[1] <= m) {if (!por.has(x[0])) por.set(x[0], []); por.get(x[0]).push(x);}
  const todas = [...op.contas.map(c => [c[0], c[1], c[2], c[3], c[4], c[5]]), ...op.abertas.map(a => [a[0], a[1], a[2], a[3], a[4], Infinity])];
  return todas.filter(c => c[1] < 100 && c[3] !== null && c[5] !== null && c[3] <= m && m < c[5]).map(([ref, n, pes, ab, pede]) => {const ls = por.get(ref) ?? []; return [n, pes, ab, pede !== null && pede <= m ? pede : null, ls.at(-1)?.[1] ?? null, ls.length, atende(ls)];});
}
