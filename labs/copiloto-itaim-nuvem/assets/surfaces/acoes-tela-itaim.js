/**
 * As telas das ações (21/11): o bloco "Visto" da ficha e a página "Duas sacolas". O estado vem do livro desta tela
 * (acoes-navegador.js); sem adaptador autorizado, o pronto ao iFood fica BLOQUEADO e a tela oferece a operação
 * assistida. Simulação só existe quando o laboratório a instala, e a tela diz "SIMULAÇÃO" em letras grandes.
 */
import { esc } from "../components/ui.js";
import { rotaItaim, sequenciaTeknisa } from "./turno-itaim.js";
import { prazoDoPedido } from "./fila-producao-itaim.js";
import { assuntoDaMensagem, avaliarPronto, chaveDeIdempotencia, observarLeitura, observarVolumes, pendenciasDeMensagens, previsaoDeVolumes, rotuloDoPronto, textoDoAviso } from "./acoes-itaim.js";

const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);
const horaLocal = ms => new Date(ms - 3 * 3600_000).toISOString().slice(11, 16);

/** O que a tela das ações sabe agora: livro e adaptador desta tela (o navegador instala), ou nada. */
export function acoesDaTela() {
  try { return globalThis.__copilotoAcoes ?? null; } catch { return null; }
}

/**
 * Canal externo declarado pela INSTALAÇÃO, não pelo produto (22/11): no caixa do Itaim, o robô do Gestor, que o César
 * autorizou "assumindo o risco". Formato { nome, pronto, aviso }. Sem declaração nada muda: pronto bloqueado com
 * operação assistida, aviso em prévia. O produto só reserva o lugar ([data-canal-pronto], [data-canal-aviso]) e não
 * contradiz o canal; quem age, confirma em dois toques e responde é o próprio canal.
 */
export function canalDaInstalacao() {
  try { const c = globalThis.__copilotoCanal; return c && typeof c.nome === "string" && c.nome ? c : null; } catch { return null; }
}

/**
 * Prévia da conversa do pedido (fonte "previa": a última linha de cada conversa do chat do iFood, sem saber quem
 * escreveu). Casa pelo código curto só quando ele é único entre os pedidos ativos da leitura: o código se repete entre dias.
 */
function previaDaConversa(o, chave, acoes) {
  const fonte = acoes?.mensagens;
  if (fonte?.cobertura !== "previa" || fonte?.proveniencia?.unit_id !== "ITAIM" || fonte?.proveniencia?.verificada_servidor !== true || fonte?.proveniencia?.vinculo !== "chave+revisao") return null;
  const candidatos = (o?.pedidos ?? []).filter(x => x.ativo && x.chave_gestor === chave);
  const p = candidatos.length === 1 && o?.disponivel && !o.leitura_velha ? candidatos[0] : null;
  if (!p?.codigo || !p.revisao_gestor || (o.pedidos ?? []).filter(x => x.ativo && x.codigo === p.codigo).length !== 1) return null;
  const xs = (fonte.previas ?? []).filter(x => x?.codigo === p.codigo && x?.chave_gestor === p.chave_gestor && x?.revisao_gestor === p.revisao_gestor && typeof x.trecho === "string");
  if (xs.length !== 1) return null;
  // O aviso de sacolas que a própria loja mandou também aparece como última linha: é da loja, não do cliente.
  // 27/11 (autor): quando a leitura traz o autor (recibo da loja no Gestor), ele decide; sem autor, só o texto do aviso de
  // sacolas é tomado como da loja (cliente não escreve "Seu pedido foi separado em N sacolas").
  const avisoDaLoja = /Seu pedido foi separado em [0-9]+ sacolas/.test(xs[0].trecho);
  const comAutor = xs[0].autor === "loja" || xs[0].autor === "cliente";
  const daLoja = comAutor ? xs[0].autor === "loja" : avisoDaLoja;
  const assunto = daLoja ? null : assuntoDaMensagem(xs[0].trecho);
  return { ...xs[0], daLoja, avisoDaLoja: daLoja && avisoDaLoja, comAutor, aguardando: comAutor && !daLoja, naoLida: (xs[0].nao_lidas ?? 0) > 0,
    assunto, atencao: Boolean(assunto && ["restricao", "alteracao", "endereco", "falta"].includes(assunto.id)) };
}

