import {agora as __agoraLeitura} from './relogio-leitura.js';
/**
 * Relatórios para a bobina térmica da Epson do caixa (impressora "CAIXA", TM-T20X, rolo de 80 mm).
 *
 * Puro: recebe a mesma leitura que a tela mostra e devolve HTML. Nada aqui imprime sozinho — o papel só
 * sai quando alguém toca em Imprimir e confirma na janela do Chrome; o Windows enfileira como qualquer
 * documento, sem escrever na porta da impressora. Leitura parada ou indisponível não vira papel.
 * Sem nome de cliente no papel: a sequência da Teknisa e o número do iFood bastam para achar a comanda.
 */
import { esc } from "../components/ui.js";
import { estadoDosDados, sequenciaTeknisa } from "./turno-itaim.js";

import { filaDeProducao } from "./fila-producao-itaim.js";

/** Na ordem do papel. `padrao`: já vem marcado. Os três grupos de praça são os pedidos pelo César em 20/11. */
export const RELATORIOS = [
  { id: "motoboy", titulo: "Motoboy na loja e atrasados", padrao: false },
  { id: "pracas", titulo: "Fila de produção por praça", padrao: true },
  { id: "so-quentes", titulo: "Só quentes · Cozinha e/ou Sushi Quentes", padrao: false },
  { id: "quentes-enrolados", titulo: "Quentes + Enrolados", padrao: false },
  { id: "todos-combinados", titulo: "Combinados · todos os pedidos da praça", padrao: false },
  { id: "so-combinados", titulo: "Só Combinados · composição (preparo e prontos)", padrao: false },
  { id: "producao-so-combinados", titulo: "Só Combinados · itens em preparo", padrao: false },
  { id: "todos-enrolados", titulo: "Enrolados · todos os pedidos da praça", padrao: false },
  { id: "so-enrolados", titulo: "Só Enrolados · composição (preparo e prontos)", padrao: false },
  { id: "producao-so-enrolados", titulo: "Só Enrolados · itens em preparo", padrao: false },
  { id: "composicao-detalhada", titulo: "Composição exata · todas as combinações", padrao: false },
  { id: "outras-combinacoes", titulo: "Outras combinações de praças", padrao: false },
  { id: "sacolas", titulo: "Duas sacolas · motor TATÁ Academia", padrao: false },
  { id: "sem-teknisa", titulo: "No iFood sem comanda na Teknisa", padrao: false },
];

const QUENTES = new Set(["enrolados_quentes", "cozinha_quentes"]);
const ROTULO_DA_PRACA = { combinados: "Combinados", duplas: "Duplas", enrolados: "Enrolados", enrolados_quentes: "Sushi Quentes", cozinha_quentes: "Cozinha" };
const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);
const horaSP = iso => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? new Date(t - 3 * 3600_000).toISOString().slice(11, 16) : null; };
const identidade = p => "Teknisa " + (sequenciaTeknisa(p) ?? "a conferir") + " · iFood " + p.codigo;
const linha = (id, valor, nota) => '<li class="bilhete__linha"><span class="bilhete__id">' + esc(id) + "</span>" +
  (valor ? '<span class="bilhete__valor">' + esc(valor) + "</span>" : "") + (nota ? '<span class="bilhete__nota">' + esc(nota) + "</span>" : "") + "</li>";
const lista = itens => '<ol class="bilhete__lista">' + itens.join("") + "</ol>";
const titulo = (texto, n) => "<h4>" + esc(texto) + (n == null ? "" : " · " + esc(n)) + "</h4>";
const legenda = texto => '<p class="bilhete__legenda">' + esc(texto) + "</p>";
const secao = (id, corpo) => '<section class="bilhete__secao" data-relatorio="' + esc(id) + '">' + corpo + "</section>";

export function selecaoDaImpressao(parametros) {
  if (!parametros.has("rel")) return new Set(RELATORIOS.filter(r => r.padrao).map(r => r.id));
  return new Set((parametros.get("rel") ?? "").split(",").filter(id => RELATORIOS.some(r => r.id === id)));
}
export const bobinaDaImpressao = parametros => (parametros.get("bobina") === "58" ? "58" : "80");

