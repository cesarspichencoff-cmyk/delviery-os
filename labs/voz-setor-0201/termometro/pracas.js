/* ============================================================================
 * DeliveryOS · Termômetro de Pausa · PRAÇAS
 * ----------------------------------------------------------------------------
 * "A praça X já ficou assim. Confira se precisa pausar."
 *
 * Junta dois fatos: a praça chegou ao volume em que o histórico piorou, e a cozinha já está
 * enchendo. Mostra o precedente real e devolve a decisão para a pessoa.
 *
 * Não diz que a praça é a causa do atraso: isso foi testado e não se sustentou (a mais cheia foi a
 * mais lenta em 3 de 15 avisos, o mesmo que o acaso). Uma praça por vez. NUNCA pausa sozinho.
 * Evidência e limites: docs/Termometro_Pausa_Por_Praca.md
 * ==========================================================================*/
(function (root) {
  "use strict";

  /* Itens em preparo a partir dos quais 45 de cada 100 pedidos da praça passaram de 45 min.
     Aprendido em 26 jantares do Itaim por tools/termometro-pausa/pracas.js. Não editar à mão. */
  const LIMITES = { combinados: 24, duplas: 31, enrolados: 42, cozinha_quentes: 21, enrolados_quentes: 18 };

  const REGRAS = {
    leitura_min: 36,      // a cozinha precisa estar enchendo (o limite da loja é 40)
    confirmar_min: 3,     // e as duas coisas precisam durar
    foco_min: 15,         // ocupa o foco por este tempo; depois fica só na praça
    folga: 0.75,          // termina quando a praça cai a três quartos do limite
    descanso_min: 30,     // a mesma praça não volta ao foco antes disso
    perto: 0.9,           // com a loja no limite, a praça a 90% do dela já conta como cheia (função alvo)
    parada_min: 12        // praça sem pedido novo por tanto tempo parece já pausada: não há o que sugerir
  };

  function novaSessao(limites) { return { L: limites || LIMITES, chave: null, quente: {}, frio: null, descanso: {}, ativa: null }; }

  /**
   * @param s sessão (novaSessao)
   * @param l { dia, t, itens: {praca: unidades}, ultima?: {praca: min desde o último pedido novo} }
   * @param r leitura do termômetro da cozinha no mesmo instante (motor.observar)
   * @returns null ou { praca, itens, limite, desde, foco }
   */
  function observar(s, l, r) {
    const vale = r && r.turno === "jantar" && r.minutos !== null && l && l.itens;
    if (!vale) { s.quente = {}; s.frio = null; return null; }
    if (s.chave !== l.dia) { s.chave = l.dia; s.quente = {}; s.descanso = {}; s.frio = s.ativa = null; }
    const t = l.t, n = p => l.itens[p] || 0;

    if (s.ativa) {
      const p = s.ativa.praca;
      s.frio = n(p) <= s.L[p] * REGRAS.folga ? (s.frio === null ? t : s.frio) : null;
      if (s.frio !== null && t - s.frio >= REGRAS.confirmar_min) { s.descanso[p] = t; s.ativa = s.frio = null; }
    }
    const prontas = [];
    for (const p in s.L) {
      const parada = l.ultima && l.ultima[p] >= REGRAS.parada_min;
      const quente = r.medivel && r.minutos >= REGRAS.leitura_min && n(p) >= s.L[p] && !parada;
      s.quente[p] = quente ? (s.quente[p] == null ? t : s.quente[p]) : null;
      if (s.quente[p] !== null && t - s.quente[p] >= REGRAS.confirmar_min && !(t - s.descanso[p] < REGRAS.descanso_min)) prontas.push(p);
    }
    if (!s.ativa && prontas.length) {
      prontas.sort((a, b) => n(b) / s.L[b] - n(a) / s.L[a]);
      s.ativa = { praca: prontas[0], desde: t }; s.frio = null;
    }
    return s.ativa && { praca: s.ativa.praca, itens: n(s.ativa.praca), limite: s.L[s.ativa.praca], desde: s.ativa.desde, foco: t - s.ativa.desde < REGRAS.foco_min };
  }

  /* da leitura ao vivo do DeliveryOS: itens por praça e há quantos minutos entrou o último pedido de cada uma */
  function doDeliveryOS(v) {
    const p = v && v.production_tv; if (!p || !Array.isArray(p.orders)) return { itens: null };
    const itens = {}, ultima = {};
    for (const o of p.orders) for (const i of o.items || []) {
      itens[i.station] = (itens[i.station] || 0) + i.quantity;
      if (Number.isFinite(o.minutes)) ultima[i.station] = Math.min(o.minutes, i.station in ultima ? ultima[i.station] : Infinity);
    }
    return { itens, ultima };
  }

  /* Loja no limite: dá para pausar só uma ou duas praças? Só se elas estão cheias (90% do limite delas ou mais) e as outras não.
     Com nenhuma ou com três ou mais, o peso está na cozinha inteira, e a resposta é a loja. Que a pausa de uma praça
     resolve ainda não foi medido: quem diz isso é o registro de pausas (labs/pausa-praca-0201). */
  function alvo(l, limites) {
    const L = limites || LIMITES, n = p => (l && l.itens && l.itens[p]) || 0;
    const cheias = Object.keys(L).filter(p => n(p) >= L[p] * REGRAS.perto && !(l.ultima && l.ultima[p] >= REGRAS.parada_min)).sort((a, b) => n(b) / L[b] - n(a) / L[a]);
    return { pracas: cheias.length <= 2 ? cheias : [], cheias, vazias: Object.keys(L).filter(p => n(p) <= L[p] * REGRAS.folga), itens: Object.fromEntries(Object.keys(L).map(p => [p, n(p)])) };
  }

  const API = { LIMITES, REGRAS, novaSessao, observar, doDeliveryOS, alvo };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root) root.TERMOMETRO_PRACAS = API;
})(typeof window !== "undefined" ? window : null);