/** Prévia minimizada na Boqueta: assunto e hora, NUNCA texto livre do chat do cliente.
 * O texto integral só permanece no contexto de atendimento da ficha do caixa.
 * A prévia não prova autoria, leitura, resposta nem que a mensagem atual pertence à revisão.
 */
export function conversaNaBancada(o, chave, { acoes = acoesDaTela() } = {}) {
  const x = previaDaConversa(o, chave, acoes);
  if (!x) return "";
  // 27/11 (autor): com o autor conhecido, a Boqueta só vê o que muda o trabalho dela — o aviso de sacolas já no chat, ou
  // cliente esperando com assunto que mexe na montagem. Conversa comum fica com o atendimento.
  if (x.comAutor && !x.avisoDaLoja && !(x.aguardando && x.atencao)) return "";
  const rotulo = x.daLoja ? "Aviso de sacolas no chat"
    : x.comAutor ? "Cliente aguardando no chat · " + x.assunto.rotulo + " · conferir no caixa antes de seguir"
    : x.atencao ? "Chat do iFood · Possível " + x.assunto.rotulo.toLowerCase() + " · conferir no caixa antes de seguir"
    : "Chat do iFood · mensagem a conferir no caixa";
  return '<p class="bancada-conversa"' + (x.atencao ? ' data-atencao="true"' : "") + (x.daLoja ? ' data-da-loja="true"' : "") + ">" +
    esc(rotulo + (x.hora ? " · " + x.hora : "")) + "</p>";
}

/**
 * O visto na ficha: duas ações que não se confundem. Confirmar item na boqueta é da tela da Boqueta (não avisa o
 * iFood); declarar o pedido INTEIRO pronto ao iFood é este bloco. Cada leitura nova reconcilia o livro (confirma,
 * cancela ou invalida pela revisão) antes de desenhar.
 */
export function vistoDoPedido(o, chave, rota, { pedidoAtual, acoes = acoesDaTela() } = {}) {
  const p = pedidoAtual(o, chave);
  if (!p) return "";
  const livro = acoes?.livro ?? null;
  if (livro) observarLeitura(livro, o);
  const capacidade = acoes?.adaptador?.capacidade?.() ?? null;
  const a = avaliarPronto(o, chave, { pedidoAtual, capacidade });
  const entradas = livro ? [...livro.entradas.values()].filter(e => e.chave === chave && e.acao) : [];
  const atual = a.pode ? livro?.entradas.get(a.chave_idem) : entradas.at(-1);
  const sim = capacidade?.simulado ? '<p class="ficha-visto__simulacao">SIMULAÇÃO DE LABORATÓRIO · nada vai ao iFood</p>' : "";
  const boqueta = '<li class="ficha-visto__acao"><strong>Item chegou na boqueta</strong><span class="turno-nota">Confirma uma parte deste pedido na bancada. Não avisa o iFood.</span>' +
    '<a class="turno-link" href="' + esc(rotaItaim(rota, { tela: "boqueta" })) + '">Abrir a Boqueta</a></li>';
  let pronto;
  // R11.3 (27/11): volta o delta de 22/11 que a linha R11 tinha perdido — o canal da instalação (robô do Gestor, só na
  // Mooca) reserva o lugar do botão; no Cloudflare não há canal e nada muda.
  const canal = canalDaInstalacao();
  if (a.bloqueado && canal?.pronto) {
    // Canal da instalação: a ficha não diz "bloqueado" ao lado do botão do canal (as duas coisas não podem ser verdade).
    pronto = p.etapa === "em preparo" ? '<p class="ficha-visto__frase">' + esc("Marca o pedido INTEIRO pronto no iFood pelo " + canal.nome + ", com confirmação em dois toques.") +
      '</p><div class="ficha-visto__canal" data-canal-pronto data-codigo="' + esc(p.codigo) + '"></div>'
      : "<p>" + esc(p.etapa.startsWith("pronto") ? "Já está pronto no iFood." : "Etapa “" + p.etapa + "”: pronto não se aplica.") + "</p>";
  } else if (a.bloqueado) {
    pronto = '<p><strong>Bloqueado nesta loja.</strong> ' + esc(a.motivo) + '</p><p class="ficha-visto__assistido">Faça à mão: ' + esc(a.assistido) + "</p>";
  } else if (atual && atual.estado !== "nao_aplicado") {
    const quando = atual.desde ? " · " + horaLocal(atual.desde) : "";
    const consultar = atual.estado === "incerto" || atual.estado === "aceito" ? '<button type="button" class="ficha-visto__botao" data-consultar-pronto data-chave-idem="' +
      esc(atual.chave_idem) + '" data-manter="consultar-' + esc(chave) + '">Consultar o estado no iFood</button>' : "";
    pronto = '<p class="ficha-visto__estado" data-estado-pronto="' + esc(atual.estado) + '"><strong>' + esc(rotuloDoPronto(atual)) + "</strong>" + esc(quando) + "</p>" +
      (atual.detalhe ? '<p class="turno-nota">' + esc(atual.detalhe) + "</p>" : "") + consultar +
      (atual.operadores?.length > 1 ? '<p class="turno-nota">Visto dado em ' + esc(atual.operadores.length) + " telas: um envio só.</p>" : "");
  } else if (a.pode) {
    pronto = '<p class="ficha-visto__frase">' + esc(a.frase) + "</p>" +
      '<button type="button" class="ficha-visto__botao ficha-visto__botao--principal" data-visto-pronto data-chave="' + esc(chave) + '" data-manter="visto-' + esc(chave) + '">' +
      (atual?.estado === "nao_aplicado" ? "Dar o visto de novo (não duplica)" : "Dar o visto: pronto no iFood") + "</button>";
  } else {
    pronto = "<p>" + esc(a.motivo) + "</p>";
  }
  return '<section class="ficha-visto" data-ficha-visto aria-label="Visto do pedido"><h4>Visto · Teknisa ' + esc(sequenciaTeknisa(p) ?? "a conferir") + " · iFood #" + esc(p.codigo) + "</h4>" + sim +
    '<ul class="ficha-visto__acoes">' + boqueta + '<li class="ficha-visto__acao"><strong>Pedido inteiro pronto no iFood</strong>' + pronto + "</li></ul></section>";
}

