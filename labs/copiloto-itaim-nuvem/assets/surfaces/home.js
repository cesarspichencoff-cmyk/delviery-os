import {painelSetorial,complementarSetorial,sinalSetorial} from "./previsao-intradiaria.js";
import {telaObservacaoProducao} from "./observacao-restaurante.js";
import {telaReaderV120} from "./salao-reader-v120.js";
import {telaProducaoSalao} from "./salao-producao-v117.js";
import {telaCopilotoSalao} from "./copiloto-salao-v117.js";
const paramsSalao=p=>["agora","tv","mesa","comandas","equipe","resultados","producao"].includes(p.get("salao_view"))?p.get("salao_view"):"agora";
import {resumoProducaoCanais} from "./producao-canais-v112.js";
import {telaCozinhaTV} from "./cozinha-tv-v112.js";
import {telaReposicaoV112,resumoAlmocoV112,resumoSalaoAoVivoV112} from "./reposicao-v112-ui.js";
import {telaCozinhaV112,telaSalaoV112} from "./cozinha-v112.js";
/**
 * DeliveryOS — HOME · O ORGANISMO OPERACIONAL
 * ============================================================================
 * AUTORIDADE VISUAL: Sprint Visual DeliveryOS V2 (Nivel 1) e Organismo
 * Operacional V3.3 (Nivel 2), em
 * `docs/design/canonical/deliveryos-visual-v2/extracted/`. NAO o Design System
 * da Unidade 6, e NAO `app-v1` — os dois sao Nivel 4 e 5. Ver PB9, L33 e D52.
 *
 * A home nao e uma grade de cartoes. E UMA superficie unica onde a operacao
 * inteira aparece na forma do caminho do pedido:
 *
 *        Caixa
 *      /       \
 *   Sushi     Cozinha        (Sushi carrega suas 4 subareas — D46)
 *      \       /
 *     Conferencia
 *          |
 *       Motoboy
 *
 * As quatro leis desta superficie, todas do V3.3 prancha 13:
 *   1. A area CRESCE em degraus (normal, atencao, pressao), nunca continuamente.
 *      O degrau e `cor`, que vem do motor. A pressao em % nunca vira tamanho.
 *   2. A ligacao so aparece quando a dependencia esta ATIVA agora, e engrossa
 *      quando a pressao a atravessa. Quem decide isso e `vm.ligacoes` (D53).
 *   3. Cor nunca e o unico sinal: escala, texto e informacao mudam juntos.
 *   4. O resto RECUA, e recuar nunca e sumir.
 *
 * O QUE ESTA SUPERFICIE NAO FAZ: nao calcula estado, gravidade, ligacao,
 * orientacao, confianca nem acao. Tudo isso chega pronto na view model.
 *
 * NENHUM CONTROLE EXECUTA. Nao ha botao, formulario, campo de entrada nem
 * handler neste arquivo — H25 le o proprio codigo-fonte e reprova qualquer um
 * deles. Aproximar-se de uma area e NAVEGACAO: um link que troca a consulta da
 * URL. A pilula de orientacao continua sendo uma div, porque continua nao
 * existindo o que executar.
 */

import { blocoLimitacoes, campo, esc, selos } from "../components/ui.js";
import { decidirTurno, expedicaoAgora, identidadeItaim, mostrarPrevisao, produtosAtrasados, quadroAgora, rankingAtrasados, rotaItaim, sacolasAgora, sequenciaTeknisa } from "./turno-itaim.js";
import { fluxoDaLoja } from "./fluxo-itaim.js";
import { painelInteligencia, previsaoParaCenario } from "./inteligencia-operacional-itaim.js";
import { painelDosMotoboys } from "./painel-motoboys.js";
import { painelDaBancada, partesRecebidasNestaAba } from "./painel-bancada-itaim.js";
import { atalhoImprimir } from "./fila-producao-itaim.js";
import { divergenciaDoPedido, fichaDaBusca, formularioDaBusca, marcasDaTela, observacoesDoPedido, telaBusca } from "./busca-itaim.js";
import { centralDeMensagens, mensagensDoPedido, telaVolumes, vistoDoPedido } from "./acoes-tela-itaim.js";
import { leituraComBancada, leituraConferida } from "./parte-que-falta-itaim.js";
import { faixaDoTurno, filaDePedidos, motivosDoPedido } from "./pedidos-turno-itaim.js";
import { telaImpressao } from "./impressao-itaim.js";
import { telaBoquetaQuentes } from "./boqueta-quentes-itaim.js";
import { telaKdsSushi } from "./kds-sushi-itaim.js";
import { telaRelatorios } from "./relatorios-itaim.js";

/* ------------------------------------------------------------------ *
 * Vocabulario visual — a traducao, e so ela
 * ------------------------------------------------------------------ */

/**
 * A forma de cada area na superficie. Nao sao seis retangulos iguais: o caminho
 * do pedido tem entrada, producao, fechamento e saida, e cada um tem corpo
 * proprio. `nucleo` e circulo (producao viva); `pilula` e travessia.
 */
const FORMA = {
  caixa: "pilula",
  sushi: "nucleo",
  enrolados_quentes: "nucleo",
  cozinha: "nucleo",
  conferencia: "pilula",
  motoboy: "pilula",
};

/** As tres fileiras da superficie, na ordem do pedido. */
const FILEIRAS = [
  { id: "entrada", areas: ["caixa"] },
  { id: "producao", areas: ["sushi", "enrolados_quentes", "cozinha"] },
  { id: "fechamento", areas: ["conferencia"] },
  { id: "saida", areas: ["motoboy"] },
];

function ambientesDaHome(vm) {
  if (!vm.rota_home) return vm.ambientes;
  const sushi = vm.ambientes.find(a => a.id === "sushi");
  const quentes = sushi?.subareas.find(p => p.id === "enrolados_quentes");
  if (!quentes) return vm.ambientes;
  return vm.ambientes.flatMap(a => a !== sushi ? [a] : [
    { ...a, subareas: a.subareas.filter(p => p !== quentes) },
    { ...quentes, descricao: "Praça de Sushi Quentes.", medicao: a.medicao, subareas: [] },
  ]);
}

function areaDoFoco(vm) {
  const f = vm.foco;
  return f?.subarea === "enrolados_quentes" && vm.ambientes.some(a => a.id === f.subarea)
    ? f.subarea : f?.ambiente ?? null;
}

/**
 * Como a ausencia se apresenta. Sao motivos DIFERENTES e o contrato canonico
 * mantem as duas linguagens separadas: falta de integracao fala em neutro
 * tracejado ("informacao incompleta, forma nao so cor"), falha de leitura fala
 * em cinza-ardosia e "nunca se confunde com pressao ambar".
 *
 * A interface nao classifica nada aqui: `motivo` ja vem do `Campo<T>`, que
 * obriga quem produz o dado a dizer POR QUE ele nao existe.
 */
function especieDeAusencia(a) {
  if (a.pressao.observado === true) return null;
  if (a.medicao === "sem_medicao_automatica") return "sem_integracao";
  if (a.pressao.motivo === "nao_observado") return "sem_leitura";
  return "sem_integracao";
}

/**
 * O tipo de evidencia e um codigo de catalogo (`tempo_sem_ficar_pronto`), util
 * para auditoria e ilegivel numa sexta-feira de pico. Aqui ele vira frase.
 *
 * Isto e formatacao, nao traducao de dado: o codigo continua inteiro no view
 * model e na trilha de auditoria. O que a superficie nao faz e mostrar
 * `sublinhado_com_underscore` para quem esta operando.
 */
function legivel(codigo) {
  return String(codigo).replace(/_/g, " ");
}

/** O degrau da area, e nada mais. Nunca a porcentagem. */
function degrau(cor) {
  if (cor === "vermelho") return "3";
  if (cor === "amarelo") return "2";
  if (cor === "verde") return "1";
  return "0";
}

/* ------------------------------------------------------------------ *
 * Cabecalho vivo
 * ------------------------------------------------------------------ */

