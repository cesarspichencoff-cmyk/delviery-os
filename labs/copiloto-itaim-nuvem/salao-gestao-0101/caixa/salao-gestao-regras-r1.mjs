// Salão · regras do dia (r1, 01/01/2027). Funções puras: linhas cruas do caixa → o dia pronto para a nuvem.
// Roda no caixa (coletor) e no laboratório (testes e história). Não lê banco, não grava, não envia.
//
// Duas caixas separadas, de propósito:
//   operacao = mesas, pessoas, itens, horários e quem lançou. Nenhum R$.
//   gestao   = R$, descontos, cancelados, venda por login e contas sem cobrar. Só dono e gerência recebem (quem decide é a nuvem).
// Mais o ritmo: uma linha curta por mesa paga, para comparar com as mesas abertas dos próximos dias.
// Nunca entra: nome de cliente, CPF, nem o texto livre do motivo (só o código da lista oficial).
//
// Horas viajam como minutos desde as 00h do dia de trabalho (23h49 = 1429; 00h20 da madrugada = 1460).

export const MESA_SEM_LUGAR = 100;          // de 100 para cima a conta não tem mesa física: equipe, casa e encomenda
export const INICIO = 600, MEIA = 30, FAIXAS = 32;   // curva de meia em meia hora, das 10h às 02h
const PRACA = {BAR: 'B', BALCAOSUSHI1: '1', BALCAOSUSHI2: '2', COZINHA: 'C'};
export const pracaDe = (a, b) => PRACA[a] ?? PRACA[b] ?? '';

/** Grupo do produto pela árvore de produtos do próprio caixa. Vale para a premiação: dr, sa, vi, ce e de contam; na e cf não.
 *  dr caipirinha e drinque (com e sem álcool) · sa saquê · vi vinho e espumante · ce cerveja · de destilado e licor
 *  na água, refrigerante, suco, energético e rolha · cf café e chá · so sobremesa · co comida */
export function familia(arvore, impressora = '') {
  const a = String(arvore ?? ''), g = a.slice(0, 4), q = a[4];
  if (g === '2001') return a !== '2001019800' && /[1-4]/.test(q) ? 'dr' : 'na';
  if (g === '2000' || g === '8210') return 'de';
  if (g === '8001') return q === '0' ? 'na' : 'cf';
  if (g === '8002') return 'cf';
  if (g === '8050') return 'ce';
  if (/^810/.test(a)) return 'vi';
  if (/^815/.test(a)) return 'sa';
  if (/^820/.test(a) || g === '9990') return 'so';
  return g === '8000' || impressora === 'BAR' ? 'na' : 'co';
}
export const PREMIA = new Set(['dr', 'sa', 'vi', 'ce', 'de']);
const LETRA = f => PREMIA.has(f) ? 'b' : ({na: 'n', cf: 'c', so: 's'})[f] ?? 'p';   // como o lançamento viaja: p3b2 = 3 comidas e 2 bebidas que premiam

