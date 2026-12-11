import {agora as __agoraLeitura} from './relogio-leitura.js';
import {agruparPracas} from './pracas-observadas-v124.js';
import {validGestorStatus} from './gestor-status-native.contract.js';
import {validProduction} from './production-tv-contract.js';
import {validMotoboys} from './motoboys-tv-contract.js';
/**
 * Agora, no Copiloto do Itaim: o caminho do pedido desenhado, e só ele (pedido do César, 20/11/2026), na
 * linguagem do pacote visual (Sprint V2 · Organismo V3.3 · anchors "pressão" e "mobile" da Fase 0):
 *
 *                 ( Caixa )                      pílula: travessia
 *          ╱     ╱    |    ╲     ╲
 *   (Combinados)(Duplas)(Enrolados)(Sushi Quentes)(Cozinha)    núcleos: produção, num território Sushi
 *          ╲     ╲    |    ╱     ╱
 *                ( Sacolas ) ── ( Motoboy )      pílulas: fechamento e saída
 *
 * O que vem do cânone: a área CRESCE em degraus (normal, atenção, pressão), nunca continuamente; UMA atenção
 * soberana — só o nó da primeira ação vira pressão e pulsa, e só o fio dele corre; atraso é âmbar parado na
 * ligação (espera não finge fluxo); ausência é tracejado neutro, falha é ardósia; cor nunca sozinha (tamanho,
 * pontos e texto mudam juntos); a voz no topo é uma frase editorial. O que vem do combinado com o César: número
 * grande, palavra de balcão, a loja inteira numa tela, e nada estimado — atraso e prazo vêm de
 * `trabalhoDasPracas`, sacolas do motor da Academia, etapas do Gestor. Sem leitura, "sem leitura", nunca zero.
 */
import { esc } from "../components/ui.js";
import { PRONTO_PARADO_MIN, rotaItaim, trabalhoDasPracas } from "./turno-itaim.js";

const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);
const FORA_DA_PRODUCAO = new Set(["caixa", "conferencia", "motoboy"]);

/** O que a leitura diz de uma praça: itens e pedidos em preparo, atrasos e o próximo prazo. */
function leituraDaPraca(o, grupos, pedidoAtual) {
  if (!grupos.length || o.conferencia_ativa === false) return null;
  const t = trabalhoDasPracas(o, grupos, pedidoAtual);
  if (!t) return null;
  // Mesmo recorte do atraso: item em preparo de pedido que, nesta leitura, está em preparo e tem identidade única.
  const vivos = grupos.flatMap(g => g.itens).filter(i => i.etapa === "em preparo" && Number.isSafeInteger(i.quantidade) && i.quantidade > 0 &&
    pedidoAtual(o, i.chave_gestor)?.etapa === "em preparo");
  const itens = vivos.reduce((s, i) => s + i.quantidade, 0);
  const pedidos = new Set(vivos.map(i => i.chave_gestor)).size;
  return { itens, pedidos, atrasados: t.atrasados.pedidos, pior: t.atrasados.minutos, vencendo: t.vencendo.pedidos, proximo: t.vencendo.comandas[0] ?? null };
}

/** O degrau do nó: 3 só para a atenção soberana; 2 tensão (atraso, prazo, ação pendente); 1 normal; 0 sem leitura. */
const degrauDe = (estado, soberano) => estado === "sem_dado" || estado === "parado" ? 0 : soberano ? 3 : estado === "atraso" || estado === "vence" ? 2 : 1;
/** A intensidade do fio que sai do nó (V3.3 prancha 13): carregada corre; ativa é tracejado parado; inerte quase some. */
const intensidadeDe = (estado, soberano) => estado === "sem_dado" || estado === "parado" ? "inerte" : soberano ? "carregada"
  : estado === "atraso" || estado === "vence" ? "ativa" : estado === "vazio" ? "inerte" : "normal";

/** A marca de solidez: um ponto por degrau, cheio quando observado; dois pontos vazados quando não há leitura. */
const marca = degrau => '<span class="fluxo__marca" aria-hidden="true">' +
  (degrau === 0 ? '<i data-solida="nao"></i><i data-solida="nao"></i>' : '<i></i>'.repeat(degrau)) + "</span>";