function hora(iso) {
  // A hora exata do ultimo dado confiavel, em mono. Contrato dos estados
  // tecnicos, secao 03: "a memoria, recuada, com hora exata em fonte mono".
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`;
}

function topo(vm) {
  const h = hora(vm.observado_em);
  // A etiqueta da demonstracao nao pode afirmar telemetria operacional viva.
  // Leitura parcial nao e falha tecnica nem "ao vivo": e incompleta, e fala a
  // linguagem do incompleto (neutro tracejado), com a hora do que foi lido.
  const gestor = vm.rota_home && vm.operacao_ifood?.disponivel;
  const vivo = vm.demonstracao ? "simulado" : gestor || vm.leitura_parcial_de_pedidos ? "parcial" : vm.degradado ? "falha" :
    vm.demonstracao ? "simulado" : vm.sem_leitura_operacional ? "sem-fonte" : "vivo";
  return `<header class="org-topo">
    <span class="org-topo__marca">DeliveryOS</span>
    <span class="org-topo__casa">Tata</span>
    <span class="org-topo__vida" data-estado="${vivo}">
      <span class="org-topo__ponto" aria-hidden="true"></span>
      <span class="org-topo__nota">${
        vm.demonstracao ? "Cenário fictício · homologação" : gestor ? "Pedidos do iFood · leitura do Gestor" : vm.leitura_parcial_de_pedidos
          ? `${vm.demonstracao ? "cenario simulado · " : ""}leitura parcial${h ? ` · Gestor lido as ${esc(h)}` : ""}`
          : vm.degradado
          ? `leitura degradada${h ? ` · ultima leitura ${esc(h)}` : ""}`
          : vm.demonstracao
            ? `cenario simulado${h ? ` · horario da cena ${esc(h)}` : ""}`
            : vm.sem_leitura_operacional
              ? "sem leitura confiavel de pedidos"
              : `ao vivo${h ? ` · leitura ${esc(h)}` : ""}`
      }</span>
    </span>
  </header>`;
}

/**
 * A faixa de demonstracao. Ela e larga e explicita de proposito: o V3.3 tem
 * cenarios demonstrativos, e o contrato canonico proibe que um valor de
 * demonstracao seja confundido com leitura real.
 */
function faixaDemonstracao(vm) {
  if (!vm.demonstracao) return "";
  const cenas = vm.cenas_disponiveis
    ? `<nav class="org-demo__cenas" aria-label="Cenas de demonstracao">${vm.cenas_disponiveis
        .map(
          (c) =>
            `<a class="org-demo__cena" href="?cena=${esc(c)}#/"${
              c === vm.cena ? ' aria-current="true"' : ""
            }>${esc(c)}</a>`,
        )
        .join("")}</nav>`
    : "";
  return `<div class="org-demo" role="note">
    <span class="org-demo__ponto" aria-hidden="true"></span>
    <p class="org-demo__aviso">Demonstracao. Pedidos, tempos e cargas sao fixture; as regras, o cardapio e os limiares sao reais.</p>
    ${cenas}
  </div>`;
}

/**
 * Faixa de falha tecnica. Cinza-ardosia, no topo do palco, com a hora. Ela NAO
 * cresce, NAO fica ambar e NAO entra na contagem de pressao.
 */
/**
 * Faixa do incompleto. Fonte lida em parte NAO e falha tecnica: a ardosia fica
 * para o que parou, e aqui entra o neutro tracejado, ANTES do territorio —
 * porque esta frase qualifica tudo o que vem abaixo dela. O texto chega pronto.
 */
function faixaParcial(vm) {
  if (!vm.leitura_parcial_de_pedidos || !vm.demanda_observada) return "";
  const d = vm.demanda_observada;
  return `<div class="org-parcial" role="status">
    <span class="org-parcial__ponto" aria-hidden="true"></span>
    <span class="org-parcial__texto">${esc(d.cobertura)} ${esc(d.estado_fisico)}${
      d.retencao ? ` ${esc(d.retencao)}` : ""
    }</span>
  </div>`;
}

function faixaTecnica(vm) {
  // Em leitura parcial quem fala e `faixaParcial`: as duas linguagens nao se cruzam.
  if (vm.leitura_parcial_de_pedidos && vm.demanda_observada) return "";
  if (vm.rota_home && vm.operacao_ifood?.medicao_itaim) return "";
  if (!vm.degradado) return "";
  const nomes = vm.fontes_degradadas.map((f) => f.rotulo).join(", ");
  const h = hora(vm.observado_em);
  return `<div class="org-tecnico" role="status">
    <span class="org-tecnico__ponto" aria-hidden="true"></span>
    <span class="org-tecnico__texto">${esc(nomes)} ${vm.rota_home ? "sem medição confiável" : "sem leitura confiavel"}${
      h ? ` · ultima leitura as ${esc(h)}` : ""
    }. As demais areas so podem ser avaliadas com leitura confiavel.</span>
  </div>`;
}

/* ------------------------------------------------------------------ *
 * A legenda editorial — o que a operacao esta dizendo agora
 * ------------------------------------------------------------------ */

function pedidoAtual(o, chave) {
  if (!o?.disponivel || o.leitura_velha || !/^[a-f0-9]{64}$/.test(chave ?? "")) return null;
  const pedidos = o.pedidos.filter(p => p.chave_gestor === chave);
  return pedidos.length === 1 && pedidos[0].ativo ? pedidos[0] : null;
}

// Pré-requisitos do cardápio aplicado ao Itaim, consultados apenas após confirmar a praça do item.
const montagemDoCardapio = new Map([
  ["combinado especial sashimi + sushi 1 pessoa", ["combinados", "Duplas + Enrolados"]],
  ["combinado especial sashimi + sushi 2 pessoas", ["combinados", "Duplas + Enrolados"]],
  ["combinado especial sushi + sashimi 2 pessoas", ["combinados", "Duplas + Enrolados"]],
  ["combinado especial sushi 1 pessoa", ["combinados", "Duplas + Enrolados"]],
  ["combinado especial sushi 2 pessoas", ["combinados", "Duplas + Enrolados"]],
  ["combinado executivo sushi", ["combinados", "Duplas + Enrolados + Sushi Quentes"]],
  ["combinado executivo sushi + sashimi", ["combinados", "Duplas + Enrolados + Sushi Quentes"]],
  ["combinado executivo sushi salmão", ["combinados", "Duplas + Enrolados"]],
  ["combinado kids", ["combinados", "Duplas + Enrolados"]],
  ["combinado salmão 1 pessoa", ["combinados", "Duplas + Enrolados"]],
  ["combinado salmão 2 pessoas", ["combinados", "Duplas + Enrolados"]],
  ["combinado salmão/atum 1 pessoa", ["combinados", "Duplas + Enrolados"]],
  ["combinado salmão/atum 2 pessoas", ["combinados", "Duplas + Enrolados"]],
  ["combinado sushi especial 2 pessoas", ["combinados", "Duplas + Enrolados"]],
  ["combinado tradicional sashimi + sushi 1 pessoa", ["combinados", "Duplas + Enrolados"]],
  ["combinado tradicional sashimi + sushi 2 pessoas", ["combinados", "Duplas + Enrolados"]],
  ["combinado tradicional sushi 1 pessoa", ["combinados", "Duplas + Enrolados"]],
  ["combinado tradicional sushi 2 pessoas", ["combinados", "Duplas + Enrolados"]],
  ["menu dia dos namorados", ["combinados", "Enrolados + Sushi Quentes + Montagem + Sobremesa + Bar"]],
  ["menu dia dos namorados com vinho cortesia", ["combinados", "Enrolados + Sushi Quentes + Montagem + Sobremesa + Bar"]],
]);

/** `junto` entra logo abaixo da identidade da ficha (observações e divergência, busca-itaim.js). */
function producaoPorPedido(o, rota, selecionado = null, junto = "") {
  if (!rota || !o?.disponivel || o.leitura_velha || (!o.previa_por_praca && !selecionado)) return "";
  const pedidos = o.pedidos.filter(p => p.ativo && (selecionado ? p.chave_gestor === selecionado : p.etapa === "em preparo" || p.etapa.startsWith("pronto")));
  const linhasPorPedido = new Map();
  function registrar(item, grupo) {
    if (!item.chave_gestor) return;
    const linhas = linhasPorPedido.get(item.chave_gestor) ?? [];
    linhas.push({ item, grupo });
    linhasPorPedido.set(item.chave_gestor, linhas);
  }
  for (const grupo of o.previa_por_praca?.grupos ?? []) for (const item of grupo.itens) registrar(item, grupo);
  for (const item of o.previa_por_praca?.pendentes ?? []) registrar(item, null);
  const sacolas = new Map((o.medicao_itaim?.duas_sacolas ?? []).map(s => [s.chave_gestor, s]));
  const separarPorDentro = new Map((o.medicao_itaim?.quente_e_frio ?? []).map(s => [s.chave_gestor, s]));
  const ordenados = [...pedidos].sort((a,b) => (b.preparo?.passou_min ?? -1) - (a.preparo?.passou_min ?? -1));

  function linhaProduto({item, grupo}) {
    const cadastro = grupo && montagemDoCardapio.get(item.produto?.normalize("NFC").toLocaleLowerCase("pt-BR").trim());
    const apoio = cadastro && cadastro[0] === grupo.praca ? cadastro[1] : "";
    const notas = (item.observacoes ?? []).map(n => `<span class="org-sinal__resumo">${esc(n.fonte)} · ${esc(n.texto)}</span>`).join("");
    return `<li><strong>${esc(item.descricao ?? "Item a conferir")}</strong>
      <span class="org-sinal__resumo">${grupo ? esc(grupo.rotulo) : "Praça a conferir no caixa"}</span>
      ${apoio ? `<span class="org-sinal__resumo">Apoio previsto no cardápio · ${esc(apoio)}</span>` : ""}
      ${item.opcoes?.length ? `<span class="org-sinal__resumo">Opções · ${esc(item.opcoes.join(" · "))}</span>` : ""}${notas}
      ${item.conferir_observacao ? '<span class="org-sinal__resumo">Observação sinalizada; texto não disponibilizado nesta leitura.</span>' : ""}</li>`;
  }

  function ficha(p) {
    const chave = p.chave_gestor;
    if (!pedidoAtual(o, chave)) return `<li>Pedido #${esc(p.codigo)} · identidade a conferir no caixa</li>`;
    const linhas = linhasPorPedido.get(chave) ?? [];
    const nomes = xs => JSON.stringify(xs.map(i => i.descricao).sort());
    const completa = p.itens.length > 0 && linhas.every(l => l.grupo && l.item.produto)
      && nomes(linhas.map(l => l.item)) === nomes(p.itens);
    const setores = [...new Set(linhas.filter(l => l.grupo).map(l => l.grupo.rotulo))];
    const quantidades = p.itens.map(i => Number(/^(\d+)\s*×\s*\S/u.exec(i.descricao)?.[1]));
    const total = quantidades.length && quantidades.every(q => Number.isSafeInteger(q) && q > 0)
      ? quantidades.reduce((a,b) => a+b, 0) : null;
    const tamanho = total === 1 ? "1 item · 1 unidade" : total ? `${p.itens.length} ${p.itens.length === 1 ? "linha" : "linhas"} · ${total} unidades` : "Quantidade a conferir";
    const prefixo = completa && setores.length === 1 && setores[0] !== "Combinados" ? "Só " : "";
    const titulo = setores.length ? prefixo + setores.join(" + ") + (completa ? "" : " · composição parcial") : "Praça a conferir";
    const atraso = p.etapa === "em preparo" ? p.preparo?.passou_min : null;
    const prazo = atraso == null ? p.etapa : atraso === 0 ? "Prazo recém-vencido" : `${atraso} min além do prazo`;
    const cozinhas = [...new Set(linhas.filter(l => ["sushi","cozinha"].includes(l.grupo?.ambiente)).map(l => l.grupo.rotulo))];
    const acao = !completa ? "Confira a composição no caixa antes de direcionar o pedido." :
      p.etapa.startsWith("pronto") ? "Confira a montagem e a modalidade antes da saída." :
      atraso != null && cozinhas.length ? `Confira os itens com ${cozinhas.join(" e ")}. O prazo é do pedido inteiro.` : "";
    const itens = linhas.map(linhaProduto).join("") || p.itens.map(i => `<li>${esc(i.descricao)}
      ${i.opcoes?.length ? `<span class="turno-nota">${esc(i.opcoes.join(" · "))}</span>` : ""}
      ${i.observacao ? `<span class="turno-nota">${esc(i.observacao)}</span>` : ""}</li>`).join("");
    const s = sacolas.get(chave);
    const qf = separarPorDentro.get(chave);
    const embalagem = s ? `<p class="org-resto__nota">${esc(s.exatas != null ? s.exatas + " sacolas" : "No mínimo " + s.minimo + " sacolas")} pelo motor da Academia · ${esc(s.motivos.join(" · "))}</p>` +
      (s.grupos ?? []).map((g, n) => `<p>Sacola ${n + 1} · ${esc(g.rotulo)} · ${esc(g.itens.map(i => i.quantidade+" × "+i.produto).join(" · "))}</p>`).join("") +
      (s.embalagem_completa === false ? '<p>Embalagem de algum item a conferir no balcão.</p>' : "")
      : qf ? `<p class="org-resto__nota">Uma sacola, quente e frio separados por dentro (motor da Academia)</p>` +
      `<p>Quente · ${esc(qf.quentes.map(i => i.quantidade+" × "+i.produto).join(" · "))}</p><p>Frio · ${esc(qf.frios.map(i => i.quantidade+" × "+i.produto).join(" · "))}</p>` : "";
    const corpo = `<p class="org-resto__nota">${esc(p.etapa)} · ${esc(p.modalidade)} · ${esc(p.hora)}</p>
      ${acao ? `<p>${esc(acao)}</p>` : ""}<ul class="org-previa__itens">${itens}</ul>${embalagem}`;
    if (selecionado) return `<article class="turno-ficha"><h3>${esc(identidadeItaim(p))}</h3>
      <p><strong>${esc(prazo)}</strong> · ${esc(titulo)} · ${esc(tamanho)}</p>${junto}${corpo}</article>`;
    return `<li>${dobra("producao-"+chave, `${identidadeItaim(p)} · ${titulo} · ${tamanho} · ${prazo}`, corpo +
      `<a class="turno-link" href="${esc(rotaItaim(rota,{menu:"producao", ficha:chave}))}">Abrir comanda</a>`)}</li>`;
  }
  if (selecionado) return pedidos.length === 1 && pedidoAtual(o, selecionado) ? ficha(pedidos[0]) : "";
  const lista = ps => `<ul class="org-previa__itens">${ps.map(ficha).join("")}</ul>`;
  return `<section class="org-resto org-turno-filas" aria-label="Produção por pedido"><div class="org-fila__topo"><h2>Produção por pedido</h2>
    <p>Praças dos itens em preparo e prontos</p></div>${pedidos.length ? lista(ordenados.slice(0,3)) : '<p class="org-resto__nota">Nenhum pedido nessas etapas nesta leitura.</p>'}
    ${pedidos.length>3 ? dobra("producao-demais", `Ver os outros ${pedidos.length-3} pedidos`, lista(ordenados.slice(3))) : ""}</section>`;
}

function legenda(vm) {
  if (vm.rota_home && vm.sem_leitura_operacional) {
    const ambiente = vm.modo === "ambiente" ? vm.sinais_em_segundo_plano.find(s => s.severidade >= 2) : null;
    const medicao = vm.operacao_ifood?.medicao_itaim;
    const o = vm.operacao_ifood;
    const pedido = ambiente?.codigo === "S3" ? pedidoAtual(o, ambiente.pedido_id) : null;
    const emEntrega = pedido && ["saiu para entrega", "entregador no destino"].includes(pedido.etapa);
    const minutos = emEntrega ? ambiente.evidencias.find(e => e.tipo === "tempo_em_rua")?.referencia.match(/^(.*)=(\d+)min$/) : null;
    const resumoEntrega = emEntrega ? `Consta em entrega no iFood${minutos?.[1] === pedido.codigo ? ` há ${minutos[2]} min` : ""}.` : "";
    const titulo = vm.foco ? "Foco" : emEntrega ? `Conferir baixa do pedido #${pedido.codigo}` : ambiente ? ambiente.nome : "Operação do Itaim";
    const grupos = o?.disponivel && !o.leitura_velha ? medicao?.atrasos_por_praca ?? [] : [];
    const atrasos = grupos.map(g => {
      const primeiro = g.pedidos[0];
      const destino = primeiro && pedidoAtual(o, primeiro.chave_gestor);
      return `<li><a class="org-fila__referencia" href="${esc(`#${vm.rota_home}&atrasos=${encodeURIComponent(g.praca)}`)}">${esc(g.rotulo)} · ${esc(g.pedidos.length)} em atraso</a>${
        destino ? ` · <a class="org-fila__referencia" href="${esc(`#${vm.rota_home}&pedido=${destino.chave_gestor}`)}">#${esc(destino.codigo)}</a>` : ""}</li>`;
    }).join("");
    const apoio = resumoEntrega || (ambiente?.resumo ?? (medicao
      ? `${medicao.pedidos_abertos} em aberto no iFood · ${vm.operacao_ifood.contagens.em_preparo} em preparo · ${medicao.prontos_para_entrega} prontos para despacho.`
      : vm.operacao_ifood?.disponivel
      ? "Pedidos registrados no iFood. A medição de cada área aparece no mapa."
      : "A leitura dos pedidos está indisponível nesta atualização."));
    return `<div class="org-legenda">
      <span class="org-legenda__kicker">Delivery · Itaim</span>
      <h1 class="org-legenda__frase">${esc(titulo)}</h1>
      ${vm.foco ? "" : `<p class="org-legenda__apoio">${esc(apoio)}</p>`}
      ${emEntrega ? `<a class="org-foco__pedido" href="${esc(`#${vm.rota_home}&pedido=${pedido.chave_gestor}`)}">Ver pedido</a>` : ""}
      ${atrasos ? `<ul class="org-legenda__atrasos" aria-label="Praças com pedidos em atraso">${atrasos}</ul>` : ""}
    </div>`;
  }
  const p = vm.pulso;
  const d = vm.leitura_parcial_de_pedidos ? vm.demanda_observada : null;
  // "Observados no Gestor" e o que se pode afirmar. "Em andamento" afirmaria o
  // total da casa, e isso a leitura parcial nao sustenta.
  const pulso = d
    ? `<p class="org-legenda__pulso"><span class="org-legenda__num">${esc(
        d.total,
      )}</span> ${d.total === 1 ? "pedido observado no Gestor" : "pedidos observados no Gestor"}</p>`
    : p.observado === true
      ? `<p class="org-legenda__pulso"><span class="org-legenda__num">${esc(
          p.valor,
        )}</span> ${p.valor === 1 ? "pedido em andamento" : "pedidos em andamento"}</p>`
      : `<p class="org-legenda__pulso org-legenda__pulso--ausente">${esc(
          p.explicacao,
        )}</p>`;
  return `<div class="org-legenda">
    <span class="org-legenda__kicker">${esc(
      vm.leitura_parcial_de_pedidos ? "leitura parcial" : vm.sem_leitura_operacional ? "sem leitura" : vm.modo,
    )}</span>
    <!--
      H1, e nao <p>. A pagina nao tinha nenhum h1 (medido em M1B-R2 §D): a
      estrutura comecava em h2, e leitor de tela e navegacao por cabecalho
      entram numa arvore sem raiz.

      O h1 e ESTE porque o assunto desta superficie e o ESTADO DA OPERACAO —
      "Calmo", "Ambiente", "Foco" — e nao o nome do modulo. Nao foi acrescentado
      cabecalho invisivel para agradar ferramenta: o h1 e a maior palavra da
      tela, a primeira que a pessoa le, e agora e tambem a primeira que o
      leitor de tela anuncia. A aparencia nao muda em um pixel: a regra ja
      declarava familia, peso, tamanho, entrelinha, espacamento e cor, entao
      nenhum padrao de agente de usuario aparece.
    -->
    <h1 class="org-legenda__frase">${esc(vm.titulo)}</h1>
    <p class="org-legenda__apoio">${esc(vm.apoio)}</p>
    ${pulso}
  </div>`;
}

/* ------------------------------------------------------------------ *
 * As areas — corpos numa superficie, nao cartoes numa grade
 * ------------------------------------------------------------------ */

/**
 * A marca de solidez. "Confianca e solidez": o que foi observado aparece cheio,
 * o que nao foi aparece vazado. Nunca inventamos quantidade — a marca conta se
 * ha leitura, nao quantos pedidos existem.
 */
function marca(a) {
  const cheia = a.pressao.observado === true;
  return `<span class="org-marca" aria-hidden="true"><span class="org-marca__ponto" data-solida="${
    cheia ? "sim" : "nao"
  }"></span></span>`;
}