const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
const num = x => Number.isFinite(Number(x)) ? Number(x) : 0;
const limpo = (s, n = 60) => String(s ?? '').replace(/\s+/g, ' ').replace(/[<>"&]/g, '').trim().slice(0, n);
const diaMs = d => Date.parse(d + 'T00:00:00Z');
/** 'AAAA-MM-DDTHH:MM:SS' (hora local do caixa) → minutos desde as 00h de `dia`. */
export const minuto = (s, dia) => {
  const m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(s ?? '');
  return m ? Math.round((diaMs(m[1]) - diaMs(dia)) / 60000) + Number(m[2]) * 60 + Number(m[3]) : null;
};
export const turnoDe = min => min < 1020 ? 'almoco' : 'jantar';     // 17h separa: depois do almoço e depois das 23h também contam
const mediana = xs => {if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), k = s.length >> 1; return Math.round(s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2);};

// Categoria de cada motivo oficial do Teknisa (grupo 03), pelo código. Código novo cai na leitura do nome e, se não der, em "outros".
const CAT = {'90': 'cortesia', '91': 'aniversario', '98': 'equipe', '60': 'equipe', '40': 'parceria', '50': 'parceria', '89': 'parceria',
  '78': 'permuta', '82': 'permuta', '83': 'permuta', '84': 'permuta', '85': 'permuta', '79': 'casa', '80': 'casa', '81': 'casa', '94': 'casa',
  '95': 'casa', '96': 'casa', '97': 'casa', '92': 'marketing', '93': 'marketing', '86': 'delivery', '87': 'delivery', '99': 'teste', '?': 'fora', '': 'sem'};
export function categoria(cod, rotulo = '') {
  if (Object.hasOwn(CAT, cod ?? '')) return CAT[cod ?? ''];
  const r = String(rotulo).toUpperCase();
  return /PERMUTA/.test(r) ? 'permuta' : /DELIVERY/.test(r) ? 'delivery' : /CORTESIA/.test(r) ? 'cortesia' : /ANIVERS/.test(r) ? 'aniversario'
    : /FUNCION/.test(r) ? 'equipe' : /CONSUMO/.test(r) ? 'casa' : 'outros';
}

/** Horário de cada item vendido. Quase todo item traz a hora em que foi lançado; para os que não trazem, procura no histórico
 *  da comanda o que sobrou do mesmo produto. O que foi cancelado ou retirado não conta. */
function pedidosVendidos(vendidos, historico) {
  const fica = new Map(), chave = (p, t) => p + '|' + t, out = [], falta = [];
  for (const [p, q, t] of historico) fica.set(chave(p, t), (fica.get(chave(p, t)) ?? 0) + q);
  for (const [p, q, t, quem] of vendidos) if (t) {out.push([p, q, t, quem]); const k = chave(p, t); if (fica.has(k)) fica.set(k, fica.get(k) - q);} else falta.push([p, q, quem]);
  const sobra = historico.map(([p, , t]) => [p, t]).filter(([p, t], n, a) => a.findIndex(x => x[0] === p && x[1] === t) === n).sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0), semHora = [];
  for (const [p, q, quem] of falta) {
    let r = q; for (const [pp, t] of sobra) {const k = chave(p, t); if (pp !== p || r <= 0.0001 || !((fica.get(k) ?? 0) > 0.0001)) continue; const usa = Math.min(r, fica.get(k)); fica.set(k, fica.get(k) - usa); r -= usa; out.push([p, usa, t, quem]);}
    if (r > 0.0001) semHora.push([p, r, quem]);
  }
  return {pedidos: out, semHora};
}

/**
 * l = linhas da consulta (contas, itens, pedidos, cancelados, retirados, abertas, itens_abertos, produtos, logins, motivos), de um ou mais dias.
 * dia = dia de trabalho. hoje = true quando é o dia em curso (só nele as contas abertas entram).
 */
