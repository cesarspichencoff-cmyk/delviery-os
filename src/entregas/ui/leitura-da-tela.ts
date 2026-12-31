/**
 * O que a pessoa não consegue ler nem tocar na tela, do jeito que ela está agora. Só para as provas.
 * Nasceu do termo do GPS: a frase ao lado do quadrado saía escura no escuro, e nenhuma prova via.
 */
import type { Page } from "playwright";

export const naoSeLe = async (page: Page): Promise<string[]> => {
  await page.evaluate("globalThis.__name ??= (f) => f"); // o tsx marca as funções com este nome; o navegador não o conhece
  return page.evaluate(medir);
};

function medir(): string[] {
  const ruim = new Set<string>(), largura = document.documentElement.clientWidth, dedo = matchMedia("(pointer: coarse)").matches ? 44 : 24;
  const cor = (texto: string) => (texto.match(/[\d.]+/g) || []).map(Number);
  const sobre = (fundo: number[], c: number[], alfa = c[3] ?? 1) => fundo.map((v, i) => v * (1 - alfa) + c[i] * alfa);
  const luz = (c: number[]) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const acima = (el: Element) => { const todos: Element[] = []; for (let x: Element | null = el; x; x = x.parentElement) todos.push(x); return todos; };
  const aparece = (el: Element) => acima(el).every((x) => { const s = getComputedStyle(x); return s.display !== "none" && s.visibility !== "hidden" && +s.opacity > 0; }) && !el.closest(".sr-only, .leaflet-container");

  const textos = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let no = textos.nextNode(); no; no = textos.nextNode()) {
    const texto = no.textContent!.trim(), el = no.parentElement!, linha = document.createRange();
    linha.selectNodeContents(no);
    const caixa = linha.getBoundingClientRect();
    if (!texto || !caixa.width || !aparece(el) || el.closest("script, style, option, svg, button:disabled")) continue;
    const s = getComputedStyle(el), letra = parseFloat(s.fontSize), pais = acima(el);
    const fundo = pais.map((x) => cor(getComputedStyle(x).backgroundColor)).reverse().reduce((f, c) => sobre(f, c), [255, 255, 255]);
    const opaco = pais.reduce((o, x) => o * +getComputedStyle(x).opacity, 1), tinta = cor(s.color);
    const [claro, escuro] = [luz(sobre(fundo, tinta, (tinta[3] ?? 1) * opaco)), luz(fundo)].sort((a, b) => b - a), contraste = (claro + 0.05) / (escuro + 0.05);
    if (contraste < (letra >= 24 ? 3 : 4.5)) ruim.add(`contraste ${contraste.toFixed(1)}: ${texto.slice(0, 40)}`);
    if (letra < 11) ruim.add(`letra de ${letra.toFixed(1)}: ${texto.slice(0, 40)}`);
    if (caixa.right > largura + 1 || caixa.left < -1) ruim.add(`fora da tela: ${texto.slice(0, 40)}`);
  }
  for (const el of document.querySelectorAll("button, select, input:not([type=checkbox]):not([type=radio]), summary")) {
    const { width, height } = el.getBoundingClientRect();
    if (width && aparece(el) && Math.min(width, height) < dedo - 0.5) ruim.add(`pequeno para o dedo (${Math.round(width)}x${Math.round(height)}): ${(el.textContent || el.id).trim().slice(0, 40)}`);
  }
  if (document.documentElement.scrollWidth > largura + 1) ruim.add(`a tela anda ${document.documentElement.scrollWidth - largura} pontos de lado`);
  return [...ruim];
}