const comMotoboy = e => {
  if (!e) return "motoboy a conferir";
  if (e.situacao === "na loja") return e.ha_min != null ? "motoboy na loja há " + e.ha_min + " min" : "motoboy na loja · hora a conferir";
  return { "a caminho": "motoboy a caminho", "nao registrado": "motoboy não registrado no iFood", "entrega propria": "entrega própria", retirada: "retirada no balcão" }[e.situacao] ?? "motoboy a conferir";
};
const situacaoDoPedido = p => p.etapa === "em preparo"
  ? (p.preparo?.passou_min != null ? "em preparo · " + (p.preparo.passou_min === 0 ? "prazo vencendo agora" : p.preparo.passou_min + " min de atraso")
    : p.preparo?.prazo ? "em preparo · vence " + p.preparo.prazo : "em preparo")
  : p.etapa.startsWith("pronto") ? "pronto" + (p.pronto_ha_min != null ? " há " + p.pronto_ha_min + " min" : "") : p.etapa;

/** Motoboy na loja (mais tempo primeiro) e, em seguida, os atrasados — cada um com o tempo do motoboy. */
function relatorioMotoboy(o, pedidoAtual) {
  const ativos = o.pedidos.filter(p => p.ativo && pedidoAtual(o, p.chave_gestor) && (p.etapa === "em preparo" || p.etapa.startsWith("pronto")));
  const naLoja = ativos.filter(p => p.entregador?.situacao === "na loja")
    .sort((a, b) => (b.entregador.ha_min ?? -1) - (a.entregador.ha_min ?? -1) || a.codigo.localeCompare(b.codigo));
  const atrasados = ativos.filter(p => p.etapa === "em preparo" && p.preparo?.passou_min != null)
    .sort((a, b) => b.preparo.passou_min - a.preparo.passou_min || a.codigo.localeCompare(b.codigo));
  const proprios = ativos.filter(p => p.entregador?.situacao === "entrega propria").length;
  const semDado = ativos.filter(p => p.entregador === undefined).length;
  return secao("motoboy", titulo("MOTOBOY NA LOJA", naLoja.length) + legenda("Mais tempo esperando primeiro · chegada registrada pelo iFood.") +
    (naLoja.length ? lista(naLoja.map(p => linha(identidade(p), p.entregador.ha_min != null ? p.entregador.ha_min + " min" : "?", situacaoDoPedido(p) +
      (p.entregador.desde ? " · chegou " + p.entregador.desde : "")))) : legenda("Nenhum motoboy do iFood na loja nesta leitura.")) +
    titulo("ATRASADOS", atrasados.length) + legenda("Maior atraso primeiro · prazo de preparo informado ao iFood.") +
    (atrasados.length ? lista(atrasados.map(p => linha(identidade(p), p.preparo.passou_min + " min", comMotoboy(p.entregador)))) : legenda("Nenhum pedido atrasado nesta leitura.")) +
    (proprios ? legenda(plural(proprios, "pedido", "pedidos") + " de entrega própria: o iFood não registra a chegada do motoboy.") : "") +
    (semDado ? legenda(plural(semDado, "pedido", "pedidos") + " sem dado do entregador nesta leitura.") : ""));
}

function relatorioPracas(o, pedidoAtual) {
  const fila = filaDeProducao(o, pedidoAtual);
  return secao("pracas", titulo("FILA DE PRODUÇÃO") +
    (fila?.conteudo || legenda(fila ? "Nenhum item em preparo." : "Praças indisponíveis nesta leitura.")));
}

/** Pedidos agrupados pelas praças de produção. Bebida, sobremesa e montagem não contam. */
function gruposDeComposicao(m) {
  const grupos = { "so-quentes": [], "quentes-enrolados": [], "so-combinados": [], "so-enrolados": [], "outras-combinacoes": [] };
  for (const c of m.composicoes) {
    const pracas = c.id === "apoio" ? [] : c.id.split("-");
    const rotulo = pracas.map(p => ROTULO_DA_PRACA[p] ?? p).join(" + ") || "Só itens de apoio";
    const quentes = pracas.filter(p => QUENTES.has(p));
    const destino = pracas.length && quentes.length === pracas.length ? "so-quentes"
      : pracas.includes("enrolados") && quentes.length && pracas.every(p => p === "enrolados" || QUENTES.has(p)) ? "quentes-enrolados"
      : pracas.length === 1 && pracas[0] === "combinados" ? "so-combinados"
      : pracas.length === 1 && pracas[0] === "enrolados" ? "so-enrolados" : "outras-combinacoes";
    for (const ref of c.pedidos) grupos[destino].push({ ref, rotulo });
  }
  return grupos;
}