export function montarDia(l, dia, {agora = Date.now(), hoje = false} = {}) {
  const prod = new Map(l.produtos.map(p => [p[0], {nome: limpo(p[1], 48), praca: pracaDe(p[2], p[3]), fam: familia(p[4], p[2])}]));
  const P = c => prod.get(c) ?? {nome: 'Produto ' + limpo(c, 14), praca: '', fam: 'co'}, nomes = new Map((l.logins ?? []).map(x => [x[0], limpo(x[1], 24)]));
  const contas = l.contas.filter(c => String(c[2]).slice(0, 10) === dia), porVenda = new Map(contas.map(c => [c[0], c]));
  const grupo = (linhas, chave = 0) => {const m = new Map(); for (const x of linhas) {if (!m.has(x[chave])) m.set(x[chave], []); m.get(x[chave]).push(x);} return m;};
  const itens = grupo(l.itens.filter(i => porVenda.has(i[0]))), hist = grupo(l.pedidos ?? []);

  const op = {contas: [], garcons: [], abertas: [], pedidos: [], lanc: [], fluxo: {}, produtos: [], semHora: 0};
  const ge = {bebidas: [], vendido: [], familias: [], valores: [], descontos: [], cancelados: [], retirados: {n: 0, valor: 0, olhar: []}, semCobrar: [], motivos: {}, anuladas: 0};
  const usados = new Set(), tot = new Map(), gente = new Set(), porLanc = new Map(), beb = new Map(), vend = new Map(), porFam = new Map();
  const quemE = c => {const k = /^\d{1,6}$/.test(c ?? '') ? c : ''; if (k) gente.add(k); return k;};
  // Um lançamento é tudo que o mesmo login mandou para a mesma conta no mesmo minuto.
  const lanca = (ref, min, quem, cod, q) => {const k = ref + '|' + min + '|' + quem, x = porLanc.get(k) ?? [ref, min, quem, {}], f = LETRA(P(cod).fam); x[3][f] = (x[3][f] ?? 0) + q; porLanc.set(k, x);};
  const vendeu = (quem, cod, q, valor) => {
    const v = vend.get(quem) ?? [quem, 0, 0]; v[1] += q; v[2] += valor; vend.set(quem, v);
    const f = P(cod).fam; if (!PREMIA.has(f)) return; const k = quem + '|' + f, b = beb.get(k) ?? [quem, f, 0, 0]; b[2] += q; b[3] += valor; beb.set(k, b);
  };
  const somaFluxo = (praca, min, q) => {
    const k = Math.floor((min - INICIO) / MEIA); if (k < 0 || k >= FAIXAS) return;
    (op.fluxo[praca || '?'] ??= Array(FAIXAS).fill(0))[k] += q;
  };
  const contaProduto = (cod, min, q) => {const t = tot.get(cod) ?? [0, 0]; t[min !== null && turnoDe(min) === 'almoco' ? 0 : 1] += q; tot.set(cod, t);};

  for (const c of contas) {
    const [venda, rest, , mesa, pessoas, , abre, pede, paga, total, servico, mexido, situacao, fechou] = c;
    if (situacao === 'C') {ge.anuladas++; continue;}
    const its = itens.get(venda) ?? [], ref = String(Number(rest) || rest), fisica = mesa < MESA_SEM_LUGAR;
    const {pedidos, semHora} = pedidosVendidos(its.map(i => [i[1], num(i[2]), i[7] ?? null, i[6] ?? '']), (hist.get(rest) ?? []).map(h => [h[1], num(h[2]), h[3]]));
    const ab = minuto(abre, dia), mins = pedidos.map(p => minuto(p[2], dia)).filter(x => x !== null);
    op.contas.push([ref, mesa, num(pessoas), ab, minuto(pede, dia), minuto(paga, dia), r2(its.reduce((s, i) => s + num(i[2]), 0)), new Set(mins).size, mins.length ? Math.max(...mins) : ab, quemE(fechou)]);
    for (const i of its) {
      const valor = num(i[2]) * num(i[3]) - num(i[4]); vendeu(quemE(i[6]), i[1], num(i[2]), valor);
      if (fisica) {const f = P(i[1]).fam, t = turnoDe(ab) === 'almoco' ? 'a' : 'j', x = porFam.get(f + t) ?? [f, t, 0, 0]; x[2] += num(i[2]); x[3] += valor; porFam.set(f + t, x);}
    }
    if (fisica) {
      for (const [cod, q, t, quem] of pedidos) {const m = minuto(t, dia) ?? ab; somaFluxo(P(cod).praca, m, q); contaProduto(cod, m, q); lanca(ref, m, quemE(quem), cod, q);}
      for (const [cod, q] of semHora) {op.semHora = r2(op.semHora + q); contaProduto(cod, ab, q);}
    }
    const desc = r2(its.reduce((s, i) => s + num(i[4]), 0));
    ge.valores.push([ref, r2(total), r2(servico), desc, mexido ? 1 : 0]);
    for (const i of its) if (num(i[4]) > 0) {ge.descontos.push([ref, mesa, minuto(paga, dia), limpo(i[1], 14), P(i[1]).nome, num(i[2]), r2(i[3]), r2(i[4]), String(i[5] ?? '')]); usados.add('03|' + (i[5] ?? ''));}
  }
  const ref = v => {const c = porVenda.get(v); return [String(Number(c[1]) || c[1]), c[3], minuto(c[8], dia)];};
  for (const x of l.cancelados.filter(x => porVenda.has(x[0]))) {
    const [r, mesa, paga] = ref(x[0]), m = minuto(x[4], dia);
    ge.cancelados.push([r, mesa, m, limpo(x[1], 14), P(x[1]).nome, num(x[2]), r2(x[3]), String(x[5] ?? ''), x[6] ? 1 : 0, m !== null && paga !== null ? paga - m : null]); usados.add('02|' + (x[5] ?? ''));
  }
  // Tirado da conta antes de fechar: o Teknisa não guarda hora, motivo nem supervisor. Só vira "olhar" o que não parece troca.
  for (const [v, xs] of grupo(l.retirados.filter(x => porVenda.has(x[0])))) {
    const [r, mesa, paga] = ref(v), soma = r2(xs.reduce((s, x) => s + num(x[2]) * num(x[3]), 0)), pago = num(porVenda.get(v)[9]);
    ge.retirados.n += xs.length; ge.retirados.valor = r2(ge.retirados.valor + soma);
    const ficou = new Set((itens.get(v) ?? []).map(i => i[1]));
    const caro = xs.filter(x => num(x[2]) * num(x[3]) >= 100 && !ficou.has(x[1]) && !/^(COMB|SUGESTAO|MENU)/i.test(P(x[1]).nome));
    const porque = [...(caro.length ? ['caro'] : []), ...(soma >= 60 && soma >= 3 * pago ? ['triplo'] : [])];
    if (porque.length) ge.retirados.olhar.push([r, mesa, paga, [...new Set(xs.map(x => P(x[1]).nome))].slice(0, 4).join(', '), soma, porque.join('+')]);
  }
  // Abertas agora. Mesa de hoje entra na operação; conta com pedido aberta há mais de 3 h, sem venda, entra em "sem cobrar".
  const itAb = grupo(l.itens_abertos ?? []);
  if (hoje) for (const a of l.abertas ?? []) {
    const [rest, mesa, pessoas, abre, pede] = a, its = itAb.get(rest) ?? [], r = String(Number(rest) || rest);
    const ab = minuto(abre, dia), mins = its.map(i => minuto(i[5], dia)).filter(x => x !== null), q = r2(its.reduce((s, i) => s + num(i[2]), 0));
    const valor = r2(its.reduce((s, i) => s + num(i[2]) * num(i[3]) - num(i[4]), 0)), idade = (agora - Date.parse(abre + '-03:00')) / 3600e3;
    if (ab >= 0) {
      op.abertas.push([r, mesa, num(pessoas), ab, minuto(pede, dia), q, new Set(mins).size, mins.length ? Math.max(...mins) : null]);
      for (const i of its) op.pedidos.push([r, minuto(i[5], dia) ?? ab, limpo(i[1], 14), num(i[2]), quemE(i[6])]);
      if (mesa < MESA_SEM_LUGAR) for (const i of its) {const m = minuto(i[5], dia) ?? ab; somaFluxo(P(i[1]).praca, m, num(i[2])); contaProduto(i[1], m, num(i[2])); lanca(r, m, quemE(i[6]), i[1], num(i[2]));}
      ge.valores.push([r, valor, null, r2(its.reduce((s, i) => s + num(i[4]), 0)), 0]);
    }
    if (its.length && idade >= 3) ge.semCobrar.push([r, mesa, num(pessoas), String(abre).slice(0, 16).replace('T', ' '), q, valor]);
  }
  for (const [, , cod] of op.pedidos) if (!tot.has(cod)) tot.set(cod, [0, 0]);      // produto pedido só em conta sem mesa: entra com zero, para ter nome
  op.produtos = [...tot].map(([cod, [a, j]]) => [limpo(cod, 14), P(cod).nome, P(cod).praca, r2(a), r2(j), P(cod).fam]).sort((x, y) => (y[3] + y[4]) - (x[3] + x[4]) || (x[1] < y[1] ? -1 : 1));
  for (const k of Object.keys(op.fluxo)) op.fluxo[k] = op.fluxo[k].map(r2);
  op.lanc = [...porLanc.values()].map(([r, m, q, f]) => [r, m, q, Object.keys(f).sort().map(k => k + r2(f[k])).join('')]).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  op.garcons = [...gente].sort().map(c => [c, nomes.get(c) ?? '']);
  ge.bebidas = [...beb.values()].map(([c, f, q, v]) => [c, f, r2(q), r2(v)]).sort(); ge.vendido = [...vend.values()].map(([c, q, v]) => [c, r2(q), r2(v)]).sort(); ge.familias = [...porFam.values()].map(([f, t, q, v]) => [f, t, r2(q), r2(v)]).sort();
  for (const [g, cod, rot] of l.motivos) if (usados.has(g + '|' + cod)) ge.motivos[g + cod] = limpo(rot, 40);
  return {operacao: op, gestao: ge};
}

