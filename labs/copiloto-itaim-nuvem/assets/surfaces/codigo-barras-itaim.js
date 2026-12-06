/**
 * Código de barras na comanda impressa da fila (21/11): Code 128 (conjunto B), em SVG, para o leitor da Boqueta e do
 * caixa abrir o pedido sem digitar. O conteúdo é o mesmo texto que a busca já entende: "T007I3812" (Teknisa + iFood);
 * sem sequência verificada, só "I3812". Nada de nome, chave ou dado de cliente no papel.
 *
 * Prova de laboratório: tabela validada pelas propriedades do Code 128 (11 módulos por símbolo, barras somam par,
 * espaços ímpar, símbolos distintos) e ida e volta SVG → texto. A leitura com um leitor físico NÃO está provada.
 */

/** Larguras barra/espaço dos valores 0–105 (103 = início A, 104 = início B, 105 = início C). */
export const PADROES_CODE128 = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232",
];
export const PARADA_CODE128 = "2331112";
const INICIO_B = 104;

/** O texto que vai no código da comanda. Só letras e dígitos; código do iFood com até 12. */
export function conteudoDaComanda(sequencia, codigoIfood) {
  const ifood = String(codigoIfood ?? "");
  if (!/^[0-9A-Za-z]{1,12}$/.test(ifood)) return null;
  return (/^[0-9]{3}$/.test(sequencia ?? "") ? "T" + sequencia : "") + "I" + ifood;
}

/** Valores Code 128B (início, dados, verificação) e a sequência de larguras. ASCII 32–126 apenas. */
export function code128B(texto) {
  const s = String(texto ?? "");
  if (!s || [...s].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) > 126)) return null;
  const valores = [INICIO_B, ...[...s].map(c => c.charCodeAt(0) - 32)];
  const verificacao = valores.reduce((soma, v, i) => soma + v * (i === 0 ? 1 : i), 0) % 103;
  valores.push(verificacao);
  const larguras = valores.map(v => PADROES_CODE128[v]).join("") + PARADA_CODE128;
  return { valores, larguras };
}

/**
 * SVG das barras. `modulo` em mm: 0,375 mm = 3 pontos da Epson de 203 dpi (8 pontos/mm), largo o bastante para papel
 * térmico; zona quieta de 10 módulos de cada lado. Barras pretas sólidas, bordas sem suavização.
 */
export function barrasSvg(texto, { modulo = 0.375, altura = 10, quieta = 10 } = {}) {
  const c = code128B(texto);
  if (!c) return "";
  let x = quieta, retangulos = "";
  [...c.larguras].forEach((w, i) => {
    const largura = Number(w);
    if (i % 2 === 0) retangulos += '<rect x="' + x + '" y="0" width="' + largura + '" height="40"/>';
    x += largura;
  });
  const total = x + quieta;
  return '<svg class="codigo-barras" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Código ' + texto + '" data-codigo="' + texto +
    // --modulos: a bobina de 58 mm troca a largura por módulos × 0,25 mm (2 pontos inteiros da TM-T20X), sem escala.
    '" width="' + (total * modulo).toFixed(3) + 'mm" height="' + altura + 'mm" style="--modulos:' + total + '" viewBox="0 0 ' + total + ' 40" preserveAspectRatio="none" shape-rendering="crispEdges" fill="#000">' +
    retangulos + "</svg>";
}

/** Leitura de volta (para o teste e para conferir o que foi impresso): SVG → texto, ou null se o código não fecha. */
export function lerBarrasSvg(svg) {
  const rects = [...String(svg).matchAll(/<rect x="(\d+)" y="0" width="(\d+)"/g)].map(m => [Number(m[1]), Number(m[2])]);
  if (!rects.length) return null;
  const larguras = [];
  for (let i = 0; i < rects.length; i++) {
    larguras.push(rects[i][1]);
    if (i + 1 < rects.length) larguras.push(rects[i + 1][0] - rects[i][0] - rects[i][1]);
  }
  const texto = larguras.join("");
  if (!texto.endsWith(PARADA_CODE128)) return null;
  const corpo = texto.slice(0, -PARADA_CODE128.length);
  if (corpo.length % 6) return null;
  const valores = corpo.match(/.{6}/g).map(p => PADROES_CODE128.indexOf(p));
  if (valores.some(v => v < 0) || valores[0] !== INICIO_B || valores.length < 3) return null;
  const dados = valores.slice(1, -1);
  const verificacao = [INICIO_B, ...dados].reduce((soma, v, i) => soma + v * (i === 0 ? 1 : i), 0) % 103;
  if (verificacao !== valores.at(-1)) return null;
  return dados.map(v => String.fromCharCode(v + 32)).join("");
}