function relatorioComposicao(id, nome, explicacao, casos, o, pedidoAtual, aConferir) {
  const vistos = new Set();
  const vivos = casos.map(c => ({ ...c, p: pedidoAtual(o, c.ref.chave_gestor) })).filter(c => c.p && (c.p.etapa === "em preparo" || c.p.etapa.startsWith("pronto")) && !vistos.has(c.p.chave_gestor) && vistos.add(c.p.chave_gestor));
  const ordem = c => c.p.etapa === "em preparo" ? (c.p.preparo?.passou_min != null ? 10_000 + c.p.preparo.passou_min : 5_000 - (c.p.preparo?.faltam_min ?? 999)) : 0;
  vivos.sort((a, b) => ordem(b) - ordem(a) || a.p.codigo.localeCompare(b.p.codigo));
  return secao(id, titulo(nome, vivos.length) + legenda(explicacao) +
    (vivos.length ? lista(vivos.map(c => linha(identidade(c.p), "", c.rotulo + " · " + situacaoDoPedido(c.p)))) : legenda("Nenhum pedido nesta leitura.")) +
    (aConferir ? '<p class="bilhete__legenda" data-pendentes-composicao>+' + esc(plural(aConferir, "pedido", "pedidos")) + ' com praça a conferir (fora da lista).</p>' : ""));
}

/**
 * Lista por praça baseada nos próprios itens da produção, com nomes, quantidades,
 * observações e identificações da comanda. "Todos" inclui mistos; "Só" é exclusivo.
 * Nunca imprime itens de outras praças como trabalho desta equipe.
 */
function relatorioItensDaPraca(id, nome, explicacao, o, pedidoAtual, praca, somente, casos, aConferir) {
  const g = o.previa_por_praca?.grupos?.find(x => x.praca === praca);
  if (!g || !Array.isArray(g.itens)) return secao(id, titulo(nome) +
    legenda("Lista indisponível: a classificação desta praça não veio na leitura."));
  const exclusivos = somente ? new Set((casos ?? []).map(c => c.ref.chave_gestor)) : null;
  const itens = g.itens.filter(i => i.etapa === "em preparo" &&
    (!exclusivos || exclusivos.has(i.chave_gestor)) &&
    pedidoAtual(o, i.chave_gestor)?.etapa === "em preparo");
  const pedidos = new Set(itens.map(i => i.chave_gestor)).size;
  const unidades = itens.reduce((total, i) => total +
    (Number.isSafeInteger(i.quantidade) && i.quantidade > 0 ? i.quantidade : 0), 0);
  const papel = itens.length ? filaDeProducao(o, pedidoAtual, [{ ...g, itens }]) : null;
  const pendentes = aConferir ? legenda("Atenção: " +
    plural(aConferir, "pedido", "pedidos") +
    " com praça a conferir na leitura geral, fora das listas até classificação.") : "";
  return secao(id, titulo(nome, pedidos) +
    legenda(explicacao + " · " + unidades + " unidades · produtos e quantidades por comanda.") +
    (papel?.conteudo || legenda("Nenhum item em preparo neste recorte.")) + pendentes);
}

const itensEmTexto = itens => itens.map(i => i.quantidade + " " + i.produto).join(", ");

