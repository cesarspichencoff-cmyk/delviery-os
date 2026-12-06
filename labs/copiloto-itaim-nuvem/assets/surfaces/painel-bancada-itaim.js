import { esc } from "../components/ui.js";
import { ordemDePreparo, prazoDoPedido } from "./fila-producao-itaim.js";
import { identidadeEmDestaque, rotaItaim, sequenciaTeknisa } from "./turno-itaim.js";
// Integração (21/11): decisão por praça, busca da bancada, sacolas e aviso do cliente — módulos próprios, chamadas aditivas.
import { instrucaoDaPraca, proximaAcaoDaPraca, RESTRICAO } from "./decisoes-itaim.js";
import { leituraComBancada } from "./parte-que-falta-itaim.js";
import { buscarPedidos } from "./busca-itaim.js";
import { avisoDoClienteNaProducao, canalDaInstalacao, conversaNaBancada, volumesNaBoqueta } from "./acoes-tela-itaim.js";

// Os vistos físicos pertencem a esta aba. Uma nova leitura só conserva partes com o mesmo conteúdo.
let proximaVersao = 0;
let partesAtuais = new Map();
let leituraAtual = null;

const numero = (n, singular, plural) => n + " " + (n === 1 ? singular : plural);
const quantidadeValida = item => Number.isSafeInteger(item.quantidade) && item.quantidade > 0;
const rotuloPedido = (p, teknisa) => "Teknisa " + (teknisa ? sequenciaTeknisa(p) ?? "a conferir" : "a conferir") + " · iFood #" + p.codigo;
const texto = s => '<span class="bancada-nota">' + esc(s) + '</span>';
// Polimento (22/11): restrição alimentar com o mesmo peso em todo lugar ("Fazer agora", cartões e itens), nunca em cinza.
const restricao = s => '<span class="bancada-nota bancada-restricao">' + esc("! " + s) + "</span>";
const nota = s => RESTRICAO.test(s) ? restricao(s) : texto(s);
/**
 * Cor de risco na borda do cartão (cânone: âmbar = tensão, tracejado = incompleto, verde = pronto para agir):
 * entregador esperando, atraso, composição a conferir ou tudo recebido. O desenho, não um número solto.
 */
const riscoDoPedido = (p, { cobertura = true } = {}) => !cobertura ? "conferir" : p.entregador?.situacao === "na loja" ? "entregador" :
  p.preparo?.passou_min != null ? "atrasado" : "no-prazo";
const urgencia = p => '<span class="bancada-prazo">' + esc(prazoDoPedido(p)) + "</span>" + (p.entregador?.situacao === "na loja"
  ? '<span class="bancada-entregador">' + esc(p.entregador.ha_min == null ? "entregador na loja" : "entregador na loja há " + p.entregador.ha_min + " min") + "</span>" : "");

function notasDoPedido(p, previa, pedidos) {
  const lidas = p.leitor?.pedido?.retido === false ? p.leitor.pedido.observacoes_do_pedido ?? [] : [];
  const sinal = previa?.notas_gerais?.some(n => n.chave_gestor ? n.chave_gestor === p.chave_gestor :
    n.codigo === p.codigo && n.hora === p.hora && pedidos.filter(x => x.codigo === p.codigo && x.hora === p.hora).length === 1);
  return { textos: lidas, consultar: Boolean(sinal && !lidas.length) };
}