/**
 * Uma subarea dentro do ambiente.
 *
 * MEDIDO ANTES DE MEXER (M1B-R2, B2). A versao anterior punha TRES corridas de
 * texto — nome, estado e causa — na mesma linha `inline-flex` com
 * `align-items: baseline`, dentro de um contentor de `max-width: 32ch`. Na
 * subarea causadora isso nao cabia, e as tres quebravam INDEPENDENTEMENTE:
 * "Sushi Quentes" virava 68x38 (duas linhas), "segurando o ambiente" virava
 * 135x36 (duas linhas) e "Atencao" ficava com 52x18 (uma linha), todas
 * ancoradas na mesma primeira baseline. O resultado lido na tela era
 * "Sushi Quentes Segurando SEGURANDO o fluxo O AMBIENTE".
 *
 * Duas correcoes, e as duas sao de apresentacao:
 *
 * 1. ESTRUTURA. Nome e estado passam a viver numa linha propria que nao quebra
 *    no meio da palavra; a causa desce para a sua. A subarea causadora deixa de
 *    disputar espaco com as caladas e ganha a largura inteira (CSS).
 *
 * 2. REPETICAO. O texto fixo "segurando o ambiente" repetia o `estado_texto`
 *    que vem da view model — em pressao ele diz "Segurando o fluxo", e a tela
 *    dizia o mesmo verbo duas vezes. `causadora` afirma outra coisa, e o
 *    proprio contrato diz qual: "se esta subarea e a que causa o
 *    congestionamento do ambiente". Entao a frase passa a afirmar a RELACAO, que
 *    e o que o estado nao diz. Nenhum dado mudou: `causadora` continua vindo
 *    pronta, e nada foi escondido.
 */
function linhaDemandaDaPraca(grupos) {
  const emPreparo = grupos.reduce((total, p) => total + (p.em_preparo ?? 0), 0);
  const prontos = grupos.reduce((total, p) => total + (p.prontos ?? 0), 0);
  const pedidos = etapa => new Set(grupos.flatMap(g => g.itens.filter(i => i.etapa === etapa).map(i => i.chave_gestor))).size;
  const textos = [
    emPreparo > 0 ? `${pedidos("em preparo")} em preparo · ${emPreparo} ${emPreparo === 1 ? "item" : "itens"}` : "",
    prontos > 0 ? `${pedidos("pronto")} em pedidos prontos · ${prontos} ${prontos === 1 ? "item" : "itens"}` : "",
  ].filter(Boolean);
  return textos.length ? `<span class="org-demanda-praca">${esc(textos.join(" · "))} <span class="sr-only">no iFood</span></span>` : "";
}

function subarea(s, grupos, medicao, rota) {
  const linhas = grupos.filter(p => p.praca === s.id);
  const atraso = medicao?.atrasos_por_praca.find(p => p.praca === s.id)?.pedidos.length;
  const medido = medicao && (linhas.length > 0 || medicao.composicao_a_conferir.length === 0);
  const estado = s.cor === "sem_medicao" && medido ? (linhas.length ? "" : "Sem itens nesta leitura") : s.estado_texto;
  // No Copiloto do Itaim cada praça é um toque próprio: Enrolados abre Enrolados, não o Sushi inteiro.
  const nome = rota ? `<a class="org-sub__nome org-sub__link" href="${esc(rotaItaim(rota, { area: s.id }))}" aria-label="Abrir ${esc(s.rotulo)}">${esc(s.rotulo)}</a>`
    : `<span class="org-sub__nome">${esc(s.rotulo)}</span>`;
  return `<li class="org-sub" data-cor="${esc(s.cor)}" data-degrau="${degrau(
    s.cor,
  )}"${s.causadora ? ' data-causadora="sim"' : ""}>
    <span class="org-sub__linha">
      ${nome}
      ${estado ? `<span class="org-sub__estado">${esc(estado)}</span>` : ""}
    </span>
    ${linhaDemandaDaPraca(linhas)}
    ${atraso ? `<span class="org-demanda-praca">${atraso} em atraso</span>` : ""}
    ${s.causadora ? `<span class="org-sub__causa">${medicao ? "praça destacada no Foco" : "origem do congestionamento"}</span>` : ""}
    <span class="sr-only">${esc(medido && s.cor === "sem_medicao" ? "Pedidos por praça na leitura do iFood." : s.motivo)}</span>
  </li>`;
}

function medicaoDaArea(a, vm, grupos) {
  const o = vm.operacao_ifood;
  const medicao = o?.medicao_itaim;
  if (!medicao) return null;
  const c = o.contagens;
  if (a.id === "caixa") return `${c.em_preparo} em preparo · ${c.aguardando_aceite} aguardando aceite`;
  if (a.id === "motoboy") return `${medicao.prontos_para_entrega} prontos para despacho · ${c.na_rua} em entrega`;
  if (a.id === "conferencia") return `${medicao.duas_sacolas.length} com separação de sacolas identificada`;
  const chaves = new Set(grupos.flatMap(p => p.itens.filter(i => i.etapa === "em preparo").map(i => i.chave_gestor)));
  const atrasados = new Set(medicao.atrasos_por_praca.filter(p => grupos.some(g => g.praca === p.praca))
    .flatMap(p => p.pedidos.map(i => i.chave_gestor)));
  if (grupos.length === 0 && medicao.composicao_a_conferir.length > 0) return null;
  return `${chaves.size} em preparo nesta leitura${atrasados.size ? ` · ${atrasados.size} em atraso` : ""}`;
}

function demandaDaArea(a, vm) {
  const grupos = vm.operacao_ifood?.previa_por_praca?.grupos ?? [];
  // Praça interna de um ambiente (Enrolados, Duplas, Combinados...): só a própria praça.
  if (a.pai) return grupos.filter(p => p.praca === a.id);
  const quentesSeparado = vm.ambientes.some(area => area.id === "enrolados_quentes");
  return grupos.filter(p => a.id === "enrolados_quentes" ? p.praca === a.id
    : p.ambiente === a.id && !(quentesSeparado && p.praca === "enrolados_quentes"));
}

/**
 * Uma area na superficie geral.
 *
 * `data-degrau` e o unico eixo de tamanho. `data-ausencia` separa "ainda sem
 * dados" de "leitura indisponivel" — as duas linguagens que o contrato dos
 * estados tecnicos manda nunca cruzar.
 */
function area(a, vm) {
  const forma = FORMA[a.id] || "pilula";
  const menuOperacional = { caixa: "fila", conferencia: "sacolas", motoboy: "rua" }[a.id];
  const href = vm.rota_home ? rotaItaim(vm.rota_home, menuOperacional ? {menu:menuOperacional} : {area:a.id}) : `?${new URLSearchParams({
    ...(vm.cena ? { cena: vm.cena } : {}),
    area: a.id,
  }).toString()}#${vm.rota_home ?? "/"}`;

  // A causadora vem PRIMEIRO, e a troca acontece no DOM — nao com `order` no
  // CSS, que separaria a ordem vista da ordem lida por teclado e por leitor de
  // tela. `sort` e estavel, entao as caladas mantem a ordem que chegou.
  const ordenadas = [...a.subareas].sort(
    (x, y) => Number(y.causadora) - Number(x.causadora),
  );
  const grupos = vm.operacao_ifood?.previa_por_praca?.grupos ?? [];
  const demanda = demandaDaArea(a, vm);
  const medicao = medicaoDaArea(a, vm, demanda);
  const ausencia = medicao ? null : especieDeAusencia(a);
  const medicaoSemPressao = medicao && a.cor === "sem_medicao";
  const subs = a.subareas.length
    ? `<ul class="org-subs">${ordenadas.map(s => subarea(s, grupos, vm.operacao_ifood?.medicao_itaim, vm.rota_home)).join("")}</ul>`
    : "";

  return `<div class="org-area" data-area="${esc(a.id)}" data-forma="${forma}" data-cor="${esc(
    a.cor,
  )}" data-degrau="${degrau(a.cor)}"${
    ausencia ? ` data-ausencia="${ausencia}"` : ""
  }${areaDoFoco(vm) === a.id ? ' data-foco="sim"' : ""}>
    <a class="org-area__corpo" href="${esc(href)}" aria-label="Aproximar de ${esc(
      a.rotulo,
    )}">
      ${marca(a)}
      <span class="org-area__nome">${esc(a.rotulo)}</span>
      ${medicaoSemPressao ? "" : `<span class="org-area__estado">${esc(a.estado_texto)}</span>`}
    </a>
    ${linhaDemandaDaPraca(demanda)}
    ${medicao ? `<p class="org-area__info">${esc(medicao)}</p>` : ""}
    ${medicaoSemPressao ? "" : `<p class="org-area__info">${esc(a.motivo)}</p>`}
    ${subs}
  </div>`;
}

/* ------------------------------------------------------------------ *
 * As ligacoes — so aparecem quando a dependencia esta ativa
 * ------------------------------------------------------------------ */

function achar(ligacoes, de, para) {
  return ligacoes.find((l) => l.de === de && l.para === para) || null;
}

/** Um segmento. A intensidade decide espessura, cor, tracejado e movimento. */
function segmento(l, d) {
  const i = l ? l.intensidade : "inerte";
  const titulo = l && l.texto ? `<title>${esc(l.texto)}</title>` : "";
  return `<line class="org-fio" data-intensidade="${i}" x1="${d.x1}" y1="${d.y1}" x2="${d.x2}" y2="${d.y2}">${titulo}</line>`;
}

function ligacoesEntrada(vm, paralelo) {
  const a = achar(vm.ligacoes, "caixa", "sushi");
  const b = achar(vm.ligacoes, "caixa", "cozinha");
  // O tronco herda a maior das duas intensidades: ele carrega as duas.
  const tronco =
    a && a.intensidade === "carregada"
      ? a
      : b && b.intensidade === "carregada"
        ? b
        : a && a.ativa
          ? a
          : b;
  return `<svg class="org-lig" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
    ${segmento(tronco, { x1: 50, y1: 0, x2: 50, y2: 6 })}
    ${segmento(a, { x1: 50, y1: 6, x2: paralelo ? 16.67 : 25, y2: 20 })}
    ${paralelo ? segmento(null, { x1: 50, y1: 6, x2: 50, y2: 20 }) : ""}
    ${segmento(b, { x1: 50, y1: 6, x2: paralelo ? 83.33 : 75, y2: 20 })}
  </svg>`;
}

function ligacoesFechamento(vm, paralelo) {
  const a = achar(vm.ligacoes, "sushi", "conferencia");
  const b = achar(vm.ligacoes, "cozinha", "conferencia");
  const tronco =
    a && a.intensidade === "carregada"
      ? a
      : b && b.intensidade === "carregada"
        ? b
        : a && a.ativa
          ? a
          : b;
  return `<svg class="org-lig" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
    ${segmento(a, { x1: paralelo ? 16.67 : 25, y1: 0, x2: 50, y2: 13 })}
    ${paralelo ? segmento(null, { x1: 50, y1: 0, x2: 50, y2: 13 }) : ""}
    ${segmento(b, { x1: paralelo ? 83.33 : 75, y1: 0, x2: 50, y2: 13 })}
    ${segmento(tronco, { x1: 50, y1: 13, x2: 50, y2: 20 })}
  </svg>`;
}

function ligacaoSaida(vm) {
  const l = achar(vm.ligacoes, "conferencia", "motoboy");
  return `<svg class="org-lig org-lig--curta" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
    ${segmento(l, { x1: 50, y1: 0, x2: 50, y2: 14 })}
  </svg>`;
}

/**
 * As relacoes ativas em texto. A linha SVG comunica intensidade; esta lista
 * comunica CAUSA, e ela existe para quem le por leitor de tela e para quem
 * precisa da frase. Relacao inerte nao aparece — nem aqui, nem la.
 */
function relacoesAtivas(vm) {
  const ativas = vm.ligacoes.filter((l) => l.ativa);
  if (ativas.length === 0) return "";
  return `<ul class="org-relacoes">${ativas
    .map(
      (l) =>
        `<li class="org-relacao" data-intensidade="${esc(l.intensidade)}">${esc(
          l.texto,
        )}</li>`,
    )
    .join("")}</ul>`;
}

/* ------------------------------------------------------------------ *
 * A superficie
 * ------------------------------------------------------------------ */

function superficie(vm) {
  const porId = new Map(vm.ambientes.map((a) => [a.id, a]));
  // Qual area o Foco aponta. Nao e decisao desta tela: vem pronta em
  // `vm.foco.ambiente`. Serve para o TERRITORIO se reorganizar em volta dela —
  // a fileira que a contem segue inteira, e as outras recuam (lei 4).
  const idFoco = areaDoFoco(vm);
  const paralelo = porId.has("enrolados_quentes");
  const fileira = (f) =>
    `<div class="org-fila" data-fila="${f.id}"${f.id === "producao" && paralelo ? ' data-paralelo="sim"' : ""}${
      idFoco !== null && f.areas.includes(idFoco) ? ' data-tem-foco="sim"' : ""
    }>${f.areas
      .map((id) => (porId.has(id) ? area(porId.get(id), vm) : ""))
      .join("")}</div>`;

  return `<div class="org-superficie">
    ${fileira(FILEIRAS[0])}
    ${ligacoesEntrada(vm, paralelo)}
    ${fileira(FILEIRAS[1])}
    ${ligacoesFechamento(vm, paralelo)}
    ${fileira(FILEIRAS[2])}
    ${ligacaoSaida(vm)}
    ${fileira(FILEIRAS[3])}
  </div>`;
}

/* ------------------------------------------------------------------ *
 * O Foco — emerge da superficie, nunca e outra pagina
 * ------------------------------------------------------------------ */

function orientacao(o) {
  if (!o) {
    return `<div class="org-acao org-acao--pura">
      <p class="org-acao__hint">Sem orientacao prescrita</p>
      <div class="org-acao__pilula org-acao__pilula--pura">O foco mostra onde olhar</div>
    </div>`;
  }
  return `<div class="org-acao">
    <p class="org-acao__hint">Uma orientacao</p>
    <!-- DIV, nao botao: nao existe acao a executar. -->
    <div class="org-acao__pilula">${esc(o.acao)}</div>
    <dl class="org-acao__detalhe">
      <dt>Por que</dt><dd>${esc(o.porque)}</dd>
      <dt>Primeiro olhar</dt><dd>${esc(o.primeiro_olhar)}</dd>
      <dt>Limite</dt><dd>${esc(o.impacto)}</dd>
    </dl>
    <div class="org-acao__rodape">
      ${selos(o.selos)}
      ${
        /* Confianca NAO ESTIMADA nao vira campo na tela. Mostrar um bloco de
           ausencia aqui ocuparia espaco para dizer "nao sei" numa superficie
           cuja regra e dar a unica coisa e esconder o resto. */
        o.confianca && o.confianca.observado === true
          ? campo("Confianca", o.confianca)
          : ""
      }
      <p class="org-acao__nada">Nada foi executado. Uma pessoa decide.</p>
    </div>
  </div>`;
}