/** Resumo pequeno do dia, sem R$: serve para comparar dias e desenhar o padrão da casa. Mesa física e conta sem mesa ficam separadas.
 *  ate = minuto da leitura, no dia em curso: a mesa ainda aberta ocupa até agora, não até o fim da noite. */
export function resumir(op, {ate = Infinity} = {}) {
  const fis = op.contas.filter(c => c[1] < MESA_SEM_LUGAR), sem = op.contas.filter(c => c[1] >= MESA_SEM_LUGAR);
  const bloco = xs => ({m: xs.length, p: xs.reduce((s, c) => s + c[2], 0), i: r2(xs.reduce((s, c) => s + c[6], 0)),
    t: mediana(xs.filter(c => c[3] !== null && c[5] !== null).map(c => c[5] - c[3])), e: mediana(xs.filter(c => c[4] !== null && c[5] !== null).map(c => c[5] - c[4]))});
  const mesas = Array(FAIXAS).fill(0), gente = Array(FAIXAS).fill(0), chegou = Array(FAIXAS).fill(0);
  // Ocupação da faixa = o máximo de mesas ao mesmo tempo dentro daquela meia hora (e as pessoas nesse instante).
  const vivas = [...fis.map(c => [c[3], c[5], c[2]]), ...op.abertas.filter(a => a[1] < MESA_SEM_LUGAR).map(a => [a[3], ate + 1, a[2]])].filter(x => x[0] !== null && x[1] !== null);
  for (const [ab, , p] of vivas) {const k = Math.min(FAIXAS - 1, Math.max(0, Math.floor((ab - INICIO) / MEIA))); chegou[k] += p;}
  let pico = [0, null];
  for (let min = INICIO; min < INICIO + FAIXAS * MEIA; min++) {
    let m = 0, g = 0; for (const [a, b, p] of vivas) if (a <= min && min < b) {m++; g += p;}
    const k = Math.floor((min - INICIO) / MEIA); if (m > mesas[k]) mesas[k] = m; if (g > gente[k]) gente[k] = g; if (m > pico[0]) pico = [m, min];
  }
  return {a: bloco(fis.filter(c => turnoDe(c[3]) === 'almoco')), j: bloco(fis.filter(c => turnoDe(c[3]) === 'jantar')), s: bloco(sem), o: mesas, g: gente, n: chegou, pico};
}