function prepararLeitura(o, pedidoAtual) {
  const tecnisaAtiva = o.conferencia_ativa !== false;
  const previa = tecnisaAtiva ? o.previa_por_praca : null;
  const porChave = new Map(), retiradas = [], paraConferir = new Set(), referencias = new Map();
  const ativos = o.pedidos.filter(p => p.ativo && (p.etapa === "em preparo" || p.etapa.startsWith("pronto")));
  for (const p of ativos) {
    const ref = rotuloPedido(p,tecnisaAtiva);
    referencias.set(ref, (referencias.get(ref) ?? 0) + 1);
  }
  for (const p of ativos) {
    if (!pedidoAtual(o, p.chave_gestor)) { paraConferir.add(p.codigo || "sem código"); continue; }
    if (referencias.get(rotuloPedido(p,tecnisaAtiva)) > 1) { paraConferir.add(p.codigo); continue; }
    if (p.etapa.startsWith("pronto")) {
      if (p.entregador?.situacao === "na loja") retiradas.push(p);
      continue;
    }
    porChave.set(p.chave_gestor, { p, partes: new Map(), pendentes: [], notas: notasDoPedido(p, previa, o.pedidos) });
  }
  const pracas = new Map(), novasPartes = new Map();
  for (const grupo of previa?.grupos ?? []) {
    const filas = [];
    for (const item of grupo.itens) {
      const comanda = porChave.get(item.chave_gestor);
      if (!comanda || item.etapa !== "em preparo") continue;
      let parte = comanda.partes.get(grupo.praca);
      if (!parte) {
        parte = { grupo, itens: [], comanda, id: comanda.p.chave_gestor + "/" + grupo.praca };
        comanda.partes.set(grupo.praca, parte);
        filas.push(parte);
      }
      parte.itens.push(item);
    }
    if (filas.length) pracas.set(grupo.praca, { grupo, filas: filas.sort((a,b) => ordemDePreparo(a.comanda.p,b.comanda.p)) });
  }
  for (const item of previa?.pendentes ?? []) {
    const comanda = porChave.get(item.chave_gestor);
    if (comanda) comanda.pendentes.push(item);
    else if (!item.chave_gestor) paraConferir.add(item.codigo || "sem código");
  }
  for (const comanda of porChave.values()) {
    const { p, partes, notas, pendentes } = comanda;
    const linhas = [...partes.values()].flatMap(parte => parte.itens);
    const conteudo = itens => itens.map(i => i.descricao ?? "").sort();
    const completas = Array.isArray(p.itens) && p.itens.length > 0 && !pendentes.length &&
      JSON.stringify(conteudo(p.itens)) === JSON.stringify(conteudo(linhas));
    comanda.cobertura = Boolean(previa && completas && linhas.every(i => i.produto && quantidadeValida(i)));
    for (const parte of partes.values()) {
      const assinatura = JSON.stringify([sequenciaTeknisa(p), p.codigo, p.teknisa?.classe, notas,
        p.leitor?.revisao ?? null, p.revisao_gestor ?? null, parte.itens.map(i => [i.codigo_produto, i.produto,
          i.quantidade, i.opcoes, i.observacoes, i.conferir_observacao])]);
      const anterior = partesAtuais.get(parte.id);
      const registro = anterior?.assinatura === assinatura ? anterior : { assinatura, versao: ++proximaVersao, recebida: false };
      parte.podeConferir = Boolean(sequenciaTeknisa(p) && !notas.consultar && parte.itens.every(i => i.produto && quantidadeValida(i) && !i.conferir_observacao));
      if (!parte.podeConferir) registro.recebida = false;
      // Q-036 (21/11): com o registro de vistos ligado (vistos-navegador.js), o visto vem do log — desta aba ou do
      // laboratório —, não da memória do módulo. A parte só conta recebida se ainda puder ser conferida.
      const vistos = globalThis.__copilotoVistos;
      registro.quantidade = parte.itens.reduce((n, i) => n + (quantidadeValida(i) ? i.quantidade : 0), 0) || null;
      if (vistos) {
        registro.visto = vistos.situacao(parte.id, assinatura);
        registro.recebida = parte.podeConferir && registro.visto.recebida;
      }
      parte.registro = registro;
      novasPartes.set(parte.id, registro);
    }
  }
  partesAtuais = novasPartes;
  retiradas.sort((a,b) => (b.entregador.ha_min ?? -1) - (a.entregador.ha_min ?? -1) || a.codigo.localeCompare(b.codigo));
  return { tecnisaAtiva, previa, pracas, retiradas, paraConferir, comandas: [...porChave.values()].sort((a,b) => ordemDePreparo(a.p,b.p)) };
}