function foco(vm) {
  if (!vm.foco) return "";
  const f = vm.foco;
  const leitura = vm.operacao_ifood;
  const chave = f.sinal.pedido_id;
  const pedido = vm.rota_home && /^[a-f0-9]{64}$/.test(chave ?? "") && leitura?.disponivel && !leitura.leitura_velha
    ? leitura.pedidos.filter(p => p.chave_gestor === chave) : [];
  const listaDeAtrasos = vm.rota_home && f.sinal.codigo === "S5a" && f.subarea
    ? `#${vm.rota_home}&atrasos=${encodeURIComponent(f.subarea)}` : null;
  const filaEmPreparo = vm.rota_home && f.sinal.codigo === "S5b" && f.subarea
    ? `#${vm.rota_home}&fila=preparo&praca=${encodeURIComponent(f.subarea)}` : null;
  const local = [f.ambiente_rotulo, f.subarea_rotulo].filter(Boolean).join(" · ");
  const evid = f.evidencias.length
    ? `<ul class="org-foco__evidencias">${f.evidencias
        .map(
          (e) =>
            `<li><span class="org-foco__ev-tipo">${esc(legivel(e.tipo))}</span> ${esc(
              e.referencia,
            )}</li>`,
        )
        .join("")}</ul>`
    : "";
  return `<aside class="org-foco" aria-labelledby="focoTitulo">
    <span class="org-foco__entalhe" aria-hidden="true"></span>
    <span class="org-foco__eyebrow">Precisa de atencao${local ? ` · ${esc(local)}` : ""}</span>
    <h2 class="org-foco__titulo" id="focoTitulo">${esc(f.situacao)}</h2>
    <p class="org-foco__consequencia">${esc(f.impacto)}</p>
    ${evid}
    <p class="org-foco__tempo">${esc(f.tempo)}</p>
    ${orientacao(f.orientacao)}
    ${pedido.length === 1 && pedido[0].ativo ? `<a class="org-foco__pedido" href="${esc(`#${vm.rota_home}&pedido=${chave}`)}">Ver pedido</a>` : ""}
    ${listaDeAtrasos ? `<a class="org-foco__pedido" href="${esc(listaDeAtrasos)}">Ver atrasados da praça</a>` : ""}
    ${filaEmPreparo ? `<a class="org-foco__pedido" href="${esc(filaEmPreparo)}">Ver preparo da praça</a>` : ""}
  </aside>`;
}

/* ------------------------------------------------------------------ *
 * Aproximacao de uma area
 * ------------------------------------------------------------------ */

/**
 * Aproximar-se e NAVEGACAO, e por isso o "resto da operacao" nunca sai da tela:
 * o rodape carrega todas as outras areas com o degrau delas. O V3.3 chama isso
 * de minimapa, e a regra e a mesma da prancha 13 — recuar nunca e sumir.
 */
function minimapa(vm, focada) {
  return `<div class="org-minimapa">
    <span class="org-minimapa__rotulo">resto da operacao</span>
    ${vm.ambientes
      .filter((a) => a.id !== focada)
      .map(
        (a) =>
          `<span class="org-minimapa__item" data-cor="${esc(a.cor)}" data-degrau="${degrau(
            a.cor,
          )}"><span class="org-minimapa__ponto" aria-hidden="true"></span>${esc(
            a.rotulo,
          )} <span class="org-minimapa__estado">${esc(a.estado_texto)}</span></span>`,
      )
      .join("")}
  </div>`;
}

function aproximacao(vm, id) {
  const a = vm.ambientes.find((x) => x.id === id);
  if (!a) return "";
  const medicao = medicaoDaArea(a, vm, demandaDaArea(a, vm));
  const ausencia = medicao ? null : especieDeAusencia(a);
  const volta = vm.rota_home ? `#${vm.rota_home}` : `?${new URLSearchParams(vm.cena ? { cena: vm.cena } : {}).toString()}#/`;

  const entram = vm.ligacoes.filter((l) => l.para === id);
  const saem = vm.ligacoes.filter((l) => l.de === id);
  const caminho = [...entram.map((l) => l.de_rotulo), a.rotulo, ...saem.map((l) => l.para_rotulo)]
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join(" → ");

  const daArea = vm.sinais_em_segundo_plano.filter((s) => s.ambiente === id);
  const acontecendo = daArea.length
    ? `<ul class="org-aprox__linhas">${daArea
        .slice(0, 6)
        .map(
          (s) =>
            `<li data-sev="${esc(s.severidade)}"><span class="org-aprox__alvo">${esc(
              s.alvo_rotulo,
            )}</span> ${esc(s.resumo)}</li>`,
        )
        .join("")}${
        daArea.length > 6
          ? `<li class="org-aprox__resto">Mais ${daArea.length - 6} nesta area.</li>`
          : ""
      }</ul>`
    : `<p class="org-aprox__vazio">Nenhum sinal sustentado aponta para esta area nesta leitura.</p>`;

  const relacoes = [...entram, ...saem].filter((l) => l.ativa);

  return `<div class="org-aprox">
    <div class="org-aprox__topo">
      <a class="org-aprox__voltar" href="${esc(volta)}">← Visao geral</a>
      <span class="org-aprox__caminho">${esc(caminho)}</span>
    </div>
    <div class="org-aprox__corpo">
      <div class="org-area org-area--focada" data-area="${esc(a.id)}" data-forma="${
        FORMA[a.id] || "pilula"
      }" data-cor="${esc(a.cor)}" data-degrau="${degrau(a.cor)}"${
        ausencia ? ` data-ausencia="${ausencia}"` : ""
      }>
        <span class="org-area__corpo">
          ${marca(a)}
          <span class="org-area__nome">${esc(a.rotulo)}</span>
          ${medicao && a.cor === "sem_medicao" ? "" : `<span class="org-area__estado">${esc(a.estado_texto)}</span>`}
        </span>
      </div>
      <div class="org-aprox__coluna">
        <h2 class="org-aprox__rotulo">O que esta acontecendo</h2>
        <p class="org-aprox__descricao">${esc(a.descricao)}</p>
        ${medicao && a.cor === "sem_medicao" ? "" : `<p class="org-aprox__motivo">${esc(a.motivo)}</p>`}
        ${acontecendo}
        ${
          a.subareas.length
            ? `<h3 class="org-aprox__rotulo">Subareas</h3><ul class="org-subs org-subs--aberta">${a.subareas
                .map(s => subarea(s, vm.operacao_ifood?.previa_por_praca?.grupos ?? [], vm.operacao_ifood?.medicao_itaim))
                .join("")}</ul>`
            : ""
        }
        ${
          medicao ? `<p class="org-aprox__medida">${esc(medicao)}</p>` : a.pressao.observado === true
            ? `<p class="org-aprox__medida">Carga observada: ${esc(
                a.pressao.valor,
              )}% do ritmo normal desta area.</p>`
            : `<p class="org-aprox__medida org-aprox__medida--ausente">${esc(
                a.pressao.explicacao,
              )}</p>`
        }
      </div>
      <div class="org-aprox__coluna org-aprox__coluna--causa">
        <h2 class="org-aprox__rotulo">Causa e efeito</h2>
        ${
          relacoes.length
            ? relacoes
                .map(
                  (l) =>
                    `<p class="org-relacao" data-intensidade="${esc(
                      l.intensidade,
                    )}" data-direcao="${l.para === id ? "entra" : "sai"}">${esc(
                      l.texto,
                    )}</p>`,
                )
                .join("")
            : `<p class="org-aprox__vazio">Nenhuma dependencia ativa entra ou sai desta area agora.</p>`
        }
      </div>
    </div>
    ${minimapa(vm, id)}
  </div>`;
}

/* ------------------------------------------------------------------ *
 * O que segue acontecendo — nada some
 * ------------------------------------------------------------------ */

function linhaSinal(s) {
  // `alvo_rotulo` ja vem humano da view model. A tela nunca compoe alvo a partir
  // de `subarea`/`ambiente` crus — foi assim que `enrolados_quentes` vazou.
  return `<li class="org-sinal" data-sev="${esc(s.severidade)}" data-codigo="${esc(
    s.codigo,
  )}">
    <span class="org-sinal__nome">${esc(s.nome)}</span>
    <span class="org-sinal__resumo">${esc(s.resumo)}</span>
    <span class="org-sinal__alvo">${esc(s.alvo_rotulo)}</span>
    ${s.orientacao ? `<span class="org-sinal__orient">${esc(s.orientacao)}</span>` : ""}
  </li>`;
}

function bloco(titulo, sub, corpo) {
  return `<section class="org-bloco">
    <h2 class="org-bloco__titulo">${esc(titulo)}</h2>
    <p class="org-bloco__sub">${esc(sub)}</p>
    ${corpo}
  </section>`;
}

function segundoPlano(vm) {
  if (!vm.sinais_em_segundo_plano.length) {
    return bloco(
      "O que segue acontecendo",
      "Nenhum outro sinal sustentado nesta leitura.",
      `<p class="org-vazio">A ausencia de sinal aqui significa que nenhuma regra sustentada disparou — nao que o sistema deixou de olhar.</p>`,
    );
  }
  return bloco(
    vm.foco ? "Os outros problemas continuam ativos" : "O que segue acontecendo",
    `${vm.sinais_em_segundo_plano.length} sinais, do mais severo ao menos.`,
    `<ul class="org-sinais">${vm.sinais_em_segundo_plano.map(linhaSinal).join("")}</ul>`,
  );
}

function contextos(vm) {
  const corpo = vm.contextos
    .map(
      (c) => `<article class="org-ctx" data-funcao="${esc(c.funcao)}">
        <h3 class="org-ctx__nome">${esc(c.rotulo)}</h3>
        <p class="org-ctx__pergunta">${esc(c.pergunta)}</p>
        ${
          c.sinais.length
            ? `<ul class="org-ctx__sinais">${c.sinais
                .slice(0, 4)
                .map((s) => `<li>${esc(s.nome)}: ${esc(s.resumo)}</li>`)
                .join("")}${
                c.sinais.length > 4
                  ? `<li class="org-ctx__resto">Mais ${c.sinais.length - 4}.</li>`
                  : ""
              }</ul>`
            : `<p class="org-ctx__vazio">Nenhum sinal para esta funcao nesta leitura.</p>`
        }
        ${c.ausencia ? `<p class="org-ctx__ausencia">${esc(c.ausencia)}</p>` : ""}
      </article>`,
    )
    .join("");
  return bloco(
    "O que cada funcao ve",
    "A mesma leitura, lida pela pergunta de quem esta operando.",
    `<div class="org-ctxs">${corpo}</div>`,
  );
}

function fontes(vm) {
  const linhas = vm.fontes
    .map(
      (f) => `<li class="org-fonte" data-estado="${esc(f.estado)}">
        <span class="org-fonte__nome">${esc(f.rotulo)}</span>
        <span class="org-fonte__selo">${selos(f.selos)}</span>
        <span class="org-fonte__detalhe">${esc(f.detalhe)}</span>
      </li>`,
    )
    .join("");
  const indisponiveis = vm.sinais_indisponiveis
    .map(
      (s) => `<li class="org-bloqueado">
        <span class="org-bloqueado__cod">${esc(s.codigo)}</span>
        <span class="org-bloqueado__nome">${esc(s.nome)}</span>
        <span class="org-bloqueado__motivo">${esc(s.motivo)}</span>
        <span class="org-bloqueado__fonte">Falta: ${esc(s.fonte_que_falta)}</span>
      </li>`,
    )
    .join("");
  return bloco(
    "O que ainda nao esta disponivel",
    "Ausencia declarada. Nenhuma delas foi convertida em zero nem em verde.",
    `<ul class="org-fontes">${linhas}</ul>` +
      dobra(
        "sinais-bloqueados",
        `${vm.sinais_indisponiveis.length} sinais do catalogo sem fonte`,
        `<ul class="org-bloqueados">${indisponiveis}</ul>`,
      ),
  );
}

function aprofundamento(vm) {
  return bloco(
    "Aprofundar",
    "As telas tecnicas continuam existindo. Elas sao detalhe e auditoria, nao a jornada principal.",
    `<ul class="org-aprof">${vm.aprofundamentos
      .map(
        (a) =>
          `<li><a class="org-aprof__link" href="#${esc(a.rota)}"><span class="org-aprof__nome">${esc(
            a.nome,
          )}</span><span class="org-aprof__papel">${esc(a.papel)}</span></a></li>`,
      )
      .join("")}</ul>`,
  );
}

/* ------------------------------------------------------------------ *
 * Demanda observada — o que cada pedido leva
 * ------------------------------------------------------------------ */

/**
 * O conteudo dos pedidos observados: quantidade, produto, opcoes e observacao,
 * cada observacao sob o item a que pertence. Nivel 1 de evidencia, e a propria
 * secao diz isso: de onde veio, a que horas foi lido e o que NAO esta afirmado.
 *
 * Nao e uma grade de cartoes nem uma tabela: e um indice editorial que corre em
 * colunas, com a mesma tipografia do organismo. Nao ha controle — o pedido nao
 * e clicavel, porque nao existe acao a executar sobre ele aqui.
 *
 * Tudo chega pronto em `vm.demanda_observada`. Esta funcao nao conta, nao
 * ordena, nao classifica e nao decide o que e atual.
 */
