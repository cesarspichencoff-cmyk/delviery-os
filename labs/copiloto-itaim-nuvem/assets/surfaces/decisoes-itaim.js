/**
 * Decisões por praça do Copiloto do Itaim (21/11): em vez de indicador, a INSTRUÇÃO. Funções puras sobre a leitura
 * (a mesma do turno, já sem as partes conferidas na Boqueta desta aba).
 *
 * Regra de ordem, escolhida pelo experimento de 300 jantares sintéticos (experimento-parte-que-falta.mjs, SIMULAÇÃO):
 * reordenar a produção para liberar entregador quase não ajuda e às vezes piora o pior atraso; então a praça segue o
 * MAIS ATRASADO primeiro, depois o prazo mais perto (guarda 0: ninguém passa à frente de pedido atrasado). O ganho
 * está no que a tela diz: qual item, quantos, para qual sequência, com qual exceção e até quando — e o que fazer JUNTO:
 * o mesmo item de outras comandas que vencem perto, pegando carona no lote do primeiro, nunca no lugar dele.
 */
import { esc } from "../components/ui.js";
import { identidadeEmDestaque, sequenciaTeknisa } from "./turno-itaim.js";
import { ordemDePreparo, prazoDoPedido } from "./fila-producao-itaim.js";
// A observação do pedido inteiro tem UMA regra, a mesma da fila impressa (busca-itaim.js).
import { fichasDaLeitura, notasDoPedidoInteiro } from "./busca-itaim.js";

/**
 * Restrição alimentar escrita no ITEM (alergia, intolerância, sem glúten...). Só serve para AFASTAR do lote: um falso
 * positivo custa um lote; um falso negativo é o comportamento de antes, com a exceção do item ainda na tela.
 */
// "al[eé]rg" (22/11): "alérgico", com acento, escapava de "alerg" — achado no polimento da Boqueta, travado em teste.
export const RESTRICAO = /al[eé]rg|intoler|cel[ií]ac|gl[uú]ten|lactose|amendoim|castanha|crust[aá]ce|frutos do mar|vegan|vegetarian/i;
const temRestricao = itens => itens.some(i => excecoes(i).some(t => RESTRICAO.test(t)));

/** Janela do "fazer junto": outra comanda entra no lote se já atrasou ou vence em até isto. */
export const JANELA_DO_LOTE_MIN = 10;
/**
 * Regras do lote escolhidas pelo ESTRESSE (experimento-fazer-junto.mjs, SIMULAÇÃO: 44/60/75 pedidos × 3 custos de
 * preparo × 2 conjuntos de 200 noites). Sem elas, o lote piora o pior atraso quando juntar economiza pouco e põe pedido
 * com restrição no lote. Com elas, nenhum dos 9 cenários piora o pior atraso nem os atrasos acima de 15 min:
 *   - TETO: no máximo isto de unidades do mesmo produto no lote, contando as do primeiro;
 *   - LIMITE: com o primeiro atrasado isto ou mais, só pega carona comanda que também já atrasou;
 *   - OBSERVAÇÃO: só entra no lote pedido cuja observação geral foi LIDA e não existe ("nenhuma"), e item sem
 *     observação a ler. Alergia, observação geral, observação não lida ou revisão retida → faz separado. Segurança
 *     não é tempo: informação incompleta não vira orientação de juntar.
 */
export const TETO_DO_LOTE = 8;
export const LIMITE_DO_PRIMEIRO_MIN = 5;
const identidade = p => "Teknisa " + (sequenciaTeknisa(p) ?? "a conferir") + " · iFood #" + p.codigo;
const unidades = n => n + (n === 1 ? " unidade" : " unidades");

/** As partes em preparo da praça (só itens "em preparo" de pedidos em preparo com identidade única), na ordem da praça. */
export function partesDaPraca(o, praca, pedidoAtual) {
  if (!o?.disponivel || o.leitura_velha || !o.previa_por_praca) return [];
  const g = o.previa_por_praca.grupos.find(x => x.praca === praca);
  if (!g) return [];
  const porPedido = new Map();
  for (const i of g.itens) {
    if (i.etapa !== "em preparo" || !i.produto || !Number.isSafeInteger(i.quantidade) || i.quantidade <= 0) continue;
    const p = pedidoAtual(o, i.chave_gestor);
    if (p?.etapa !== "em preparo") continue;
    const x = porPedido.get(p.chave_gestor) ?? { p, itens: [] };
    x.itens.push(i);
    porPedido.set(p.chave_gestor, x);
  }
  return [...porPedido.values()].sort((a, b) => ordemDePreparo(a.p, b.p));
}

