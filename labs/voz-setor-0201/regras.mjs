// Voz por setor, a voz oficial desde 02/01/2027. Regras puras: recebem a leitura e a memória do aparelho e
// devolvem no máximo UMA frase. Cada setor ouve só o que é trabalho dele:
//   caixa    → pausar só a praça ou a loja / ainda não / reabrir, praça que encheu ou que pode voltar, pedido pronto com motoboy na loja
//   delivery → pedido que ficou para trás com motoboy esperando, pedido cancelado, alergia
// Princípios: fala quando muda, não enquanto dura; só fala o que dá para conferir olhando; nunca diz de quem é a culpa.
export const SETORES = Object.freeze(['caixa', 'delivery']);
export const REGRAS = Object.freeze({
  INTERVALO_MS: 20000,                    // nunca duas frases em menos de 20 s
  // caixa: pedido pronto E motoboy na loja, os dois juntos, há 8 min; lembra uma vez aos 15. A voz de 19/12 contava só o
  // tempo do motoboy, então falava no segundo em que o pedido ficava pronto.
  ENTREGAR: [8, 15],
  // caixa: a praça avisada esvaziou, e 8 pedidos seguidos entraram sem nada dela em 12 min ou mais: parece pausada
  PRACA_VOLTA: Object.freeze({ PARADA_MIN: 12, PEDIDOS_SEM: 8, ESQUECE_MIN: 90 }),
  // delivery: um pedido está travando a saída
  TRAVADO: Object.freeze({
    MOTOBOY_MIN: 15,                      // o motoboy já espera na loja há 15 min …
    IDADE_MIN: 30,                        // … por um pedido com 30 min ou mais de cozinha, fora do prazo …
    PASSADO_POR: 3, PASSADO_PARTE: 0.1,   // … que 3 pedidos mais novos já passaram (ou 1 a cada 10 da fila, se for mais)
    FOLGA_MIN: 5,                         // "mais novo" = entrou 5 min ou mais depois dele
    CADA_MS: 20 * 60000,                  // e, mesmo assim, um pedido a cada 20 min
  }),
  CANCELADO_MS: 10 * 60000,               // delivery: cancelamento registrado há até 10 min, de pedido que estava na cozinha
  SUMIU_MS: 3 * 60000,
  ESQUECE_MS: 3 * 3600000,
  MAX_NUMEROS: 3,
});
export const PRACAS = Object.freeze({ combinados: 'Combinados', duplas: 'Duplas', enrolados: 'Enrolados', cozinha_quentes: 'Cozinha', enrolados_quentes: 'Sushi Quentes' });
const LOJA_CHEIA = ['pausar', 'acima', 'segurar'];   // estados em que o termômetro pede a loja pausada

const par = p => p[0] === '0' ? 'zero ' + p[1] : p;
export const ifoodFalado = c => /^\d{4}$/.test(String(c)) ? 'iFood ' + par(String(c).slice(0, 2)) + ', ' + par(String(c).slice(2)) : 'iFood ' + String(c ?? '').split('').join(' ');
const pedido = o => o.seq != null ? 'Comanda ' + Number(o.seq) : ifoodFalado(o.code);
const lista = v => v.length < 2 ? v.join('') : v.slice(0, -1).join(', ') + ' e ' + v.at(-1);
const curto = key => key.slice(0, 16), minutos = ms => ms * 60000;
const vazia = () => ({ vistos: {}, entrou: {}, dito: {}, ultimo: 0, travadoEm: 0, juntos: {}, loja: null, ainda: null, encheu: {}, volta: {} });

/** Acompanha a cozinha de uma leitura para outra: quem entrou, quem já saiu, quando cada praça recebeu o último pedido. */
export function lembrar(mem0, prod, now) {
  const m = { ...vazia(), ...mem0 }, vistos = {}, entrou = { ...m.entrou }, aqui = new Set();
  for (const o of prod) {
    if (!Number.isFinite(o.minutes)) continue;
    const id = curto(o.key), t0 = m.vistos[id]?.t0 ?? now - minutos(o.minutes); aqui.add(id);
    vistos[id] = { t0, code: o.code, seq: o.sequence, saiu: null };
    for (const i of o.items ?? []) entrou[i.station] = Math.max(entrou[i.station] ?? 0, t0);
  }
  for (const [id, v] of Object.entries(m.vistos)) if (!aqui.has(id) && now - v.t0 < REGRAS.ESQUECE_MS) vistos[id] = { ...v, saiu: v.saiu ?? now };
  return { ...m, vistos, entrou, encheu: { ...m.encheu }, volta: { ...m.volta } };
}
/** Quantos pedidos que entraram depois deste já saíram da cozinha. */
export function passadoPor(mem, id) {
  const eu = mem.vistos[id]; if (!eu) return 0;
  return Object.values(mem.vistos).filter(v => v.saiu !== null && !v.cancelado && v.t0 >= eu.t0 + minutos(REGRAS.TRAVADO.FOLGA_MIN)).length;
}
/** A praça parou de receber pedido enquanto a loja continuou recebendo? */
export function parecePausada(mem, praca, now) {
  const ultimo = mem.entrou[praca], V = REGRAS.PRACA_VOLTA; if (!ultimo) return false;
  return now - ultimo >= minutos(V.PARADA_MIN) && Object.values(mem.vistos).filter(v => v.t0 > ultimo).length >= V.PEDIDOS_SEM;
}