function pedidosObservados(vm) {
  const d = vm.demanda_observada;
  if (!d) return "";
  const lido = hora(d.lido_em);
  const item = (i) => `<li class="org-pedido__item">
      <span class="org-pedido__qtd">${esc(i.quantidade)}×</span>
      <span class="org-pedido__nome">${esc(i.nome)}</span>
      ${
        i.opcoes.length
          ? `<ul class="org-pedido__opcoes">${i.opcoes
              .map((o) => `<li>${esc(o.quantidade)}× ${esc(o.nome)}</li>`)
              .join("")}</ul>`
          : ""
      }
      ${
        i.observacao
          ? `<p class="org-pedido__obs"><span class="org-pedido__obs-rotulo">Obs.</span>${esc(
              i.observacao,
            )}</p>`
          : ""
      }
    </li>`;
  const pedido = (p) => {
    const quando = p.colocado_em ? hora(p.colocado_em) : null;
    const visto = hora(p.visto_desde);
    const alterado = p.revisoes > 1 ? hora(p.revisado_em) : null;
    // O nivel de evidencia vem pronto por pedido. Solido = duas fontes
    // concordam; tracejado = so foi visto. A divergencia entre as fontes e
    // dita em texto, sob o pedido a que pertence.
    return `<li class="org-pedido" data-nivel="${esc(p.nivel)}">
      <div class="org-pedido__topo">
        <span class="org-pedido__codigo">${esc(p.codigo)}</span>
        <span class="org-pedido__hora">${
          quando ? `pedido das ${esc(quando)}` : visto ? `visto desde ${esc(visto)}` : ""
        }</span>
        ${alterado ? `<span class="org-pedido__rev">alterado as ${esc(alterado)}</span>` : ""}
        <span class="org-pedido__nivel">${esc(p.nivel_texto)}</span>
      </div>
      ${
        p.conciliacao_detalhe
          ? `<p class="org-pedido__cruzamento">${esc(p.conciliacao_detalhe)}</p>`
          : ""
      }
      <ul class="org-pedido__itens">${p.itens.map(item).join("")}</ul>
    </li>`;
  };
  return `<section class="org-pedidos" aria-labelledby="pedidosTitulo">
    <span class="org-pedidos__kicker">${esc(d.procedencia === "real" ? "leitura parcial" : "leitura simulada")}</span>
    <h2 class="org-pedidos__titulo" id="pedidosTitulo">${esc(d.titulo)}</h2>
    <p class="org-pedidos__origem">${esc(d.origem)}${lido ? ` · lido as ${esc(lido)}` : ""} · ${esc(
      d.total,
    )} ${d.total === 1 ? "pedido" : "pedidos"} · ${esc(d.unidades)} ${
      d.unidades === 1 ? "unidade" : "unidades"
    }</p>
    <p class="org-pedidos__limite">${esc(d.conciliacao)}</p>
    ${
      d.ocultos_por_cancelamento_alegado > 0
        ? `<p class="org-pedidos__limite">${esc(d.ocultos_por_cancelamento_alegado)} ${
            d.ocultos_por_cancelamento_alegado === 1 ? "pedido montado nao aparece" : "pedidos montados nao aparecem"
          } aqui: o iFood declara cancelamento.</p>`
        : ""
    }
    <ol class="org-pedidos__lista">${d.pedidos.map(pedido).join("")}</ol>
  </section>`;
}

/* ------------------------------------------------------------------ *
 * O RESTO — condensado, nunca escondido (M1B)
 * ------------------------------------------------------------------ */

/**
 * Antes daqui saiam QUATRO secoes empilhadas: uma tabela operacional de 25
 * linhas, uma grade de quatro cartoes iguais, uma tabela de fontes e uma lista
 * de aprofundamento — mais a pilha de limitacoes. Medido: a pagina tinha
 * 10 308px em 1440, e a operacao ocupava ~12% do topo. Isso e a arquitetura de
 * dashboard por baixo da superficie, que a §10 desta missao manda remover em vez
 * de repintar.
 *
 * A regra que nao muda: RECUAR NUNCA E SUMIR (D42). Nenhum sinal, nenhuma fonte
 * e nenhuma limitacao foi removida — todas continuam no DOM, na mesma ordem de
 * severidade, atras de um `inspetor` que abre sem sair da pagina. O que muda e
 * que a primeira dobra deixa de competir com uma planilha.
 *
 * A contagem fica VISIVEL fechada: quem passa os olhos precisa saber que existem
 * 25 sinais ativos sem precisar abrir.
 */
/**
 * A DOBRA — o recuo que PERTENCE a este organismo.
 * ============================================================================
 * Antes daqui saia `inspetor()`, do Design System (Nivel 4). Medido no
 * navegador, ele trazia dois defeitos para dentro do organismo (M1B-R2, B1), e
 * os dois eram reais:
 *
 * MATERIAL. `.inspetor` pinta `--surface-work` sobre `--line-work`: medido,
 * `rgb(250,248,244)` com texto `rgb(28,25,21)` em cima de um corpo
 * `rgb(8,19,13)`. Quatro lajes brancas dentro da superficie escura. Nao e
 * questao de gosto — e material de outra familia enxertado no organismo, e faz
 * a home voltar a parecer Nivel 4.
 *
 * ESTRUTURAL. `.ds-expand` fecha com `grid-template-rows: 0fr`, mas o filho tem
 * `padding-bottom: var(--space-3)`. Padding nao colapsa por `min-height: 0`,
 * entao a linha media 16px FECHADA em vez de 0 — medido, `rows: 16px` nos
 * quatro. O conteudo recortado continuava ocupando layout, e por isso os sinais
 * de um acordeao apareciam por cima dos contextos do seguinte.
 *
 * `<details>` resolve os dois de uma vez: fecha de verdade (sem linha
 * fantasma), e ja chega com teclado, `aria-expanded` implicito e ordem de
 * leitura corretos, sem JS nenhum. `inspetor()` continua intacto para
 * ENTREGAS, Conference Brain e Copiloto — o que muda e so quem o organismo usa.
 *
 * A LEI QUE NAO MUDA: recuar nunca e sumir (D42). Nada saiu do DOM.
 */
function dobra(id, rotulo, corpo, aberta = false) {
  return `<details class="org-dobra" id="dobra-${esc(id)}"${aberta ? " open" : ""}>
    <summary class="org-dobra__gatilho">
      <span class="org-dobra__rotulo">${esc(rotulo)}</span>
      <span class="org-dobra__sinal" aria-hidden="true"></span>
    </summary>
    <div class="org-dobra__corpo">${corpo}</div>
  </details>`;
}

function resto(vm, agrupado = false) {
  const n = vm.sinais_em_segundo_plano.length;
  const criticos = vm.sinais_em_segundo_plano.filter((s) => s.severidade >= 3).length;
  const semFonte = vm.sinais_indisponiveis.length;
  const degradadas = vm.fontes.filter((f) => f.estado !== "saudavel").length;
  const cargaObservada = vm.rota_home && vm.operacao_ifood?.medicao_itaim;
  const cargaSemMedicao = !cargaObservada && vm.sem_leitura_operacional && vm.rota_home && vm.operacao_ifood?.disponivel;

  const resumoLinha = [
    n === 0
      ? "Nenhum outro sinal sustentado nesta leitura"
      : `${n} ${n === 1 ? "sinal segue ativo" : "sinais seguem ativos"}${
          criticos > 0 ? `, ${criticos} em pressao` : ""
        }`,
    `${semFonte} do catalogo sem fonte`,
    cargaObservada ? "fila observada no iFood" : cargaSemMedicao ? "carga operacional sem medição" :
      vm.sem_leitura_operacional ? "pedidos sem fonte confiavel" :
      degradadas > 0 ? `${degradadas} fonte(s) sem leitura confiavel` : "fontes respondendo",
  ].join(" · ");

  return `<section class="org-resto"${agrupado ? "" : " data-resumo-operacao"}>
    <div class="org-resto__linha">
      <span class="org-resto__rotulo">resto da operacao</span>
      <span class="org-resto__conta">${esc(resumoLinha)}</span>
    </div>
    ${dobra(
      "resto-sinais",
      n === 0 ? "Nenhum outro sinal" : `Ver os ${n} sinais ativos`,
      `<ul class="org-sinais">${vm.sinais_em_segundo_plano.map(linhaSinal).join("")}</ul>`,
    )}
    ${dobra(
      "resto-funcoes",
      "Ver a mesma leitura pela pergunta de cada funcao",
      `<div class="org-ctxs">${vm.contextos
        .map(
          (c) => `<article class="org-ctx" data-funcao="${esc(c.funcao)}">
            <h3 class="org-ctx__nome">${esc(c.rotulo)}</h3>
            <p class="org-ctx__pergunta">${esc(c.pergunta)}</p>
            ${
              c.sinais.length
                ? `<ul class="org-ctx__sinais">${c.sinais
                    .slice(0, 4)
                    .map((s) => `<li>${esc(s.nome)}: ${esc(s.resumo)}</li>`)
                    .join("")}${
                    c.sinais.length > 4
                      ? `<li class="org-ctx__resto">Mais ${c.sinais.length - 4}.</li>`
                      : ""
                  }</ul>`
                : `<p class="org-ctx__vazio">Nenhum sinal para esta funcao nesta leitura.</p>`
            }
            ${c.ausencia ? `<p class="org-ctx__ausencia">${esc(c.ausencia)}</p>` : ""}
          </article>`,
        )
        .join("")}</div>`,
    )}
    ${dobra(
      "resto-fontes",
      "Ver o que ainda nao esta disponivel",
      `<p class="org-resto__nota">Ausencia declarada. Nenhuma delas foi convertida em zero nem em verde.</p>
       <ul class="org-fontes">${vm.fontes
         .map(
           (f) => `<li class="org-fonte" data-estado="${esc(f.estado)}">
             <span class="org-fonte__nome">${esc(f.rotulo)}</span>
             <span class="org-fonte__selo">${selos(f.selos)}</span>
             <span class="org-fonte__detalhe">${esc(f.detalhe)}</span>
           </li>`,
         )
         .join("")}</ul>
       <ul class="org-bloqueados">${vm.sinais_indisponiveis
         .map(
           (s) => `<li class="org-bloqueado">
             <span class="org-bloqueado__cod">${esc(s.codigo)}</span>
             <span class="org-bloqueado__nome">${esc(s.nome)}</span>
             <span class="org-bloqueado__motivo">${esc(s.motivo)}</span>
             <span class="org-bloqueado__fonte">Falta: ${esc(s.fonte_que_falta)}</span>
           </li>`,
         )
         .join("")}</ul>`,
    )}
    ${dobra(
      "resto-limites",
      `Ver o que esta leitura nao prova (${vm.limitacoes.length})`,
      blocoLimitacoes(vm.limitacoes),
    )}
    <ul class="org-aprof">${vm.aprofundamentos
      .map(
        (a) =>
          `<li><a class="org-aprof__link" href="#${esc(a.rota)}"><span class="org-aprof__nome">${esc(
            a.nome,
          )}</span><span class="org-aprof__papel">${esc(a.papel)}</span></a></li>`,
      )
      .join("")}</ul>
  </section>`;
}

/* ------------------------------------------------------------------ *
 * Entregas na rua — a mesma leitura da superficie /entregas (decisao do Cesar,
 * 15/11). Linha calma com a contagem e uma dobra com as viagens e o que pede
 * conferencia. Sem mapa, sem coordenada, sem previsao: so o que tem fato, com a
 * idade de cada fato. Sem leitura, a ausencia declarada — nunca zero.
 * ------------------------------------------------------------------ */

function viagemNaRua(v) {
  // `idade` ja vem legivel do viewmodel ("ha 1 min"): nao repetir o "ha".
  const idade = v.posicao && v.posicao.observado ? `posicao ${v.posicao.idade}` : "sem posicao confiavel";
  return `<li class="org-sinal" data-frescor="${esc(v.frescor)}" data-procedencia="${esc(v.procedencia)}">
    <span class="org-sinal__nome">${esc(v.aparelho || "Aparelho fora do cadastro lido")}</span>
    <span class="org-sinal__resumo">${esc(v.estado_legivel)} · ${esc(idade)}${
      v.ocorrencias > 0 ? ` · ${esc(String(v.ocorrencias))} ocorrencia(s) registrada(s)` : ""
    }${v.procedencia !== "real" ? ` · ${esc(v.procedencia)}` : ""}</span>
  </li>`;
}

function entregasNaRua(rua, o) {
  if (!rua && !o) return "";
  if (!rua?.disponivel) {
    const total = o?.disponivel && !o.leitura_velha ? o.contagens.na_rua : null;
    const situacao = Number.isInteger(total)
      ? `${total} ${total === 1 ? "pedido marcado" : "pedidos marcados"} como em entrega no iFood.` : "Contagem atual de entregas no iFood indisponível.";
    return `<section class="org-resto org-entregas" data-entregas="indisponivel">
      <div class="org-resto__linha">
        <span class="org-resto__rotulo">Entregas na rua</span>
        <span class="org-resto__conta">${esc(situacao)}</span>
      </div>
      <p class="org-resto__nota">Localização dos motoboys indisponível nesta leitura.</p><p><a class="turno-link" href="#/entregas">Abrir Entregas</a></p>
    </section>`;
  }
  const c = rua.contagens;
  // "Na rua" exige o ciclo da viagem (saida). Viagem com posicao recente e ciclo nao
  // confirmado tambem e rua para quem acompanha: dizer "nenhuma viagem" com motoboy
  // mandando posicao agora seria falso (medido na prova visual de 15/11).
  const comPosicao = c.ciclo_desconhecido_com_posicao;
  const linha = [
    c.na_rua === 0 && comPosicao === 0
      ? "Nenhuma viagem com posicao recente nesta leitura"
      : c.na_rua > 0 ? `${c.na_rua} ${c.na_rua === 1 ? "viagem na rua" : "viagens na rua"}` : null,
    comPosicao > 0 ? `${comPosicao} com posicao recente, saida e fim nao confirmados` : null,
    c.na_rua_sem_posicao_recente > 0 ? `${c.na_rua_sem_posicao_recente} sem posicao recente` : null,
    c.aguardando_saida > 0 ? `${c.aguardando_saida} aguardando saida` : null,
    c.conferir > 0 ? `${c.conferir} para conferir` : null,
    `lida as ${rua.lida_as}`,
  ].filter(Boolean).join(" · ");
  const naRua = [...rua.viagens.na_rua, ...rua.viagens.ciclo_desconhecido_com_posicao];
  return `<section class="org-resto org-entregas" data-entregas="observado" data-solidez="${esc(rua.solidez)}">
    <div class="org-resto__linha">
      <span class="org-resto__rotulo">entregas na rua</span>
      <span class="org-resto__conta">${esc(linha)}</span>
      <span class="org-fonte__selo">${selos(rua.selos)}</span>
    </div>
    ${naRua.length ? dobra("entregas-na-rua", `Ver as ${naRua.length} ${naRua.length === 1 ? "viagem" : "viagens"} com posicao`, `<ul class="org-sinais">${naRua.map(viagemNaRua).join("")}</ul>`) : ""}
    ${rua.conferir.length ? dobra("entregas-conferir", `Ver o que pede conferencia (${rua.conferir.length})`,
      `<ul class="org-sinais">${rua.conferir.map((x) => `<li class="org-sinal">
        <span class="org-sinal__nome">${esc(x.titulo)}</span>
        <span class="org-sinal__resumo">${esc(x.detalhe)}${x.desde && x.desde.observado ? ` · desde ${esc(x.desde.idade)}` : ""}</span>
        <span class="org-ctx__ausencia">${esc(x.restricao)}</span>
      </li>`).join("")}</ul>`) : ""}
    ${rua.restricao ? `<p class="org-resto__nota">${esc(rua.restricao)}</p>` : ""}
    <ul class="org-aprof"><li><a class="org-aprof__link" href="#/entregas"><span class="org-aprof__nome">Entregas</span><span class="org-aprof__papel">viagens, aparelhos e conferencia em detalhe</span></a></li></ul>
  </section>`;
}

