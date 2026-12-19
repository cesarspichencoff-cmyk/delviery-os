// Voz da Tatá · regras por perfil (19/12). Pura e testável: recebe o modelo de expedição (expedicao-agora.js), os pedidos
// da TV de produção e a memória do aparelho; devolve no máximo UMA frase para falar agora e a memória nova.
// Perfis: 'touch' (montagem/expedição), 'caixa', 'tudo' (comportamento original, sem filtro).
export const GOV = Object.freeze({
  INTERVALO_MS: 20000,          // nunca duas falas em menos de 20 s
  JANELA_MS: 120000, MAX_JANELA: 3, // no máximo 3 falas a cada 2 min
  MOTOBOY_LOJA_MIN: 15,         // touch: motoboy na loja há 15 min com o pedido em preparo
  DEGRAUS_MOTOBOY: [15, 25, 35],
  PRONTO_MIN: 10, DEGRAUS_PRONTO: [10, 20],        // caixa: pronto sem motoboy
  ENTREGAR_MIN: 8, DEGRAUS_ENTREGAR: [8, 15],      // caixa: motoboy na loja e pedido pronto, não retirado
  CRITICO_MIN: 15, DEGRAUS_CRITICO: [15, 25, 35],  // caixa: atraso crítico (passou do prazo)
  PRACA_REPETE_MS: 15 * 60000,  // praça sobrecarregada: no máximo 1 vez a cada 15 min, salvo se piorar 2 pedidos
  VOLUME: [60, 70], REARMA_60: 55, REARMA_70: 65, VOLUME_PASSO: 5, VOLUME_REPETE_MS: 10 * 60000,
  MAX_NUMEROS: 3,
  LEITURA_PARADA_MS: 3 * 60000,
});