const venceNaJanela = (p, janela) => p.preparo?.passou_min != null || (p.preparo?.faltam_min != null && p.preparo.faltam_min <= janela);
const excecoes = i => [...(i.opcoes ?? []), ...(i.observacoes ?? []).map(n => n.texto), ...(i.conferir_observacao ? ["ler a observação na comanda"] : [])];

/**
 * A próxima ação da praça: o primeiro pedido da ordem (mais atrasado, depois prazo mais perto), item por item com as
 * exceções, e o lote — o mesmo produto em outras comandas desta praça que já atrasaram ou vencem na janela, cada uma
 * com a sua exceção. Diz também se o pedido tem entregador esperando e se é a última parte que falta (pela leitura).
 */
export function proximaAcaoDaPraca(o, praca, pedidoAtual, { janela = JANELA_DO_LOTE_MIN, teto = TETO_DO_LOTE, limite = LIMITE_DO_PRIMEIRO_MIN } = {}) {
  const partes = partesDaPraca(o, praca, pedidoAtual);
  if (!partes.length) return null;
  const [primeiro, ...resto] = partes;
  const p = primeiro.p;
  const outrasPracas = (o.previa_por_praca.grupos ?? []).filter(g => g.praca !== praca && g.itens.some(i => i.chave_gestor === p.chave_gestor && i.etapa === "em preparo"))
    .map(g => g.rotulo);
  const semPraca = (o.previa_por_praca.pendentes ?? []).some(i => i.chave_gestor === p.chave_gestor);
  const fichas = fichasDaLeitura(o, pedidoAtual);
  const notaGeral = chave => fichas.get(chave)?.notas_do_pedido?.estado ?? "nao_lida";
  const chaveDoItem = i => i.codigo_produto ?? i.produto;
  const produtos = new Set(primeiro.itens.map(chaveDoItem));
  // Candidatas: o mesmo produto em comandas desta praça que já atrasaram ou vencem na janela.
  const candidatas = [];
  for (const x of resto) {
    if (!venceNaJanela(x.p, janela)) continue;
    const mesmos = x.itens.filter(i => produtos.has(chaveDoItem(i)));
    if (mesmos.length) candidatas.push({ p: x.p, itens: mesmos });
  }
  // As regras do lote (estresse, ver TETO_DO_LOTE). Quem fica de fora fica DITO, com o motivo.
  const lote = [], separadas = [], depoisPorAtraso = [], depoisPorTeto = [];
  let semLote = null;
  const atrasoDoPrimeiro = p.preparo?.passou_min ?? null;
  if (candidatas.length) {
    const nota = notaGeral(p.chave_gestor);
    if (nota === "nao_lida") semLote = "as observações gerais deste pedido não foram lidas — faça separado";
    else if (nota !== "nenhuma") semLote = "o pedido tem observação geral — faça separado";
    else if (primeiro.itens.some(i => i.conferir_observacao)) semLote = "a observação do item não foi lida — faça separado";
    else if (temRestricao(primeiro.itens)) semLote = "o item tem restrição alimentar — faça separado";
    else {
      const soma = new Map([...produtos].map(k => [k, primeiro.itens.filter(i => chaveDoItem(i) === k).reduce((s, i) => s + i.quantidade, 0)]));
      for (const x of candidatas) {
        if (atrasoDoPrimeiro != null && atrasoDoPrimeiro >= limite && x.p.preparo?.passou_min == null) { depoisPorAtraso.push(x); continue; }
        if (notaGeral(x.p.chave_gestor) !== "nenhuma" || x.itens.some(i => i.conferir_observacao)) { separadas.push(x); continue; }
        if (temRestricao(x.itens)) { separadas.push(x); continue; }
        if (x.itens.some(i => soma.get(chaveDoItem(i)) + x.itens.filter(j => chaveDoItem(j) === chaveDoItem(i)).reduce((s, j) => s + j.quantidade, 0) > teto)) { depoisPorTeto.push(x); continue; }
        for (const i of x.itens) soma.set(chaveDoItem(i), soma.get(chaveDoItem(i)) + i.quantidade);
        lote.push(x);
      }
    }
  }
  const entregador = p.entregador?.situacao === "na loja" ? "entregador na loja" + (p.entregador.ha_min != null ? " há " + p.entregador.ha_min + " min" : "") : null;
  for (const x of lote) x.notas = notasDoPedidoInteiro(fichas, x.p.chave_gestor);
  return { praca, pedido: p, itens: primeiro.itens, notas: notasDoPedidoInteiro(fichas, p.chave_gestor), outras_pracas: outrasPracas, sem_praca: semPraca, entregador, lote,
    sem_lote: semLote, separadas, depois_por_atraso: depoisPorAtraso, depois_por_teto: depoisPorTeto, atraso_do_primeiro: atrasoDoPrimeiro, teto,
    ultima_parte: !outrasPracas.length && !semPraca,
    total_do_lote: [...produtos].map(k => {
      const soma = [primeiro, ...lote].flatMap(x => x.itens).filter(i => (i.codigo_produto ?? i.produto) === k).reduce((s, i) => s + i.quantidade, 0);
      return { produto: primeiro.itens.find(i => (i.codigo_produto ?? i.produto) === k).produto, quantidade: soma };
    }) };
}