function linhaDoItem(i) {
  const label = (quantidadeValida(i) ? i.quantidade + " × " : "Qtd. a conferir · ") + (i.produto || i.descricao || "Item a conferir");
  return '<li><strong>' + esc(label) + '</strong>' + (i.opcoes ?? []).map(nota).join("") +
    (i.observacoes ?? []).map(n => nota(n.fonte + " · " + n.texto)).join("") +
    (i.conferir_observacao ? restricao("OBSERVAÇÃO SEM TEXTO NESTA LEITURA · produção pendente de esclarecimento") : "") + '</li>';
}
function notasGerais(c) {
  return c.notas.textos.map(n => RESTRICAO.test(n) ? restricao("Pedido inteiro: " + n) : texto("Pedido · " + n)).join("") +
    (c.notas.consultar ? restricao("PEDIDO INTEIRO · observação sem texto nesta leitura. Não liberar até esclarecer") : "");
}
function botaoDaParte(parte) {
  if (!parte.podeConferir) return texto("Conferir no caixa antes do visto");
  const r = parte.registro;
  return '<button type="button" data-receber-parte="' + esc(parte.id) + '" data-versao="' + r.versao +
    '" aria-pressed="' + r.recebida + '">' + (r.recebida ? "Recebida · desfazer" : "Recebi esta parte") + '</button>' + avisoDoVisto(r.visto);
}
// Q-036: o que o log diz desta parte quando não é um visto simples. Nenhum lado é escolhido em silêncio.
function avisoDoVisto(v) {
  if (!v) return "";
  if (v.estado === "conflito") return texto("Dois aparelhos discordaram desta parte · confira e dê o visto de novo");
  if (v.estado === "mudou_depois_do_visto") return texto("A parte mudou depois do visto · confira de novo");
  if (v.recusa) return texto("Visto não registrado (" + v.recusa + ") · dê de novo");
  if (v.pendente) return texto("Visto deste aparelho aguardando o log");
  return "";
}
function parteNaBoqueta(parte) {
  return '<section class="bancada-parte" data-recebida="' + parte.registro.recebida + '"><h4>' + esc(parte.grupo.rotulo) +
    '</h4><ul>' + parte.itens.map(linhaDoItem).join("") + '</ul>' + botaoDaParte(parte) + '</section>';
}
function cartaoDeConferencia(c, tecnisaAtiva, { extra = "", conversa = "" } = {}) {
  const partes = [...c.partes.values()];
  const recebidas = partes.filter(p => p.registro.recebida).flatMap(p => p.itens).reduce((n,i) => n + i.quantidade, 0);
  const total = partes.flatMap(p => p.itens).reduce((n,i) => n + (quantidadeValida(i) ? i.quantidade : 0), 0);
  // Partes restantes pelo nome (22/11): "Falta Cozinha" lê-se mais rápido que contar visto por visto.
  const faltam = partes.filter(p => !p.registro.recebida);
  const completo = c.cobertura && partes.length > 0 && !faltam.length;
  const situacao = completo ? "Tudo recebido · montar e marcar pronto · " : (faltam.length === 1 ? "Falta " : "Faltam ") + faltam.map(p => p.grupo.rotulo).join(", ") + " · ";
  const contagem = c.cobertura ? situacao + recebidas + " de " + numero(total, "unidade conferida", "unidades conferidas") :
    "Composição parcial · conferir no caixa";
  const pendentes = c.pendentes.length ? '<section class="bancada-parte"><h4>Praça a conferir</h4><ul>' +
    c.pendentes.map(linhaDoItem).join("") + '</ul></section>' : "";
  // Canal da instalação (ex.: robô do Gestor no caixa) para o pronto no iFood: o produto reserva o lugar; quem age é ele.
  const canal = canalDaInstalacao();
  const pronto = ""; // Ações externas bloqueadas na homologação.
  return '<article class="bancada-pedido" data-comanda="' + esc(c.p.codigo) + '" data-risco="' + riscoDoPedido(c.p, { cobertura: c.cobertura }) + '"' +
    (completo ? ' data-completo="true"' : "") + '><header><h3>' + identidadeEmDestaque(c.p, { teknisa: tecnisaAtiva }) + '</h3>' + urgencia(c.p) + '</header>' +
    notasGerais(c) + conversa + '<p class="bancada-total" aria-live="polite">' + esc(contagem) + '</p>' + partes.map(parteNaBoqueta).join("") + pendentes + extra + pronto + '</article>';
}
function boqueta(d) {
  const prontas = d.retiradas.map(p => '<li><strong>' + identidadeEmDestaque(p, { teknisa: d.tecnisaAtiva }) + '</strong> ' +
    esc(p.entregador.ha_min == null ? "Entregador na loja" : "Entregador na loja há " + p.entregador.ha_min + " min") + '</li>').join("");
  const comEspera = d.comandas.find(c => c.cobertura && c.p.entregador?.situacao === "na loja" && c.partes.size > 1 &&
    [...c.partes.values()].every(p => p.podeConferir) && [...c.partes.values()].filter(p => !p.registro.recebida).length === 1);
  let ultimaParte = "";
  if (comEspera) {
    const parte = [...comEspera.partes.values()].find(p => !p.registro.recebida);
    ultimaParte = '<aside class="bancada-retiradas" aria-label="Última parte com entregador esperando"><h2>Última parte a conferir</h2><p>' +
      identidadeEmDestaque(comEspera.p, { teknisa: d.tecnisaAtiva }) + esc(" · entregador na loja") + '</p><h3>' + esc(parte.grupo.rotulo) + '</h3><ul>' +
      parte.itens.map(linhaDoItem).join("") + '</ul>' + notasGerais(comEspera) + '</aside>';
  }
  return '<div class="bancada-colunas"><div><section class="bancada-retiradas" aria-label="Retiradas prontas"><h2>Prontos com entregador na loja</h2>' +
    (prontas ? '<ul>' + prontas + '</ul>' : '<p>Nenhuma retirada com chegada registrada nesta leitura.</p>') +
    '</section>' + ultimaParte + '</div><section><h2>Conferir na boqueta</h2><p class="bancada-ajuda">Dê o visto ao receber a parte inteira. ' +
    esc(globalThis.__copilotoVistos?.descricao ?? "Os vistos ficam apenas nesta aba até fechar ou recarregar.") + '</p>' +
    (d.comandas.map(c => cartaoDeConferencia(c, d.tecnisaAtiva, { extra: d.decisao ? volumesNaBoqueta(d.decisao.o, c.p.chave_gestor) : "",
      conversa: d.decisao ? conversaNaBancada(d.decisao.o, c.p.chave_gestor) : "" })).join("") ||
      '<p>' + (d.busca ? "Nenhum pedido em preparo bate com a busca nesta leitura." : "Nenhum pedido identificado em preparo nesta leitura.") + '</p>') + '</section></div>';
}
function preparo(d, rota, selecao) {
  // A contagem de pedidos de cada praça vai na aba (22/11): achar a praça com trabalho sem abrir uma por uma. O número
  // fica fora do nome acessível do link ("Cozinha" continua "Cozinha" para leitor de tela e teclado).
  const nav = (id, nome, n) => '<a href="' + esc(rotaItaim(rota,{tela:"preparo",praca:id})) + '"' +
    ((selecao || "") === id ? ' aria-current="page"' : "") + '>' + esc(nome) + (n ? '<span class="bancada-conta" aria-hidden="true">' + n + "</span>" : "") + '</a>';
  const setores = [...d.pracas.values()].sort((a,b) => ordemDePreparo(a.filas[0].comanda.p,b.filas[0].comanda.p) ||
    a.grupo.rotulo.localeCompare(b.grupo.rotulo,"pt-BR"));
  const opcoes = setores.map(({grupo,filas}) => nav(grupo.praca, grupo.rotulo, filas.length)).join("");
  const todos = new Set(setores.flatMap(s => s.filas.map(x => x.comanda.p.chave_gestor))).size;
  const blocos = setores.filter(s => !selecao || s.grupo.praca === selecao).map(s => blocoDaPraca(d, s)).join("");
  const parciais = d.comandas.filter(c => !c.cobertura);
  const semFila = !d.previa ? "Leitura das praças indisponível." : parciais.length ?
    "Sem itens com praça confirmada nesta seleção." : "Nenhum item em preparo nesta seleção.";
  return '<nav class="bancada-filtros" aria-label="Escolher praça">' + nav("","Todas as praças", todos) + opcoes + '</nav>' +
    (parciais.length ? '<p role="status" class="bancada-aviso">' + esc("Composição incompleta, conferir no caixa: " + parciais.map(c => "#" + c.p.codigo).join(", ")) + '</p>' : "") +
    (blocos ? '<div class="bancada-setores">' + blocos + '</div>' : '<p>' + esc(semFila) + '</p>');
}

