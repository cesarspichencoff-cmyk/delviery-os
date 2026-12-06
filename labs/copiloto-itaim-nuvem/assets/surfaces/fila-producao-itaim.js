import { esc } from "../components/ui.js";
import { estadoDosDados, sequenciaTeknisa } from "./turno-itaim.js";
import { barrasSvg, conteudoDaComanda } from "./codigo-barras-itaim.js";
// A observação do pedido inteiro (alergia) sai também no papel, pela mesma regra da tela de Preparo (21/11).
import { fichasDaLeitura, notasDoPedidoInteiro } from "./busca-itaim.js";

/** Código de barras da comanda (21/11): o leitor da Boqueta ou do caixa abre o pedido pelo mesmo texto da busca. */
const codigoDaComanda = p => {
  const texto = conteudoDaComanda(sequenciaTeknisa(p), p.codigo);
  return texto ? '<div class="producao-papel__codigo">' + barrasSvg(texto) + '</div>' : "";
};

export function ordemDePreparo(a, b) {
  const atrasoA = a.preparo?.passou_min ?? -1, atrasoB = b.preparo?.passou_min ?? -1;
  return atrasoB - atrasoA || (a.preparo?.faltam_min ?? Infinity) - (b.preparo?.faltam_min ?? Infinity)
    || (a.hora ?? "").localeCompare(b.hora ?? "") || a.codigo.localeCompare(b.codigo);
}

export function prazoDoPedido(p) {
  const t = p.preparo;
  if (t?.passou_min != null) return t.passou_min ? t.passou_min + " min de atraso" : "Prazo acabou agora";
  if (t?.prazo) return "Pronto até " + t.prazo;
  if (t?.faltam_min != null) return "Pronto em " + t.faltam_min + " min";
  return p.etapa === "em preparo" ? "Prazo a conferir" : p.etapa;
}

function itensDaComanda(itens) {
  return itens.map(i => {
    const nome = i.produto || "Item a conferir";
    const q = Number.isSafeInteger(i.quantidade) && i.quantidade > 0 ? i.quantidade + " × " : "Qtd. a conferir · ";
    const textos = [...new Set([...(i.opcoes ?? []), ...(i.observacoes ?? []).map(n => n.texto),
      ...(i.conferir_observacao ? ["Observação indicada; texto ainda não veio nesta leitura — conferir na comanda antes de produzir"] : [])].filter(Boolean))];
    return '<li><strong>' + esc(q + nome) + '</strong>' + textos.map(t => '<span>' + esc(t) + '</span>').join("") + '</li>';
  }).join("");
}

function comandasDaPraca(itens, o, pedidoAtual) {
  const porPedido = new Map();
  for (const i of itens) {
    if (i.etapa !== "em preparo") continue;
    const p = pedidoAtual(o, i.chave_gestor);
    if (p?.etapa !== "em preparo") continue;
    if (!porPedido.has(i.chave_gestor)) porPedido.set(i.chave_gestor, { p, itens: [] });
    porPedido.get(i.chave_gestor).itens.push(i);
  }
  return [...porPedido.values()].sort((a, b) => ordemDePreparo(a.p, b.p));
}

function secaoDeProducao(nome, comandas, fichas) {
  if (!comandas.length) return "";
  return '<div class="producao-papel__praca"><h4>' + esc(nome) + '</h4>' + comandas.map(({ p, itens }) =>
    '<div class="producao-papel__pedido"><div class="producao-papel__id"><b>Teknisa ' + esc(sequenciaTeknisa(p) ?? "a conferir") +
    '</b><span>iFood #' + esc(p.codigo) + '</span></div><strong class="producao-papel__prazo">' + esc(prazoDoPedido(p)) +
    '</strong><ul>' + itensDaComanda(itens) + '</ul>' +
    notasDoPedidoInteiro(fichas, p.chave_gestor).map(t => '<p class="producao-papel__obs">' + esc(t) + '</p>').join("") +
    codigoDaComanda(p) + '</div>').join("") + '</div>';
}

/** Só itens em produção. Uma comanda mista aparece uma vez em cada praça com o seu próprio trabalho. */
export function filaDeProducao(o, pedidoAtual, grupos) {
  const previa = o?.previa_por_praca;
  if (!previa || !o.medicao_itaim) return null;
  const pracas = (grupos ?? previa.grupos).filter(g => ["cozinha", "sushi"].includes(g.ambiente))
    .map(g => ({ nome: g.rotulo, comandas: comandasDaPraca(g.itens, o, pedidoAtual) }))
    .filter(g => g.comandas.length)
    .sort((a, b) => ordemDePreparo(a.comandas[0].p, b.comandas[0].p) || a.nome.localeCompare(b.nome, "pt-BR"));
  const pendentes = grupos == null ? comandasDaPraca(previa.pendentes, o, pedidoAtual) : [];
  const fichas = fichasDaLeitura(o, pedidoAtual);
  // Observação geral NÃO LIDA (21/11): não saber não é o mesmo que não ter. Uma linha só, no topo, com os pedidos.
  const naoLidas = [...new Map([...pracas.flatMap(g => g.comandas), ...pendentes].map(c => [c.p.chave_gestor, c.p])).values()]
    .filter(p => fichas.get(p.chave_gestor)?.notas_do_pedido?.estado === "nao_lida").map(p => "#" + p.codigo);
  const aviso = naoLidas.length ? '<p class="producao-papel__obs">Observação geral não lida: ' +
    esc(naoLidas.length > 10 ? naoLidas.length + " pedidos" : naoLidas.join(", ")) + ' — conferir a comanda da Teknisa antes de liberar.</p>' : "";
  const secoes = pracas.map(g => secaoDeProducao(g.nome, g.comandas, fichas)).join("") + secaoDeProducao("Conferir no caixa", pendentes, fichas);
  const conteudo = secoes ? aviso + secoes : "";
  return { conteudo, vazia: !conteudo };
}

const hora = s => {
  const t = Date.parse(s ?? "");
  return Number.isFinite(t) ? new Date(t - 10800000).toISOString().slice(11, 16) : "a conferir";
};

export function atalhoImprimir(o, pedidoAtual, grupos, nome, rota) {
  const dados = estadoDosDados(o);
  const fila = dados.bloqueia ? null : filaDeProducao(o, pedidoAtual, grupos);
  const liberada = fila && !fila.vazia;
  const modelo = liberada ? '<template data-fila-termica><header class="bilhete__cabeca"><b>TATÁ ITAIM · PRODUÇÃO</b><p>' +
    esc(nome || "Fila de produção") + ' · leitura ' + esc(hora(o.lido_em)) + '</p></header>' + fila.conteudo + '</template>' : "";
  const rotulo = nome ? "Imprimir esta praça" : "Imprimir fila";
  const nota = !liberada ? '<small>' + (fila?.vazia ? "Fila vazia" : "Aguardando leitura") + '</small>' : "";
  return '<div class="imprimir-atalho" data-impressao>' +
    '<button type="button" class="impressao__botao" data-imprimir-bilhete' + (liberada ? "" : " disabled") + '>' + rotulo + '</button>' +
    '<a href="' + esc("#" + rota + "&menu=imprimir") + '">Opções de impressão</a>' + nota +
    '<span role="status" data-impressao-aviso hidden></span>' + modelo + '</div>';
}
