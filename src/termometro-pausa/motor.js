/* ============================================================================
 * DeliveryOS · Termômetro de Pausa · MOTOR
 * ----------------------------------------------------------------------------
 * Pergunta única: "um pedido que entrar AGORA vai ficar quantos minutos em preparo?"
 * Pausar só protege quem ainda não entrou. Por isso o melhor momento de pausar é quando
 * a resposta passa do limite, e não quando o atraso aparece na tela.
 *
 * Entrada: só a lista "em preparo" (quem está lá e há quantos minutos).
 * Saída:   uma leitura em minutos, um motivo, uma sugestão. NUNCA pausa sozinho.
 *
 * O mesmo código roda no backtest (Node) e ao vivo (navegador): o que foi provado é o que roda.
 * Evidência e limites: docs/Termometro_Pausa_V1.md
 * ==========================================================================*/
(function (root) {
  "use strict";

  /* Pesos aprendidos em 26 jantares reais do Itaim (23/11 a 22/12/2026) por
     tools/termometro-pausa/backtest.js. Não editar à mão: rodar o backtest e copiar a saída. */
  const PARAMETROS = {
    versao: "itaim-jantar-2026-12-22",
    // tempo esperado pela fila que o pedido encontrou ao chegar (serve para medir o ritmo da noite)
    curva: { base: 13.971, fila: 0.667 },
    // leitura do termômetro, em minutos: 13 de base + ~0,5 por pedido na cozinha + ~0,4 por pedido que acabou de entrar + metade do atraso desta noite
    leitura: { base: 13.086, fila: 0.542, entrada15: 0.357, noite: 0.498 },
    limites: {
      pausar: 40,        // 35 min (preparo longo da casa) + a margem de erro do próprio termômetro
      voltar: 33,        // leitura para reabrir
      fila_voltar: 32,   // e a cozinha precisa ter esvaziado de verdade
      calmo: 30,
      confirmar_min: 2   // a leitura precisa se sustentar; um pico isolado não vira sinal
    }
  };

  const REGRAS = {
    fonte_velha_min: 3,       // leitura mais velha que isso não vale
    buraco_min: 5,            // sem leitura por mais que isso: não dá para saber quando o pedido saiu
    zumbi_min: 150,           // pedido aberto há mais que isso é erro de registro, não fila
    foco_min: 15,             // o aviso ocupa o foco por este tempo; depois recua para o ambiente
    voltar_foco_min: 10,
    vazao_na_pausa: 0.9,      // pedidos que saem por minuto com a entrada cortada (mediana dos cortes reais)
    // janela em que o acerto foi medido. Fora dela o motor lê, mas não sinaliza.
    jantar: [1095, 1365],
    turnos: { semana: [["almoco", 660, 900], ["jantar", 1080, 1400]], fim_de_semana: [["almoco", 660, 990], ["jantar", 1080, 1400]] }
  };

  const entre = (x, a, b) => Math.max(a, Math.min(b, x));

  function fimDeSemana(dia) { const w = new Date(dia + "T12:00:00Z").getUTCDay(); return w === 0 || w === 6; }
  function turnoDe(dia, t) {
    const j = REGRAS.turnos[fimDeSemana(dia) ? "fim_de_semana" : "semana"].find(([, a, b]) => t >= a && t < b);
    return j ? j[0] : null;
  }

  function novaSessao(parametros) {
    return { p: parametros || PARAMETROS, chave: null, pedidos: new Map(), ult: null, sinal: "livre", quente: null, frio: null, aviso: null, voltou: null };
  }
  function zerar(s, chave) { s.chave = chave; s.pedidos = new Map(); s.ult = null; s.sinal = "livre"; s.quente = s.frio = s.aviso = s.voltou = null; }

  /* Ritmo da noite: quanto os pedidos que JÁ saíram hoje passaram do esperado para a fila que pegaram.
     Encolhe para zero quando há pouca prova (o "8") e esquece aos poucos (60 min). */
  function ritmoDaNoite(s, t) {
    let soma = 0, peso = 8;
    for (const o of s.pedidos.values()) {
      if (o.fim === null || !o.medido) continue;
      const w = Math.exp(-(t - o.fim) / 60);
      soma += w * entre((o.fim - o.ini) - (s.p.curva.base + s.p.curva.fila * o.fila), -20, 25);
      peso += w;
    }
    return soma / peso;
  }

  function lembrar(s, t, lista, cancelados) {
    const buraco = s.ult !== null && t - s.ult > REGRAS.buraco_min;
    const vistos = new Set();
    const novos = [];
    for (const x of lista) {
      vistos.add(x.id);
      const o = s.pedidos.get(x.id);
      if (o) { o.fim = null; continue; }            // voltou para a lista: não tinha saído
      const novo = { ini: t - x.min, fim: null, fila: 0, medido: x.min <= REGRAS.buraco_min && !buraco };
      s.pedidos.set(x.id, novo); novos.push(novo);
    }
    for (const [id, o] of s.pedidos) {
      if (o.fim === null && !vistos.has(id)) {
        o.fim = t;
        if (buraco || t - o.ini > 130) o.medido = false;
      }
      if (cancelados && cancelados.has(id)) o.medido = false;
    }
    // fila que cada pedido novo encontrou ao chegar
    for (const n of novos) for (const o of s.pedidos.values())
      if (o !== n && o.ini <= n.ini && (o.fim === null || o.fim > n.ini) && n.ini - o.ini < REGRAS.zumbi_min) n.fila++;
  }

  const base = (estado, extra) => Object.assign({ estado, foco: false, minutos: null, auto_aplicar: false }, extra);

  /**
   * Uma leitura.
   * @param s sessão (novaSessao)
   * @param l { dia:"AAAA-MM-DD", t: minuto local do dia, fonte_t: minuto em que a fonte foi lida,
   *            em_preparo:[{id, min}], cancelados?: Set<id> }
   */
  function observar(s, l) {
    if (!l || !Number.isFinite(l.t)) return base("sem_leitura", { motivo: "fonte_ausente" });
    const t = l.t, turno = turnoDe(l.dia, t);
    if (!turno) return base("sem_leitura", { motivo: "fora_do_expediente" });
    if (!Array.isArray(l.em_preparo)) return base("sem_leitura", { motivo: "fonte_ausente", turno });
    if (t - (Number.isFinite(l.fonte_t) ? l.fonte_t : t) > REGRAS.fonte_velha_min) return base("sem_leitura", { motivo: "fonte_velha", turno });
    const chave = l.dia + "|" + turno;
    if (s.chave !== chave) zerar(s, chave);

    const lista = l.em_preparo.filter(x => x && x.id != null && Number.isFinite(x.min) && x.min >= 0 && x.min < REGRAS.zumbi_min);
    lembrar(s, t, lista, l.cancelados);
    const seguido = s.ult === null || t - s.ult <= REGRAS.buraco_min;
    s.ult = t;

    // o que o termômetro enxerga
    const todos = [...s.pedidos.values()];
    const fila = lista.length;
    const entrada15 = todos.filter(o => o.ini > t - 15 && o.ini <= t).length;
    const saida15 = todos.filter(o => o.fim !== null && o.fim > t - 15 && o.fim <= t).length;
    const ultima = todos.reduce((m, o) => Math.max(m, o.ini), -Infinity);
    const sem_entrada = Number.isFinite(ultima) ? t - ultima : null;
    const noite = ritmoDaNoite(s, t);
    const c = s.p.leitura, L = s.p.limites;
    const minutos = c.base + c.fila * fila + c.entrada15 * entrada15 + c.noite * noite;
    const estourados = lista.filter(x => x.min > 45).length;
    // muitos pedidos velhos presos: a cozinha saiu do ritmo e a fila deixa de contar a história toda.
    // Na pausa longa só sobram os velhos; se em 15 min saem tantos quantos restam, ela está esvaziando, não presa.
    const fora_do_ritmo = fila >= 10 && estourados / fila >= 0.35 && saida15 < fila;

    const r = { minutos, fila, entrada15, saida15, noite, estourados, sem_entrada, fora_do_ritmo, turno,
      confianca: fora_do_ritmo ? "baixa" : "normal" };

    if (turno === "almoco") return base("observando", Object.assign(r, { motivo: "almoco_sem_prova" }));

    // sinal com memória: liga acima do limite, só desliga quando a cozinha esvaziou de verdade
    const medivel = r.medivel = t >= REGRAS.jantar[0] && t < REGRAS.jantar[1];
    if (!seguido) s.quente = s.frio = null;
    if (s.sinal !== "pausar") {
      s.quente = medivel && minutos >= L.pausar ? (s.quente === null ? t : s.quente) : null;
      if (s.quente !== null && t - s.quente >= L.confirmar_min) { s.sinal = "pausar"; s.aviso = t; s.frio = null; }
    } else {
      const esvaziou = minutos <= L.voltar && fila <= L.fila_voltar && !fora_do_ritmo;
      s.frio = esvaziou ? (s.frio === null ? t : s.frio) : null;
      if (s.frio !== null && t - s.frio >= L.confirmar_min) { s.sinal = "livre"; s.voltou = t; s.quente = null; }
    }

    // Tendência é direção, não promessa. Prever QUANDO vai cruzar o limite foi testado e errou 2 em cada 3 vezes: ficou de fora.
    r.tendencia = entrada15 - saida15 >= 4 ? "subindo" : entrada15 - saida15 <= -4 ? "descendo" : "estavel";
    r.motivo = noite >= 3 ? "cozinha_lenta" : entrada15 >= 1.3 * Math.max(1, saida15) ? "entrando_mais" : "fila_cheia";

    if (s.sinal === "pausar") {
      const parece_pausada = sem_entrada !== null && sem_entrada >= 8;
      const falta = Math.max(0, fila - (L.fila_voltar - 2)) / REGRAS.vazao_na_pausa;
      const sugerida = entre(Math.ceil(falta / 5) * 5, 10, 30);
      return base(parece_pausada ? "segurar" : t - s.aviso < REGRAS.foco_min ? "pausar" : "acima",
        Object.assign(r, { desde: s.aviso, pausa_sugerida: sugerida, voltar_em: Math.round(falta), foco: !parece_pausada && t - s.aviso < REGRAS.foco_min }));
    }
    if (s.voltou !== null && t - s.voltou < REGRAS.voltar_foco_min && minutos < L.pausar)
      return base("voltar", Object.assign(r, { desde: s.voltou, foco: !fora_do_ritmo && sem_entrada !== null && sem_entrada >= 8 }));
    return base(minutos < L.calmo && !fora_do_ritmo ? "calmo" : "enchendo", r);
  }

  /* Leitura do DeliveryOS ao vivo: usa só production_tv (a lista "em preparo" que a tela da cozinha já recebe). */
  function doDeliveryOS(v, agora) {
    const p = v && v.production_tv, sp = ms => {
      const g = {}; for (const x of new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(ms)) g[x.type] = x.value;
      return { dia: g.year + "-" + g.month + "-" + g.day, t: +g.hour * 60 + +g.minute + +g.second / 60 };
    };
    const n = sp(agora);
    if (!p || p.status !== "OBSERVED_PARTIAL" || !Array.isArray(p.orders) || !Number.isFinite(p.source_at)) return { dia: n.dia, t: n.t, em_preparo: null };
    return { dia: n.dia, t: n.t, fonte_t: n.t - (agora - p.source_at) / 60000, em_preparo: p.orders.map(o => ({ id: o.key, min: o.minutes })) };
  }

  const API = { PARAMETROS, REGRAS, novaSessao, observar, doDeliveryOS, turnoDe, fimDeSemana };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root) root.TERMOMETRO = API;
})(typeof window !== "undefined" ? window : null);