/* ------------------------------------------------------------------ *
 * Duas sacolas
 * ------------------------------------------------------------------ */

const QUENTE_COZINHA = "cozinha_quentes", QUENTE_SUSHI = "enrolados_quentes";
const FRIOS = new Set(["enrolados", "duplas", "combinados"]);
/** As combinações que o César pediu para consultar, pelas praças de produção do pedido. */
export const COMBINACOES = [
  ["todas", "Todas", () => true],
  ["so-quentes", "Só quentes", ps => ps.size > 0 && [...ps].every(p => p === QUENTE_COZINHA || p === QUENTE_SUSHI)],
  ["enrolados-e-quentes", "Enrolados + quentes", ps => ps.has("enrolados") && (ps.has(QUENTE_COZINHA) || ps.has(QUENTE_SUSHI))],
  ["cozinha-e-enrolado-frio", "Quente da cozinha + enrolado frio", ps => ps.has(QUENTE_COZINHA) && ps.has("enrolados")],
  ["enrolado-quente-e-cozinha", "Enrolado quente + quente da cozinha", ps => ps.has(QUENTE_SUSHI) && ps.has(QUENTE_COZINHA)],
  ["combinado-e-quente", "Combinado + quente", ps => ps.has("combinados") && (ps.has(QUENTE_COZINHA) || ps.has(QUENTE_SUSHI))],
  ["mistura-dos-tres", "Frio + enrolado quente + cozinha", ps => [...ps].some(p => FRIOS.has(p)) && ps.has(QUENTE_SUSHI) && ps.has(QUENTE_COZINHA)],
];

/** Pedidos em produção com as praças e as quantidades de itens (contadas à parte do número de pedidos). */
function composicoes(o, pedidoAtual) {
  const porPedido = new Map();
  // Só praças de produção (Sushi e Cozinha), como a medição do servidor: bebida e apoio não mudam a combinação.
  for (const g of (o.previa_por_praca?.grupos ?? []).filter(x => x.ambiente === "sushi" || x.ambiente === "cozinha")) for (const i of g.itens) {
    const p = pedidoAtual(o, i.chave_gestor);
    if (!p || !(p.etapa === "em preparo" || p.etapa.startsWith("pronto"))) continue;
    const x = porPedido.get(i.chave_gestor) ?? { p, pracas: new Set(), linhas: [], pendente: false };
    x.pracas.add(g.praca);
    x.linhas.push({ praca: g.rotulo, produto: i.produto, quantidade: i.quantidade });
    porPedido.set(i.chave_gestor, x);
  }
  for (const i of o.previa_por_praca?.pendentes ?? []) { const x = porPedido.get(i.chave_gestor); if (x) x.pendente = true; }
  return porPedido;
}