function doCaixa(e, mem, diz) {
  const { now, loja: r, praca: a } = e, al = e.alvo ?? { pracas: [], cheias: [], vazias: [], itens: {} }, nomes = v => lista(v.map(p => PRACAS[p]));
  if (r && r.minutos != null && r.turno === 'jantar') {
    const antes = mem.loja, cheia = ['pausar', 'acima'].includes(r.estado); mem.loja = r.estado;
    // a entrada voltou com a cozinha ainda cheia
    if (antes === 'segurar' && cheia && r.fila > 32) mem.ainda = now;
    else if (!cheia || now - mem.ainda > minutos(3)) mem.ainda = null;
    if (r.estado === 'pausar') {
      // só uma ou duas praças estão cheias: pausar elas, não a loja inteira
      const so = al.pracas, junto = a ? { junto: ['praca:' + a.praca + ':' + a.desde] } : {};
      if (so.length) { diz('pausar:' + r.desde, 'Hora de pausar só ' + lista(so.map(p => PRACAS[p] + ', ' + al.itens[p] + ' itens')) + '. As outras praças estão abaixo do limite.', junto); for (const p of so) mem.encheu[p] = true; }
      else diz('pausar:' + r.desde, 'Hora de pausar a loja. Pedido novo leva uns ' + Math.round(r.minutos) + ' minutos.' + (al.cheias.length ? ' Praças cheias: ' + nomes(al.cheias) + '.' : ''), junto);
    }
    if (mem.ainda) diz('ainda:' + mem.ainda, 'Ainda não é hora de reabrir. São ' + r.fila + ' pedidos na cozinha.');
    // o termômetro passa de "pausar" para "acima" depois de 15 min: um lembrete, se continua entrando e não está descendo
    else if (r.estado === 'acima' && mem.dito['pausar:' + r.desde] && r.sem_entrada < 8 && r.tendencia !== 'descendo') diz('lembrete:' + r.desde, 'A cozinha continua cheia, com ' + r.fila + ' pedidos. Hora de pausar a loja.');
    if (r.estado === 'voltar' && r.foco) diz('reabrir:' + r.desde, 'Pode reabrir a loja.');
    if (a) {
      mem.encheu[a.praca] = true;
      if (a.foco && !['pausar', 'segurar', 'voltar'].includes(r.estado)) diz('praca:' + a.praca + ':' + a.desde, 'Praça ' + PRACAS[a.praca] + ' encheu: ' + a.itens + ' itens. Conferir se precisa pausar só ela.');
    }
    for (const p of Object.keys(mem.encheu)) { if (a?.praca === p) delete mem.volta[p]; else if (!e.alvo || al.vazias.includes(p)) { mem.volta[p] = now; delete mem.encheu[p]; } }
    for (const [p, em] of Object.entries(mem.volta)) {
      if ((mem.entrou[p] ?? 0) > em || now - em > minutos(REGRAS.PRACA_VOLTA.ESQUECE_MIN)) delete mem.volta[p];
      else if (!LOJA_CHEIA.includes(r.estado) && parecePausada(mem, p, now)) diz('volta:' + p + ':' + em, 'Praça ' + PRACAS[p] + ' esvaziou. Se está pausada, pode voltar.');
    }
  }
  // desde quando pedido pronto e motoboy estão os dois na loja (se o aparelho ligou agora, conta a partir de agora)
  const antes = mem.juntos; mem.juntos = {};
  for (const y of [...(e.x?.agir ?? []), ...(e.x?.naLoja ?? [])]) if (y.tipo === 'entregar') mem.juntos[y.code] = antes[y.code] ?? now;
  const g = Object.entries(mem.juntos).map(([code, t]) => ({ code, t, n: REGRAS.ENTREGAR.filter(d => now - t >= minutos(d)).length })).map(y => ({ ...y, key: 'entregar:' + y.code + ':' + y.n }))
    .filter(y => y.n && !mem.dito[y.key]).sort((p, q) => p.t - q.t).slice(0, REGRAS.MAX_NUMEROS);
  if (g.length) diz(g[0].key, lista(g.map(y => ifoodFalado(y.code))) + ': motoboy na loja, pedido pronto. Entregar.', { junto: g.slice(1).map(y => y.key) });
}