function celula({ id, forma, nome, href, estado, soberano = false, numero, unidade, unidadeCurta = "", detalhe = "", alerta, nota = "", observed = false, brilho = "" }) {
  const degrau = degrauDe(estado, soberano);
  return '<a class="fluxo__celula fluxo__celula--' + forma + '" data-no="' + esc(id) + '" data-forma="' + forma + '" data-estado="' + esc(estado) + '" data-degrau="' + degrau + '"' +
    (soberano && degrau > 0 ? ' data-soberano="sim"' : "") + (observed ? ' data-observed="yes"' : '') + (brilho ? ' data-brilho="' + esc(brilho) + '" aria-controls="fluxo-foco-' + esc(id) + '"' : '') + ' href="' + esc(href) + '">' + (forma === "nucleo" ? marca(degrau) : "") +
    '<span class="fluxo__nome">' + esc(nome) + "</span>" +
    '<span class="fluxo__leitura"><strong class="fluxo__numero">' + esc(numero) + '</strong> <span class="fluxo__unidade">' +
    (unidadeCurta ? esc(unidadeCurta) + '<span class="fluxo__unidade-resto">' + esc(unidade.slice(unidadeCurta.length)) + "</span>" : esc(unidade)) + "</span></span>" +
    (detalhe ? '<span class="fluxo__detalhe">' + esc(detalhe) + "</span>" : "") +
    '<span class="fluxo__alerta">' + esc(alerta) + "</span>" +
    (nota ? '<span class="fluxo__nota">' + esc(nota) + "</span>" : "") + "</a>";
}

/** Célula sem número: leitura parada ou ausente. A forma muda (tracejado ou ardósia), não só a cor. */
const semLeitura = (base, parada) => celula({ ...base, estado: parada ? "parado" : "sem_dado", numero: "—",
  unidade: parada ? "dados parados" : "sem leitura agora", alerta: parada ? "espere a leitura voltar" : "confira no balcão" });

function celulaDaPraca(p, l, rota, parada, soberano) {
  const base = { id: p.id, forma: "nucleo", nome: p.rotulo, href: rotaItaim(rota, { menu: "mapa", area: p.id }) };
  if (!l) return semLeitura(base, parada);
  const estado = l.atrasados ? "atraso" : l.vencendo ? "vence" : l.itens ? "andando" : "vazio";
  const prazo = l.proximo ? (l.proximo.minutos === 0 ? "prazo agora" : "pronto até " + (l.proximo.prazo ?? "daqui a " + l.proximo.minutos + " min")) : "";
  // No círculo cabem cinco linhas: com atraso ou prazo, a linha de baixo é o tempo; no prazo, é em quantos pedidos.
  return celula({ ...base, estado, soberano, numero: l.itens, unidade: l.itens === 1 ? "item para fazer" : "itens para fazer", unidadeCurta: l.itens === 1 ? "item" : "itens",
    detalhe: estado === "andando" ? "em " + plural(l.pedidos, "pedido", "pedidos") : "",
    alerta: estado === "atraso" ? plural(l.atrasados, "pedido atrasado", "pedidos atrasados") : estado === "vence" ? prazo : estado === "andando" ? "no prazo" : "nada para fazer",
    nota: estado === "atraso" && l.pior != null ? "o mais atrasado: " + l.pior + " min" : estado === "vence" && l.proximo?.minutos > 0 && l.proximo.prazo ? "faltam " + l.proximo.minutos + " min" : "" });
}

function celulaDoCaixa(rota, ativos, parada, soberano) {
  const base = { id: "caixa", forma: "pilula", nome: "Caixa", href: rotaItaim(rota, { menu: "fila" }) };
  if (!ativos) return semLeitura(base, parada);
  const aguardando = ativos.filter(p => p.etapa === "aguardando aceite").length;
  const fazendo = ativos.filter(p => p.etapa === "em preparo").length;
  return celula({ ...base, soberano, estado: aguardando ? "atraso" : fazendo ? "andando" : "vazio", numero: fazendo,
    unidade: fazendo === 1 ? "pedido sendo feito" : "pedidos sendo feitos",
    alerta: aguardando ? plural(aguardando, "pedido esperando aceitar", "pedidos esperando aceitar") : "nenhum esperando aceitar" });
}

function celulaDasSacolas(o, rota, pedidoAtual, m, parada, soberano) {
  const base = { id: "sacolas", forma: "pilula", nome: "2+ sacolas", href: rotaItaim(rota, { menu: "sacolas" }) };
  if (!m || m.motor_de_sacolas === "indisponivel") return semLeitura(base, parada);
  const vivos = xs => (xs ?? []).map(s => pedidoAtual(o, s.chave_gestor)).filter(Boolean);
  const duas = vivos(m.duas_sacolas), separar = vivos(m.quente_e_frio), conferir = vivos(m.sacolas_a_conferir);
  const prontas = duas.filter(p => p.etapa.startsWith("pronto")).length;
  return celula({ ...base, soberano, estado: prontas ? "atraso" : duas.length || separar.length || conferir.length ? "andando" : "vazio", numero: duas.length,
    unidade: duas.length === 1 ? "pedido com 2 sacolas ou mais" : "pedidos com 2 sacolas ou mais",
    detalhe: separar.length ? plural(separar.length, "pedido", "pedidos") + " com quente e frio" : "",
    alerta: prontas ? plural(prontas, "pronto para montar agora", "prontos para montar agora") : duas.length || separar.length ? "separar antes de sair" : conferir.length ? plural(conferir.length, "embalagem a conferir", "embalagens a conferir") : "sem separação indicada na leitura" });
}

