// Transforma uma noite gravada (minutos de entrada, pronto e prazo) na mesma leitura que a tela da loja recebe, instante a instante.
// Real: entrada, pronto, praças e prazo, quando a noite tem. SUPOSTO, porque nenhuma noite gravou: a chegada do motoboy.
// Vale o prazo prometido pelo iFood (ele chama o entregador para essa hora); sem prazo, 27 min, a mediana do preparo.
// `adianta`: quantos minutos antes do prazo ele chega. Única medida real que existe: em 06/12, 257 pedidos, o motoboy chegou em
// média 7 min antes do pronto (docs/execution/DECISIONS.md, 06/12). Em 30/12 isso dá adianta = 5.
import { createHash } from 'node:crypto';
const chave = i => createHash('sha256').update('pedido ficticio ' + i).digest('hex');
export const hora = t => Math.floor(t / 60) + 'h' + String(Math.floor(t % 60)).padStart(2, '0');
/** pedidos: [{ r, p, d?, it?: {praca: n} }] em minutos do dia */
export function noite(dia, pedidos, { retirada = 2, semPrazo = 27, adianta = 0 } = {}) {
  const zero = Date.parse(dia + 'T00:00:00-03:00'), ms = t => Math.round(zero + t * 60000);
  const L = [...pedidos].sort((a, b) => a.r - b.r).map((o, i) => { const d = o.d ?? o.r + semPrazo, moto = adianta ? Math.max(o.r + 2, d - adianta) : d; return { ...o, i, key: chave(i), code: String(1000 + i), seq: String(i % 999 + 1).padStart(3, '0'), d, moto, sai: Math.max(o.p, moto) + retirada }; });
  const quadro = t => {
    const now = ms(t), fonte = now - 4000, na = L.filter(o => o.r <= t && o.p > t), pr = L.filter(o => o.p <= t && o.sai > t), int = x => Math.max(0, Math.floor(x));
    const rows = [...na.filter(o => o.moto <= t).map(o => ({ codigo: o.code, entrega_ate: null, etapa: 'em preparo', ha_min: int(t - o.moto), nome: 'Motoboy' })), ...pr.filter(o => o.moto <= t).map(o => ({ codigo: o.code, entrega_ate: null, etapa: 'pronto · entregador na loja', ha_min: int(t - o.moto), nome: 'Motoboy' }))];
    const signals = [...na.filter(o => t - o.d >= 10 || t - o.r >= 35).map(o => ({ codigo: o.code, etapa: 'em preparo', minutos: int(t - o.r), passou_min: t > o.d ? int(t - o.d) : null, pronto_ha_min: null })), ...pr.filter(o => t - o.p >= 10).map(o => ({ codigo: o.code, etapa: 'pronto', minutos: null, passou_min: null, pronto_ha_min: int(t - o.p) }))];
    return { schema: 'deliveryos-real-viewmodels@1', unit: 'ITAIM', demonstracao: false, observed_at: now - 2000,
      production_tv: { authority: false, day: dia, orders: na.map(o => ({ code: o.code, courier: o.moto <= t, hour: null, items: Object.entries(o.it ?? { unknown: 1 }).map(([station, quantity]) => ({ note: false, quantity, sku: null, station })), key: o.key, minutes: int(t - o.r), passed: t > o.d ? int(t - o.d) : null, remaining: t > o.d ? null : int(o.d - t), sequence: o.seq })), reason: null, revision: 1, schema: 'deliveryos-production-tv@1', slots: [], source_at: fonte, status: 'OBSERVED_PARTIAL', unit: 'ITAIM', waiting: na.length },
      motoboys_tv: { authority: false, coverage: 'PARTIAL', rows, schema: 'deliveryos-motoboys-tv@1', signals, source: 'LOCAL_5397_GESTOR_VM', source_at: fonte, unit: 'ITAIM' },
      gestor_status: { authority: false, coverage: 'ACTIVE_ROWS_RECONCILED', source: 'LOCAL_5397_GESTOR_VM', source_at: fonte, unit: 'ITAIM', schema: 'deliveryos-gestor-status@1', preparo: na.length, prontos: pr.length, rota: 0, aceite: 0, chegada: rows.length, ativos: na.length + pr.length },
      delivery: { status: 'OBSERVED_PARTIAL', orders: L.filter(o => o.r <= t).map(o => ({ codigo_curto: o.code, gestor: o.cancelado <= t ? { estado: 'TERMINAL_RECORDED', evento: 'CANCELLED', em: ms(o.cancelado), classe: 'correspondencia_comprovada' } : { estado: 'UNKNOWN', evento: null, em: null, classe: null } })) } };
  };
  return { pedidos: L, quadro, ms };
}
/** Sexta 12/06/2026, a noite real que já está no repositório (sem praças, sem prazo). */
export async function noite1206() {
  globalThis.window = {}; const { createRequire } = await import('node:module'); createRequire(import.meta.url)('../../../prototipos/parados-agora/night_data.js');
  const N = globalThis.window.NIGHT; return noite('2026-06-12', (Array.isArray(N) ? N : N.orders ?? N.pedidos).filter(o => !o.c && o.p != null).map(o => ({ r: o.r, p: o.p })));
}
/** Noite em CSV fora do Git: entrada,pronto,prazo,último,praças (ex.: 1190.9,1217.8,1209.9,1231.7,E6H2Q1). */
export function noiteCsv(dia, texto, op) {
  const S = { C: 'combinados', D: 'duplas', E: 'enrolados', Q: 'cozinha_quentes', H: 'enrolados_quentes', B: 'bar_bebidas', M: 'montagem_outros', '?': 'unknown' };
  return noite(dia, texto.trim().split('\n').map(l => { const [r, p, d, , c] = l.split(','), it = {}; for (const m of (c ?? '').matchAll(/([A-Z?])(\d+)/g)) it[S[m[1]]] = +m[2]; return { r: +r, p: p === '' ? null : +p, d: +d, it: Object.keys(it).length ? it : undefined }; }).filter(o => o.p != null), op);
}