/** Como a tela fala do aviso de sacolas, sem código interno: o que aconteceu e o que a pessoa faz agora. */
function estadoDoAviso(e) {
  if (!e) return "";
  const canal = canalDaInstalacao();
  // A correção não tem texto aprovado pelo César: o canal nunca a envia, e a tela não diz que está pronta para enviar.
  const correcao = Boolean(e.avisos?.at(-1)?.correcao);
  return {
    previstas: "", conferidas: "Sem aviso: 1 sacola.", aviso_pendente: "Aviso pendente.", correcao_pendente: "Correção pendente.",
    previa: correcao ? "Correção sem texto aprovado: confira o chat do pedido no Gestor e corrija à mão, se precisar."
      : canal?.aviso ? "Aviso pronto: envie pelo " + canal.nome + "." : "Envio pelo sistema ainda não liberado: copie o texto e mande pelo chat do pedido no Gestor.",
    enviado: "Aviso enviado.", correcao_enviada: "Correção enviada.", falhou: "Aviso falhou: o canal recusou.", incerto: "Aviso incerto: consultar antes de reenviar.",
    revisao_mudou: "O pedido mudou: conte de novo.", cancelado: "Pedido cancelado: o aviso não sai.",
  }[e.estado] ?? "";
}

/**
 * O aviso ao cliente, uma vez só (22/11: antes eram duas "prévias" e o código da pergunta na tela). "Copiar texto" vale
 * em qualquer instalação; o lugar do canal ([data-canal-aviso]) só existe quando a instalação declara um, e nunca para a
 * correção, cujo texto o César ainda não aprovou.
 */
function blocoDoAviso(ultimo, p) {
  if (!ultimo?.texto || !["previa", "pendente"].includes(ultimo.estado)) return "";
  const canal = canalDaInstalacao();
  const destino = ultimo.destinatario && !/^destinatário a definir/.test(ultimo.destinatario) ? " · para " + ultimo.destinatario : "";
  return '<div class="volumes__previa" data-aviso-cliente><span>' + esc((ultimo.correcao ? "Correção ao cliente" : "Aviso ao cliente") + destino) + "</span><q>" + esc(ultimo.texto) + "</q>" +
    '<div class="volumes__previa-acoes"><button type="button" class="ficha-obs__botao" data-copiar-aviso>Copiar texto</button>' +
    (canal?.aviso && !ultimo.correcao && p?.codigo ? '<span class="volumes__canal" data-canal-aviso data-codigo="' + esc(p.codigo) + '" data-chave="' + esc(p.chave_gestor) + '" data-n="' + esc(String(ultimo.n)) + '"></span>' : "") +
    "</div></div>";
}

function linhaDoVolume(e, prev, p, chave, rota, quenteEFrio = null) {
  const ident = "Teknisa " + (sequenciaTeknisa(p) ?? "a conferir") + " · iFood #" + p.codigo;
  const previstas = prev ? (prev.exatas ? prev.previstas + " previstas" : "no mínimo " + prev.minimo + " previstas") + " pelo motor"
    : "1 sacola pelo motor" + (quenteEFrio ? ", quente e frio separados por dentro" + (quenteEFrio.medir_no_balcao ? " · medir no balcão" : "") : "");
  const conferidas = e?.conferidas != null ? e.conferidas + " conferida" + (e.conferidas === 1 ? "" : "s") + " às " + horaLocal(e.conferido_em) : "ainda não conferidas no balcão";
  const ultimo = e?.avisos?.at(-1);
  const estadoAviso = estadoDoAviso(e);
  const previa = blocoDoAviso(ultimo, p);
  const sacolas = prev?.grupos?.length ? '<ul class="busca__itens">' + prev.grupos.map((g, n) => "<li>Sacola " + (n + 1) + " · " + esc(g.rotulo) + " · " +
    esc(g.itens.map(i => i.quantidade + " × " + i.produto).join(" · ")) + "</li>").join("") + "</ul>" : "";
  const botao = (n, rotulo) => '<button type="button" class="ficha-obs__botao" data-conferir-volumes data-chave="' + esc(chave) + '" data-n="' + n + '" data-manter="volumes-' + esc(chave) + "-" + n +
    '"' + (e?.conferidas === n && e.estado !== "revisao_mudou" ? ' aria-pressed="true"' : "") + ">" + rotulo + "</button>";
  return '<li class="busca__resultado volumes__pedido" data-estado-volumes="' + esc(e?.estado ?? "previstas") + '"><a class="turno-pedido" href="' + esc(rotaItaim(rota, { menu: "sacolas", ficha: chave })) + '"><b>' +
    esc(ident) + "</b><span>" + esc(p.etapa === "em preparo" ? prazoDoPedido(p) : p.etapa) + "</span><small>" + esc(previstas + " · " + conferidas) + "</small></a>" + sacolas +
    '<div class="volumes__botoes">' + botao(2, "Conferi 2 sacolas") + botao(1, "É 1 sacola") + botao(3, "São 3") + "</div>" +
    (estadoAviso ? '<p class="turno-nota volumes__estado">' + esc(estadoAviso) + "</p>" : "") + previa + "</li>";
}