function celulaDoMotoboy(o, rota, ativos, parada, soberano) {
  const base = { id: "motoboy", forma: "pilula", nome: "Motoboy", href: rotaItaim(rota, { menu: "rua" }) };
  if (!ativos) return semLeitura(base, parada);
  const prontos = ativos.filter(p => p.etapa.startsWith("pronto"));
  const naLoja = prontos.filter(p => p.etapa === "pronto · entregador na loja").length;
  const parados = prontos.filter(p => p.etapa !== "pronto · entregador na loja" && p.pronto_ha_min != null && p.pronto_ha_min >= PRONTO_PARADO_MIN);
  const naRua = o.contagens?.na_rua;
  return celula({ ...base, soberano, estado: naLoja || parados.length ? "atraso" : prontos.length ? "andando" : "vazio", numero: prontos.length,
    unidade: prontos.length === 1 ? "pronto esperando sair" : "prontos esperando sair",
    alerta: naLoja ? plural(naLoja, "entregador na loja: entregar agora", "entregadores na loja: entregar agora")
      : parados.length ? plural(parados.length, "pronto parado", "prontos parados") + " há " + Math.max(...parados.map(p => p.pronto_ha_min)) + " min"
      : prontos.length ? "esperando o entregador" : "nada para sair",
    nota: Number.isFinite(naRua) ? plural(naRua, "pedido na rua", "pedidos na rua") : "" });
}

/** Os fios entre duas fileiras: do centro para cada praça (entrada) ou de cada praça para o centro (fechamento). */
function fios(xs, intensidades, sentido) {
  const linhas = xs.map((x, i) => {
    const [x1, y1, x2, y2] = sentido === "abre" ? [50, 0, x, 100] : [x, 0, 50, 100];
    return '<line class="fluxo__fio" data-intensidade="' + intensidades[i] + '" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" vector-effect="non-scaling-stroke"></line>';
  }).join("");
  return '<svg class="fluxo__fios" data-fios="' + sentido + '" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + linhas + "</svg>";
}

/** A linha dos dados, à direita da voz: de quando é a leitura e o que ela cobre. Faltas ficam ditas, num toque. */
function linhaDosDados(dados, idade) {
  const vida = { completa: "ao vivo", parcial: "leitura parcial", velha: "dados parados", indisponivel: "sem dados" }[dados.codigo] ?? dados.rotulo;
  const faltas = dados.faltas.length ? '<details class="fluxo__faltas"><summary>' + esc(plural(dados.faltas.length, "dado faltando", "dados faltando")) + "</summary><ul>" +
    dados.faltas.map(f => "<li>" + esc(f) + "</li>").join("") + "</ul><p>" + esc(dados.texto) + "</p></details>" : "";
  const quando = faltas && idade != null ? "há " + idade + " min" : dados.texto;
  return '<div class="fluxo__dados" data-estado="' + esc(dados.codigo) + '" role="status"><span class="fluxo__ponto" aria-hidden="true"></span><span class="fluxo__vida">' +
    esc(vida) + "</span> · <span>" + esc(quando) + "</span> " + faltas + "</div>";
}

/** A voz: uma atenção só, dita como frase — a primeira coisa a fazer, ou que está tudo em dia, ou que os dados pararam. */
function manchete(d, rota) {
  if (d.dados.bloqueia) return '<p class="fluxo__manchete" data-estado="parado"><strong>' + esc(d.dados.rotulo) + ".</strong> Confira no Gestor.</p>";
  const a = d.acoes[0];
  if (!a) return d.dados.codigo === "parcial" ? '<p class="fluxo__manchete" data-estado="ambiente"><strong>Sem prioridade identificada.</strong></p>' : '<p class="fluxo__manchete" data-estado="calmo"><strong>Sem prioridade imediata.</strong></p>';
  const mais = d.acoes.length - 1;
  return '<p class="fluxo__manchete" data-estado="agir"><span class="fluxo__manchete-rotulo">Fazer primeiro</span> <a href="' + esc(rotaItaim(rota, a.destino)) + '">' + esc(a.titulo) + "</a>" +
    (mais ? ' <a class="fluxo__mais" href="' + esc(rotaItaim(rota, { menu: "acoes" })) + '">' + esc(mais === 1 ? "+ 1 coisa para fazer" : "+ " + mais + " coisas para fazer") + "</a>" : "") + "</p>";
}

