/**
 * Impressão na bobina térmica da Epson do caixa — o lado do navegador.
 *
 * O papel só sai pelo toque em Imprimir e pela confirmação na janela do Chrome: os relatórios marcados são
 * copiados para fora da tela, a página vira um rolo de 80 (ou 58) mm, e depois tudo volta como estava.
 * Nenhum acesso à impressora por fora do navegador; o Windows enfileira como qualquer documento.
 * Ctrl+P usa o mesmo papel nas telas que oferecem impressão. A escolha dos relatórios vive no endereço, para a atualização
 * automática de 15 s redesenhar com as mesmas marcações.
 */

/** Limpa a cópia do papel depois da impressão; o `afterprint` do Chrome normalmente chega antes. */
export const LIMPEZA_DA_IMPRESSAO_MS = 60_000;

function prepararPapel(painel, doc, janela, { atalhoDoNavegador = false, modelo } = {}) {
  if (!painel) return null;
  const pronto = doc.getElementById("impressao-termica");
  if (pronto) return pronto;
  const rapido = modelo ?? painel.querySelector("template[data-fila-termica]");
  const aviso = painel.querySelector("[data-impressao-aviso]");
  const bobina = painel.querySelector('input[name="bobina"]:checked')?.value === "58" ? "58" : "80";
  let conteudo;
  if (rapido) {
    conteudo = rapido.content.cloneNode(true);
  } else {
    const bilhete = painel.querySelector(".bilhete-termico");
    const escolhidos = new Set([...painel.querySelectorAll('input[name="rel"]:checked')].map(i => i.value));
    if (!bilhete || painel.querySelector("[data-imprimir-bilhete]")?.disabled || !escolhidos.size) {
      const msg = painel.querySelector(".imprimir-atalho small, small")?.textContent ||
        (!escolhidos.size && bilhete ? "Escolha ao menos um relatório." : "Aguardando leitura atual da fila.");
      if (aviso) { aviso.hidden = false; aviso.textContent = msg; }
      if (!atalhoDoNavegador) return null;
      conteudo = doc.createDocumentFragment();
      const nota = doc.createElement("p");
      nota.textContent = msg;
      conteudo.append(nota);
    } else {
      conteudo = bilhete.cloneNode(true);
      conteudo.querySelectorAll("[data-relatorio]").forEach(s => { if (!escolhidos.has(s.dataset.relatorio)) s.remove(); });
      [...conteudo.querySelectorAll("[data-pendentes-composicao]")].slice(1).forEach(nota => nota.remove());
    }
  }
  if (aviso) aviso.hidden = true;
  const copia = doc.createElement("div");
  copia.id = "impressao-termica";
  copia.dataset.bobina = bobina;
  copia.append(...conteudo.childNodes);
  const pagina = doc.createElement("style");
  pagina.id = "pagina-termica";
  doc.body.append(copia);
  doc.documentElement.classList.add("imprimindo-bilhete");
  const milimetros = Math.ceil(copia.getBoundingClientRect().height * 25.4 / 96) + 2;
  const altura = Math.max(35, Math.min(297, milimetros));
  pagina.textContent = `@page { size: ${bobina}mm ${altura}mm; margin: 0; }`;
  doc.head.append(pagina);
  const limpar = () => {
    if (copia.isConnected) {
      copia.remove();
      pagina.remove();
      doc.documentElement.classList.remove("imprimindo-bilhete");
    }
    janela.removeEventListener("afterprint", limpar);
  };
  janela.addEventListener("afterprint", limpar);
  janela.setTimeout(limpar, LIMPEZA_DA_IMPRESSAO_MS);
  return copia;
}

export function imprimirBilhete(painel, doc = document, janela = window) {
  if (!prepararPapel(painel, doc, janela)) return false;
  janela.print();
  return true;
}

/** Grava a escolha no endereço sem recarregar (replaceState não dispara hashchange). */
export function guardarEscolhaDaImpressao(painel, doc = document, janela = window) {
  if (!painel) return;
  const [caminho, busca = ""] = janela.location.hash.replace(/^#/, "").split("?");
  const consulta = new URLSearchParams(busca);
  consulta.set("rel", [...painel.querySelectorAll('input[name="rel"]:checked')].map((i) => i.value).join(","));
  const bobina = painel.querySelector('input[name="bobina"]:checked')?.value === "58" ? "58" : "80";
  if (bobina === "58") consulta.set("bobina", "58"); else consulta.delete("bobina");
  janela.history.replaceState(janela.history.state, "", "#" + caminho + "?" + consulta.toString());
  const bilhete = painel.querySelector(".bilhete-termico");
  if (bilhete) bilhete.dataset.bobina = bobina;
}

/** Delegação no documento: sobrevive à troca do conteúdo a cada atualização. */
export function ligarImpressao(doc = document, janela = window) {
  janela.addEventListener("beforeprint", () => prepararPapel(doc.querySelector("[data-impressao]"), doc, janela, { atalhoDoNavegador:true }));
  doc.addEventListener("click", (e) => {
    const botao = e.target instanceof janela.Element ? e.target.closest("[data-imprimir-bilhete], [data-imprimir-teste]") : null;
    if (!botao || botao.disabled) return;
    e.preventDefault();
    const painel = botao.closest("[data-impressao]");
    if (botao.hasAttribute("data-imprimir-teste")) {
      const modelo = painel?.querySelector("template[data-teste-termico]");
      if (modelo && prepararPapel(painel, doc, janela, {modelo})) janela.print();
    } else imprimirBilhete(painel, doc, janela);
  });
  doc.addEventListener("change", (e) => {
    const campo = e.target instanceof janela.Element
      ? e.target.closest('[data-impressao] input[name="rel"], [data-impressao] input[name="bobina"]') : null;
    if (campo) guardarEscolhaDaImpressao(campo.closest("[data-impressao]"), doc, janela);
  });
}
