import {agora as __agoraLeitura} from './relogio-leitura.js';
// Prazos com lista carregada (revisão 06/12-e).
// Cada prazo só conta como "atingido" com evidência recente do próprio pedido: evento do iFood há até 180 s ou cache
// do Gestor com até 90 s (`prazoVisivel`). Numa lista carregada, que não mudou e vale pela reobservação do leitor,
// essa evidência envelhece; o pedido vencido escorrega para "a conferir" e a tela mostraria "Prazo atingido · 0",
// calando um risco.
// Regra: com a lista carregada, classifica como estava no instante da leitura da lista (evidência válida ali) e põe
// em "Prazo atingido · conferir" o que venceu desde então; "Próximos 5 min" é recalculado com a hora atual. A regra
// de evidência não é afrouxada: nada sai de "a conferir" por causa disto, e pronto registrado continua pronto.
import {consultaPrazos} from './consulta-prazos-v124.js';
export function prazosNaVigencia(d, n = __agoraLeitura()) {
  const vg = d?.vigencia?.carregada === true && Number.isSafeInteger(d.vigencia.lista_capturada_em) ? d.vigencia : null;
  if (!vg) return consultaPrazos(d, n);
  const t0 = Math.min(n, vg.lista_capturada_em + 3000);
  const p = consultaPrazos({ ...d, latest_observed_at: Math.min(d.latest_observed_at, t0) }, t0);
  if (!p) return null;
  const pendentes = [...p.groups.VENCIDO, ...p.groups.PROXIMO, ...p.groups.FUTURO];
  p.groups.VENCIDO = pendentes.filter(o => o.deadline !== null && o.deadline <= n);
  p.groups.PROXIMO = pendentes.filter(o => o.deadline !== null && o.deadline > n && o.deadline - n <= 300000);
  p.groups.FUTURO = pendentes.filter(o => o.deadline !== null && o.deadline - n > 300000);
  for (const k of ['VENCIDO', 'PROXIMO', 'FUTURO']) p.groups[k].sort((a, b) => a.deadline - b.deadline || a.ref.localeCompare(b.ref));
  const by = new Map();for (const o of p.groups.VENCIDO) for (const k of o.stations) by.set(k, (by.get(k) ?? 0) + 1);
  p.byStation = [...by].map(([station, count]) => ({ station, count })).sort((a, b) => b.count - a.count || a.station.localeCompare(b.station));
  p.na_leitura_de = vg.lista_capturada_em;
  return p;
}