/** Uma praça: o "Fazer agora" no topo e o resto em "Depois" (o mesmo desenho no Preparo e na tela da praça). */
function blocoDaPraca(d, { grupo, filas }) {
    const atrasados = filas.filter(p => p.comanda.p.preparo?.passou_min != null);
    const resumo = atrasados.length ? numero(atrasados.length,"pedido com prazo vencido","pedidos com prazo vencido") + " · maior atraso " +
      Math.max(...atrasados.map(p => p.comanda.p.preparo.passou_min)) + " min" : "Prazos do pedido";
    // Foco sem repetição (22/11): o pedido do "Fazer agora" — e o lote dele — não volta logo abaixo na fila. O foco
    // transforma a tela em vez de ocupar mais um lugar nela; o resto é "Depois".
    const acao = d.decisao && !d.busca ? proximaAcaoDaPraca(d.decisao.o, grupo.praca, d.decisao.pedidoAtual) : null;
    const emFoco = new Set(acao ? [acao.pedido?.chave_gestor, ...(acao.lote ?? []).map(x => x.p?.chave_gestor)].filter(Boolean) : []);
    const fila = filas.filter(parte => !emFoco.has(parte.comanda.p.chave_gestor));
    const cards = fila.map(parte => '<article class="bancada-pedido" data-risco="' + riscoDoPedido(parte.comanda.p) + '"><header><h3>' +
      identidadeEmDestaque(parte.comanda.p, { teknisa: d.tecnisaAtiva }) + '</h3>' + urgencia(parte.comanda.p) + '</header><ul>' + parte.itens.map(linhaDoItem).join("") +
      '</ul>' + notasGerais(parte.comanda) + (parte.registro.recebida ? texto(globalThis.__copilotoVistos?.modo === "laboratorio" ? "Parte recebida na boqueta (SIMULAÇÃO compartilhada)" : "Parte recebida na boqueta nesta aba") : "") +
      (d.decisao ? avisoDoClienteNaProducao(d.decisao.o, parte.comanda.p.chave_gestor) : "") + '</article>').join("");
    // A instrução da praça (decisoes-itaim.js) fica só sem busca: com busca, a tela mostra um pedido, não a fila.
    const agora = acao ? instrucaoDaPraca(d.decisao.o, grupo.praca, d.decisao.pedidoAtual) : "";
    const depois = agora && fila.length ? '<h3 class="bancada-depois">' + esc("Depois · " + numero(fila.length, "pedido", "pedidos")) + "</h3>" : "";
    return '<section class="bancada-praca"><h2>' + esc(grupo.rotulo) + '</h2><p class="bancada-resumo">' + esc(resumo) + '</p>' + agora + depois + cards + '</section>';
}

