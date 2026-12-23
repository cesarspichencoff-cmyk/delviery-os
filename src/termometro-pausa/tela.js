/* ============================================================================
 * DeliveryOS · Termômetro de Pausa · TELA
 * ----------------------------------------------------------------------------
 * A noite é um campo. Baixo e verde: a cozinha flui, e o vazio em cima é saúde.
 * Quando passa da linha, só o que transbordou ganha a cor de atenção.
 * Uma frase por vez. Nenhum botão: a máquina mostra, a pessoa decide.
 * Só desenha: toda regra mora no motor.js.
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
    if (r.fora_do_ritmo && r.estado !== "pausar") return { titulo: "A cozinha saiu do ritmo", apoio: r.estourados + " de " + ped(r.fila) + " já passaram de 45 min.", porque: "Um pedido novo pode demorar mais do que os " + n(r.minutos) + " min que eu calculo. Olhe a cozinha antes de reabrir." };
    switch (r.estado) {
      case "calmo": return { titulo: "Tudo fluindo", apoio: novo, porque: "" };
      case "enchendo": return { titulo: r.tendencia === "subindo" ? "A cozinha está enchendo" : r.tendencia === "descendo" ? "A cozinha está esvaziando" : "Cozinha carregada", apoio: novo, porque: r.tendencia === "subindo" ? porque : "" };
      case "pausar": return { titulo: "Hora de pausar", apoio: novo, porque: porque + " Uma pausa de uns " + r.pausa_sugerida + " min leva a cozinha de " + r.fila + " para 30 pedidos." };
      case "segurar": return { titulo: "Segure a pausa", apoio: r.voltar_em > 0 ? "Dá para reabrir em uns " + Math.max(1, r.voltar_em) + " min." : "Quase no ponto de reabrir.", porque: ped(r.fila) + " na cozinha, e ninguém entra há " + n(r.sem_entrada) + " min." };
      case "acima": return { titulo: "Ainda acima do limite", apoio: novo, porque: porque };
      case "voltar": return { titulo: r.sem_entrada >= 8 ? "Pode reabrir" : "A cozinha voltou ao normal", apoio: novo, porque: "" };
    }
    return { titulo: "Sem leitura agora", apoio: "", porque: "" };
  }

  /* o campo: leituras [{t, minutos}] viram relevo. Buraco de leitura fica em branco, nunca emendado. */
  let serie = 0;
  function campo(L, o) {
    const w = o.w, h = o.h, de = o.de, ate = o.ate, topo = o.topo || 62, piso = 8, id = "campo" + (++serie);
    const X = t => (t - de) / (ate - de) * w, Y = m => h - (Math.max(piso, Math.min(topo, m)) - piso) / (topo - piso) * h, f = v => v.toFixed(1);
    let d = "", seg = [];
    const fecha = () => { if (seg.length > 1) d += "M" + f(X(seg[0].t)) + " " + f(h) + seg.map(p => "L" + f(X(p.t)) + " " + f(Y(p.minutos))).join("") + "L" + f(X(seg[seg.length - 1].t)) + " " + f(h) + "Z"; seg = []; };
    for (const p of L) { if (p.minutos === null || p.t < de || p.t > ate) continue; if (seg.length && p.t - seg[seg.length - 1].t > 5) fecha(); seg.push(p); }
    const ultimo = seg[seg.length - 1]; fecha();
    /* o rótulo fica do lado em que o relevo menos encosta na linha */
    const cheio = fim => L.filter(p => p.minutos > o.limite - 3 && p.t >= de && p.t <= ate && (fim ? X(p.t) > w - 112 : X(p.t) < 112)).length, noFim = cheio(true) <= cheio(false);
    const yl = Y(o.limite), cortes = (o.cortes || []).filter(c => c[0] < o.agora).map(c => '<rect class="corte" x="' + f(X(c[0])) + '" y="0" width="' + f(X(Math.min(c[1], o.agora)) - X(c[0])) + '" height="' + f(h) + '"/>').join("");
    return '<svg viewBox="0 0 ' + f(w) + " " + f(h) + '" width="' + f(w) + '" height="' + f(h) + '" aria-hidden="true"><defs><clipPath id="' + id + 'a"><rect x="0" y="0" width="' + f(w) + '" height="' + f(yl) + '"/></clipPath><clipPath id="' + id + 'c"><path d="' + d + '"/></clipPath></defs>'
      + '<path class="relevo" d="' + d + '"/><path class="transborda" clip-path="url(#' + id + 'a)" d="' + d + '"/><g clip-path="url(#' + id + 'c)">' + cortes + "</g>"
      + '<line class="limite" x1="0" x2="' + f(w) + '" y1="' + f(yl) + '" y2="' + f(yl) + '"/>' + (o.rotulo ? '<text class="rotulo" x="' + (noFim ? f(w - 14) + '" text-anchor="end' : "14") + '" y="' + f(yl - 9) + '">limite: ' + o.limite + " min</text>" : "")
      + (o.ponto && ultimo ? '<g class="agora" transform="translate(' + f(Math.max(9, Math.min(w - 9, X(ultimo.t)))) + " " + f(Y(ultimo.minutos)) + ')"><circle class="pulso" r="9"/><circle r="6"/></g>' : "") + "</svg>";
  }

  const API = { falar, campo };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root) root.TELA = API;
})(typeof window !== "undefined" ? window : null);