/** Duas sacolas exatamente como o motor da TATÁ Academia decide; quente e frio é separação dentro da sacola. */
function relatorioSacolas(o, pedidoAtual) {
  const m = o.medicao_itaim;
  if (!m) return secao("sacolas", titulo("DUAS SACOLAS") + legenda("Sacolas indisponíveis nesta leitura."));
  if (m.motor_de_sacolas === "indisponivel") return secao("sacolas", titulo("DUAS SACOLAS") +
    legenda("MOTOR DA ACADEMIA INDISPONÍVEL nesta instalação: lista não emitida. Conferir sacolas no balcão."));
  const vivos = xs => (xs ?? []).map(s => ({ s, p: pedidoAtual(o, s.chave_gestor) })).filter(x => x.p)
    .sort((a, b) => Number(b.p.etapa.startsWith("pronto")) - Number(a.p.etapa.startsWith("pronto")) || (b.p.preparo?.passou_min ?? -1) - (a.p.preparo?.passou_min ?? -1));
  const duas = vivos(m.duas_sacolas);
  const separar = vivos(m.quente_e_frio);
  const conferir = vivos(m.sacolas_a_conferir);
  return secao("sacolas", titulo("DUAS SACOLAS", duas.length) + legenda("Pelo motor de embalagem da TATÁ Academia, o mesmo do caixa.") +
    (duas.length ? lista(duas.map(({ s, p }) => {
      const quantas = s.exatas != null ? s.exatas + " sacolas" : "mínimo " + s.minimo;
      const divisao = s.grupos?.length ? s.grupos.map((g, n) => "Sacola " + (n + 1) + ": " + (n === 0 && s.grupos.length > 1 ? "o restante do pedido" : itensEmTexto(g.itens))).join(" · ")
        : "divisão a conferir no balcão";
      return linha(identidade(p), quantas, [situacaoDoPedido(p), s.motivos.join("; "), divisao, s.embalagem_completa ? "" : "embalagem de algum item a conferir"].filter(Boolean).join(" · "));
    })) : legenda("Nenhum pedido com segunda sacola pelo motor nesta leitura.")) +
    titulo("QUENTE E FRIO · MESMA SACOLA", separar.length) + legenda("Separar por dentro; o motor não cria outra sacola por temperatura.") +
    (separar.length ? lista(separar.map(({ s, p }) => linha(identidade(p), "", "quente: " + itensEmTexto(s.quentes) + " · frio: " + itensEmTexto(s.frios) +
      (s.medir_no_balcao ? " · medir encaixe" : "")))) : legenda("Nenhum pedido com quente e frio juntos nesta leitura.")) +
    (conferir.length ? titulo("SACOLA A CONFERIR", conferir.length) + lista(conferir.map(({ s, p }) => linha(identidade(p), "", s.motivo))) : ""));
}

/** iFood sem comanda vista na Teknisa: o risco é o pedido não ser produzido ou ser lançado duas vezes. */
function relatorioSemTeknisa(o) {
  if (o.conferencia_ativa !== true) return secao("sem-teknisa", titulo("CONFERÊNCIA COM A TEKNISA") +
    legenda("Leitura da Teknisa indisponível para conferir comandas agora."));
  const ativos = o.pedidos.filter(p => p.ativo);
  const por = classe => ativos.filter(p => p.teknisa?.classe === classe).sort((a, b) => b.minutos - a.minutos || a.codigo.localeCompare(b.codigo));
  const sem = por("sem_comanda_na_teknisa");
  const aguardando = por("aguardando_teknisa");
  const divergentes = ativos.filter(p => ["item_ou_quantidade_divergente", "identidade_ambigua", "revisao_retida"].includes(p.teknisa?.classe));
  const somente = o.conciliacao?.somente_na_teknisa_na_janela ?? 0;
  return secao("sem-teknisa", titulo("NO IFOOD SEM COMANDA NA TEKNISA", sem.length) +
    legenda("Conferir na Teknisa antes de lançar de novo: sem comanda vista não prova que ela não existe.") +
    (sem.length ? lista(sem.map(p => linha("iFood " + p.codigo, p.minutos + " min", "pedido às " + p.hora + " · " + p.etapa))) : legenda("Nenhum pedido sem comanda nesta leitura.")) +
    (aguardando.length ? titulo("AGUARDANDO COMANDA", aguardando.length) + legenda("Até 6 min depois do pedido é normal.") +
      lista(aguardando.map(p => linha("iFood " + p.codigo, p.minutos + " min", "pedido às " + p.hora + " · " + p.etapa))) : "") +
    (divergentes.length ? titulo("CONFERIR NA TEKNISA", divergentes.length) +
      lista(divergentes.map(p => linha(identidade(p), "", p.teknisa.classe === "item_ou_quantidade_divergente" ? "Conferir os itens e as quantidades na comanda" : p.teknisa.texto))) : "") +
    (somente ? legenda(plural(somente, "comanda", "comandas") + " na Teknisa sem pedido do iFood na mesma janela.") : "") +
    (o.janela ? legenda("Janela conferida: " + o.janela + " (pedidos recentes do Gestor).") : ""));
}

