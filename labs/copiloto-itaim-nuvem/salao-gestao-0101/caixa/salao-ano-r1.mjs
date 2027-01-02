// Salão · a memória dos meses (r1, 02/01/2027). Funções puras: não lê banco, não grava, não envia.
// O banco do caixa esquece as vendas em menos de uma semana. O registro das maquininhas guarda cada conta desde 16/06/2025.
// Para os meses serem comparáveis entre si, aqui entra UMA fonte só: a conta paga na maquininha (origem MES_PKR), dia após dia.
// Ficam de fora as contas fechadas no computador do caixa (uma parte pequena da venda).
// Nunca entra: nome, CPF, cartão, quem atendeu nem quem fechou a conta.
import {familia} from './salao-gestao-regras-r1.mjs';

export const VIRA_PAGA = 1050;                       // conta paga até 17h30 é do almoço
const r2 = x => Math.round((Number(x) || 0) * 100) / 100, DIA = 864e5;
const ms = d => Date.parse(d + 'T12:00:00Z'), pula = (d, n) => new Date(ms(d) + n * DIA).toISOString().slice(0, 10);
const segunda = d => pula(d, -((new Date(ms(d)).getUTCDay() + 6) % 7)), entre = (a, b) => Math.round((ms(b) - ms(a)) / DIA);
export const vazio = () => ({v: 1, de: null, ate: null, dias: {}, meses: {}, semanas: {}, precos: {}, nomes: {}, comandas: []});
/** Desconto inteiro (de graça), pela metade ou outro: é o que dá para afirmar sem saber o motivo. */
export const tipoDoDesconto = (bruto, desc) => {const p = bruto > 0 ? desc / bruto : 0; return p >= .97 ? 'g' : p >= .48 && p <= .52 ? 'm' : 'o';};

