// Gera assets/surfaces/touch-delivery-claro.css: o tema de alta visibilidade da estação touch do Delivery (monitor
// Bematech de brilho limitado e pouca uniformidade, onde o escuro apaga). Não é inversão de tela: cada cor das folhas da
// estação é traduzida (OKLCH) para a paleta clara da TATÁ, preservando o matiz (verde continua verde, alerta continua
// alerta) e invertendo só a luminosidade:
//   neutros  → papel creme (fundos) e tinta verde-escura (texto), nunca branco puro nem cinza fraco;
//   cores    → fundos tingidos viram tintas claras do mesmo matiz; textos e acentos claros viram o mesmo matiz escuro.
// Cada regra é reescrita só com as declarações de cor, sob body.ds[data-estacao=touch-delivery] (um atributo a mais
// de especificidade, na mesma ordem das folhas originais). Fora dessa estação, o arquivo não pega em nada.
// Fora do tema, de propósito: a Kai (.tata-kai) e o balão aprovado das notificações (#tata-assistente).
// Uso: node design/gerar-tema-touch-delivery.mjs <assets> → escreve <assets>/surfaces/touch-delivery-claro.css
import fs from 'node:fs'; import path from 'node:path';
const A = process.argv[2] || 'assets';
export const FOLHAS = ['shared/tokens.css', 'tokens/product-tokens.css', 'tokens/organismo-tokens.css', 'components/components.css', 'surfaces/home.css',
  'surfaces/copiloto-salao-v117.css', 'operacao-real.css', 'surfaces/motoboy-andons.css', 'surfaces/restored-motoboys.css', 'surfaces/kds-sushi-itaim.css',
  'surfaces/sushi-tv-v112.css', 'surfaces/boqueta-quentes-itaim.css', 'surfaces/restored-production.css', 'surfaces/cozinha-tv-v112.css',
  'surfaces/restored-workflow.css', 'surfaces/anticipation-r29.css', 'surfaces/refino-20261201/estilo.css'];
export const ESCOPO = 'body.ds[data-estacao=touch-delivery]:not(.real-production-tv)'; // as TVs da cozinha são desenhadas escuras: o tema claro não vale nelas (11/12)
const FORA = /tata-kai|tata-assistente|\.nvd|@media\s+print/; // o trilho tem versão clara desenhada à mão (navegacao-delivery.css)

// ── cor: sRGB ↔ OKLab ↔ OKLCH ──────────────────────────────────────────────────────────────────────────────────────
const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), gam = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function oklch([r, g, b]) {
  [r, g, b] = [r, g, b].map(v => lin(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, B), (Math.atan2(B, a) * 180 / Math.PI + 360) % 360];
}
function rgb([L, C, h]) {
  for (let k = 0; k < 40; k++, C *= 0.94) { // reduz croma até caber no sRGB
    const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const o = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(gam);
    if (o.every(v => v >= -0.001 && v <= 1.001)) return o.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255));
  }
  return [0, 0, 0];
}
// A tradução. Papel = L .955 creme (h 85); tinta = L .2 verde-escuro (h 160).
// Fundos escuros (L < .5) não se invertem: sobem. No escuro, superfície mais alta é mais clara; no claro, mais branca.
// Então página → creme, cartão → creme mais claro, ladrilho → quase branco, e a hierarquia de elevação se mantém.
export function traduzir(rgb3, papel = 'tinta') {
  const [L, C, h] = oklch(rgb3);
  if (papel === 'fundo' && L < 0.5) {
    const L3 = Math.min(0.995, Math.max(0.925, 0.925 + (L - 0.12) * 0.25));
    return rgb(C < 0.035 ? [L3, 0.011, 85] : [L3 - 0.02, Math.min(C * 0.4, 0.05), h]);
  }
  let L2 = Math.min(0.955, Math.max(0.2, 1.13 - L));
  if (C < 0.035) return rgb(L2 > 0.6 ? [L2, 0.012, 85] : [Math.min(L2, 0.5) - (L > 0.85 ? 0.04 : 0), 0.02, 160]);
  if (L2 > 0.8) return rgb([Math.max(L2, 0.9), C * 0.35, h]);       // fundo tingido escuro → tinta clara do mesmo matiz
  return rgb([Math.min(L2, 0.46), Math.min(C * 1.1, 0.19), h]);       // acento claro → mesmo matiz, escuro e firme
}
const hex = v => '#' + v.map(x => x.toString(16).padStart(2, '0')).join('');
function trocarCores(valor, papel) {
  return valor
    .replace(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g, (_, h) => {
      const x = h.length <= 4 ? h.split('').map(c => c + c).join('') : h; const t = traduzir([0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)), papel);
      return hex(t) + (x.length === 8 ? x.slice(6) : '');
    })
    .replace(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[,/]\s*([\d.]+%?))?\s*\)/g, (_, r, g, b, a) => {
      const t = traduzir([+r, +g, +b], papel); return a === undefined ? hex(t) : `rgba(${t.join(',')},${a})`;
    })
    .replace(/\b(white|black)\b/g, w => hex(traduzir(w === 'white' ? [255, 255, 255] : [0, 0, 0], papel)));
}
const papelDe = n => /^background/.test(n) || /^--.*(bg|fundo|surface|superficie|paper|papel|card|cartao|painel|panel|base)/i.test(n) ? 'fundo' : 'tinta';
const TEM_COR = /#[0-9a-fA-F]{3,8}\b|rgba?\(|\b(white|black)\b/;
const PROP_COR = /^(--[\w-]+|color|background(-color|-image)?|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline(-color)?|box-shadow|text-shadow|text-decoration(-color)?|fill|stroke|caret-color|accent-color|column-rule(-color)?|scrollbar-color)$/;