/**
 * As praças do Itaim, para escolher a praça de cada tela mesmo sem pedido (de manhã a leitura não traz praça vazia).
 * Espelho de PRACAS em src/product/viewmodels/areas.ts; um teste compara os dois para nunca divergirem em silêncio.
 */
export const PRACAS_DA_LOJA = [["enrolados", "Enrolados"], ["duplas", "Duplas"], ["combinados", "Combinados"],
  ["enrolados_quentes", "Sushi Quentes"], ["cozinha_quentes", "Cozinha"], ["bar_bebidas", "Bar"], ["sobremesa", "Sobremesa"], ["montagem_outros", "Montagem"]];

/**
 * Tela da praça (22/11, pedido do César): uma praça por aparelho (TV ou tablet na praça), letra para ler de longe, sem
 * menu, sem busca e sem toque; atualiza sozinha com a leitura. Sem praça escolhida, mostra a escolha.
 */
function preparoTv(d, rota, selecao) {
  const s = d.pracas.get(selecao);
  const rotulo = s?.grupo.rotulo ?? PRACAS_DA_LOJA.find(([id]) => id === selecao)?.[1];
  if (!rotulo) {
    const tiles = PRACAS_DA_LOJA.map(([id, nome]) => { const n = d.pracas.get(id)?.filas.length ?? 0;
      return '<a class="bancada-tv__praca" href="' + esc(rotaItaim(rota, { tela: "preparo", praca: id, modo: "tv" })) + '"><b>' + esc(nome) + "</b><span>" +
        esc(n ? numero(n, "pedido", "pedidos") + " na leitura" : "sem fila confirmada") + "</span></a>"; }).join("");
    return '<p class="bancada-ajuda">Escolha a praça desta tela. Ela fica aberta, se atualiza sozinha e não precisa de toque.</p>' +
      '<nav class="bancada-tv__escolha" aria-label="Praça desta tela">' + tiles + "</nav>";
  }
  return s ? blocoDaPraca(d, s) : '<p class="bancada-tv__calmo">' + esc("Sem itens confirmados na leitura de " + rotulo + ". Confira a fonte antes de concluir que a praça está livre.") + "</p>";
}
export function painelDaBancada(o, rota, parametros, pedidoAtual) {
  const tela = parametros.get("tela") === "preparo" ? "preparo" : "boqueta";
  const outra = tela === "preparo" ? "boqueta" : "preparo";
  const titulo = tela === "preparo" ? "Preparo por praça" : "Boqueta";
  const nav = '<nav><a href="' + esc(rotaItaim(rota,{tela:outra})) + '">' + (outra === "boqueta" ? "Boqueta" : "Preparo por praça") +
    '</a><a href="' + esc(rotaItaim(rota,{})) + '">Voltar ao Agora</a></nav>';
  // Tela da praça (22/11): o Preparo de UMA praça para uma TV ou tablet ali; sem busca, sem menu e sem toque.
  const tv = tela === "preparo" && parametros.get("modo") === "tv";
  let tituloTv = PRACAS_DA_LOJA.find(([id]) => id === parametros.get("praca"))?.[1] ?? "Tela da praça", resumoTv = "";
  // Busca da bancada (21/11): número digitado ou leitor de código (T007I3812) mostra só aquele pedido. Mesma busca do caixa.
  const q = tv ? "" : (parametros.get("q") ?? "").trim().slice(0, 120);
  const formulario = '<form class="bancada-busca" data-busca-bancada role="search"><input name="q" type="search" enterkeyhint="search" maxlength="120" autocomplete="off" spellcheck="false"' +
    ' aria-label="Buscar pedido na bancada" placeholder="007, 3812 ou leitor" data-manter="busca-bancada" value="' + esc(q) + '"><button type="submit">Buscar</button></form>';
  let corpo;
  if (!o?.disponivel || o.leitura_velha) {
    partesAtuais.clear();
    leituraAtual = null;
    corpo = '<p role="status">Leitura dos pedidos indisponível ou parada. Confira no caixa.</p>';
  } else {
    leituraAtual = { o, rota, parametros, pedidoAtual };
    const d = prepararLeitura(o, pedidoAtual);
    // A decisão da praça e as sacolas usam a mesma leitura, já sem as partes recebidas nesta aba (integração 21/11).
    const recebidas = new Set(d.comandas.flatMap(c => [...c.partes.values()].filter(x => x.registro.recebida && x.podeConferir).map(x => x.id)));
    d.decisao = { o: leituraComBancada(o, recebidas), pedidoAtual };
    let linhaDaBusca = "";
    if (q) {
      const achados = new Set(buscarPedidos(o, q, { pedidoAtual }).resultados.map(r => r.ficha.chave));
      d.busca = q;
      d.comandas = d.comandas.filter(c => achados.has(c.p.chave_gestor));
      d.retiradas = d.retiradas.filter(p => achados.has(p.chave_gestor));
      for (const [k, s] of [...d.pracas]) {
        const filas = s.filas.filter(x => achados.has(x.comanda.p.chave_gestor));
        if (filas.length) s.filas = filas; else d.pracas.delete(k);
      }
      const n = new Set([...d.comandas.map(c => c.p.chave_gestor), ...d.retiradas.map(p => p.chave_gestor)]).size;
      linhaDaBusca = '<p class="bancada-ajuda bancada-busca__resultado" role="status">' + esc("Busca “" + q + "”: " + numero(n, "pedido", "pedidos") + " nesta bancada") +
        ' · <a href="' + esc(rotaItaim(rota, { tela, praca: parametros.get("praca") })) + '">ver todos</a></p>';
    }
    const ambiguos = d.paraConferir.size ? '<p role="status" class="bancada-aviso">Identidade a conferir no caixa · ' +
      esc([...d.paraConferir].map(c => "#" + c).join(", ")) + '</p>' : "";
    if (tv) {
      const s = d.pracas.get(parametros.get("praca"));
      if (s) {
        const atrasados = s.filas.filter(x => x.comanda.p.preparo?.passou_min != null).length;
        tituloTv = s.grupo.rotulo;
        resumoTv = numero(s.filas.length, "pedido", "pedidos") + (atrasados ? " · " + numero(atrasados, "atrasado", "atrasados") : "");
      }
    }
    corpo = tv ? ambiguos + (d.comandas.some(c => !c.cobertura) ? '<p role="status" class="bancada-aviso">Composição parcial: conferir no caixa.</p>' : "") + preparoTv(d, rota, parametros.get("praca")) :
      linhaDaBusca + ambiguos + (tela === "preparo" ? preparo(d,rota,parametros.get("praca")) : boqueta(d));
  }
  if (tv) {
    const hora = new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"}).format(new Date());
    const trocar = parametros.get("praca") ? '<a class="bancada-tv__trocar" href="' + esc(rotaItaim(rota, { tela: "preparo", modo: "tv" })) + '">Trocar a praça desta tela</a>' : "";
    return '<div class="bancada bancada--tv" data-painel-bancada="preparo" data-modo="tv"><header class="bancada-cabeca bancada-tv__cabeca"><h1>' + esc(tituloTv) +
      '</h1><p class="bancada-tv__hora">' + esc(hora + (resumoTv ? " · " + resumoTv : "")) + "</p></header>" + corpo + trocar + "</div>";
  }
  // Sem leitura não há o que buscar: o cabeçalho fica sem botão nenhum (a bancada parada não oferece ação).
  const busca = o?.disponivel && !o.leitura_velha ? formulario : "";
  return '<div class="bancada" data-painel-bancada="' + tela + '"><header class="bancada-cabeca"><div><small>TATÁ · Itaim</small><h1>' +
    titulo + '</h1></div>' + busca + nav + '</header>' + corpo + '</div>';
}

