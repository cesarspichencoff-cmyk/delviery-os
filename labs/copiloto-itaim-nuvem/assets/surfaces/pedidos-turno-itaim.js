import { esc } from "../components/ui.js";
import { rotaItaim, sequenciaTeknisa } from "./turno-itaim.js";
import { ordemDePreparo, prazoDoPedido } from "./fila-producao-itaim.js";

const FILTROS = [
  ["todos", "Em andamento"], ["problemas", "Com problema"], ["atrasados", "Atrasados"],
  ["so-quentes", "Só quentes"], ["quentes-frios", "Quentes + frios"], ["quentes-enrolados", "Quentes + enrolados"],
  ["so-combinados", "Só combinados"],
];
const QUENTES = new Set(["cozinha_quentes", "enrolados_quentes"]);
const FRIOS = new Set(["enrolados", "duplas", "combinados"]);

export function motivosDoPedido(p, podeConferir) {
  const motivos = [];
  const classe = p.teknisa?.classe;
  const emProducao = p.etapa === "em preparo" || p.etapa.startsWith("pronto");
  if (podeConferir && classe === "sem_comanda_na_teknisa") motivos.push("Comanda não localizada · conferir na Teknisa antes de relançar");
  if (podeConferir && emProducao) {
    if (classe === "item_ou_quantidade_divergente") motivos.push("Conferir itens e quantidades na comanda");
    else if (classe === "identidade_ambigua" || classe === "revisao_retida") motivos.push("Conferir qual é a comanda no caixa");
    else if (classe === "observacao_divergente" || classe === "observacao_nao_lida_pela_teknisa") motivos.push("Conferir a observação do pedido");
  }
  if (p.etapa === "em preparo" && p.preparo?.passou_min != null) motivos.push(prazoDoPedido(p));
  return motivos;
}

function filas(o, podeConferir) {
  const porChave = new Map();
  for (const grupo of o.medicao_itaim?.composicoes ?? []) {
    const pracas = grupo.id.split("-");
    const quentes = pracas.filter(p => QUENTES.has(p)).length;
    const sel = [];
    if (quentes && quentes === pracas.length) sel.push("so-quentes");
    if (quentes && pracas.some(p => FRIOS.has(p))) sel.push("quentes-frios");
    if (quentes && pracas.includes("enrolados") && pracas.every(p => p === "enrolados" || QUENTES.has(p))) sel.push("quentes-enrolados");
    if (pracas.length === 1 && pracas[0] === "combinados") sel.push("so-combinados");
    for (const p of grupo.pedidos) porChave.set(p.chave_gestor, sel);
  }
  const unicos = new Map();
  for (const p of o.pedidos) {
    if (!p.ativo || !p.chave_gestor || unicos.has(p.chave_gestor)) continue;
    const avisos = motivosDoPedido(p, podeConferir);
    const filtros = ["todos", ...(porChave.get(p.chave_gestor) ?? [])];
    if (avisos.length) filtros.push("problemas");
    if (p.etapa === "em preparo" && p.preparo?.passou_min != null) filtros.push("atrasados");
    unicos.set(p.chave_gestor, { p, avisos, filtros });
  }
  return [...unicos.values()].sort((a, b) => ordemDePreparo(a.p, b.p));
}

export function faixaDoTurno(o, turnos, rota, podeConferir) {
  const vivo = o?.disponivel && !o.leitura_velha;
  const turno = (k, nome) => {
    const v = vivo && turnos?.[k];
    const pendente = v && v.estado === "a_iniciar";
    const numero = !v || pendente || (v.estado === "parcial" && !v.recebidos) ? "—" : v.recebidos;
    const nota = !v ? "Sem leitura" : pendente ? "Ainda não abriu" : [v.estado === "parcial" ? "Parcial" : "Recebidos",
      v.cancelados ? v.cancelados + " cancel." : ""].filter(Boolean).join(" · ");
    return '<div class="turno-metrica"><span>' + nome + '</span><strong>' + esc(numero) + '</strong><small>' + esc(nota) + '</small></div>';
  };
  const ps = vivo ? filas(o, podeConferir).filter(x => x.avisos.length).length : 0;
  const link = (f, nome, n, nota, destaque) => '<a class="turno-metrica"' + (destaque ? ' data-alerta="sim"' : '') +
    ' href="' + esc(rotaItaim(rota, {menu:"fila", filtro:f})) + '"><span>' + nome + '</span><strong>' + esc(n) + '</strong><small>' + esc(nota) + '</small></a>';
  return '<section class="turno-numeros" aria-label="Movimento do delivery de hoje">' + turno("almoco","Almoço") + turno("jantar","Jantar") +
    link("todos","Em andamento",vivo ? o.contagens.em_andamento : "—",vivo ? (o.contagens.na_rua ?? 0) + " na rua" : "Sem leitura") +
    link("problemas","Com problema",vivo && (podeConferir || ps) ? ps : "—",!vivo ? "Sem leitura" : !podeConferir ? "Conferência parcial" : ps ? "Ver comandas" : "Em dia", vivo && ps) + '</section>';
}

export function filaDePedidos(o, rota, filtro, podeConferir) {
  if (!o?.disponivel || o.leitura_velha) return '<p role="status">Aguardando a leitura dos pedidos.</p>';
  if (!FILTROS.some(([k]) => k === filtro)) filtro = "todos";
  const todas = filas(o, podeConferir), casos = todas.filter(x => x.filtros.includes(filtro));
  const filtros = FILTROS.map(([k, nome]) => '<a href="' + esc(rotaItaim(rota,{menu:"fila",filtro:k})) + '"' +
    (k === filtro ? ' aria-current="page"' : '') + '>' + esc(nome) + '</a>').join("");
  const parcial = !podeConferir && filtro === "problemas" ? '<p role="status">Conferência com a Teknisa indisponível. Os prazos do iFood continuam abaixo.</p>' : "";
  const itens = casos.map(({p, avisos}) => {
    const resumo = filtro === "problemas" ? avisos : [p.etapa, ...(p.etapa === "em preparo" ? [prazoDoPedido(p)] : [])];
    const href = rotaItaim(rota, {menu:"fila", filtro, ficha:p.chave_gestor});
    return '<li><a class="turno-pedido" href="' + esc(href) + '"><b>Teknisa ' + esc(sequenciaTeknisa(p) ?? "a conferir") +
      '</b><span>iFood #' + esc(p.codigo) + ' · ' + esc(p.hora) + '</span><small>' + esc(resumo.join(" · ")) + '</small></a></li>';
  }).join("");
  return '<nav class="turno-abas turno-filtros" aria-label="Filtrar pedidos">' + filtros + '</nav>' + parcial +
    (itens ? '<ul class="turno-pedidos">' + itens + '</ul>' : '<p>Nenhum pedido neste filtro' + (podeConferir ? ' agora.' : ' na leitura disponível.') + '</p>');
}