function doDelivery(e, mem, diz) {
  const { now } = e, prod = e.prod ?? [], T = REGRAS.TRAVADO;
  // alergia: pronta, mas calada até a leitura da loja mandar o campo `allergy` (hoje só chega "tem observação", sem o texto)
  for (const o of prod) if (o.allergy === true) diz('alergia:' + curto(o.key), pedido({ seq: o.sequence, code: o.code }) + ' tem alergia. Ler a observação.');
  for (const c of e.cancelados ?? []) {
    const iguais = Object.entries(mem.vistos).filter(([, v]) => v.code === c); if (iguais.length !== 1) continue;   // código repetido: não arrisca o número da comanda
    const [id, v] = iguais[0]; mem.vistos[id] = { ...v, cancelado: true };
    // só interessa se ainda estava na cozinha quando saiu da lista
    if (v.saiu === null || now - v.saiu <= REGRAS.SUMIU_MS) diz('cancelado:' + id, (v.seq != null ? pedido(v) + ' cancelada' : 'Pedido ' + pedido(v) + ' cancelado') + '. Pode parar.');
  }
  if (now - mem.travadoEm < T.CADA_MS) return;
  const minimo = Math.max(T.PASSADO_POR, Math.ceil(prod.length * T.PASSADO_PARTE));
  const pior = [...(e.x?.agir ?? []), ...(e.x?.naLoja ?? [])].filter(y => y.tipo === 'esperando' && y.minutos >= T.MOTOBOY_MIN).map(y => ({ y, o: prod.find(o => o.code === y.code) }))
    .filter(({ o }) => o && o.minutes >= T.IDADE_MIN && o.passed > 0 && !mem.dito['travado:' + curto(o.key)] && passadoPor(mem, curto(o.key)) >= minimo).sort((p, q) => q.y.minutos - p.y.minutos)[0];
  if (!pior) return;
  const p = [...new Set((pior.o.items ?? []).map(i => PRACAS[i.station]).filter(Boolean))];
  diz('travado:' + curto(pior.o.key), pedido({ seq: pior.o.sequence, code: pior.o.code }) + ' ficou para trás: motoboy na loja há ' + pior.y.minutos + ' minutos.' + (p.length && p.length < 3 ? ' Conferir ' + lista(p) + '.' : ''), { travado: true });
}

/** O que o setor poderia ouvir agora, do mais importante para o menos.
 *  e = { setor, now, prod: pedidos em preparo, x: modelo da expedição, loja: leitura do termômetro, praca: aviso de praça, cancelados: [código] } */
export function situacoes(e, mem0) {
  const mem = { ...lembrar(mem0, e.prod ?? [], e.now) }, sits = [];
  ({ caixa: doCaixa, delivery: doDelivery })[e.setor]?.(e, mem, (key, frase, mais) => sits.push({ key, frase, ...mais }));
  return { sits, mem };
}

/** No máximo uma frase, e nunca a mesma duas vezes. */
export function decidir(sits, mem, now) {
  if (now - (mem.ultimo ?? 0) < REGRAS.INTERVALO_MS) return { fala: null, mem };
  const s = sits.find(y => !mem.dito[y.key]); if (!s) return { fala: null, mem };
  const dito = { ...mem.dito }; for (const k of [s.key, ...(s.junto ?? [])]) dito[k] = now;
  const [tipo, id] = s.key.split(':');
  return { fala: { tipo, id, frase: s.frase }, mem: { ...mem, dito, ultimo: now, travadoEm: s.travado ? now : mem.travadoEm } };
}

/** Uma volta do aparelho: passa pelos setores que ele ouve, com no máximo uma frase a cada 20 s somando todos.
 *  `dizer(setor, fala)` devolve se a frase saiu mesmo; se não saiu (voz desligada), o aviso não é gasto. Atualiza M. */
export function volta(ouve, e, M, dizer) {
  for (const setor of ouve) {
    const s = situacoes({ ...e, setor }, M[setor]), d = decidir(s.sits, { ...s.mem, ultimo: Math.max(s.mem.ultimo ?? 0, M.ultimo ?? 0) }, e.now), disse = d.fala && dizer(setor, d.fala);
    M[setor] = d.fala && !disse ? s.mem : d.mem; if (disse) M.ultimo = e.now;
  }
}