/**
 * Partes conferidas na boqueta DESTA aba, revalidadas contra a leitura atual pela mesma regra do painel (conteúdo novo
 * invalida o visto). Só leitura, para as outras telas da mesma aba — Agora, praças, ficha (21/11, integração). Nenhuma
 * sincronização entre telas ou aparelhos: um visto é fato, e fato compartilhado exige o caminho canônico (event log).
 */
export function partesRecebidasNestaAba(o, pedidoAtual) {
  if (!o?.disponivel || o.leitura_velha || (!partesAtuais.size && !globalThis.__copilotoVistos)) return new Set();
  const d = prepararLeitura(o, pedidoAtual);
  const ids = new Set();
  for (const c of d.comandas) for (const parte of c.partes.values()) if (parte.registro.recebida && parte.podeConferir && !parte.registro.visto?.pendente && !parte.registro.visto?.recusa) ids.add(parte.id);
  return ids;
}

export function conferirParteNaBancada(evento) {
  const botao = evento.target.closest?.("button[data-receber-parte]");
  const painel = botao?.closest('[data-painel-bancada="boqueta"]');
  if (!painel || !leituraAtual) return;
  // Duplo clique (21/11): o segundo clique cairia no botão redesenhado e desfaria o visto em silêncio.
  if (evento.detail > 1) return;
  const registro = partesAtuais.get(botao.dataset.receberParte);
  if (!registro || String(registro.versao) !== botao.dataset.versao) return;
  // Q-036: a ação é a que a pessoa VIU no botão, gravada como fato; sem registro de vistos, o comportamento de antes.
  const vistos = globalThis.__copilotoVistos;
  if (vistos) vistos.registrar({ acao: botao.getAttribute("aria-pressed") === "true" ? "desfazer" : "receber", parteId: botao.dataset.receberParte,
    assinaturaTexto: registro.assinatura, quantidade: registro.quantidade ?? null });
  else registro.recebida = !registro.recebida;
  const { o, rota, parametros, pedidoAtual } = leituraAtual;
  const molde = document.createElement("template");
  molde.innerHTML = painelDaBancada(o,rota,parametros,pedidoAtual);
  const novo = molde.content.firstElementChild;
  painel.replaceWith(novo);
  [...novo.querySelectorAll("button[data-receber-parte]")].find(b => b.dataset.receberParte === botao.dataset.receberParte)?.focus({preventScroll:true});
}