/**
 * "Duas sacolas": a lista do motor com a composição de cada pedido e a conferência física do caixa; as combinações de
 * praças pedidas, cada uma abrindo as suas comandas. Pedidos contados uma vez; itens contados à parte.
 */
export function telaVolumes(o, parametros, rota, { pedidoAtual, acoes = acoesDaTela() } = {}) {
  if (!o?.disponivel || o.leitura_velha) return '<p role="status">Sem leitura atual.</p>';
  const m = o.medicao_itaim;
  if (!m || m.motor_de_sacolas === "indisponivel") return '<p role="status">Confira as sacolas na montagem.</p>';
  const livro = acoes?.livro ?? null;
  if (livro) observarVolumes(livro, o, { pedidoAtual });
  const filtro = COMBINACOES.find(([k]) => k === parametros.get("combinacao")) ?? COMBINACOES[0];
  const comp = composicoes(o, pedidoAtual);
  const aplica = (k, f, x) => k === "todas" || (!x.pendente && f(x.pracas));
  // A sacola não depende da praça: pedido com itens sem praça confirmada continua na lista do motor ("Todas").
  const duas = (m.duas_sacolas ?? []).filter(s => pedidoAtual(o, s.chave_gestor) &&
    (filtro[0] === "todas" || (comp.has(s.chave_gestor) && aplica(filtro[0], filtro[2], comp.get(s.chave_gestor)))));
  // Combinação sem pedido agora não vira aba (22/11): seis filtros com "· 0" eram ruído. A escolhida fica, mesmo vazia.
  const abas = '<nav class="turno-abas turno-filtros" aria-label="Combinações de praças">' + COMBINACOES.map(([k, nome, f]) => {
    const n = [...comp.values()].filter(x => aplica(k, f, x)).length;
    if (!n && k !== "todas" && k !== filtro[0]) return "";
    return '<a href="' + esc(rotaItaim(rota, { menu: "sacolas", combinacao: k === "todas" ? null : k })) + '"' + (k === filtro[0] ? ' aria-current="page"' : "") + ">" + esc(nome + " · " + n) + "</a>";
  }).join("") + "</nav>";
  const naCombinacao = [...comp.entries()].filter(([, x]) => aplica(filtro[0], filtro[2], x));
  const itens = naCombinacao.reduce((s, [, x]) => s + x.linhas.reduce((t, l) => t + (Number.isSafeInteger(l.quantidade) ? l.quantidade : 0), 0), 0);
  // Pedidos e itens contados à parte, sem a explicação entre parênteses na tela.
  const resumo = '<p class="turno-legenda">' + esc((filtro[0] === "todas" ? "Em preparo ou prontos" : filtro[1]) + ": " + plural(naCombinacao.length, "pedido", "pedidos") + " · " + plural(itens, "item", "itens")) + "</p>";
  const lista = filtro[0] === "todas" ? "" : naCombinacao.length ? '<ol class="busca__resultados">' + naCombinacao.map(([chave, x]) => '<li class="busca__resultado"><a class="turno-pedido" href="' +
    esc(rotaItaim(rota, { menu: "sacolas", combinacao: filtro[0], ficha: chave })) + '"><b>Teknisa ' + esc(sequenciaTeknisa(x.p) ?? "a conferir") + "</b><span>iFood #" + esc(x.p.codigo) +
    "</span><small>" + esc(x.p.etapa === "em preparo" ? prazoDoPedido(x.p) : x.p.etapa) + '</small></a><ul class="busca__itens">' +
    x.linhas.map(l => "<li>" + esc(l.quantidade + " × " + l.produto + " · " + l.praca) + "</li>").join("") + (x.pendente ? '<li class="turno-nota">e itens com praça a conferir</li>' : "") +
    "</ul></li>").join("") + "</ol>" : "<p>Nenhum pedido com esta combinação confirmada nesta leitura.</p>";
  const cabeca = "<h3>Conferência de volumes · " + esc(plural(duas.length, "pedido", "pedidos")) + "</h3>" +
    '<p class="turno-legenda">O motor da Academia prevê; o balcão confere. O aviso ao cliente nasce só da conferência.</p>';
  const listaDuas = duas.length ? '<ol class="busca__resultados">' + duas.map(s => linhaDoVolume(livro?.entradas.get(chaveDeIdempotencia("volumes", s.chave_gestor)), previsaoDeVolumes(o, s.chave_gestor),
    pedidoAtual(o, s.chave_gestor), s.chave_gestor, rota)).join("") + "</ol>" : "<p>Nenhum pedido com duas sacolas previstas" + (filtro[0] === "todas" ? "" : " nesta combinação") + " agora.</p>";
  // Quente e frio (21/11, leitura real: motor com 0 pedidos de 2 sacolas e 13 de quente e frio): o motor prevê 1 sacola
  // com separação interna. São candidatos a MEDIR no balcão, com a mesma conferência física — nunca "2 sacolas" sozinhos.
  const naLeitura = xs => (xs ?? []).filter(s => pedidoAtual(o, s.chave_gestor));
  const naAba = s => filtro[0] === "todas" || (comp.has(s.chave_gestor) && aplica(filtro[0], filtro[2], comp.get(s.chave_gestor)));
  const previstasDuas = naLeitura(m.duas_sacolas), todasQf = naLeitura(m.quente_e_frio).filter(s => !previstasDuas.some(d => d.chave_gestor === s.chave_gestor));
  const qf = todasQf.filter(naAba);
  const listaQf = '<h3>Quente e frio · conferir no balcão · ' + esc(plural(qf.length, "pedido", "pedidos")) + "</h3>" +
    '<p class="turno-legenda">O motor prevê 1 sacola, com quente e frio separados por dentro. Não quer dizer duas sacolas: confira no balcão e marque o que saiu.</p>' +
    (qf.length ? '<ol class="busca__resultados">' + qf.map(s => linhaDoVolume(livro?.entradas.get(chaveDeIdempotencia("volumes", s.chave_gestor)), null,
      pedidoAtual(o, s.chave_gestor), s.chave_gestor, rota, s)).join("") + "</ol>" : "<p>Nenhum pedido de quente e frio" + (filtro[0] === "todas" ? "" : " nesta combinação") + " agora.</p>");
  // As quatro camadas, contadas à parte e nunca somadas: previsão ≠ candidato ≠ conferido ≠ enviado.
  const entradas = livro ? [...livro.entradas.values()].filter(e => String(e.chave_idem ?? "").startsWith("volumes:") && pedidoAtual(o, e.chave)) : [];
  const conferidas = entradas.filter(e => e.conferidas != null && e.estado !== "revisao_mudou");
  const enviados = entradas.filter(e => e.avisos.some(a => a.estado === "enviado")).length;
  // O canal só existe quando a instalação o declara — e a instalação (robo-pronto-tela.js, só na Mooca) só o declara depois
  // da liberação verificada no servidor (/nucleo/estado → vínculo). No Cloudflare não há declaração: segue desativado.
  const canal = canalDaInstalacao();
  const celula = (rotulo, valor, extra, atributo = "") => "<div" + atributo + "><dt>" + esc(rotulo) + "</dt><dd>" + esc(String(valor)) + (extra ? " <small>" + esc(extra) + "</small>" : "") + "</dd></div>";
  const contador = '<dl class="volumes__contador" data-contador-volumes>' + celula("Previstos pelo motor", previstasDuas.length, "2 ou mais sacolas") +
    celula("Quente e frio a medir", todasQf.length) + celula("Conferidos no balcão", conferidas.length, "2 ou mais: " + conferidas.filter(e => e.conferidas >= 2).length) +
    celula("Avisos enviados", enviados, acoes?.simulado ? "SIMULAÇÃO" : canal?.aviso ? "pelo " + canal.nome : "envio não liberado", " data-contador-avisos") + "</dl>";
  const verificar = new Map();
  for (const x of m.sacolas_a_conferir ?? []) {
    if (pedidoAtual(o, x.chave_gestor)) verificar.set(x.chave_gestor, x.motivo || "Embalagem não determinada.");
  }
  for (const [chave, x] of comp) {
    if (x.pendente) verificar.set(chave, verificar.get(chave) || "Composição incompleta: conferir todos os itens.");
    if (x.pracas.has(QUENTE_SUSHI) && [...x.pracas].some(p => FRIOS.has(p)) && !todasQf.some(s => s.chave_gestor === chave))
      verificar.set(chave, verificar.get(chave) || "Sushi Quentes com itens frios: conferir separação interna no balcão; o motor não demonstrou essa separação nesta leitura.");
  }
  const revisar = [...verificar].map(([chave,motivo]) => {
    const p = pedidoAtual(o,chave);
    return '<li><a class="turno-link" href="'+esc(rotaItaim(rota,{menu:"busca",ficha:chave}))+'">'+esc("Teknisa "+(sequenciaTeknisa(p)??"a conferir")+" · iFood #"+p.codigo)+'</a><span class="turno-nota">'+esc(motivo)+'</span></li>';
  });
  const conferencias = revisar.length ? '<section data-volumes-a-conferir><h3>Embalagem a conferir · '+esc(revisar.length)+'</h3><p class="turno-legenda">Confira as sacolas antes de avisar.</p><ul class="turno-lista">'+revisar.join("")+'</ul></section>' : "";
  return abas + resumo + lista + cabeca + contador + listaDuas + listaQf + conferencias;
}