/** O bilhete inteiro: cabeçalho com a hora e o estado dos dados, depois as seções. Leitura bloqueada não emite lista. */
export function bilheteDoTurno(o, pedidoAtual, agora = __agoraLeitura()) {
  const dados = estadoDosDados(o);
  const lido = horaSP(o?.lido_em);
  const cabeca = '<header class="bilhete__cabeca"><p class="bilhete__marca">TATÁ ITAIM · RELATÓRIO DO TURNO</p>' +
    "<p>" + esc("Gerado às " + (horaSP(new Date(agora).toISOString()) ?? "?") + (lido ? " · leitura do Gestor às " + lido : "") +
      (o?.gravado_ha_min != null ? " (gravou há " + o.gravado_ha_min + " min)" : "")) + "</p>" +
    '<p class="bilhete__estado" data-estado="' + esc(dados.codigo) + '"><strong>' + esc(dados.rotulo.toUpperCase()) + "</strong>" +
    (dados.bloqueia ? " · " + esc(dados.texto) : "") + "</p>" +
    (dados.faltas.length ? lista(dados.faltas.map(f => '<li class="bilhete__linha"><span class="bilhete__nota">' + esc(f) + "</span></li>")) : "") + "</header>";
  if (dados.bloqueia) return { bloqueado: true, html: cabeca + legenda("Sem leitura atual do Gestor: nenhum relatório é emitido para não orientar a equipe com dado parado.") };
  const m = o.medicao_itaim;
  const composicao = m ? gruposDeComposicao(m) : null;
  const aConferir = m?.composicao_a_conferir?.length ?? 0;
  const semComposicao = id => secao(id, titulo(RELATORIOS.find(r => r.id === id).titulo.toUpperCase()) + legenda("Composição indisponível nesta leitura."));
  const partes = {
    "composicao-detalhada": composicao ? secao("composicao-detalhada", titulo("COMPOSIÇÃO EXATA") + legenda("Pedidos ativos por combinação de praças de produção. Prontos não são trabalho a produzir. Bebidas, sobremesas e montagem são apoio.") + m.composicoes.map(c => relatorioComposicao("composicao-"+c.id, c.rotulo.toUpperCase(), "Composição do pedido inteiro", c.pedidos.map(ref=>({ref,rotulo:c.rotulo})), o, pedidoAtual, 0).replace(/ data-relatorio="[^"]+"/, "")).join("") + (aConferir ? legenda(plural(aConferir,"pedido","pedidos")+" com praça a conferir, fora dos grupos.") : "")) : semComposicao("composicao-detalhada"),
    motoboy: relatorioMotoboy(o, pedidoAtual),
    pracas: relatorioPracas(o, pedidoAtual),
    "so-quentes": composicao ? relatorioComposicao("so-quentes", "SÓ QUENTES", "Produção só na Cozinha e/ou no Sushi Quentes.", composicao["so-quentes"], o, pedidoAtual, aConferir) : semComposicao("so-quentes"),
    "quentes-enrolados": composicao ? relatorioComposicao("quentes-enrolados", "QUENTES + ENROLADOS", "Enrolados com Cozinha e/ou Sushi Quentes, sem outra praça.", composicao["quentes-enrolados"], o, pedidoAtual, aConferir) : semComposicao("quentes-enrolados"),
    "todos-combinados": composicao ? relatorioItensDaPraca("todos-combinados", "COMBINADOS · TODA A PRAÇA", "Todos os pedidos com combinados, inclusive mistos; somente itens da praça Combinados.", o, pedidoAtual, "combinados", false, [], aConferir) : semComposicao("todos-combinados"),
    "so-combinados": composicao ? relatorioComposicao("so-combinados", "SÓ COMBINADOS", "Composição exclusiva: inclui preparo e prontos; não é fila de produção.", composicao["so-combinados"], o, pedidoAtual, aConferir) : semComposicao("so-combinados"),
    "producao-so-combinados": composicao ? relatorioItensDaPraca("producao-so-combinados", "SÓ COMBINADOS · PRODUÇÃO", "Somente itens ainda em preparo dos pedidos exclusivos.", o, pedidoAtual, "combinados", true, composicao["so-combinados"], aConferir) : semComposicao("producao-so-combinados"),
    "todos-enrolados": composicao ? relatorioItensDaPraca("todos-enrolados", "ENROLADOS · TODA A PRAÇA", "Todos os pedidos com enrolados, inclusive mistos; somente itens da praça Enrolados.", o, pedidoAtual, "enrolados", false, [], aConferir) : semComposicao("todos-enrolados"),
    "so-enrolados": composicao ? relatorioComposicao("so-enrolados", "SÓ ENROLADOS", "Composição exclusiva: inclui preparo e prontos; não é fila de produção.", composicao["so-enrolados"], o, pedidoAtual, aConferir) : semComposicao("so-enrolados"),
    "producao-so-enrolados": composicao ? relatorioItensDaPraca("producao-so-enrolados", "SÓ ENROLADOS · PRODUÇÃO", "Somente itens ainda em preparo dos pedidos exclusivos.", o, pedidoAtual, "enrolados", true, composicao["so-enrolados"], aConferir) : semComposicao("producao-so-enrolados"),
    "outras-combinacoes": composicao ? relatorioComposicao("outras-combinacoes", "OUTRAS COMBINAÇÕES", "Demais combinações de praças de produção.", composicao["outras-combinacoes"], o, pedidoAtual, aConferir) : semComposicao("outras-combinacoes"),
    sacolas: relatorioSacolas(o, pedidoAtual),
    "sem-teknisa": relatorioSemTeknisa(o),
  };
  return { bloqueado: false, html: cabeca + RELATORIOS.map(r => partes[r.id]).join("") + '<p class="bilhete__fim">— fim —</p>' };
}

/** Tela Imprimir: escolha dos relatórios, bobina, botão e a prévia do papel. A escolha vive no endereço. */
export function telaImpressao(o, parametros, pedidoAtual, agora = __agoraLeitura()) {
  const selecao = selecaoDaImpressao(parametros);
  const bobina = bobinaDaImpressao(parametros);
  const bilhete = bilheteDoTurno(o, pedidoAtual, agora);
  const caixas = RELATORIOS.map(r => '<label class="impressao__opcao"><input type="checkbox" name="rel" value="' + esc(r.id) + '"' +
    (selecao.has(r.id) ? " checked" : "") + "> " + esc(r.titulo) + "</label>").join("");
  const bobinas = ["80", "58"].map(b => '<label class="impressao__opcao"><input type="radio" name="bobina" value="' + b + '"' +
    (bobina === b ? " checked" : "") + "> Rolo de " + b + " mm</label>").join("");
  return '<div class="impressao" data-impressao>' +
    '<section class="impressao__controles" aria-label="O que imprimir">' +
    '<fieldset><legend>Relatórios</legend>' + caixas + "</fieldset>" +
    '<fieldset><legend>Bobina</legend>' + bobinas + '<button type="button" class="impressao__teste" data-imprimir-teste>Testar impressão</button></fieldset>' +
    '<template data-teste-termico><header class="bilhete__cabeca"><b>TATÁ ITAIM · TESTE DE IMPRESSÃO</b><p>Amostra de tamanho e contraste</p></header>' +
    '<div class="producao-papel__praca"><h4>Via de teste</h4><div class="producao-papel__pedido"><div class="producao-papel__id"><b>Comanda de teste</b></div>' +
    '<strong class="producao-papel__prazo">Sem pedido para fazer</strong><ul><li><strong>2 × Item de amostra</strong></li></ul></div></div></template>' +
    '<button type="button" class="impressao__botao" data-imprimir-bilhete' + (bilhete.bloqueado ? " disabled" : "") + ">Imprimir na Epson do caixa</button>" +
    '<p class="turno-legenda">' + (bilhete.bloqueado ? "Sem leitura atual: nada para imprimir agora."
      : "Abre a impressão do Chrome: escolha a impressora <strong>CAIXA</strong> (Epson) e <strong>Todas as páginas</strong>. Listas longas de Combinados e Enrolados podem ocupar vários segmentos da bobina. Só sai papel após confirmar.") + "</p>" +
    '<p class="impressao__aviso" role="status" data-impressao-aviso hidden></p></section>' +
    '<section class="impressao__previa" aria-label="Prévia do papel"><h3>Prévia do papel</h3>' +
    '<article class="bilhete-termico" data-bobina="' + bobina + '">' + bilhete.html + "</article></section></div>";
}