/** A instrução em HTML para o topo da praça (Preparo por praça). Sem pedido, nada (a praça diz que está em dia). */
export function instrucaoDaPraca(o, praca, pedidoAtual, opcoes) {
  const a = proximaAcaoDaPraca(o, praca, pedidoAtual, opcoes);
  if (!a) return "";
  const linhas = a.itens.map(i => "<li><strong>" + esc(i.quantidade + " × " + i.produto) + "</strong>" + excecoes(i).map(e => '<span class="decisao__excecao">' + esc(e) + "</span>").join("") + "</li>").join("");
  const doPedido = notas => notas.map(t => '<p class="decisao__excecao decisao__pedido-inteiro">' + esc(t) + "</p>").join("");
  const depende = a.ultima_parte ? "Só falta esta praça para o pedido sair." : a.sem_praca ? "O pedido também tem item com praça a conferir no caixa."
    : "O pedido também espera " + a.outras_pracas.join(" e ") + ".";
  // Cada comanda do lote com cada item e A SUA exceção: "2 sem cream cheese" e "1 sem cebolinha" nunca se misturam.
  const itemComExcecao = i => "<li>" + esc(i.quantidade + " × " + i.produto) + excecoes(i).map(e => '<span class="decisao__excecao">' + esc(e) + "</span>").join("") + "</li>";
  const junto = a.lote.length ? '<div class="decisao__junto"><strong>Fazer junto · ' + esc(a.total_do_lote.map(t => t.quantidade + " × " + t.produto).join(" + ")) + "</strong><ul>" +
    a.lote.map(x => '<li><span class="decisao__comanda">' + esc(identidade(x.p) + " · " + prazoDoPedido(x.p)) + "</span><ul>" + x.itens.map(itemComExcecao).join("") + "</ul>" + doPedido(x.notas) + "</li>").join("") +
    '</ul><small>Cada comanda com a sua exceção. O primeiro pedido sai primeiro.</small></div>' : "";
  // Por que não juntou (estresse de 21/11): dito em uma linha, nunca em silêncio.
  const codigos = xs => xs.map(x => "#" + x.p.codigo).join(", ");
  const fora = [
    a.sem_lote ? "Sem lote: " + a.sem_lote + "." : "",
    a.separadas.length ? "Separado, por observação ou restrição do pedido ou do item: " + codigos(a.separadas) + "." : "",
    a.depois_por_atraso.length ? "Fica para depois (o primeiro já atrasou " + a.atraso_do_primeiro + " min; só junta quem também atrasou): " + codigos(a.depois_por_atraso) + "." : "",
    a.depois_por_teto.length ? "Fica para depois (lote de até " + a.teto + " unidades): " + codigos(a.depois_por_teto) + "." : "",
  ].filter(Boolean).map(t => '<p class="decisao__fora-do-lote">' + esc(t) + "</p>").join("");
  return '<aside class="decisao" data-decisao-praca="' + esc(a.praca) + '" aria-label="Próxima ação da praça"><p class="decisao__rotulo">Fazer agora</p>' +
    '<p class="decisao__pedido"><strong>' + identidadeEmDestaque(a.pedido) + "</strong> · " + esc(prazoDoPedido(a.pedido)) + (a.entregador ? " · " + esc(a.entregador) : "") + "</p>" +
    "<ul>" + linhas + "</ul>" + doPedido(a.notas) + '<p class="decisao__depende">' + esc(depende) + "</p>" + junto + fora + "</aside>";
}

/** Resumo em texto da próxima ação (para teste e para leitura em voz alta, se um dia a voz falar). */
export function frasesDaPraca(o, praca, pedidoAtual, opcoes) {
  const a = proximaAcaoDaPraca(o, praca, pedidoAtual, opcoes);
  if (!a) return null;
  return { agora: a.itens.map(i => i.quantidade + " × " + i.produto).join(", ") + " · " + identidade(a.pedido) + " · " + prazoDoPedido(a.pedido) + (a.entregador ? " · " + a.entregador : ""),
    junto: a.lote.length ? a.total_do_lote.map(t => t.quantidade + " × " + t.produto).join(" + ") + " (" + a.lote.length + (a.lote.length === 1 ? " comanda a mais)" : " comandas a mais)") : null,
    unidades_do_primeiro: unidades(a.itens.reduce((s, i) => s + i.quantidade, 0)), ultima_parte: a.ultima_parte, sem_lote: a.sem_lote };
}