/** Qual nó é a atenção soberana: o destino da primeira ação do turno, traduzido para o nó do desenho. */
function noSoberano(d, nos) {
  const a = !d.dados.bloqueia ? d.acoes[0] : null;
  if (!a) return null;
  const { menu, area } = a.destino ?? {};
  if (area) return nos.find(n => n.id === area || n.pracas.includes(area))?.id ?? null;
  return { rua: "motoboy", fila: "caixa", composicao: "caixa", sacolas: "sacolas" }[menu] ?? null;
}

/**
 * A tela Agora inteira. `decisao` é o `decidirTurno` da mesma leitura; `gruposDaArea` devolve os grupos
 * do iFood de uma praça ou ambiente (o mesmo recorte do detalhe da praça).
 */
export function fluxoDaLoja({ o, ambientes, rota, pedidoAtual, gruposDaArea, decisao, faixa = "", imprimir = "" }) {
  const d = decisao;
  const parada = d.dados.codigo === "velha";
  const lida = !d.dados.bloqueia;
  const ativos = lida ? o.pedidos.filter(p => p.ativo && p.chave_gestor && pedidoAtual(o, p.chave_gestor)) : null;
  const m = lida ? o.medicao_itaim : null;
  // Os núcleos de produção, na ordem do vm, com o território a que pertencem e as praças do iFood que cobrem.
  const territorios = ambientes.filter(a => !FORA_DA_PRODUCAO.has(a.id)).map(a => ({ a, pracas: a.subareas.length ? a.subareas.map(s => ({ ...s, pai: a })) : [a] }));
  const nucleos = territorios.flatMap(t => t.pracas.map(p => ({ p, id: p.id, pracas: gruposDaArea(p).map(g => g.praca), leitura: lida ? leituraDaPraca(o, gruposDaArea(p), pedidoAtual) : null })));
  const soberano = noSoberano(d, [...nucleos, { id: "caixa", pracas: [] }, { id: "sacolas", pracas: [] }, { id: "motoboy", pracas: [] }]);
  const n = nucleos.length;
  const xs = nucleos.map((_, i) => ((i + 0.5) / n) * 100);
  const estados = nucleos.map(x => (x.leitura ? (x.leitura.atrasados ? "atraso" : x.leitura.vencendo ? "vence" : x.leitura.itens ? "andando" : "vazio") : parada ? "parado" : "sem_dado"));
  let inicio = 0;
  const molduras = territorios.map(t => { const k = t.pracas.length, s = inicio; inicio += k;
    return k > 1 ? '<span class="fluxo__territorio" style="left:' + ((s / n) * 100).toFixed(3) + "%;width:" + ((k / n) * 100).toFixed(3) + '%"><span class="fluxo__territorio-nome">' + esc(t.a.rotulo) + "</span></span>" : ""; }).join("");
  const pracas = nucleos.map((x, i) => '<div class="fluxo__praca" data-intensidade="' + intensidadeDe(estados[i], soberano === x.id) + '">' +
    '<span class="fluxo__haste" aria-hidden="true"></span>' + celulaDaPraca(x.p, x.leitura, rota, parada, soberano === x.id) +
    '<span class="fluxo__haste fluxo__haste--baixo" aria-hidden="true"></span></div>').join("");
  const caixa = celulaDoCaixa(rota, ativos, parada, soberano === "caixa");
  const sacolas = celulaDasSacolas(o, rota, pedidoAtual, m, parada, soberano === "sacolas");
  const motoboy = celulaDoMotoboy(o, rota, ativos, parada, soberano === "motoboy");
  const cena = d.dados.bloqueia ? "degradado" : d.acoes.length ? "foco" : d.dados.codigo !== "completa" || ativos?.some(p=>p.etapa==="em preparo" || p.etapa.startsWith("pronto")) ? "ambiente" : "calmo";
  const estadoDoMotoboy = motoboy.match(/data-estado="([^"]+)"/)[1];
  const elo = '<span class="fluxo__elo" aria-hidden="true"></span>';
  return '<div class="fluxo" data-cena="' + cena + '" data-dados="' + esc(d.dados.codigo) + '">' +
    '<div class="fluxo__cabeca"><h2 class="fluxo__titulo">Agora</h2>' + manchete(d, rota) + linhaDosDados(d.dados, o.gravado_ha_min) + "</div>" +
    '<div class="fluxo__organismo" role="group" aria-label="Caminho do pedido, do caixa ao motoboy">' +
      '<div class="fluxo__fileira" data-fileira="entrada">' + caixa + "</div>" +
      elo + fios(xs, nucleos.map(() => (lida ? "normal" : "inerte")), "abre") +
      '<div class="fluxo__fileira" data-fileira="producao" style="--n:' + n + '">' + molduras + pracas + "</div>" +
      elo + fios(xs, nucleos.map((x, i) => intensidadeDe(estados[i], soberano === x.id)), "fecha") +
      '<div class="fluxo__fileira" data-fileira="saida">' + sacolas + '<span class="fluxo__saida">' +
        '<span class="fluxo__passagem" data-intensidade="' + intensidadeDe(estadoDoMotoboy, soberano === "motoboy") + '" aria-hidden="true"></span>' + motoboy + "</span></div>" +
    "</div>" + '<details class="fluxo__complemento"><summary>Resumo do turno e impressão</summary><div class="turno-faixa">' + faixa + (imprimir ? '<details class="turno-ferramentas"><summary>Impressão da fila</summary>' + imprimir + "</details>" : "") + "</div></details></div>";
}

