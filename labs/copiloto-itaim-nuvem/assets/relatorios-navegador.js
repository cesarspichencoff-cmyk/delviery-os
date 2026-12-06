/**
 * Relatórios da loja — o lado do navegador: o período livre (De / Até) vira navegação, como os atalhos.
 * Delegação no documento, para sobreviver à troca do conteúdo a cada atualização.
 */
export function ligarRelatorios(doc = document, janela = window) {
  doc.addEventListener("submit", (e) => {
    const form = e.target instanceof janela.Element ? e.target.closest("form[data-periodo-historico]") : null;
    if (!form) return;
    e.preventDefault();
    const de = form.elements.namedItem("de")?.value ?? "", ate = form.elements.namedItem("ate")?.value ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate)) return;
    const [inicio, fim] = de <= ate ? [de, ate] : [ate, de];
    const [caminho, busca = ""] = janela.location.hash.replace(/^#/, "").split("?");
    const consulta = new URLSearchParams(busca);
    consulta.set("menu", "relatorios");
    consulta.set("historico_de", inicio);
    consulta.set("historico_ate", fim);
    janela.location.hash = "#" + caminho + "?" + consulta.toString();
  });
}