const seqDe = id => { const m = /Comanda (\d{1,4})\b/.exec(id ?? ''); return m ? Number(m[1]) : null; };
const ifoodDe = (id, code) => { const m = /iFood #?([A-Za-z0-9]{1,12})\b/.exec(id ?? ''); return m ? m[1] : (code ?? null); };
const par = p => p[0] === '0' ? 'zero ' + p[1] : p;
export const ifoodFalado = c => /^\d{4}$/.test(String(c)) ? 'iFood ' + par(String(c).slice(0, 2)) + ', ' + par(String(c).slice(2)) : 'iFood ' + String(c ?? '').split('').join(' ');
const comandaFalada = (id, code) => { const s = seqDe(id); return s !== null ? 'Comanda ' + s : ifoodFalado(ifoodDe(id, code)); };
const lista = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' e ' + xs.at(-1);
const min = n => n === 1 ? '1 minuto' : n + ' minutos';
const degrauDe = (m, degraus) => { let d = -1; degraus.forEach((x, i) => { if (m >= x) d = i; }); return d; };

/** Situações que cada perfil pode falar agora, já com chave estável e degrau. Ordem: mais importante primeiro. */
export function situacoes(x, prod, perfil) {
  const out = [];
  if (!x || perfil === 'tudo') return out;
  const add = (o) => out.push(o);
  const resumoPreparo = Number.isSafeInteger(x.resumo?.preparo) ? x.resumo.preparo : null;
  const atrasos = (prod ?? []).filter(o => (o.passed ?? 0) > 0).length;
  const carregada = x.gargalos?.[0]?.nome ?? (() => {
    const c = new Map(); for (const o of prod ?? []) for (const s of new Set((o.items ?? []).map(i => i.station))) if (s && s !== 'unknown' && s !== 'bar_bebidas') c.set(s, (c.get(s) ?? 0) + 1);
    const top = [...c].sort((a, b) => b[1] - a[1])[0]; const N = {combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',montagem_outros:'Montagem',sobremesa:'Sobremesa'};
    return top ? (N[top[0]] ?? top[0]) : null; })();
  if (perfil === 'caixa') {
    // C3 · atraso crítico pela comanda Teknisa
    for (const o of (prod ?? []).filter(o => (o.passed ?? 0) >= GOV.CRITICO_MIN).sort((a, b) => b.passed - a.passed)) {
      const d = degrauDe(o.passed, GOV.DEGRAUS_CRITICO);
      add({ tipo: 'critico', nivel: 0, key: 'critico:' + o.code, degrau: d, ordem: Number(o.sequence ?? 9999),
        falado: o.sequence ? 'comanda ' + Number(o.sequence) : ifoodFalado(o.code), minutos: o.passed });
    }
    // C2 · motoboy na loja, pedido pronto e não retirado (iFood)
    for (const a of [...(x.agir ?? []), ...(x.naLoja ?? [])].filter(a => a.tipo === 'entregar' && a.minutos >= GOV.ENTREGAR_MIN)) {
      add({ tipo: 'entregar', nivel: 1, key: 'entregar:' + a.code, degrau: degrauDe(a.minutos, GOV.DEGRAUS_ENTREGAR), ordem: 0,
        falado: ifoodFalado(ifoodDe(a.id, a.code)), minutos: a.minutos });
    }
    // C1 · pronto sem motoboy (iFood)
    for (const a of (x.prontos ?? []).filter(a => a.minutos >= GOV.PRONTO_MIN)) {
      add({ tipo: 'pronto', nivel: 2, key: 'pronto:' + a.code, degrau: degrauDe(a.minutos, GOV.DEGRAUS_PRONTO), ordem: 0,
        falado: ifoodFalado(ifoodDe(a.id, a.code)), minutos: a.minutos });
    }
  }
  if (perfil === 'touch') {
    // T1 · motoboy na loja há 15 min com o pedido em preparo, pela sequência Teknisa
    for (const a of [...(x.agir ?? []), ...(x.naLoja ?? [])].filter(a => a.tipo === 'esperando' && a.minutos >= GOV.MOTOBOY_LOJA_MIN)) {
      add({ tipo: 'motoboy', nivel: 1, key: 'motoboy:' + a.code, degrau: degrauDe(a.minutos, GOV.DEGRAUS_MOTOBOY),
        ordem: seqDe(a.id) ?? 9999, falado: comandaFalada(a.id, a.code), minutos: a.minutos });
    }
    // T2 · praça sobrecarregada (concentração dos pedidos no limite do prazo)
    for (const g of x.gargalos ?? []) add({ tipo: 'praca', nivel: 2, key: 'praca:' + g.praca, degrau: g.pedidos, ordem: 0, nome: g.nome, pedidos: g.pedidos });
  }
  // T3/T4 e C4 · volume em preparo (touch e caixa)
  if (resumoPreparo !== null) add({ tipo: 'volume', nivel: 1, key: 'volume', preparo: resumoPreparo, atrasos, carregada, ordem: 0 });
  return out;
}

const frase = {
  motoboy: g => g.length === 1 ? g[0].falado + ': motoboy na loja há ' + min(g[0].minutos) + ', pedido em preparo.'
    : (g.every(x => x.falado.startsWith('Comanda')) ? 'Comandas ' + lista(g.map(x => x.falado.replace('Comanda ', ''))) : lista(g.map(x => x.falado))) + ': motoboy na loja há mais de ' + GOV.MOTOBOY_LOJA_MIN + ' minutos.',
  critico: g => 'Atraso crítico: ' + lista(g.map(x => x.falado)) + (g.length === 1 ? ', ' + min(g[0].minutos) + '.' : '.'),
  entregar: g => lista(g.map(x => x.falado)) + ': motoboy na loja, pedido pronto. Entregar.',
  pronto: g => lista(g.map(x => x.falado)) + ': pronto' + (g.length === 1 ? ' há ' + min(g[0].minutos) : ' há mais de ' + GOV.PRONTO_MIN + ' minutos') + ', sem motoboy.',
  praca: g => 'Praça ' + g[0].nome + ' sobrecarregada: ' + g[0].pedidos + ' pedidos no limite do prazo.',
};

/** Decide a fala de agora. mem é guardada no aparelho (por dia). */
export function decidir(sits, mem0, now) {
  const mem = { falado: {}, historico: [], ultimo: 0, volume: { arm60: true, arm70: true, ultimo70: 0, nivel70: 0 }, ...mem0 };
  mem.volume = { arm60: true, arm70: true, ultimo70: 0, nivel70: 0, ...mem0?.volume };
  const recentes = (mem.historico ?? []).filter(t => now - t < GOV.JANELA_MS);
  const base = { ...mem, historico: recentes };
  // atualiza o rearme do volume mesmo sem falar
  const vol = sits.find(s => s.tipo === 'volume');
  if (vol) { if (vol.preparo < GOV.REARMA_60) base.volume.arm60 = true; if (vol.preparo < GOV.REARMA_70) { base.volume.arm70 = true; base.volume.nivel70 = 0; } }
  if (now - (mem.ultimo ?? 0) < GOV.INTERVALO_MS) return { frase: null, mem: base };
  const cheio = recentes.length >= GOV.MAX_JANELA;
  const novo = s => { const a = mem.falado?.[s.key]; return s.degrau >= 0 && (a === undefined || s.degrau > a); };
  const fala = (texto, marcar, extra = {}) => ({ frase: texto, mem: { ...base, ...extra, falado: { ...base.falado, ...marcar }, historico: [...recentes, now], ultimo: now } });
  // 1. crítico (caixa) passa por cima da janela cheia
  const crit = sits.filter(s => s.tipo === 'critico' && novo(s)).slice(0, GOV.MAX_NUMEROS);
  if (crit.length) return fala(frase.critico(crit), Object.fromEntries(crit.map(s => [s.key, s.degrau])));
  if (cheio) return { frase: null, mem: base };
  // 2. volume 70 / 60
  if (vol) {
    const v = vol.preparo, extra = { volume: { ...base.volume } };
    const passo = v >= 70 ? Math.floor((v - 70) / GOV.VOLUME_PASSO) + 1 : 0;
    if (v >= 70 && (base.volume.arm70 || passo > base.volume.nivel70 || now - base.volume.ultimo70 >= GOV.VOLUME_REPETE_MS)) {
      extra.volume = { ...base.volume, arm70: false, arm60: false, nivel70: Math.max(passo, base.volume.nivel70), ultimo70: now };
      return fala(v + ' pedidos em preparo. Ver se fecha o iFood. ' + (vol.atrasos === 1 ? '1 atrasado' : vol.atrasos + ' atrasados') + (vol.carregada ? '. Mais carregada: ' + vol.carregada : '') + '.', {}, extra);
    }
    if (v >= 60 && v < 70 && base.volume.arm60) { extra.volume = { ...base.volume, arm60: false }; return fala(v + ' pedidos em preparo.', {}, extra); }
  }
  // 3. demais tipos, um grupo por vez, na ordem de importância
  for (const tipo of ['entregar', 'motoboy', 'pronto', 'praca']) {
    let g = sits.filter(s => s.tipo === tipo && (tipo === 'praca' || novo(s)));
    if (tipo === 'praca') g = g.filter(s => { const a = mem.falado?.[s.key], em = mem.falado?.[s.key + '@'] ?? 0; return a === undefined || s.degrau >= a + 2 || now - em >= GOV.PRACA_REPETE_MS && s.degrau > 0; }).slice(0, 1);
    if (!g.length) continue;
    g = g.sort((a, b) => a.ordem - b.ordem).slice(0, GOV.MAX_NUMEROS);
    const marcar = Object.fromEntries(g.map(s => [s.key, s.degrau])); if (tipo === 'praca') marcar[g[0].key + '@'] = now;
    return fala(frase[tipo](g), marcar);
  }
  return { frase: null, mem: base };
}