/**
 * Mensagens do cliente na ficha. A fonte vem do navegador (`__copilotoAcoes.mensagens`); sem integração autorizada
 * que LEIA o chat, a ficha diz isso — nunca "nenhuma mensagem". Com leitura, o caixa vê assunto, há quanto tempo e um
 * trecho; a produção só recebe a instrução operacional (sem o texto do cliente). A resposta continua com a equipe.
 */
export function mensagensDoPedido(o, chave, { pedidoAtual, acoes = acoesDaTela(), agora = Date.now() } = {}) {
  if (!pedidoAtual(o, chave)) return "";
  const r = pendenciasDeMensagens(acoes?.mensagens ?? { cobertura: "sem_integracao" }, o, { agora });
  // Prévia do chat (canal da instalação, 22/11): a última linha da conversa deste pedido, sem dizer se foi respondida.
  if (r.cobertura === "previa") {
    const x = previaDaConversa(o, chave, acoes);
    return '<section class="ficha-obs" data-ficha-mensagens aria-label="Mensagens do cliente"><h4>Mensagens do cliente</h4>' +
      (x ? '<p class="ficha-obs__item"' + (x.atencao ? ' data-obs-estado="mudou"' : "") + "><strong>" + esc(x.daLoja ? "Aviso de sacolas na conversa" : "Possível " + x.assunto.rotulo.toLowerCase()) + "</strong>" +
        '<span class="turno-nota">Confirme autoria e conteúdo diretamente no Gestor.</span></p>'
        : "<p>" + esc("Prévia não disponível ou vínculo da conversa não comprovado; confira diretamente no Gestor.") + "</p>") +
      '<p class="turno-legenda">' + esc(r.texto) + "</p></section>";
  }
  if (r.pendencias === null) return '<section class="ficha-obs" data-ficha-mensagens aria-label="Mensagens do cliente"><h4>Mensagens do cliente</h4><p>' + esc(r.texto) +
    (r.cobertura === "sem_integracao" ? " Confira o chat no Gestor de Pedidos do iFood." : "") + "</p></section>";
  const minhas = r.pendencias.filter(x => x.chave === chave);
  return '<section class="ficha-obs" data-ficha-mensagens aria-label="Mensagens do cliente"><h4>Mensagens do cliente</h4>' + (minhas.length ? '<ul class="ficha-obs__lista">' +
    minhas.map(x => '<li class="ficha-obs__item" data-obs-estado="' + (x.urgente ? "mudou" : "nova") + '"><strong>' + esc(x.assunto.rotulo + (x.urgente ? " · URGENTE" : "")) + "</strong>" +
      '<span class="turno-nota">' + esc("sem resposta há " + x.desde_min + " min" + (x.reaberta ? " · nova mensagem depois da resposta da loja" : "")) + "</span>" +
      '<span class="turno-nota">Confira o conteúdo no Gestor.</span></li>').join("") + "</ul>" : "<p>Nenhuma mensagem sem resposta neste pedido na última leitura do chat.</p>") +
    '<p class="turno-legenda">Abrir ou ler a conversa não conta como resposta. Quem responde é a equipe.</p></section>';
}