// Same V3.3 flow geometry and tokens, but never substitute retained orders for work in progress.
// The neutral nodes remain neutral even if an observed count is present.


const stationGroups=[['combinados','Combinados'],['duplas','Duplas'],['enrolados','Enrolados'],['enrolados_quentes','Sushi Quentes'],['cozinha_quentes','Cozinha']];

export function createAgoraContinuity(){
 const entries=new Map();
 function last(key,now){
  const value=entries.get(key);
  if(value&&(value.at>now)){entries.delete(key);return null}
  return value??null;
 }
 return {
  read(key,current,now){
   const previous=last(key,now);
   if(current&&(!previous||current.at>=previous.at)){entries.set(key,current);return current}
   return previous?{...previous,stale:true}:null;
  },
  available(now=__agoraLeitura()){return [...entries.keys()].some(key=>last(key,now)!==null)},
  expiresAt(now=__agoraLeitura()){
   const deadlines=[...entries.values()].map(x=>x.at+90001).filter(t=>t>now);
   return deadlines.length?Math.min(...deadlines):null;
  },
  clear(){entries.clear()}
 };
}

function productionCounts(p){
 const stations=new Map(stationGroups.map(([id])=>[id,{units:0,orders:0}]));
 for(const order of p.orders){
  const seen=new Set();
  for(const item of order.items){
   const group=stations.get(item.station);
   if(!group)continue;
   group.units+=item.quantity;
   if(!seen.has(item.station)){seen.add(item.station);group.orders++}
  }
 }
 return {at:p.source_at,total:p.orders.length,stations};
}


