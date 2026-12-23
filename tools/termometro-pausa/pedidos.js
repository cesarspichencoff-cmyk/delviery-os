/* Parser do lote sombra_itaim_2026-12: eventos do observador → um registro por pedido.
   Entrada (fora do Git): data/raw/incoming/sombra_itaim_2026-12/eventos-AAAA-MM-DD.jsonl
   Horas em minutos locais do dia (America/Sao_Paulo, UTC-3 no período).
   Carimbo que a fonte não trouxe fica null. Nada é estimado aqui. */
const fs = require("fs"), path = require("path");
const PASTA = process.env.TERMOMETRO_LOTE || path.join(__dirname, "../../data/raw/incoming/sombra_itaim_2026-12");

const minuto = iso => { const d = new Date(Date.parse(iso) - 3 * 3600e3); return Math.round((d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60) * 100) / 100; };
const PRONTO = new Set(["ready", "awaiting_pickup"]);

function lerDia(arquivo) {
  const P = new Map(), leituras = [], itens = new Map(), fila = new Map(), contagens = [];
  for (const linha of fs.readFileSync(arquivo, "utf8").split("\n")) {
    if (!linha) continue;
    const e = JSON.parse(linha);
    if (e.event === "first_observed") {
      if (P.has(e.key)) continue;
      const t = minuto(e.source_at), p = { ini: null, pronto: null, saiu: null, canc: null, primeiro: e.state, pracas: e.stations || [] };
      if (e.state === "preparing") p.ini = t; else if (PRONTO.has(e.state)) p.pronto = t; else if (e.state === "departed") p.saiu = t; else if (e.state === "cancelled") p.canc = t;
      P.set(e.key, p);
    } else if (e.event === "status_transition") {
      const p = P.get(e.key); if (!p) continue;
      const t = minuto(e.source_at);
      if (PRONTO.has(e.state) && p.pronto === null) p.pronto = t;
      if (e.state === "departed" && p.saiu === null) p.saiu = t;
      if (e.state === "cancelled") p.canc = t;
      if (e.stations && e.stations.length) p.pracas = e.stations;
    } else if (e.event === "snapshot_summary") { leituras.push(minuto(e.source_at)); fila.set(e.source_at, e.in_preparation); }
    else if (e.event === "contexto_v85" && e.valid) contagens.push(e);
  }
  // Itens em preparo por praça: a mesma soma que a bolinha da tela mostra. Até 30/11 o observador contava só os 30
  // primeiros pedidos da fila; minuto em que ficou pedido de fora vale null (não observado), nunca um número menor.
  for (const e of contagens) itens.set(Math.floor(minuto(e.source_at)), e.pedidosObservados >= fila.get(e.source_at) ? Object.fromEntries(e.porPraca.map(x => [x.praca, x.unidadesComerciaisPorEtapa])) : null);
  // só entra quem foi visto chegando em preparo; T = preparo observado (até o Pronto, ou até a saída se o Pronto não foi apertado)
  const pedidos = [...P.values()].filter(p => p.ini !== null && p.primeiro === "preparing").map(p => {
    const fim = p.pronto !== null ? p.pronto : p.saiu;
    return { ini: p.ini, fim, canc: p.canc, pracas: p.pracas, T: fim !== null ? fim - p.ini : null, turno: p.ini >= 630 && p.ini < 1020 ? "almoco" : p.ini >= 1050 && p.ini < 1400 ? "jantar" : null };
  }).filter(p => p.turno).sort((a, b) => a.ini - b.ini);
  return { pedidos, leituras, itens };
}
/* itens por praça no minuto t (leitura de até 3 min atrás, como no resto); null = sem leitura */
function itensEm(dia, t) { for (let k = 0; k <= 3; k++) if (dia.itens.has(t - k)) return dia.itens.get(t - k); return null; }
function lerLote() {
  if (!fs.existsSync(PASTA)) { console.error("Lote não encontrado em " + PASTA + "\nEle fica fora do Git (docs/Politica_Dados.md). Ver docs/Inventario_Dados_Primarios.md."); process.exit(2); }
  const D = {};
  for (const f of fs.readdirSync(PASTA).filter(f => /^eventos-\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort()) D[f.slice(8, 18)] = lerDia(path.join(PASTA, f));
  return D;
}
const aberto = (p, t) => p.ini <= t && (p.fim === null || p.fim > t) && (p.canc === null || p.canc > t) && t - p.ini < 150;
const valido = p => p.T !== null && p.canc === null;
const mediana = v => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const hhmm = t => t == null ? "—" : String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(Math.floor(t % 60)).padStart(2, "0");
const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaSemana = d => DOW[new Date(d + "T12:00:00Z").getUTCDay()];
/* Corte de entrada: intervalo sem NENHUM pedido que o acaso não explica (p ≤ 0,3%), com leitura contínua e 28+ na cozinha, no jantar.
   É inferência: o dado não diz quem pausou, nem por quê. */
function cortes(D) {
  const saida = [], F = (X, t) => X.filter(p => aberto(p, t)).length;
  for (const d in D) { const X = D[d].pedidos.filter(p => p.turno === "jantar"), I = X.map(p => p.ini);
    for (let k = 0; k + 1 < I.length; k++) { const a = I[k], b = I[k + 1], g = b - a; if (g < 8) continue; const tk = [a, ...D[d].leituras.filter(x => x > a && x < b), b]; let lac = 0; for (let i = 1; i < tk.length; i++) lac = Math.max(lac, tk[i] - tk[i - 1]);
      const viz = I.filter(x => x >= a - 30 && x <= a || x >= b && x <= b + 30).length; if (lac > 4 || Math.exp(-viz / 60 * g) > .003) continue; const f0 = F(X, a + .2), f1 = F(X, b - .2); if (f0 < 28) continue;
      const T0 = X.filter(p => valido(p) && p.ini >= a - 15 && p.ini <= a).map(p => p.T), T1 = X.filter(p => valido(p) && p.ini >= b && p.ini <= b + 15).map(p => p.T); saida.push({ d, a, b, f0, f1, antes: mediana(T0), depois: T1.length >= 3 ? mediana(T1) : null }); } }
  return saida;
}

module.exports = { PASTA, lerLote, itensEm, aberto, valido, mediana, hhmm, diaSemana, cortes };
