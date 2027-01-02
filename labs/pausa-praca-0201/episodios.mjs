// Aprender com cada pausa (02/01/2027). Sem botão e sem ninguém anotar: a pausa aparece na própria lista de pedidos.
//   · episódio = uma praça (ou a loja) chegou ao ponto de pausar, ou parou de receber pedido estando cheia
//   · o que se guarda: quanto tinha, se parou de receber pedido (só ela ou a loja toda) e em quantos minutos esvaziou
//   · os episódios em que ninguém pausou valem tanto quanto os outros: são a comparação
// "Parece pausada" é dedução: a loja seguiu recebendo e ela não. Episódio com leitura perdida no meio não entra na conta.
import { lembrar, parecePausada, PRACAS } from '../voz-setor-0201/regras.mjs';
export const REGRAS = Object.freeze({ DURA_MIN: 60, DECIDE_MIN: 30, BURACO_MIN: 5, FOLGA: 0.75, LOJA_SEM: 10, LOJA_FILA: 20, MINIMO: 3, ACASO: 0.02, VISTOS: 20, GUARDA_DIAS: 90 });
const MIN = 60000, mediana = v => { const a = [...v].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
export const novo = () => ({ dia: null, mem: {}, ult: null, hist: [], ped: {}, abertos: {}, espera: {} });
/** A praça parou mesmo, ou só não foi pedida? Conta a parte dela na noite: a chance de tantos pedidos seguidos sem ela tem de ser menor que 2%. */
export function parou(s, p, now) {
  if (!parecePausada(s.mem, p, now)) return false;
  const ate = s.mem.entrou[p], antes = Object.values(s.ped).filter(x => x.t <= ate), depois = Object.values(s.ped).length - antes.length;
  return antes.length >= REGRAS.VISTOS && (1 - antes.filter(x => x.p.includes(p)).length / antes.length) ** depois <= REGRAS.ACASO;
}

/** e = { now, dia, prod, r: leitura do termômetro, a: aviso de praça, al: P.alvo(...), L: limites } → episódios que terminaram agora. Atualiza s. */
export function passo(s, e) {
  const { now, r, a, al, L } = e, fim = [], jantar = r?.turno === 'jantar' && r.minutos != null;
  const fecha = (alvo, porque) => { const { viu, ...x } = s.abertos[alvo]; if (porque) x.buraco = true; fim.push(x); delete s.abertos[alvo]; if (x.calmou === null) s.espera[alvo] = true; };
  if (!jantar || s.dia !== e.dia) { for (const k of Object.keys(s.abertos)) fecha(k, 'acabou antes'); if (s.dia !== e.dia || r?.turno) Object.assign(s, novo(), { dia: e.dia }); if (!jantar) return fim; }
  if (s.ult !== null && now - s.ult > REGRAS.BURACO_MIN * MIN) { for (const x of Object.values(s.abertos)) x.buraco = true; s.hist = []; }
  s.ult = now; s.mem = lembrar(s.mem, e.prod, now);
  for (const o of e.prod) { const id = o.key.slice(0, 16); if (!s.ped[id] && s.mem.vistos[id]) s.ped[id] = { t: s.mem.vistos[id].t0, p: [...new Set((o.items ?? []).map(i => i.station))] }; }
  s.hist = [...s.hist.filter(h => now - h.t <= 45 * MIN), { t: now, itens: al.itens, fila: r.fila, min: r.minutos }];
  const em = t => s.hist.findLast(h => h.t <= t + MIN) ?? null;
  const abre = (alvo, t, aviso) => {
    if (s.abertos[alvo]) { s.abertos[alvo].aviso ||= aviso; return; }
    if (s.espera[alvo]) return; const h = em(t); if (!h) return;   // a mesma lotação não conta duas vezes
    s.abertos[alvo] = { dia: e.dia, alvo, em: t, aviso, itens: alvo === 'loja' ? null : h.itens[alvo], fila: h.fila, min: Math.round(h.min), pausa: null, calmou: null, depois: null, buraco: false };
  };
  const calma = k => k === 'loja' ? r.minutos <= 33 && r.fila <= 32 : al.itens[k] <= L[k] * REGRAS.FOLGA;
  for (const k of Object.keys(s.espera)) if (calma(k)) delete s.espera[k];
  // 1. alguém foi avisado
  if (r.estado === 'pausar') { if (al.pracas.length) for (const p of al.pracas) abre(p, now, true); else abre('loja', now, true); }
  else if (a?.foco) abre(a.praca, now, true);
  // 2. pausaram sem aviso: a praça (ou a loja) parou de receber estando cheia
  const fechouLoja = r.sem_entrada >= REGRAS.LOJA_SEM ? now - r.sem_entrada * MIN : null, parada = {};
  for (const p of Object.keys(L)) if (parou(s, p, now)) { parada[p] = s.mem.entrou[p]; const h = em(parada[p]); if (!s.abertos[p] && h && h.itens[p] >= L[p] * REGRAS.FOLGA) abre(p, parada[p], false); }
  if (fechouLoja !== null && !s.abertos.loja && em(fechouLoja)?.fila >= REGRAS.LOJA_FILA) abre('loja', fechouLoja, false);
  // 3. o que aconteceu
  for (const [k, x] of Object.entries(s.abertos)) {
    const ha = (now - x.em) / MIN, de = fechouLoja ?? (k === 'loja' ? null : parada[k]) ?? null;
    if (!x.pausa && de !== null && de >= x.em - 10 * MIN && de <= x.em + REGRAS.DECIDE_MIN * MIN) x.pausa = { quem: fechouLoja !== null ? 'loja' : 'praca', de: Math.round((de - x.em) / MIN), ate: null };
    if (x.pausa && x.pausa.ate === null) { const volta = x.pausa.quem === 'loja' ? now - r.sem_entrada * MIN : s.mem.entrou[k]; if (volta > x.em + (x.pausa.de + 1) * MIN) x.pausa.ate = Math.round((volta - x.em) / MIN); }
    if (x.calmou === null && calma(k)) x.calmou = Math.max(0, Math.round(ha));
    if (x.depois === null && ha >= 20) x.depois = Math.round(r.minutos);
    if (ha >= REGRAS.DURA_MIN || x.calmou !== null && (x.pausa ? x.pausa.ate !== null : ha >= REGRAS.DECIDE_MIN)) fecha(k);
  }
  return fim;
}

/** Junta os episódios por praça (ou loja) e pelo que foi feito. Quem não esvaziou em 60 min conta como 60. */
export function resumo(eps) {
  const g = {};
  for (const x of eps) { if (x.buraco) continue; const fez = x.pausa?.quem ?? 'nada'; ((g[x.alvo] ??= {})[fez] ??= []).push(x.calmou ?? REGRAS.DURA_MIN); }
  return Object.fromEntries(Object.entries(g).map(([k, y]) => [k, Object.fromEntries(Object.entries(y).map(([f, v]) => [f, { n: v.length, min: Math.round(mediana(v)) }]))]));
}
const vezes = n => n === 1 ? '1 vez' : n + ' vezes';
/** O que já se viu, em português. Comparação só com 3 casos ou mais de cada lado; antes disso, diz que ainda está juntando. */
export function contar(alvo, res) {
  const y = res?.[alvo]; if (!y) return null;
  const nome = alvo === 'loja' ? 'a loja' : 'só ' + PRACAS[alvo], parte = { praca: 'pausando ' + nome, loja: 'pausando a loja toda', nada: 'sem pausar' }, tem = ['praca', 'loja', 'nada'].filter(f => y[f]);
  const bons = tem.filter(f => y[f].n >= REGRAS.MINIMO), total = tem.reduce((n, f) => n + y[f].n, 0), quem = alvo === 'loja' ? 'A cozinha' : PRACAS[alvo];
  if (bons.length < 2) return { pronto: false, texto: quem + ' encheu ' + vezes(total) + ' (' + tem.map(f => parte[f] + ' ' + y[f].n).join(', ') + '). Ainda é pouco para comparar.' };
  return { pronto: true, texto: quem + ' esvaziou em uns ' + bons.map(f => y[f].min + ' min ' + parte[f] + ' (' + vezes(y[f].n) + ')').join(', e em ') + '.' };
}