// Foco do desenho (César, 11/12): a bolinha que trava o fluxo entra em foco e brilha, e o toque diz o que fazer.
// Só usa o que a inteligência já calcula (inteligenciaMedias) e o sinal "Pronto parado"; nada estimado aqui.
//  crítico  = a praça segura comanda com motoboy na loja ou 10 min ou mais além do prazo;
//  atenção  = comanda atrasada ou em risco, praça mais lenta que o normal do turno, ou gargalo de fila.
const NOME_DA_PRACA = { combinados: "Combinados", duplas: "Duplas", enrolados: "Enrolados", enrolados_quentes: "Sushi Quentes", cozinha_quentes: "Cozinha" };
const ID_DA_PRACA = Object.fromEntries(Object.entries(NOME_DA_PRACA).map(([id, nome]) => [nome, id]));
const identCurta = x => x.sequence ? "Comanda " + x.sequence : "iFood " + x.code;
export function focoDoFluxo(intel, parados, rota = "/copiloto?unidade=ITAIM") {
  const foco = new Map();
  if (intel) {
    const ritmo = id => { const x = intel.pracas?.find(p => p.id === id); return !x || x.relacao === "sem_base" || x.relacao === "sem_agora" ? "Ritmo da praça: ainda sem amostra suficiente hoje." : x.relacao === "pior" ? "Ritmo da praça: " + x.agora + " min agora, típico " + x.base + " min." : "Ritmo da praça: dentro do normal (" + x.agora + " min, típico " + x.base + ")."; };
    for (const x of intel.pedidos ?? []) {
      const nivel = x.motoboy || (x.atrasado && x.passou >= 10) ? "critico" : "atencao", c = identCurta(x);
      const fato = x.motoboy ? "Motoboy na loja" + (x.atrasado ? " e " + x.passou + " min além do prazo." : " e o pedido ainda em preparo.") : x.atrasado ? x.passou + " min além do prazo." : "Prazo em " + x.faltaPrazo + " min, e o ritmo de hoje pede cerca de " + x.esperadoFalta + " min.";
      const acao = x.motoboy ? "Termine e libere a " + (x.sequence ?? x.code) + " antes das outras comandas desta praça." : x.atrasado ? "Priorize a " + (x.sequence ?? x.code) + " nesta praça." : "Adiante a " + (x.sequence ?? x.code) + " nesta praça.";
      for (const nome of x.pracas ?? []) {
        const id = ID_DA_PRACA[nome]; if (!id || foco.has(id)) continue;
        const outras = x.pracas.filter(n => n !== nome);
        foco.set(id, { nivel, selo: c, titulo: nome + " está segurando a " + c, fato, extra: outras.length ? "Esta comanda também passa por " + outras.join(" e ") + "." : "",
          acao, porque: (x.motoboy ? "Por que brilha: pedido com motoboy esperando. " : x.atrasado ? "Por que brilha: pedido além do prazo. " : "Por que brilha: pedido em risco de atrasar. ") + ritmo(id),
          links: [{ rotulo: "Ver " + c.toLowerCase().replace("ifood", "iFood"), href: rotaItaim(rota, { menu: "delivery", ref: x.code }) }, { rotulo: "Imprimir só " + nome, href: rotaItaim(rota, { menu: "pracas", area: id, imprimir: "1" }) }] });
      }
    }
    for (const x of intel.pracas ?? []) if (x.relacao === "pior" && !foco.has(x.id)) foco.set(x.id, { nivel: "atencao", selo: "Mais lenta", titulo: x.rotulo + " está mais lenta que o normal",
      fato: "Comandas só de " + x.rotulo + " levando " + x.agora + " min até o pronto (típico " + x.base + " min).", extra: "", acao: "Veja se falta gente, insumo ou se há comanda travada na praça.",
      porque: "Por que brilha: ritmo abaixo do normal do turno.", links: [{ rotulo: "Ver a praça", href: rotaItaim(rota, { menu: "pracas", area: x.id }) }] });
    const g = intel.gargalo;
    if (g && !foco.has(g.id)) foco.set(g.id, { nivel: "atencao", selo: "Fila", titulo: g.rotulo + " concentra a fila agora", fato: g.unidades + " itens em " + g.comandas + " comandas" + (g.maisAntiga !== null ? ", a mais antiga há " + g.maisAntiga + " min." : "."),
      extra: "", acao: "Reforce esta praça antes das outras.", porque: "Por que brilha: pelo menos o dobro de itens da praça seguinte. " + ritmo(g.id), links: [{ rotulo: "Ver a praça", href: rotaItaim(rota, { menu: "pracas", area: g.id }) }] });
    const espera = (intel.pedidos ?? []).filter(x => x.motoboy);
    if (espera.length) foco.set("motoboy", { nivel: "critico", selo: "", titulo: espera.length === 1 ? "Motoboy esperando a " + identCurta(espera[0]) : espera.length + " motoboys esperando pedidos em preparo",
      fato: espera.map(x => identCurta(x) + " em " + x.pracas.join(" e ")).join(" · ") + ".", extra: "", acao: "Termine e libere " + (espera.length === 1 ? "este pedido" : "estes pedidos") + " primeiro.",
      porque: "Por que brilha: entregador na loja com o pedido ainda em preparo.", links: espera.slice(0, 2).map(x => ({ rotulo: "Ver " + identCurta(x).toLowerCase().replace("ifood", "iFood"), href: rotaItaim(rota, { menu: "delivery", ref: x.code }) })) });
  }
  if (Array.isArray(parados) && parados.length) foco.set("prontos", { nivel: "atencao", selo: "", titulo: parados.length === 1 ? "1 pedido pronto esperando sair" : parados.length + " pedidos prontos esperando sair",
    fato: parados.slice(0, 4).map(x => x.id + " " + String(x.detail ?? "").replace(/, sem sair$/, "")).join(" · ") + (parados.length > 4 ? " · e mais " + (parados.length - 4) : "") + ".", extra: "",
    acao: "Chame o motoboy ou confira na expedição se já saiu.", porque: "Por que brilha: pronto há 10 min ou mais sem sair.", links: [{ rotulo: "Ver quais", href: rotaItaim(rota, { menu: "rua" }) }] });
  return foco;
}
function painelDoFoco(id, f) {
  return '<details class="fluxo__acao" name="fluxo-foco" id="fluxo-foco-' + esc(id) + '" data-de="' + esc(id) + '" data-nivel="' + esc(f.nivel) + '"><summary>' + esc(f.titulo) + "</summary>" +
    '<p><b>' + esc(f.fato) + "</b>" + (f.extra ? " " + esc(f.extra) : "") + "</p><p>" + esc(f.acao) + "</p><small>" + esc(f.porque) + "</small>" +
    '<nav class="fluxo__acao-botoes">' + f.links.map((l, i) => '<a' + (i ? ' data-secundario' : '') + ' href="' + esc(l.href) + '">' + esc(l.rotulo) + "</a>").join("") + "</nav></details>";
}

