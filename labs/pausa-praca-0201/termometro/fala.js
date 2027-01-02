/* ============================================================================
 * DeliveryOS · Termômetro de Pausa · FALA
 * ----------------------------------------------------------------------------
 * O que a pessoa lê. Uma frase por vez. Nenhum botão: a máquina mostra, a pessoa decide.
 * Só escreve: a regra da loja mora no motor.js e a das praças no pracas.js.
 * ==========================================================================*/
(function (root) {
  "use strict";
  const n = x => String(Math.round(x));
  const ped = x => x === 1 ? "1 pedido" : x + " pedidos";

  /* leitura do motor → o que a pessoa lê */
  function falar(r) {
    const novo = r.minutos === null ? "" : "Um pedido que entrar agora fica pronto em cerca de " + n(r.minutos) + "\u00a0min.";
    const porque = r.motivo === "cozinha_lenta" ? "Hoje a cozinha está levando uns " + n(r.noite) + " min a mais que o normal."
      : r.motivo === "entrando_mais" ? "Nos últimos 15 min entraram " + r.entrada15 + " e saíram " + r.saida15 + "."
      : "São " + ped(r.fila) + " na cozinha.";
    if (r.estado === "sem_leitura") return r.motivo === "fora_do_expediente"
      ? { titulo: "Fora do horário", apoio: "O termômetro acompanha o jantar, a partir das 18h15.", porque: "" }
      : { titulo: "Sem leitura agora", apoio: "A lista da cozinha não chegou nos últimos 3 min. Confira no Gestor.", porque: "" };
    if (r.estado === "observando") return { titulo: "Almoço, só observando", apoio: ped(r.fila) + " na cozinha.", porque: "O acerto no almoço ainda não foi provado, então aqui ele não sugere pausa." };
    if (r.fora_do_ritmo && r.estado !== "pausar") return { titulo: "A cozinha saiu do ritmo", apoio: r.estourados + " de " + ped(r.fila) + " já passaram de 45 min.", porque: "Um pedido novo pode demorar mais do que os " + n(r.minutos) + " min que eu calculo. Olhe a cozinha" + (r.sem_entrada >= 8 ? " antes de reabrir." : ".") };
    switch (r.estado) {
      case "calmo": return { titulo: "Tudo fluindo", apoio: novo, porque: "" };
      case "enchendo": return { titulo: r.tendencia === "subindo" ? "A cozinha está enchendo" : r.tendencia === "descendo" ? "A cozinha está esvaziando" : "Cozinha carregada", apoio: novo, porque: r.tendencia === "subindo" ? porque : "" };
      case "pausar": return { titulo: "Hora de pausar a loja", apoio: novo, porque: porque + " Uma pausa de uns " + r.pausa_sugerida + " min leva a cozinha de " + r.fila + " para 30 pedidos." };
      case "segurar": return { titulo: "Segure a pausa", apoio: r.voltar_em > 0 ? "Dá para reabrir em uns " + Math.max(1, r.voltar_em) + " min." : "Quase no ponto de reabrir.", porque: ped(r.fila) + " na cozinha, e ninguém entra há " + n(r.sem_entrada) + " min." };
      case "acima": return { titulo: "Ainda acima do limite", apoio: novo, porque: porque };
      case "voltar": return { titulo: r.sem_entrada >= 8 ? "Pode reabrir" : "A cozinha voltou ao normal", apoio: novo, porque: "" };
    }
    return { titulo: "Sem leitura agora", apoio: "", porque: "" };
  }

  /* aviso da praça → "a praça X já ficou assim, confira se precisa pausar", com o precedente real (tools/termometro-pausa/pracas.js) */
  const PRACA = { combinados: "Combinados", duplas: "Duplas", enrolados: "Enrolados", cozinha_quentes: "Cozinha", enrolados_quentes: "Sushi Quentes" };
  const DIAS = ["No domingo", "Na segunda", "Na terça", "Na quarta", "Na quinta", "Na sexta", "No sábado"];
  const curta = dia => dia.slice(8) + "/" + dia.slice(5, 7), hora = t => Math.floor(t / 60) + "h" + String(Math.floor(t % 60)).padStart(2, "0");
  function falarPraca(a, historico) {
    const nome = PRACA[a.praca] || a.praca, p = historico && historico.pracas && historico.pracas[a.praca], u = p && p.ultima;
    return {
      nome, titulo: "A praça " + nome + " já ficou assim", agora: a.itens === 1 ? "É 1 item agora." : "São " + a.itens + " itens agora.",
      antes: p && p.noites ? (p.longas === p.noites ? "Nas " : "Em " + p.longas + " das ") + p.noites + " noites em que ela encheu desse jeito, os pedidos seguintes levaram mais de 35\u00a0min." : "",
      ultima: u ? DIAS[new Date(u.dia + "T12:00:00Z").getUTCDay()] + ", " + curta(u.dia) + ", às " + hora(u.t) + ", levaram " + u.min + "\u00a0min." : "",
      pedido: "Confira se precisa pausar só ela.",
      base: p ? "Contado em " + historico.noites + " noites, de " + curta(historico.de) + " a " + curta(historico.ate) + ". É o que já aconteceu, não uma certeza." : ""
    };
  }

  /* A linha do topo da tela. Em paz é uma frase quieta (clima); só cresce quando há o que decidir (foco).
     Uma coisa por vez: a loja vem antes da praça. Fora do horário não ocupa lugar.
     → null ou { tipo, estado, titulo, texto:[frases], area?: praça para conferir, praca?: frase da praça, prova?:[frases] } */
  const junta = v => v.length < 2 ? v.join("") : v.slice(0, -1).join(", ") + " e " + v[v.length - 1];
  function linha(r, a, historico, alvo) {
    if (r.estado === "sem_leitura" && r.motivo === "fora_do_expediente") return null;
    if (r.turno === "almoco") return { tipo: "clima", estado: "observando", titulo: "Termômetro de pausa", texto: ["No almoço ele só observa. Os avisos começam às 18h15."] };
    const f = falar(r), textos = x => [x.apoio, x.porque].filter(Boolean);
    // só uma ou duas praças estão cheias: a sugestão é pausar elas, não a loja (pracas.js, alvo)
    const so = r.foco && r.estado === "pausar" && alvo ? alvo.pracas : [];
    if (so.length) return { tipo: "foco", estado: "pausar", titulo: "Hora de pausar só " + junta(so.map(p => PRACA[p])), area: so[0],
      texto: [junta(so.map(p => PRACA[p] + " tem " + alvo.itens[p] + " itens")) + ". As outras praças estão abaixo do limite delas.", f.apoio + " Se não baixar em 15 min, pause a loja."] };
    if (r.foco) return Object.assign({ tipo: "foco", estado: r.estado, titulo: f.titulo, texto: textos(f) }, r.estado === "pausar" && alvo && alvo.cheias.length && { praca: "São " + alvo.cheias.length + " praças cheias ao mesmo tempo: " + junta(alvo.cheias.map(p => PRACA[p])) + "." });
    if (a && a.foco && r.estado !== "segurar" && r.estado !== "voltar") {
      const p = falarPraca(a, historico);
      return { tipo: "foco", estado: "praca", titulo: p.titulo, texto: [[p.agora, p.antes].filter(Boolean).join(" "), p.pedido], area: a.praca, prova: [p.ultima, p.base].filter(Boolean) };
    }
    return { tipo: "clima", estado: r.estado, titulo: f.titulo, texto: textos(f) };
  }

  const API = { falar, falarPraca, linha };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root) root.FALA = API;
})(typeof window !== "undefined" ? window : null);