/**
 * Duas sacolas dentro do cartão da Boqueta (integração 21/11): o motor prevê, a conferência é ali, no balcão, com os
 * mesmos botões e o mesmo livro da página Duas sacolas. Sem previsão de 2, nada.
 */
export function volumesNaBoqueta(o, chave, { acoes = acoesDaTela() } = {}) {
  const prev = previsaoDeVolumes(o, chave);
  if (!prev) return "";
  const e = acoes?.livro?.entradas.get(chaveDeIdempotencia("volumes", chave));
  const previstas = prev.exatas ? prev.previstas + " sacolas previstas" : "no mínimo " + prev.minimo + " sacolas previstas";
  const conferidas = e?.conferidas != null ? " · " + e.conferidas + " conferida" + (e.conferidas === 1 ? "" : "s") + " às " + horaLocal(e.conferido_em) : "";
  const botao = (n, rotulo) => '<button type="button" data-conferir-volumes data-chave="' + esc(chave) + '" data-n="' + n + '" data-manter="volumes-boqueta-' + esc(chave) + "-" + n + '"' +
    (e?.conferidas === n && e.estado !== "revisao_mudou" ? ' aria-pressed="true"' : ' aria-pressed="false"') + ">" + rotulo + "</button>";
  // Conferido aqui, o aviso aparece aqui (22/11): copiar ou enviar pelo canal sem trocar de tela.
  const p = (o?.pedidos ?? []).find(x => x.chave_gestor === chave);
  const estado = e && ["previa", "enviado", "falhou", "incerto", "revisao_mudou"].includes(e.estado) ? '<p class="bancada-nota">' + esc(estadoDoAviso(e)) + "</p>" : "";
  return '<section class="bancada-parte volumes-boqueta" data-volumes-boqueta><h4>Sacolas</h4><p>' + esc(previstas + " pelo motor (" + prev.motivos.join(", ") + ")" + conferidas) +
    "</p>" + botao(2, "Conferi 2 sacolas") + botao(1, "É 1 sacola") + estado + blocoDoAviso(e?.avisos?.at(-1), p) + "</section>";
}