export function fluxoObservado({snapshot=null,now=__agoraLeitura(),route='/copiloto?unidade=ITAIM',continuity=null,intel=null,parados=null}={}){
 const foco=focoDoFluxo(intel,parados,route);
 const groups=stationGroups;
 const t=snapshot?.observed_at, fresh=snapshot?.schema==='deliveryos-real-viewmodels@1'&&snapshot.unit==='ITAIM'&&snapshot.demonstracao===false&&snapshot.operational_authority===false&&snapshot.somente_leitura===true&&Number.isSafeInteger(t)&&t<=now&&now-t<=46000;
 const currentGestor=fresh&&validGestorStatus(snapshot.gestor_status,t,now)?snapshot.gestor_status:null;
 const candidate=fresh&&validProduction(snapshot.production_tv,t,now)&&snapshot.production_tv.status==='OBSERVED_PARTIAL'?snapshot.production_tv:null;
 const currentProduction=candidate&&(!currentGestor||(candidate.source_at===currentGestor.source_at&&candidate.orders.length===currentGestor.preparo))?candidate:null;
 const currentMotoboys=fresh&&validMotoboys(snapshot.motoboys_tv,t,now)?snapshot.motoboys_tv:null;
 const choose=(key,value)=>continuity?continuity.read(key,value,now):value;
 const g=choose('gestor',currentGestor?{at:currentGestor.source_at,preparo:currentGestor.preparo,prontos:currentGestor.prontos,rota:currentGestor.rota,aceite:currentGestor.aceite,chegada:currentGestor.chegada}:null);
 const p=choose('production',currentProduction?productionCounts(currentProduction):null);
 const m=choose('motoboys',currentMotoboys?{at:currentMotoboys.source_at,count:currentMotoboys.rows.length}:null);
 const base=(id,forma,nome,menu,area)=>({id,forma,nome,href:rotaItaim(route,{menu,...(area?{area}:{})}),estado:'sem_dado',numero:'—',unidade:'sem leitura',alerta:'conferir na origem'});
 // Commercial items and KDS preparation have different meanings. Keep the original labels.
 const commercial=!p&&fresh?agruparPracas(snapshot.delivery,now):null,consult=new Map();
 for(const row of commercial??[]){
  const id=row.id==='sushi_quentes'?'enrolados_quentes':row.id;
  if(!groups.some(x=>x[0]===id))continue;
  const old=consult.get(id)??{units:0,unknown:0,lines:0};
  old.units+=row.knownUnits;old.unknown+=row.unknownQuantities;old.lines+=row.lines;consult.set(id,old);
 }
 const observedCommercial=commercial&&Number.isSafeInteger(snapshot?.delivery?.latest_observed_at)?{at:snapshot.delivery.latest_observed_at,counts:consult}:null;
 const reference=choose('commercial',observedCommercial);
 const usableCommercial=!p&&reference;
 const hasCommercial=usableCommercial&&[...reference.counts.values()].some(x=>x.units>0);
 const intens=groups.map(([id])=>foco.has(id)?'quente':p&&!p.stale&&p.stations.get(id).units>0?'normal':'inerte');
 const nodes=groups.map(([id,nome],i)=>{
  const station=p?.stations.get(id),known=station?.orders>0,c=usableCommercial?reference.counts.get(id):null,seen=!p&&c&&c.units>0;
  const label=known?(p.stale?'itens na última leitura':'itens em preparo'):seen?(reference.stale?'itens registrados na última leitura':'itens registrados'):
   p?(p.stale?'sem itens na última leitura':'sem itens na amostra'):commercial?'sem itens confirmados':'sem leitura';
  // Impressão rápida da praça (missão final 06/12): ícone pequeno acima da bolinha, alvo de toque próprio de 44 px, que NÃO
  // fica sobre a bolinha; leva ao resumo da praça com imprimir=1 e imprime exatamente o que esse resumo mostra.
  const imprimir='<a class="fluxo__imprimir" data-imprimir-praca="'+esc(id)+'" href="'+esc(rotaItaim(route,{menu:'pracas',area:id,imprimir:'1'}))+'" aria-label="Imprimir a lista de '+esc(nome)+'" title="Imprimir '+esc(nome)+'">'+'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 3h10v5H7zM5 9h14a2 2 0 0 1 2 2v6h-4v4H7v-4H3v-6a2 2 0 0 1 2-2zm4 7v3h6v-3zm8-5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></svg>'+'</a>';
  const f=foco.get(id);
  return '<div class="fluxo__praca" data-intensidade="'+intens[i]+'"'+(f?' data-brilho="'+f.nivel+'"':'')+'>'+imprimir+'<span class="fluxo__haste" aria-hidden="true"></span>'+(f?.selo?'<span class="fluxo__selo">'+esc(f.selo)+'</span>':'')+
   celula({...base(id,'nucleo',nome,'pracas',id),brilho:f?f.nivel:'',numero:known?station.units:seen?c.units:'—',unidade:label,
    observed:!!(known||seen),alerta:'conferir na comanda',
    nota:known?station.orders+' '+(station.orders===1?'pedido':'pedidos'):seen?(c.unknown?'parcial · qtd. a conferir':'leitura comercial parcial'):''})+
   '<span class="fluxo__haste fluxo__haste--baixo" aria-hidden="true"></span></div>';
 });
 const xs=groups.map((_,i)=>(i+.5)/groups.length*100);
 const clock=x=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(x);
 const referenceTime=x=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(x);
 const gestorLabel=g?(g.stale?'Gestor iFood · última leitura às ':'Gestor iFood às ')+ (g.stale?referenceTime(g.at):clock(g.at))+(g.aceite&&!g.stale?' · '+g.aceite+' aguardando aceite':''):null;
 const productionLabel=p?(p.stale?'Praças · última leitura às ':'Preparo observado às ')+ (p.stale?referenceTime(p.at):clock(p.at)):
  hasCommercial?'Itens registrados às '+ (reference.stale?referenceTime(reference.at):clock(reference.at))+' · leitura comercial.':'Itens por praça indisponíveis.';
 const age=[gestorLabel,productionLabel,(g?.stale||p?.stale||m?.stale||usableCommercial?.stale)?'Aguardando atualização.':null].filter(Boolean).join(' · ');
 const wait=g?g.chegada:m?m.count:null,arrival=g??m;
 const prepText=g?(g.stale?'última leitura':'no Gestor'):p?(p.stale?'última leitura':'pedidos observados'):'sem leitura';
 const stageText=g?(g.stale?'última leitura':'no Gestor'):'consulte o Gestor';
 const ativosGestor=x=>{const n=[x?.preparo,x?.prontos,x?.rota,x?.aceite];if(!n.every(k=>Number.isSafeInteger(k)&&k>=0))return '';const total=n.reduce((a,b)=>a+b,0);return '<p class="agora-ativos" data-ativos-gestor="'+total+'"><small>Ativos no Gestor: <b>'+esc(total)+'</b>'+(x.aceite?' · inclui '+esc(x.aceite)+' aguardando aceite':'')+'</small></p>'};
 const count=(label,value,desc)=>'<div><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong><small>'+esc(desc)+'</small></div>';
 return '<div class="fluxo" data-cena="ambiente" data-dados="'+(g||p||m||hasCommercial?'parcial':'indisponivel')+'" data-observacao-real="sim"><div class="fluxo__cabeca"><h2 class="fluxo__titulo">Operação agora</h2><p class="fluxo__manchete" data-estado="ambiente">'+esc(age)+'</p></div><div class="agora-etapas" aria-label="Etapas dos pedidos">'+count('Em preparo',g?g.preparo:p?p.total:'—',prepText)+count('Prontos',g?g.prontos:'—',stageText)+count('Em rota',g?g.rota:'—',stageText)+'</div>'+ativosGestor(g)+'<div class="fluxo__organismo" role="group" aria-label="Itens dos pedidos em preparo por praça"><div class="fluxo__fileira" data-fileira="entrada">'+celula({...base('caixa','pilula','Pedidos em preparo','delivery'),numero:g?g.preparo:p?p.total:'—',unidade:prepText,observed:!!(g||p),alerta:g?'confira as comandas na praça':'amostra, não total da loja'})+'</div><span class="fluxo__elo" aria-hidden="true"></span>'+fios(xs,intens,'abre')+'<div class="fluxo__fileira" data-fileira="producao" style="--n:5">'+nodes.join('')+'</div><span class="fluxo__elo" aria-hidden="true"></span>'+fios(xs,intens,'fecha')+'<div class="fluxo__fileira" data-fileira="saida">'+celula({...base('prontos','pilula','Prontos para sair','rua'),numero:g?g.prontos:'—',unidade:g?(g.stale?'na última leitura':'no Gestor'):'sem leitura',observed:!!g,alerta:'chame o motoboy',nota:Array.isArray(parados)&&parados.length?parados.length+(parados.length===1?' parado':' parados')+' há 10 min ou mais':'',brilho:foco.get('prontos')?.nivel??''})+'<span class="fluxo__saida"><span class="fluxo__passagem" data-intensidade="inerte" aria-hidden="true"></span>'+celula({...base('motoboy','pilula','Motoboys','motoboys'),brilho:foco.get('motoboy')?.nivel??'',numero:wait===null?'—':wait,unidade:wait===null?'sem leitura':arrival.stale?'chegadas na última leitura':'pedidos com chegada registrada',observed:wait!==null,alerta:'não é contagem de pessoas',nota:arrival?'Leitura '+clock(arrival.at):''})+'</span></div></div>'+(foco.size?'<div class="fluxo__acoes" data-fluxo-acoes>'+[...foco].map(([id,f])=>painelDoFoco(id,f)).join('')+'</div>':'')+'</div>';
}