/* ------------------------------------------------------------------ *
 * Pedidos do iFood (Gestor local) conciliados com a Teknisa. A etapa e a oficial do iFood; a
 * conferencia de itens e da Teknisa; o alerta de preparo compara com o tempo informado ao iFood.
 * Atencao so aparece quando ha o que conferir; o resto fica na dobra.
 * ------------------------------------------------------------------ */

function pedidoDoIfood(p) {
  const itens = p.itens.map((i) => `<li>${esc(i.descricao)}${i.opcoes.length ? ` (${esc(i.opcoes.join(", "))})` : ""}${
    i.observacao ? ` — <em>${esc(i.observacao)}</em>` : ""}</li>`).join("");
  const preparo = p.preparo ? ` · preparo informado ${esc(String(p.preparo.informado_min))} min${
    p.preparo.passou_min ? `, passou ${esc(String(p.preparo.passou_min))} min` : ""}` : "";
  return `<li class="org-sinal"${identificarPedido(p)} data-ativo="${p.ativo ? "sim" : "nao"}" data-teknisa="${esc(p.teknisa.classe)}">
    <span class="org-sinal__nome">${esc(p.hora)} · ${esc(p.codigo)} · ${esc(p.etapa)}</span>
    <span class="org-sinal__resumo">${esc(p.modalidade)} · ha ${esc(String(p.minutos))} min${preparo} · ${esc(p.teknisa.texto)}${
      p.teknisa.estado ? ` (estado ${esc(p.teknisa.estado)})` : ""}</span>
    <ul class="org-ctx__sinais">${itens}</ul>
    ${p.detalhes.length ? `<p class="org-ctx__ausencia">${esc(p.detalhes.join(" · "))}</p>` : ""}
    ${p.horarios_gestor ? `<p class="org-ctx__ausencia">Horários do iFood: ${Object.entries(p.horarios_gestor)
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([evento, instante]) => `${esc(evento)} ${esc(new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit"
      }).format(new Date(instante)))}`).join(" · ")}</p>` : ""}
    ${p.leitor ? `<div class="org-ctx__ausencia">Leitura da Teknisa · revisão ${esc(p.leitor.revisao.slice(0, 10))}</div>
      <ul class="org-sinais">${pedidoDaTeknisa(p.leitor.pedido)}</ul>` : ""}
  </li>`;
}

function identificarPedido(p) {
  return p.chave_gestor ? ` data-pedido-gestor="${esc(p.chave_gestor)}"` : "";
}

function totalDosItens(itens) {
  return itens.reduce((total, item) => total + item.quantidade, 0);
}

function filaPorProduto(itens, linha, etapa) {
  const produtos = new Map();
  for (const item of itens) {
    if (!item.produto || !Number.isFinite(item.quantidade) || item.quantidade <= 0) continue;
    const chave = JSON.stringify([item.codigo_produto, item.produto]);
    const produto = produtos.get(chave) ?? { nome: item.produto, itens: [] };
    produto.itens.push(item);
    produtos.set(chave, produto);
  }
  const numeros = linhas => {
    const pedidos = new Map();
    for (const item of linhas) {
      const chave = item.chave_gestor ?? JSON.stringify([item.hora, item.codigo]);
      const pedido = pedidos.get(chave) ?? { codigo: item.codigo, quantidade: 0 };
      pedido.quantidade += item.quantidade;
      pedidos.set(chave, pedido);
    }
    return [...pedidos.values()].map(p => `#${esc(p.codigo)} ×${esc(String(p.quantidade))}`).join(" · ");
  };
  const lista = [...produtos].sort(([, a], [, b]) => a.nome.localeCompare(b.nome, "pt-BR")).map(([chave, p]) =>
    `<li class="org-sinal"><details class="org-fila__produto" id="fila-${esc(etapa)}-${esc(chave)}">
      <summary><span class="org-sinal__nome">${esc(String(totalDosItens(p.itens)))} × ${esc(p.nome)}</span>
        <span class="org-fila__pedidos">${numeros(p.itens)}</span>
      </summary>
      <ul class="org-previa__itens">${p.itens.map(linha).join("")}</ul>
    </details></li>`).join("");
  const semItens = itens.filter(item => !item.produto);
  const faltantes = semItens.length
    ? `<p class="org-resto__nota">Pedidos sem itens na leitura · ${semItens.map(p => `#${esc(p.codigo)}`).join(" · ")}</p>` : "";
  return (lista ? `<ul class="org-sinais">${lista}</ul>` : '<p class="org-resto__nota">Nenhum item nesta etapa.</p>') + faltantes;
}