/** Produto pela árvore do caixa, que é o código que a maquininha registra. nomes: Map árvore → [nome, grupo]. */
export function cadastro(produtos) {
  const arv = new Map(), nomes = new Map();
  for (const [cod, nome, a, b, arvore] of produtos) {const k = arvore || cod; arv.set(cod, k); if (!nomes.has(k)) nomes.set(k, [String(nome).replace(/\s+/g, ' ').replace(/[<>"&]/g, '').trim().slice(0, 48), familia(arvore, a || b)]);}
  return {arv, nomes};
}
/** Linhas cruas do caixa → contas da maquininha de um dia: [{min, venda, itens: [[produto, quantidade, bruto, desconto]]}]. */
export function contasDoDia(l, dia, {arv} = cadastro(l.produtos)) {
  const its = new Map(); for (const i of l.itens) {if (!its.has(i[0])) its.set(i[0], []); its.get(i[0]).push([arv.get(i[1]) ?? i[1], Number(i[2]) || 0, r2(i[2] * i[3]), r2(i[4])]);}
  return l.contas.filter(c => String(c[2]).slice(0, 10) === dia && c[5] === 'MES_PKR' && c[12] !== 'C').map(c => {
    const m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(c[8]); return {min: entre(dia, m[1]) * 1440 + Number(m[2]) * 60 + Number(m[3]), venda: r2(c[9] - c[10]), itens: its.get(c[0]) ?? []};
  });
}
/** Soma um dia fechado à memória. Dia já somado, ou mais velho que o último, não entra de novo. */
export function somar(s, dia, contas, nomes = new Map()) {
  if (s.ate && dia <= s.ate) return false;
  const d = s.dias[dia] = [0, 0, 0, 0, 0, 0], m = s.meses[dia.slice(0, 7)] ??= {n: 0, b: 0, g: [0, 0], m: [0, 0], o: [0, 0], k: {}, f: {}, p: {}}, w = s.semanas[segunda(dia)] ??= {n: 0, q: {}}, precos = new Map();
  for (const c of contas) {
    const t = c.min < VIRA_PAGA ? 0 : 1, tipos = new Map(), ps = new Set(), fs = new Set(); d[t]++; d[t + 2] = r2(d[t + 2] + c.venda); m.n++; w.n++;
    for (const [cod, q, bruto, desc] of c.itens) {
      if (nomes.has(cod)) s.nomes[cod] = nomes.get(cod); const f = s.nomes[cod]?.[1] ?? 'co'; m.b = r2(m.b + bruto); ps.add(cod); fs.add(f); if (/^(dr|sa|vi|ce|de)$/.test(f)) fs.add('b'); w.q[cod] = r2((w.q[cod] ?? 0) + q);
      if (desc > 0) {const k = tipoDoDesconto(bruto, desc); tipos.set(k, (tipos.get(k) ?? 0) + desc); m.p[cod] = r2((m.p[cod] ?? 0) + desc);}
      if (q > 0 && bruto > 0) {const p = r2(bruto / q); if (!precos.has(cod)) precos.set(cod, new Map()); precos.get(cod).set(p, (precos.get(cod).get(p) ?? 0) + q);}
    }
    for (const [k, v] of tipos) {m[k][0] = r2(m[k][0] + v); m[k][1]++; d[4] = r2(d[4] + v);} if (tipos.size) d[5]++; for (const x of ps) m.k[x] = (m.k[x] ?? 0) + 1; for (const x of fs) m.f[x] = (m.f[x] ?? 0) + 1;
  }
  for (const [cod, x] of precos) {const p = [...x].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0], l = s.precos[cod] ??= [], u = l.at(-1); if (u && Math.abs(u[0] - p) < .011) {u[2] = dia; u[3]++;} else l.push([p, dia, dia, 1]);}
  s.de ??= dia; s.ate = dia; return true;
}
/** Reajustes que ficaram: preço firme de um lado e do outro. Unidades nas 8 semanas inteiras antes e depois, sem a semana da troca. */
export function reajustes(s) {
  const sem = Object.keys(s.semanas).sort(), soma = (cod, de, ate) => {let u = 0, n = 0, k = 0; for (const w of sem) if (w >= de && w <= ate) {u += s.semanas[w].q[cod] ?? 0; n += s.semanas[w].n; k++;} return [r2(u), n, k];}, cheia = pula(segunda(pula(s.ate, 1)), -7), out = [];
  for (const [cod, l] of Object.entries(s.precos)) {
    const firmes = []; for (const x of l.filter(x => x[3] >= 8)) {const u = firmes.at(-1); if (u && Math.abs(u[0] - x[0]) < .011) {u[2] = x[2]; u[3] += x[3];} else firmes.push([...x]);}
    for (let i = 1; i < firmes.length; i++) {
      const [a, b] = [firmes[i - 1], firmes[i]]; if (Math.abs(b[0] / a[0] - 1) < .015) continue; const w = segunda(b[1]), antes = soma(cod, pula(w, -56), pula(w, -7)), depois = soma(cod, pula(w, 7), pula(w, 56)); if (antes[2] < 6 || depois[2] < 4 || antes[0] + depois[0] < 60) continue;
      out.push([b[1], s.nomes[cod]?.[0] ?? cod, a[0], b[0], ...antes.slice(0, 2), ...depois.slice(0, 2), ...soma(cod, pula(cheia, -49), cheia).slice(0, 2)]);
    }
  }
  return out.sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : y[4] * y[2] - x[4] * x[2]);
}
/** O que viaja. operacao não tem R$; valores só vai para quem é da gerência (quem decide é a nuvem). */
export function resumoDosMeses(s) {
  const dias = [], venda = [], dado = []; for (let d = s.de; d <= s.ate; d = pula(d, 1)) {const x = s.dias[d] ?? [0, 0, 0, 0, 0, 0]; dias.push([x[0], x[1]]); venda.push([Math.round(x[2]), Math.round(x[3])]); dado.push([r2(x[4]), x[5] ?? 0]);}
  const meses = Object.keys(s.meses).sort(), M = meses.map(m => s.meses[m]), grupos = ['b', 'ce', 'cf', 'dr', 'sa', 'so', 'vi'], top = new Set(M.flatMap(m => Object.keys(m.k)));
  const itens = [...top].map(c => [s.nomes[c]?.[0] ?? c, s.nomes[c]?.[1] ?? 'co', M.map(m => m.k[c] ?? 0)]).filter(x => Math.max(...x[2]) >= 20).sort((a, b) => b[2].reduce((x, y) => x + y, 0) - a[2].reduce((x, y) => x + y, 0) || (a[0] < b[0] ? -1 : 1)).slice(0, 160);
  return {
    operacao: {de: s.de, ate: s.ate, comandas: (s.comandas ?? []).slice(-200), dias, meses, contas: M.map(m => m.n), grupos: Object.fromEntries(grupos.map(g => [g, M.map(m => m.f[g] ?? 0)])), itens},
    valores: {venda, dado, bruto: M.map(m => Math.round(m.b)), descontos: M.map(m => [m.g, m.m, m.o].flatMap(([v, n]) => [r2(v), n])), maisDado: M.map(m => Object.entries(m.p).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c, v]) => [s.nomes[c]?.[0] ?? c, r2(v)])), reajustes: reajustes(s)}
  };
}
