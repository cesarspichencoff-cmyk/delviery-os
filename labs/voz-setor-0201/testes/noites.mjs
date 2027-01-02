// Passa noites reais pela voz de hoje (19/12) e pela voz por setor, no mesmo passo da loja: leitura a cada 20 s, decisão a cada 5 s.
//   node testes/noites.mjs --copiloto <labs/copiloto-itaim-nuvem da árvore que está no ar> [--csv 2026-12-30=<arquivo>] [--suposicoes] [--json <saída>]
// Duas coisas são supostas: quando o motoboy chega e, em 12/06, o prazo prometido. Sem --suposicoes, vale a mais favorável à voz
// de hoje. Com ela, roda todas, para ver se a conclusão depende do que foi suposto.
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync } from 'node:fs'; import { resolve } from 'node:path'; import { pathToFileURL } from 'node:url';
import { volta, SETORES } from '../regras.mjs'; import { noite, noite1206, noiteCsv, hora } from './quadro.mjs';
const require = createRequire(import.meta.url), T = require('../termometro/motor.js'), P = require('../termometro/pracas.js');
export const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
/** O que está no ar: o modelo da expedição (a tela) e as regras da voz de 19/12. */
export async function noAr(cop) { const imp = f => import(pathToFileURL(resolve(cop, f)).href); return { modelo: (await imp('assets/surfaces/expedicao-agora.js')).modeloExpedicao, hoje: await imp('voz-perfil-1912/regras.mjs') }; }
const TIPO = [[/^Praça/, 'praça sobrecarregada'], [/^Atraso crítico/, 'atraso crítico'], [/sem motoboy/, 'pronto sem motoboy'], [/Entregar/, 'entregar'], [/motoboy/, 'motoboy esperando'], [/./, 'volume']];
export const dist = F => Object.entries(F.reduce((c, f) => (c[f.tipo] = (c[f.tipo] ?? 0) + 1, c), {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => k + ' ' + n).join(', ') || 'nenhuma';

export function rodar(N, { modelo, hoje }, { de = 1080, ate = 1380, cancelados = () => [] } = {}) {
  const F = { hoje: { delivery: [], caixa: [] }, nova: { delivery: [], caixa: [], tudo: [] } }, M = { delivery: {}, caixa: {}, tudo: {} }, H = { delivery: {}, caixa: {} }, loja = T.novaSessao(), pracas = P.novaSessao(), serie = [];
  for (let n = 0; n < (ate - de) * 3; n++) {
    const t = de + n / 3, v = N.quadro(t), prod = v.production_tv.orders, l = T.doDeliveryOS(v, v.production_tv.source_at), r = T.observar(loja, l), q = P.doDeliveryOS(v), a = P.observar(pracas, { dia: l.dia, t: l.t, ...q }, r), alvo = P.alvo(q);
    if (n % 3 === 0) serie.push({ t, fila: r.fila, min: r.minutos, estado: r.estado });
    for (let k = 0; k < 4; k++) {
      const now = N.ms(t) + k * 5000, x = modelo(v, now); if (!x) throw new Error('leitura recusada pelo contrato às ' + hora(t));
      for (const setor of ['delivery', 'caixa']) {
        const h = hoje.decidir(hoje.situacoes(x, prod, setor === 'delivery' ? 'touch' : 'caixa'), H[setor], now); H[setor] = h.mem;
        if (h.frase) F.hoje[setor].push({ t: t + k / 12, frase: h.frase, tipo: TIPO.find(([re]) => re.test(h.frase))[1] });
      }
      const e = { now, prod, x, loja: r, praca: a, alvo, cancelados: cancelados(t) };
      for (const [quem, ouve] of [['delivery', ['delivery']], ['caixa', ['caixa']], ['tudo', SETORES]]) volta(ouve, e, M[quem], (setor, f) => {
        const c = / (\d+) ficou/.exec(f.frase), o = c && N.pedidos.find(p => +p.seq === +c[1] && p.r <= t && p.p > t);
        F.nova[quem].push({ t: t + k / 12, ...f, ...(quem === 'tudo' && { setor }), ...(o && { resta: o.p - t, levou: o.p - o.r, espera: o.p - o.moto }) }); return true;
      });
    }
  }
  return { ...F, serie };
}
/** 12/06 com um prazo que acompanha a cozinha: o que o termômetro lia `atraso` minutos antes de o pedido entrar. */
export async function sextaComPrazo(atraso) {
  const N = await noite1206(), s = T.novaSessao(), L = [];
  for (let n = 0; n < 1100; n++) { const t = 1075 + n / 3, v = N.quadro(t), r = T.observar(s, T.doDeliveryOS(v, v.production_tv.source_at)); if (r.minutos != null) L.push([t, r.minutos]); }
  const lido = t => L.findLast(([q]) => q <= t)?.[1] ?? 24;
  return noite('2026-06-12', N.pedidos.map(o => ({ r: o.r, p: o.p, d: o.r + Math.max(18, lido(o.r - atraso)) })));
}
if (process.argv[1]?.endsWith('noites.mjs')) {
  const ar = await noAr(arg('--copiloto')), csv = arg('--csv'), todas = process.argv.includes('--suposicoes'), casos = [], sai = {};
  if (csv) {
    const [dia, f] = csv.split('='), texto = readFileSync(f, 'utf8');
    for (const [adianta, como] of [[0, 'motoboy chega na hora prometida'], [5, 'motoboy chega 5 min antes da hora prometida'], [8, 'motoboy chega 8 min antes da hora prometida']]) casos.push([dia, 'Praças e prazos reais; ' + como, async () => noiteCsv(dia, texto, { adianta })]);
  }
  casos.push(['2026-06-12', 'Sem praças; prazo = o que o termômetro lia na hora', () => sextaComPrazo(0)], ['2026-06-12', 'Sem praças; prazo = o que o termômetro lia 30 min antes', () => sextaComPrazo(30)], ['2026-06-12', 'Sem praças; prazo fixo de 27 min', noite1206]);
  const parte = arg('--so'); // um caso só, para rodar em paralelo
  for (const [i, [dia, nome, faz]] of casos.entries()) {
    if (parte != null ? i !== +parte : !todas && casos.findIndex(c => c[0] === dia) !== i) continue;
    const N = await faz(), F = rodar(N, ar), na = N.pedidos.filter(o => o.r >= 1080 && o.r < 1380), espera = na.reduce((a, o) => a + o.p - o.moto, 0) / na.length; sai[dia] ??= F;
    console.log('\n' + dia + ' · ' + nome + ' · ' + na.length + ' pedidos das 18h às 23h, motoboy ' + espera.toFixed(1) + ' min antes do pronto, em média');
    for (const voz of ['hoje', 'nova']) console.log('  ' + voz + ': ' + (F[voz].caixa.length + F[voz].delivery.length) + ' frases · ' + ['caixa', 'delivery'].map(s => s + ' ' + F[voz][s].length + ' (' + dist(F[voz][s]) + ')').join(' · '));
    for (const s of ['caixa', 'delivery']) for (const f of F.nova[s]) console.log('     ' + s.padEnd(9) + hora(f.t), f.frase, f.resta != null ? '  (saiu ' + f.resta.toFixed(0) + ' min depois; levou ' + f.levou.toFixed(0) + ' no total)' : '');
  }
  if (arg('--json')) writeFileSync(arg('--json'), JSON.stringify(sai));
}