/** Totais em R$ do dia. base = valor das contas sem serviço e antes do desconto: é sobre ela que o percentual é calculado. */
export function caixaDoDia(op, ge) {
  const mesaDe = new Map([...op.contas.map(c => [c[0], c[1]])]), fechadas = ge.valores.filter(v => mesaDe.has(v[0]));
  const soma = (f, k) => r2(fechadas.filter(f).reduce((s, v) => s + num(v[k]), 0)), fis = v => mesaDe.get(v[0]) < MESA_SEM_LUGAR, todas = () => true;
  const cat = {}; for (const d of ge.descontos) {const c = categoria(d[8], ge.motivos['03' + d[8]]), onde = d[1] < MESA_SEM_LUGAR ? 0 : 2, x = cat[c] ??= [0, 0, 0, 0]; x[onde]++; x[onde + 1] = r2(x[onde + 1] + d[7]);}
  return {total: soma(todas, 1), servico: soma(todas, 2), desconto: soma(todas, 3), mesas: {total: soma(fis, 1), servico: soma(fis, 2), desconto: soma(fis, 3)}, cat};
}

/** Quem mais lançou na conta; se empatar, quem lançou por último. Vale como "quem atende", conferido contra os lançamentos seguintes. */
export function quemAtende(lancs) {
  const n = new Map(); for (const x of lancs) if (x[2]) n.set(x[2], (n.get(x[2]) ?? 0) + 1); if (!n.size) return '';
  const mx = Math.max(...n.values()); for (let i = lancs.length - 1; i >= 0; i--) if (n.get(lancs[i][2]) === mx) return lancs[i][2]; return '';
}
/** Uma linha por mesa paga: [mesa, pessoas, abriu, pediu a conta, pagou, lançamentos, bebidas que premiam, sobremesa, café, quem atendeu].
 *  Lançamentos, bebidas, sobremesa e café são minutos desde que a mesa abriu. Sem R$ e sem nome: quem atendeu é o código do login. */
export function ritmoDoDia(op) {
  const por = new Map(); for (const x of op.lanc) {if (!por.has(x[0])) por.set(x[0], []); por.get(x[0]).push(x);}
  return op.contas.filter(c => c[1] < MESA_SEM_LUGAR && c[3] !== null && c[5] !== null && c[5] > c[3]).map(([ref, mesa, pessoas, ab, pede, paga]) => {
    const ls = por.get(ref) ?? [], t = f => [...new Set(ls.filter(x => f.test(x[3])).map(x => Math.max(0, x[1] - ab)))];
    return [mesa, pessoas, ab, pede, paga, t(/./), t(/b/), t(/s/)[0] ?? null, t(/c/)[0] ?? null, quemAtende(ls)];
  });
}