// ── CSS: leitor tolerante (comentários, strings, parênteses, @media/@supports aninhados) ─────────────────────────────
function blocos(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = []; let i = 0;
  while (i < css.length) {
    const ab = css.indexOf('{', i); if (ab < 0) break;
    const cab = css.slice(i, ab).trim();
    let d = 1, j = ab + 1, q = null;
    for (; j < css.length && d; j++) { const c = css[j]; if (q) { if (c === q && css[j - 1] !== '\\') q = null; } else if (c === '"' || c === "'") q = c; else if (c === '{') d++; else if (c === '}') d--; }
    const corpo = css.slice(ab + 1, j - 1);
    // declarações soltas antes do bloco (ex.: depois de um ';' de @import) são ignoradas
    const semi = cab.lastIndexOf(';'); out.push({ cab: semi >= 0 && !cab.startsWith('@') ? cab.slice(semi + 1).trim() : cab.replace(/^[^@]*;/, '').trim(), corpo });
    i = j;
  }
  return out;
}
function partir(s, sep) { const o = []; let d = 0, q = null, ini = 0; for (let k = 0; k < s.length; k++) { const c = s[k]; if (q) { if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '(') d++; else if (c === ')') d--; else if (c === sep && !d) { o.push(s.slice(ini, k)); ini = k + 1; } } o.push(s.slice(ini)); return o; }
function escopar(sel) {
  sel = sel.trim();
  if (/^(:root|html)\b/.test(sel)) return ESCOPO + sel.replace(/^(:root|html)/, '');
  if (/^body\.ds\b/.test(sel)) return sel.replace(/^body\.ds/, ESCOPO);
  if (/^body\b/.test(sel)) return null; // regras de body sem .ds são de outras telas
  return ESCOPO + ' ' + sel;
}
function traduzirCSS(css) {
  let o = '';
  for (const { cab, corpo } of blocos(css)) {
    if (!cab || FORA.test(cab)) continue;
    if (/^@(media|supports|container)/.test(cab)) { const d = traduzirCSS(corpo); if (d) o += cab + '{' + d + '}\n'; continue; }
    if (cab.startsWith('@')) continue; // @keyframes, @font-face, @import
    const decl = partir(corpo, ';').map(x => x.trim()).filter(Boolean).filter(x => { const k = x.slice(0, x.indexOf(':')).trim().toLowerCase(); return PROP_COR.test(k) && TEM_COR.test(x.slice(x.indexOf(':') + 1)); });
    if (!decl.length) continue;
    const sels = partir(cab, ',').map(escopar).filter(Boolean); if (!sels.length) continue;
    o += sels.join(',') + '{' + decl.map(d => { const k = d.indexOf(':'); const n = d.slice(0, k).trim(); return n + ':' + trocarCores(d.slice(k + 1).trim(), papelDe(n)); }).join(';') + '}\n';
  }
  return o;
}
export function gerar(assets) {
  let css = `/* GERADO por design/gerar-tema-touch-delivery.mjs (não editar à mão). Alta visibilidade da estação touch do Delivery:\n   só vale com body.ds[data-estacao=touch-delivery]. Kai e notificações aprovadas ficam fora. */\n`;
  css += `${ESCOPO}{background:#f4efe3;color:#15231b;color-scheme:light}\n${ESCOPO}>main.org{background:#f4efe3}\n`;
  for (const f of FOLHAS) { const p = path.join(assets, f); if (!fs.existsSync(p)) continue; const t = traduzirCSS(fs.readFileSync(p, 'utf8')); if (t) css += `/* ← ${f} */\n` + t; }
  // Acabamento que a tradução não dá: texto pequeno um pouco mais firme e foco bem visível no toque.
  css += `${ESCOPO}>main.org :is(small,.real-notice,#real-status){font-weight:500}\n${ESCOPO} :focus-visible{outline:3px solid #1d6b3c!important;outline-offset:2px}\n`;
  return css;
}
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const css = gerar(A); fs.writeFileSync(path.join(A, 'surfaces', 'touch-delivery-claro.css'), css);
  console.log('ok', css.length, 'bytes,', (css.match(/\{/g) || []).length, 'regras');
}