/**
 * O que a produção vê de uma mensagem do cliente: só a instrução operacional (assunto + pedido), nunca o texto, e só
 * quando há leitura de mensagens e a pendência é urgente com o pedido em preparo. Sem leitura, nada — a ficha diz isso.
 */
export function avisoDoClienteNaProducao(o, chave, { acoes = acoesDaTela(), agora = Date.now() } = {}) {
  const r = pendenciasDeMensagens(acoes?.mensagens ?? { cobertura: "sem_integracao" }, o, { agora });
  const x = r.pendencias?.find(y => y.chave === chave && y.instrucao_producao);
  return x ? '<p class="bancada-alerta-cliente" role="status">' + esc(x.instrucao_producao) + "</p>" : "";
}

export { textoDoAviso };

export function centralDeMensagens(o, rota, {acoes=acoesDaTela(),agora=Date.now()}={}) {
 const r=pendenciasDeMensagens(acoes?.mensagens,o,{agora});
 const links=(r.pendencias??[]).map(x=>'<li><a class="turno-link" href="'+esc(rotaItaim(rota,{menu:"busca",ficha:x.chave}))+'">'+esc("Teknisa "+(x.sequencia??"a conferir")+" · iFood #"+x.codigo)+'</a><span class="turno-nota">'+esc((x.urgente?"URGENTE · ":"")+x.assunto.rotulo+" · "+x.desde_min+" min")+'</span></li>').join("");
 return '<section class="turno-pergunta" data-central-mensagens><h3>Mensagens do cliente</h3><p>'+esc(r.texto)+'</p>'+(links?'<ul class="turno-lista">'+links+'</ul>':"")+'<p class="turno-legenda">Responda pelo Gestor.</p></section>';
}
