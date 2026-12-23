/* ============================================================================
 * DeliveryOS · Termômetro de Pausa · TELA
 * ----------------------------------------------------------------------------
 * A noite é um campo. Baixo e verde: a cozinha flui, e o vazio em cima é saúde.
 * Quando passa da linha, só o que transbordou ganha a cor de atenção.
 * Só desenha: a regra mora no motor.js e as frases no fala.js.
 * ==========================================================================*/
(function (root) {
  "use strict";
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

  const API = { campo };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root) root.TELA = API;
})(typeof window !== "undefined" ? window : null);