function referenciasDaFila(pedidos, rota, detalhe = () => "", complemento = () => "", menu = null, operacao = null) {
  return `<ul class="org-previa__itens">${pedidos.map(p => {
    const prefixo = operacao ? "Teknisa " + (sequenciaTeknisa(pedidoAtual(operacao, p.chave_gestor)) ?? "a conferir") + " · iFood " : "";
    const rotulo = `${esc(prefixo)}#${esc(p.codigo)} · ${esc(p.hora)}`;
    const nome = rota && /^[a-f0-9]{64}$/.test(p.chave_gestor ?? "")
      ? `<a class="org-sinal__nome org-fila__referencia" href="${esc(menu ? rotaItaim(rota,{menu,ficha:p.chave_gestor}) : `#${rota}&pedido=${p.chave_gestor}`)}">${rotulo}</a>`
      : `<span class="org-sinal__nome">${rotulo}</span>`;
    return `<li>${nome}<span class="org-sinal__resumo">${esc(detalhe(p) || p.etapa)}</span>${complemento(p)}</li>`;
  }).join("")}</ul>`;
}

function itensDaSacola(itens) {
  return itens.map(({ quantidade, produto, opcoes }) =>
    `${quantidade} × ${produto}${opcoes?.length ? ` (${opcoes.join(", ")})` : ""}`).join(" · ");
}

function montagemDaSacola(p) {
  const grupos = (p.grupos ?? []).map(({ rotulo, itens }, n) =>
    `<span class="org-sinal__resumo"><strong>Sacola ${n + 1} · ${esc(rotulo)}</strong> · ${esc(itensDaSacola(itens))}</span>`).join("");
  const divisao = !p.grupos?.length ? '<span class="org-sinal__resumo">Divisão das sacolas a conferir no balcão.</span>' : "";
  const parcial = p.embalagem_completa === false
    ? '<span class="org-sinal__resumo">Embalagem de algum item a conferir no balcão.</span>' : "";
  return grupos + divisao + parcial;
}

function secoesDaMedicao(m, rota) {
  if (!m) return "";
  const referencias = (pedidos, detalhe) => referenciasDaFila(pedidos, rota, detalhe);
  const vazia = '<p class="org-resto__nota">Nenhum caso identificado nesta leitura.</p>';
  const prazo = p => p.prazo ? ` · Prazo de preparo ${p.prazo}` : "";
  const minutos = p => (p.minutos === 0 ? "Menos de 1 min de atraso" : `${p.minutos} min de atraso`) + prazo(p);
  const composicoes = m.composicoes.map(p => dobra(`ifood-composicao-${p.id}`, `${p.rotulo.replace(/^Só /, "")} · ${p.pedidos.length}`, referencias(p.pedidos))).join("");
  const soQuentes = m.so_quentes.length ? dobra("ifood-so-quentes", `Só quentes de produção · ${m.so_quentes.length}`, referencias(m.so_quentes)) : "";
  const pendentes = m.composicao_a_conferir.length ? dobra("ifood-composicao-pendente",
    `A conferir · ${m.composicao_a_conferir.length}`, referencias(m.composicao_a_conferir)) : "";
  const atrasosPorPraca = m.atrasos_por_praca.map(p => dobra(`ifood-atraso-${p.praca}`,
    `${p.rotulo} · ${p.pedidos.length}`, referencias(p.pedidos, minutos))).join("");
  const cobertura = [m.preparo_sem_prazo ? `${m.preparo_sem_prazo} em preparo sem prazo disponível.` : "",
    m.atrasos_com_praca_pendente ? `${m.atrasos_com_praca_pendente} atrasados com praça a conferir.` : ""].filter(Boolean).join(" ");
  const perto = m.perto_do_prazo?.length ? dobra("ifood-perto-prazo", `Perto do prazo de preparo · ${m.perto_do_prazo.length}`,
    referencias(m.perto_do_prazo, p => (p.minutos === 0 ? "No prazo limite" : `Faltam até ${p.minutos} min`) + prazo(p))) : "";
  return `<div class="org-fila__fluxo">
    ${dobra("ifood-atrasos", `Atrasados em preparo · ${m.atrasos.length}`,
      (m.atrasos.length ? `<p class="org-resto__nota">O atraso usa o prazo informado ao iFood. Um pedido pode aparecer em mais de uma praça.</p>${atrasosPorPraca}${dobra("ifood-atrasos-todos", "Todos os atrasados", referencias(m.atrasos, minutos))}` : vazia)
      + (cobertura ? `<p class="org-resto__nota">${esc(cobertura)}</p>` : ""))}
    ${perto}
    ${dobra("ifood-sacolas", `Duas ou mais sacolas · ${m.duas_sacolas.length}`,
      m.duas_sacolas.length ? '<p class="org-resto__nota">Pelo motor de embalagem da TATÁ Academia. Confira volume e estabilidade no balcão.</p>'
        + referenciasDaFila(m.duas_sacolas, rota, p => p.motivos.join(" · "), montagemDaSacola) : vazia)}
    ${m.quente_e_frio?.length ? dobra("ifood-quente-frio", `Quente e frio na mesma sacola · ${m.quente_e_frio.length}`,
      '<p class="org-resto__nota">Separar por dentro: o motor da Academia não cria outra sacola por temperatura.</p>'
        + referenciasDaFila(m.quente_e_frio, rota, p => "quente: " + itensDaSacola(p.quentes) + " · frio: " + itensDaSacola(p.frios))) : ""}
    ${dobra("ifood-composicoes", "Agrupar por praça principal de produção", soQuentes + composicoes + pendentes || vazia)}
  </div>`;
}

function filaDoItaim(o, atencao, detalhes, rota, fluxo) {
  const previa = o.previa_por_praca;
  const medicao = o.medicao_itaim;
  const linha = i => `<li${identificarPedido(i)}>
    <span class="org-sinal__nome">${esc(i.descricao ?? "Pedido")}</span>
    <span class="org-sinal__resumo">${esc(i.hora)} · #${esc(i.codigo)}${i.etapa ? ` · ${esc(i.etapa)}` : ""}${i.motivo ? ` · ${esc(i.motivo)}` : ""}</span>
    ${i.opcoes?.length ? `<span class="org-sinal__resumo">Opções · ${esc(i.opcoes.join(" · "))}</span>` : ""}
    ${(i.observacoes ?? []).map(n => `<span class="org-previa__nota"><strong>${esc(n.fonte)}</strong> ${esc(n.texto)}</span>`).join("")}
    ${i.conferir_observacao ? '<span class="org-sinal__resumo">Conferir a observação com a Teknisa.</span>' : ""}
  </li>`;
  const grupos = previa.grupos.map(p => `<li class="org-sinal">
    <span class="org-sinal__nome">${esc(p.rotulo)}</span>
    <ul class="org-previa__itens">${p.itens.map(linha).join("")}</ul>
  </li>`).join("");
  const pendentes = previa.pendentes.length ? `<li class="org-sinal">
    <span class="org-sinal__nome">A conferir</span>
    <ul class="org-previa__itens">${previa.pendentes.map(linha).join("")}</ul>
  </li>` : "";
  const notasGerais = previa.notas_gerais?.length ? dobra("ifood-notas-gerais", "Notas gerais no caixa",
    `<p class="org-resto__nota">Estas notas pertencem à comanda inteira.</p><ul class="org-ctx__sinais">${previa.notas_gerais.map(n =>
      `<li>${esc(n.hora)} · #${esc(n.codigo)}</li>`).join("")}</ul>`) : "";
  const itens = [...previa.grupos.flatMap(grupo => grupo.itens), ...previa.pendentes];
  const etapa = (id, titulo, total, corpo) => dobra(id, `${titulo} · ${total} ${total === 1 ? "pedido" : "pedidos"}`, corpo);
  const emEntrega = o.pedidos.filter(p => p.etapa === "saiu para entrega" || p.etapa === "entregador no destino");
  const relogio = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  const horario = iso => iso && Number.isFinite(Date.parse(iso)) ? relogio.format(new Date(iso)) : null;
  const ultimaLeitura = horario(o.lido_em);
  const ultimaGravacao = horario(o.gravado_em);
  const horarios = [
    ultimaGravacao ? `Arquivo do Gestor às ${ultimaGravacao}` : null,
    ultimaLeitura ? `Copiloto leu às ${ultimaLeitura}` : null,
  ].filter(Boolean).join(" · ");
  const emPreparo = itens.filter(i => i.etapa === "em preparo");
  const preparoPorPraca = previa.grupos.map(grupo => {
    const pedidos = [...new Map(grupo.itens.filter(i => i.etapa === "em preparo")
      .map(i => [i.chave_gestor, i])).values()];
    return pedidos.length ? dobra(`ifood-preparo-${grupo.praca}`, `${grupo.rotulo} · ${pedidos.length}`,
      referenciasDaFila(pedidos, rota)) : "";
  }).join("");
  return `<section class="org-resto org-ifood org-turno-filas" data-ifood="lido" data-velha="nao" aria-label="Pedidos do Itaim">
    <div class="org-fila__topo">
      <h2>Pedidos do Itaim</h2>
      <p>${medicao ? `${medicao.pedidos_abertos} em aberto · ${o.contagens.aguardando_aceite ?? 0} aguardando aceite` : "Gestor do iFood"}</p>
      <p>Janela recente do Gestor${horarios ? ` · ${esc(horarios)}` : ""}</p>
    </div>
    <div class="org-fila__fluxo">
      ${etapa("ifood-em-preparo", "Em preparo", o.contagens.em_preparo, filaPorProduto(emPreparo, linha, "preparo") +
        (preparoPorPraca ? dobra("ifood-preparo-por-praca", "Ver por praça", preparoPorPraca) : ""))}
      ${etapa("ifood-prontos", "Prontos", o.contagens.prontos,
        (medicao ? `<p class="org-resto__nota">${medicao.prontos_para_entrega} para despacho · ${medicao.prontos_para_retirada} para retirada${medicao.prontos_sem_modalidade ? ` · ${medicao.prontos_sem_modalidade} sem modalidade` : ""}</p>` : "")
        + filaPorProduto(itens.filter(i => i.etapa === "pronto"), linha, "prontos"))}
      ${etapa("ifood-em-entrega", "Saíram para entrega", o.contagens.na_rua,
        emEntrega.length ? `<ul class="org-sinais">${emEntrega.map(pedidoDoIfood).join("")}</ul>`
          : '<p class="org-resto__nota">Nenhum pedido nesta etapa.</p>')}
    </div>
    ${fluxo ? "" : secoesDaMedicao(medicao, rota)}
    ${dobra("ifood-conferencia", o.atencao.length ? `Conferência por praça · ${o.atencao.length} avisos` : "Conferência por praça",
      atencao + (grupos || pendentes ? `<ul class="org-sinais">${grupos}${pendentes}</ul>`
        : '<p class="org-resto__nota">Nenhum pedido em preparo ou pronto nesta leitura.</p>') + notasGerais)}
    ${dobra("ifood-detalhes", "Histórico e fontes", detalhes)}
  </section>`;
}

export function operacaoDoIfood(o, rota, fluxo = false) {
  if (!o) return "";
  if (!o.disponivel) {
    return `<section class="org-resto org-ifood" data-ifood="indisponivel">
      <div class="org-resto__linha"><span class="org-resto__rotulo">pedidos no ifood</span>
      <span class="org-resto__conta">${esc(o.titulo)}</span></div>
      <p class="org-resto__nota">${esc(o.explicacao)}</p>
    </section>`;
  }
  const c = o.contagens;
  const linha = [o.titulo, c.em_preparo ? `${c.em_preparo} em preparo` : null, c.prontos ? `${c.prontos} pronto(s)` : null,
    c.na_rua ? `${c.na_rua} na rua` : null].filter(Boolean).join(" · ");
  const velho = o.leitura_velha
    ? `<p class="org-resto__nota">${o.gravado_ha_min === null ? "Sem data da ultima gravacao do Gestor." : `O Gestor nao grava ha ${esc(String(o.gravado_ha_min))} min; esta leitura pode estar velha.`}</p>` : "";
  const atencao = o.atencao.length
    ? `<ul class="org-sinais" data-atencao="sim">${o.atencao.map((a) => `<li class="org-sinal"><span class="org-sinal__nome">${esc(a.hora)} · ${esc(a.codigo)}</span><span class="org-sinal__resumo">${esc(a.motivo)}</span></li>`).join("")}</ul>` : "";
  // Sem o bloco de conciliação a consulta continua: a falta é dita, nunca derruba a tela inteira.
  const k = o.conciliacao ?? null;
  const conc = !k ? "Conciliação com a Teknisa indisponível nesta leitura." : `Na janela ${esc(o.janela || "—")}: ${k.correspondencia_comprovada} conferem com a Teknisa` +
    (k.complemento_nao_lido_pela_teknisa ? ` · ${k.complemento_nao_lido_pela_teknisa} com complemento nao lido` : "") +
    (k.sem_comanda_na_teknisa ? ` · ${k.sem_comanda_na_teknisa} sem comanda vista` : "") +
    (k.somente_na_teknisa_na_janela ? ` · ${k.somente_na_teknisa_na_janela} so na Teknisa` : "");
  const detalhes = `
    ${o.pedidos.length ? dobra("ifood-pedidos", `Ver os ${o.pedidos.length} pedidos do Gestor`,
      `<ul class="org-sinais">${o.pedidos.map(pedidoDoIfood).join("")}</ul>`) : ""}
    <p class="org-resto__nota">${conc}</p>
    ${dobra("ifood-limites", `Ver o que esta leitura nao prova (${o.limitacoes.length})`,
      `<ul class="org-sinais">${o.limitacoes.map((l) => `<li class="org-sinal"><span class="org-sinal__resumo">${esc(l)}</span></li>`).join("")}</ul>`)}
  `;
  if (o.previa_por_praca) return filaDoItaim(o, atencao, detalhes, rota, fluxo);
  return `<section class="org-resto org-ifood" data-ifood="lido" data-velha="${o.leitura_velha ? "sim" : "nao"}">
    <div class="org-resto__linha"><span class="org-resto__rotulo">pedidos no ifood</span>
    <span class="org-resto__conta">${esc(linha)}</span></div>
    ${velho}${atencao}${detalhes}
  </section>`;
}

/* ------------------------------------------------------------------ *
 * Pedidos da Teknisa (Reader V3) — o que o Reader viu, com itens e observacoes de texto, e sempre
 * o que a fonte NAO le. Estado da Teknisa como codigo, sem interpretar. Sem leitura, ausencia dita.
 * ------------------------------------------------------------------ */

function pedidoDaTeknisa(p) {
  const itens = p.itens.map((i) => `<li>${esc(i.quantidade)}× ${esc(i.descricao)}${
    i.observacoes && i.observacoes.length ? ` — <em>${esc(i.observacoes.join(" · "))}</em>` : ""}</li>`).join("");
  const obsPedido = p.observacoes_do_pedido && p.observacoes_do_pedido.length
    ? `<p class="org-ctx__ausencia">Pedido: ${esc(p.observacoes_do_pedido.join(" · "))}</p>` : "";
  return `<li class="org-sinal" data-retido="${p.retido ? "sim" : "nao"}">
    <span class="org-sinal__nome">${esc(p.hora)} · ${esc(p.codigo || "sem codigo")} · ${esc(p.origem)}</span>
    <span class="org-sinal__resumo">${esc(p.turno)} · Teknisa: ${esc(p.estado_teknisa)}${
      p.retido ? ` · retido (${esc(p.motivos.join(", "))})` : ""} · ${esc(p.observacoes)}</span>
    <ul class="org-ctx__sinais">${itens}</ul>
    ${obsPedido}
  </li>`;
}

function pedidosDaTeknisa(t) {
  if (!t) return "";
  if (!t.disponivel) {
    return `<section class="org-resto org-teknisa" data-teknisa="indisponivel">
      <div class="org-resto__linha"><span class="org-resto__rotulo">pedidos na teknisa</span>
      <span class="org-resto__conta">${esc(t.titulo)}</span></div>
      <p class="org-resto__nota">${esc(t.explicacao)}</p>
    </section>`;
  }
  const c = t.contagens;
  const linha = [t.titulo, c.retidos > 0 ? `${c.retidos} retido(s)` : null,
    c.estado_x > 0 ? `${c.estado_x} com estado X na Teknisa` : null].filter(Boolean).join(" · ");
  return `<section class="org-resto org-teknisa" data-teknisa="lido" data-hoje="${t.dia_e_hoje ? "sim" : "nao"}">
    <div class="org-resto__linha"><span class="org-resto__rotulo">pedidos na teknisa</span>
    <span class="org-resto__conta">${esc(linha)}</span></div>
    ${t.pedidos.length ? dobra("teknisa-pedidos", `Ver ${t.pedidos.length === c.pedidos ? "os" : `os ${t.pedidos.length} mais recentes de`} ${c.pedidos} pedidos`,
      `<ul class="org-sinais">${t.pedidos.map(pedidoDaTeknisa).join("")}</ul>`) : ""}
    <p class="org-resto__nota">${esc(t.completude)}</p>
    ${dobra("teknisa-limites", `Ver o que esta leitura nao prova (${t.limitacoes.length})`,
      `<ul class="org-sinais">${t.limitacoes.map((l) => `<li class="org-sinal"><span class="org-sinal__resumo">${esc(l)}</span></li>`).join("")}</ul>`)}
  </section>`;
}

/* ------------------------------------------------------------------ */

/**
 * Qual area esta ampliada. Vem da URL porque aproximar-se e navegacao — nao ha
 * estado de componente, nao ha handler, e recarregar a pagina nao perde nada.
 */
function areaAmpliada(vm) {
  if (typeof window === "undefined" || !window.location) return null;
  const consulta = vm.rota_home ? window.location.hash.split("?")[1] : window.location.search;
  const id = new URLSearchParams(consulta).get("area");
  return id && vm.ambientes.some((a) => a.id === id) ? id : null;
}

/**
 * As consultas do Copiloto. Os ids são estáveis: links antigos e favoritos continuam abrindo.
 * Nomes em palavra de balcão (pedido do César, 20/11): quem lê está no meio do turno, não estudando a tela.
 */
const paginasCopiloto = [
  ["mapa", "Agora"], ["acoes", "O que fazer agora"], ["pracas", "Praças"], ["atrasos", "Atrasados"], ["fila", "Pedidos"],
  ["producao", "Itens de cada pedido"], ["composicao", "O que o pedido leva"], ["sacolas", "Sacolas"], ["rua", "Motoboy"],
  ["salao", "Salão"], ["previsao", "Previsão"], ["imprimir", "Imprimir"], ["relatorios", "Relatórios"], ["fontes", "Sistema"], ["busca", "Buscar pedido"], ["volumes", "Duas sacolas"]
];
/** O menu agrupa as consultas pela tarefa de quem toca: [primeira consulta, rótulo, consultas do grupo]. */
const gruposDoMenu = [
  ["mapa", "Agora", ["mapa", "acoes"]],
  ["pracas", "Produção", ["pracas"]],
  ["fila", "Pedidos", ["fila", "atrasos", "producao", "composicao", "busca"]],
  ["sacolas", "Conferência", ["sacolas", "volumes", "imprimir"]],
  ["rua", "Expedição", ["rua"]],
  ["relatorios", "Análise", ["relatorios", "previsao", "salao"]],
  ["fontes", "Sistema", ["fontes"]],
];

function painelItaim(vm) {
  const parametros = new URLSearchParams(globalThis.location?.hash.split("?")[1]);
  // Integração (21/11): as partes conferidas na Boqueta DESTA aba saem do trabalho das praças nas telas do turno — a
  // praça que já entregou a parte não é cobrada por ela. TV e bancada recebem a leitura original.
  const o = ["motoboys", "preparo", "boqueta", "boqueta-quentes", "sushi-combinados", "sushi-enrolados"].includes(parametros.get("tela")) ? vm.operacao_ifood
    : leituraComBancada(leituraConferida(vm.operacao_ifood), partesRecebidasNestaAba(vm.operacao_ifood, pedidoAtual));
  // Painel dos entregadores (TV da loja): tela cheia, sem menu. Mantém os quatro blocos que a atualização de 15 s troca.
  if(parametros.get("menu")==="salao"&&paramsSalao(parametros)==="producao")return '<div class="org menu-itaim"><section data-copiloto-ifood>'+(vm.salao_reader_v120?complementarSetorial(telaObservacaoProducao(vm.salao_reader_v120,vm.operacao_ifood,{demonstracao:vm.demonstracao===true,posto:parametros.get("posto"),modo:parametros.get("modo")}),vm.salao_reader_v120,parametros.get("posto")==="nao-mapeada"?"nao-mapeado":parametros.get("posto")||"quentes",{canal:"salao"}):telaProducaoSalao(vm.reposicao_v112,{demonstracao:vm.demonstracao===true,posto:parametros.get("posto"),modo:parametros.get("modo")}))+'</section><div data-resumo-operacao></div></div>';
  if(parametros.get("menu")==="salao"&&paramsSalao(parametros)==="tv"&&vm.salao_reader_v120)return '<div class="org menu-itaim"><section data-copiloto-ifood>'+complementarSetorial(telaReaderV120(vm.salao_reader_v120,{view:"tv"}),vm.salao_reader_v120,"salao")+'</section><div data-resumo-operacao></div></div>';
  if(parametros.get("menu")==="salao"&&paramsSalao(parametros)==="tv")return '<div class="org menu-itaim"><section data-copiloto-ifood>'+telaCopilotoSalao(vm.salao_operacao_v117,{demonstracao:vm.demonstracao===true,servico:vm.salao_etapas_v117,view:"tv"})+'</section><div data-resumo-operacao></div></div>';
  if (parametros.get("tela") === "cozinha-v112") return '<div class="org menu-itaim cozinha-posto-tela">'+topo(vm)+'<div class="org-palco"></div><section data-copiloto-ifood>'+complementarSetorial(telaCozinhaTV(vm.operacao_ifood,pedidoAtual,{demonstracao:vm.demonstracao===true,source:vm.reposicao_v112,modo:parametros.get("modo")}),vm.salao_reader_v120,"quentes")+'</section><div data-resumo-operacao></div></div>';
  if (parametros.get("tela") === "motoboys") return '<div class="org menu-itaim painel-tela">' + topo(vm) + '<div class="org-palco"></div>' +
    '<section data-copiloto-ifood>' + painelDosMotoboys(o, Date.now()) + '</section><div data-resumo-operacao></div></div>';
  if (["sushi-combinados", "sushi-enrolados"].includes(parametros.get("tela"))) {
    const posto = parametros.get("tela") === "sushi-enrolados" ? "enrolados" : "combinados";
    return '<div class="org menu-itaim kds-posto-tela">' + topo(vm) + '<div class="org-palco"></div><section data-copiloto-ifood>' +
      complementarSetorial(telaKdsSushi(o, posto, vm.previsao_turno,{source:vm.reposicao_v112,demonstracao:vm.demonstracao===true,modo:parametros.get("modo")}),vm.salao_reader_v120,posto,{canal:"delivery"}) + '</section><div data-resumo-operacao></div></div>';
  }
  if (parametros.get("tela") === "boqueta-quentes") {
    return '<div class="org menu-itaim bq-posto-tela">' + topo(vm) + '<div class="org-palco"></div><section data-copiloto-ifood>' +
      sinalSetorial(vm.salao_reader_v120,"quentes")+resumoProducaoCanais(vm.reposicao_v112,["enrolados_quentes","cozinha_quentes"],{demonstracao:vm.demonstracao===true}) + telaBoquetaQuentes(o) + '</section><div data-resumo-operacao></div></div>';
  }
  if (["preparo", "boqueta"].includes(parametros.get("tela"))) {
    return '<div class="org menu-itaim">' + topo(vm) + '<div class="org-palco"></div><section data-copiloto-ifood>' +
      sinalSetorial(vm.salao_reader_v120,"boqueta-delivery")+resumoProducaoCanais(vm.reposicao_v112,parametros.get("praca")?[parametros.get("praca")]:["combinados","duplas","enrolados","enrolados_quentes","cozinha_quentes","bar_bebidas","montagem_outros","sobremesa"],{demonstracao:vm.demonstracao===true}) + painelDaBancada(o, vm.rota_home, parametros, pedidoAtual) + '</section><div data-resumo-operacao></div></div>';
  }
  // A área pode ser um ambiente do mapa (Sushi, Cozinha...) ou uma praça dentro dele (Enrolados, Duplas...).
  const pracasInternas = vm.ambientes.flatMap(a => a.subareas.map(s => ({ ...s, pai: a })));
  // As ações apontam a praça do iFood (cozinha_quentes); o mapa conhece o ambiente que a contém (Cozinha).
  const pedida = parametros.get("area");
  const area = vm.ambientes.find(a => a.id === pedida) ?? pracasInternas.find(s => s.id === pedida)
    ?? (pedida ? vm.ambientes.find(a => !a.subareas.length && demandaDaArea(a, vm).some(g => g.praca === pedida)) : undefined);
  const legado = ["pedido","atrasos","fila"].some(k=>parametros.has(k));
  const id = legado ? "fila" : paginasCopiloto.find(([k])=>k===parametros.get("menu"))?.[0] ?? "mapa";
  const grupoAtual = gruposDoMenu.find(([, , ids]) => ids.includes(id));
  const rota = vm.rota_home;
  const href = k => "#"+rota+"&menu="+k;
  // Painel para entregadores (pedido do César, 21/11): é outra tela (cheia, sem menu, para a TV da loja), então abre
  // em outra janela e quem clicou no caixa não fica preso nela. Fica logo depois da Expedição, o assunto vizinho.
  const painelTv = '<a class="menu-painel" href="'+esc(rotaItaim(rota,{tela:"motoboys"}))+'" target="_blank" rel="noopener" title="Abre em outra janela, para a TV da loja">Painel para entregadores</a>';
  const linksDeBancada = [["preparo", "Preparo por praça"], ["cozinha-v112", "Cozinha · frituras"], ["sushi-combinados", "Sushi · Combinados + Duplas"], ["sushi-enrolados", "Sushi · Enrolados"], ["boqueta", "Boqueta"], ["boqueta-quentes", "Boqueta Quentes"]].map(([tela, nome]) =>
    '<a class="menu-painel" href="' + esc(rotaItaim(rota, {tela})) + '">' + nome + '</a>').join("");
  // Navegação editorial por tarefa: a forma muda, nenhuma das 15 consultas ou URLs antigas muda.
  const links = gruposDoMenu.map(([k, n, ids]) => {
    const itens = ids.map(chave => '<a data-consulta="' + esc(chave) + '" href="' + esc(href(chave)) + '"' +
      (chave === id ? ' aria-current="page"' : "") + ">" + esc(paginasCopiloto.find(([x]) => x === chave)[1]) + "</a>").join("");
    const extras = k === "pracas" ? linksDeBancada + '<a class="menu-painel" href="'+esc(rotaItaim(rota,{tela:"preparo",modo:"tv"}))+'">Tela dedicada por praça (TV/tablet)</a>' :
      k === "rua" ? painelTv + '<a href="#/entregas">Entregas</a>' :
      k === "fontes" ? '<a href="/auditoria-integracao">Saúde da integração</a><a href="#/">Outros módulos do DeliveryOS</a>' : "";
    return '<details class="turno-nav-grupo" data-menu-grupo="' + esc(k) + '"' +
      (grupoAtual?.[0] === k ? " open" : "") + '><summary>' + esc(n) +
      '</summary><div class="turno-nav-opcoes">' + itens + extras + "</div></details>";
  }).join("");
  const atual = o?.disponivel && !o.leitura_velha;
  const m = atual && o.medicao_itaim;
  const ausente = '<p>Sem dados agora para esta tela.</p>';
  const refs = xs => referenciasDaFila(xs, rota, undefined, undefined, id, o);
  const produto = parametros.get("produto");
  // Busca (21/11): Enter com um único pedido por identificador abre a ficha dele (abrir=1).
  const ficha = parametros.get("ficha") ?? fichaDaBusca(o, parametros, { pedidoAtual, teknisa: vm.pedidos_teknisa });
  const volta = rotaItaim(rota, {menu:id, area:area?.id, produto, filtro:parametros.get("filtro"), q:parametros.get("q"), vence:parametros.get("vence"), combinacao:parametros.get("combinacao")});
  let corpo, comTitulo = true;
  if (ficha) {
    const rotulo = area ? area.rotulo : paginasCopiloto.find(([k])=>k===id)[1];
    const pedido = atual && pedidoAtual(o, ficha);
    const avisos = pedido && id === "fila" && parametros.get("filtro") === "problemas"
      ? motivosDoPedido(pedido, o.conferencia_ativa === true) : [];
    const dados = pedido ? producaoPorPedido(o, rota, ficha, observacoesDoPedido(o, ficha, { pedidoAtual, marcas: marcasDaTela() }) + divergenciaDoPedido(o, ficha, pedidoAtual) + mensagensDoPedido(o, ficha, { pedidoAtual }) + vistoDoPedido(o, ficha, rota, { pedidoAtual })) : "";
    corpo = '<a class="turno-voltar" href="' + esc(volta) + '">← Voltar para ' + esc(rotulo) + '</a>' +
      (avisos.length ? '<ul class="turno-lista">' + avisos.map(a => '<li>' + esc(a) + '</li>').join("") + '</ul>' : "") +
      (dados || '<p role="status">Esta comanda não está na leitura agora. Veja a fila do iFood.</p>');
  } else if (id==="mapa" && area) {
    corpo='<a class="turno-voltar" href="'+esc(href("mapa"))+'">← Voltar para Agora</a>'+atalhoImprimir(o, pedidoAtual, demandaDaArea(area,vm), area.rotulo, rota) + produtosAtrasados(o, demandaDaArea(area,vm), rota, area.id, produto, pedidoAtual);
  } else if (id==="mapa" || id==="pracas") {
    // Agora é o desenho do caminho do pedido, e só ele: título, dados e a primeira ação vêm de dentro do fluxo.
    comTitulo = false;
    corpo = fluxoDaLoja({ o: o ?? {}, ambientes: vm.ambientes, rota, pedidoAtual, gruposDaArea: a => demandaDaArea(a, vm),
      decisao: decidirTurno(o, previsaoParaCenario(vm.previsao_turno, vm.demonstracao === true), pedidoAtual),
      faixa: faixaDoTurno(o, vm.turnos, rota, o?.conferencia_ativa === true), imprimir: atalhoImprimir(o, pedidoAtual, null, null, rota) })+sinalSetorial(vm.salao_reader_v120,"delivery");
  } else if (id==="acoes") {
    // O que fazer: as três perguntas do turno; o sinal do motor fica no fim, como aviso.
    const f = vm.foco;
    const destino = f && areaDoFoco(vm);
    const fluxo = {caixa:"fila", conferencia:"sacolas", motoboy:"rua"}[destino];
    const link = fluxo ? href(fluxo) : rotaItaim(rota,{menu:"mapa",area:destino});
    const acao = f?.orientacao?.acao;
    const tempo = f?.tempo;
    corpo = quadroAgora(decidirTurno(o, previsaoParaCenario(vm.previsao_turno, vm.demonstracao === true), pedidoAtual), rota) + centralDeMensagens(o, rota) +
      (f && atual ? '<section class="turno-foco"><h3>Aviso do sistema · ' + esc(f.subarea_rotulo || f.ambiente_rotulo || "Agora") +
      '</h3><strong>' + esc(f.situacao) + '</strong>' + (acao ? '<p>' + esc(acao) + '</p>' : '') +
      (tempo ? '<p>' + esc(tempo) + '</p>' : '') + '<a class="turno-link" href="' + esc(link) + '">Ver ' +
      esc(f.subarea_rotulo || f.ambiente_rotulo || "a fila") + '</a></section>' : "");

  } else if (id==="atrasos" && m) {
    corpo = rankingAtrasados(o, rota, pedidoAtual);
  } else if (id==="sacolas") {
    corpo = telaVolumes(o, parametros, rota, { pedidoAtual });
  } else if (id==="composicao" && m) {
    const grupos=[{id:"quentes",rotulo:"Só quentes",pedidos:m.so_quentes},...m.composicoes,
      {id:"pendente",rotulo:"Conferir na comanda",pedidos:m.composicao_a_conferir}];
    corpo=grupos.filter(g=>g.pedidos.length).map(g=>dobra("grupo-"+g.id,g.rotulo+" · "+g.pedidos.length,refs(g.pedidos))).join("") || "<p>Nenhum pedido aqui agora.</p>";
  } else if (id==="producao") corpo=producaoPorPedido(o,rota)||ausente;
  else if (id==="fila") corpo=legado ? (atual ? operacaoDoIfood(o,rota,true) : ausente) : formularioDaBusca("") + filaDePedidos(o, rota, parametros.get("filtro"), o?.conferencia_ativa === true);
  else if (id==="busca") corpo=telaBusca(o, parametros, rota, { pedidoAtual, teknisa: vm.pedidos_teknisa });
  else if (id==="volumes") corpo=telaVolumes(o, parametros, rota, { pedidoAtual }); // URL antiga preservada
  else if (id==="salao") { const v=paramsSalao(parametros); corpo=vm.salao_reader_v120?telaReaderV120(vm.salao_reader_v120,{view:v,mesa:parametros.get("mesa"),delivery:vm.operacao_ifood,demonstracao:vm.demonstracao===true}):telaCopilotoSalao(vm.salao_operacao_v117,{demonstracao:vm.demonstracao===true,servico:vm.salao_etapas_v117,view:v,mesa:parametros.get("mesa")})+(v==="tv"?"":telaSalaoV112(vm.salao_v112)+resumoSalaoAoVivoV112(vm.demonstracao===true?vm.reposicao_v112:null)); }
  else if (id==="previsao") corpo=painelSetorial(vm.salao_reader_v120,parametros.get("setor")||"delivery",{delivery:o})+painelInteligencia(o, vm.previsao_turno, pedidoAtual, { demonstracao: vm.demonstracao === true }) + mostrarPrevisao(previsaoParaCenario(vm.previsao_turno, vm.demonstracao === true), { demonstracao: vm.demonstracao === true });
  else if (id==="rua") corpo='<p><a class="turno-link" href="'+esc(rotaItaim(rota,{tela:"motoboys"}))+'" target="_blank" rel="noopener">Abrir o painel para entregadores (tela cheia, para a TV da loja)</a></p>' +
    '<section class="turno-expedicao" aria-labelledby="q-exp"><h3 id="q-exp">Prontos esperando o motoboy</h3>' +
    expedicaoAgora(o, rota, pedidoAtual) + '</section><section aria-labelledby="q-rua"><h3 id="q-rua">Na rua</h3>' +
    (entregasNaRua(vm.entregas,o)||"<p>Sem dados de entregas na rua agora.</p>") + "</section>";
  else if (id==="imprimir") corpo=telaImpressao(o, parametros, pedidoAtual);
  else if (id==="relatorios") corpo=telaRelatorios(vm.historico_loja, parametros, rota);
  else if (id==="fontes") corpo=pedidosObservados(vm)+pedidosDaTeknisa(vm.pedidos_teknisa)+resto(vm,true);
  else corpo=ausente;
  const nome=paginasCopiloto.find(([k])=>k===id)[1];
  const titulo = comTitulo ? '<h2>'+esc(ficha?"Comanda":area&&id==="mapa"?area.rotulo:nome)+'</h2>' : "";
  // No modo Itaim o trilho de módulos do shell some; esta é a saída para eles, fora da lista do turno.
  return '<div class="org menu-itaim">'+topo(vm)+'<div class="menu-layout"><aside class="menu-grande"><h2>Navegação</h2><nav aria-label="Consultas do Copiloto">'+links+'</nav></aside><details class="menu-pequeno" id="menu-consultas"><summary>☰ Menu <span>· ' + esc(area&&id==="mapa"?area.rotulo:(grupoAtual?.[1] || nome)) + '</span></summary><nav aria-label="Consultas">'+links+'</nav></details><div class="turno-conteudo"><div class="org-palco">'+faixaTecnica(vm)+'</div><section data-copiloto-ifood>'+titulo+corpo+'</section><div data-resumo-operacao></div></div></div></div>';
}

export function telaHome(leitura) {
  const vm = { ...leitura, ambientes: ambientesDaHome(leitura) };
  if (vm.rota_home) return painelItaim(vm);
  const ampliada = areaAmpliada(vm);
  const pedidos = vm.rota_home ? `<div data-copiloto-ifood>${operacaoDoIfood(vm.operacao_ifood, vm.rota_home)}${entregasNaRua(vm.entregas, vm.operacao_ifood)}</div>` : operacaoDoIfood(vm.operacao_ifood);
  return `<div class="org" data-modo="${esc(vm.modo)}" data-degradado="${
    vm.degradado ? "sim" : "nao"
  }" data-demonstracao="${vm.demonstracao ? "sim" : "nao"}" data-vista="${
    ampliada ? "area" : "geral"
  }">
    ${faixaDemonstracao(vm)}
    ${topo(vm)}
    ${faixaParcial(vm)}
    <div class="org-palco">
      ${faixaTecnica(vm)}
      ${
        ampliada
          ? aproximacao(vm, ampliada)
          : /* Tres regioes do palco, e so tres: a VOZ (o que a operacao esta
               dizendo), a MASSA (o territorio) e a DECISAO (o Foco, quando
               existe). O Foco nao e um quarto bloco empilhado — ele reorganiza
               a proporcao entre voz e massa. Ver home.css, `.org-palco`.

               A TERCEIRA REGIAO NUNCA FICA VAZIA (M1B-R2, B4). Medido: em
               Ambiente a coluna da voz tinha 240x900 com conteudo so nos
               primeiros ~200px — cerca de 700px de coluna vazia, que e "area
               sobrando", nao vazio com funcao. Quando nao ha Foco, quem ocupa a
               regiao da decisao sao as RELACOES ATIVAS: o lugar certo para
               "que relacao importa agora" e ao lado do estado, nao empilhado
               debaixo do territorio. Quando ha Foco, a decisao e dele e as
               relacoes voltam para junto da massa. */
            `<div class="org-voz">${legenda(vm)}${
              vm.foco
                ? foco(vm)
                : relacoesAtivas(vm)
                  ? `<div class="org-relato">${relacoesAtivas(vm)}</div>`
                  : ""
            }${producaoPorPedido(vm.operacao_ifood, vm.rota_home)}</div><div class="org-massa">${superficie(vm)}${
              vm.foco ? relacoesAtivas(vm) : ""
            }</div>`
      }
    </div>
    ${pedidosObservados(vm)}
    ${pedidos}
    ${pedidosDaTeknisa(vm.pedidos_teknisa)}
    ${vm.rota_home ? "" : entregasNaRua(vm.entregas)}
    ${vm.rota_home ? `<section data-resumo-operacao>${dobra("detalhes-do-sistema", "Outros sinais e diagnóstico", resto(vm, true))}</section>` : resto(vm)}
  </div>`;
}
