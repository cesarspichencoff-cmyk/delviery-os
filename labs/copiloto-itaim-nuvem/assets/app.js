/**
 * DeliveryOS — Product System · App Shell
 *
 * Roteamento por hash porque o servidor de apresentacao e estatico e nao reescreve
 * caminho. `#/entregas` corresponde a rota `/entregas` declarada em modulos.ts.
 *
 * Este arquivo nao conhece regra de dominio. Ele busca view models prontas e
 * escolhe qual superficie desenhar.
 */

import { icone } from "./components/icons.js";
import {
  carregarEstados,
  esc,
  estadoTela,
  ligarInspetores,
  selo,
  selos,
  skeleton,
} from "./components/ui.js";
import { operacaoDoIfood, telaHome } from "./surfaces/home.js";
import { telaEntregas } from "./surfaces/entregas.js";
import { telaOperacaoViva } from "./surfaces/operacao-viva.js";
import { telaConferenceBrain } from "./surfaces/conference-brain.js";
import { telaCopiloto } from "./surfaces/copiloto.js";
import { painelDosMotoboys } from "./surfaces/painel-motoboys.js";
import { conferirParteNaBancada, painelDaBancada } from "./surfaces/painel-bancada-itaim.js";
import "./surfaces/pausa-pracas-inline.js";

document.addEventListener("click", conferirParteNaBancada);
// Menu do turno: superfície temporária. Esc devolve o foco; tocar fora libera a operação.
document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  const menu = document.getElementById("menu-consultas");
  if (!menu?.open) return;
  menu.open = false;
  menu.querySelector(":scope > summary")?.focus();
});
document.addEventListener("pointerdown", (evento) => {
  const menu = document.getElementById("menu-consultas");
  if (menu?.open && !menu.contains(evento.target)) menu.open = false;
});
import { telaModuloFuturo } from "./surfaces/modulo-futuro.js";
import { falhaDeLeituraHttp, mensagemDeSobrecarga } from "./http-leitura.js";
import { ligarImpressao } from "./impressao-navegador.js";
import { ligarRelatorios } from "./relatorios-navegador.js";
// Busca de pedidos e observações (21/11): liga-se sozinha, por delegação no documento.
import "./busca-navegador.js";
// Visto de pronto e conferência de sacolas (21/11): sem integração autorizada, bloqueado e em prévia.
import "./acoes-navegador.js";
// Vistos da Boqueta como fatos (Q-036, 21/11): log desta aba; compartilhado só no laboratório.
import "./vistos-navegador.js";
import "./contexto-local-navegador.js";

const $ = (s) => document.querySelector(s);

const estado = {
  navegacao: null,
  unidade: null,
  rotaAtual: null,
  rotaAnterior: null,
  /** O intervalo que envelhece a leitura na tela. Um so, trocado a cada desenho. */
  relogioDaLeitura: null,
  pollingPedidos: null,
  /** O selo do shell quando a tela nao traz leitura do servidor (de /api/health). */
  molduraPadrao: [],
  faixaPadrao: "",
  /** Cada desenho incrementa; uma releitura que volta depois de outro desenho e descartada. */
  geracao: 0,
  relendo: false,
};

async function obter(caminho, signal) {
  const r = await fetch(caminho, { headers: { accept: "application/json" }, signal });
  if (!r.ok) throw falhaDeLeituraHttp(r.status, r.headers.get("Retry-After"));
  return r.json();
}

/**
 * Q-020: somente apresentacao de DUAS leituras GET ja existentes, na
 * Operacao Viva do Preview. Nao transforma auditoria antiga em telemetria
 * atual, nao lista pedido, cliente ou payload; uma fonte falha isoladamente.
 */
async function blocoTataSomenteLeitura() {
  const [historico, fontes] = await Promise.all([
    obter("/api/historico").catch(() => null),
    obter("/api/fontes").catch(() => null),
  ]);
  const h = historico?.tata_comanda;
  const f = Array.isArray(fontes?.fontes)
    ? fontes.fontes.find((x) => x?.id === "tata_comanda_reader")
    : null;
  const seguroH = h?.disponivel === true && h?.ao_vivo === false &&
    h?.fonte === "tata_comanda_readonly_audit" &&
    h?.privacidade?.customer_pii === false && h?.privacidade?.payload_bruto === false &&
    /^\d{4}-\d{2}-\d{2}$/.test(h.data_operacional) &&
    Number.isSafeInteger(h.pedidos) && h.pedidos >= 0;
  const historicoTexto = seguroH
    ? `Auditoria agregada de ${esc(h.data_operacional)}: ${esc(h.pedidos)} pedidos registrados. Isto NAO e o movimento atual da loja.`
    : "Historico de pedidos indisponivel ou sem comprovacao agregada. Nao significa zero pedidos.";
  const seguroF = f?.privacidade?.customer_pii === false &&
    f?.privacidade?.identificador_de_pedido === false &&
    f?.privacidade?.texto_bruto_de_erro === false &&
    ["saudavel", "parcial", "stale", "indisponivel"].includes(f.estado);
  const fonteTexto = seguroF
    ? f.configurada === true
      ? `Estado avaliado: ${esc(f.estado)}; verificacao em ${esc(f.avaliado_em)}. O relogio so e comparavel na maquina do leitor.`
      : "Leitor nao configurado neste ambiente. Saude operacional nao observada."
    : "Saude do leitor indisponivel. Nao foi possivel verificar seu progresso.";
  const estadoFonte = seguroF && f.configurada === true ? f.estado : "indisponivel";
  return `<section class="secao" data-q020="leitura-tata">
    <h2 class="secao__titulo">Realidade TATA · somente leitura</h2>
    <p class="secao__sub">Historico agregado e saude do leitor sao evidencias DIFERENTES. Nenhum comando, pedido individual ou diagnostico de producao e gerado aqui.</p>
    <div class="grade" data-colunas="2">
      <article class="cartao"><h3 class="cartao__nome">Pedidos historicos</h3>
        <p class="campo__valor">${historicoTexto}</p>
        ${selo({ estado: seguroH ? "parcial" : "indisponivel" })}
      </article>
      <article class="cartao"><h3 class="cartao__nome">Saude do leitor TATA</h3>
        <p class="campo__valor">${fonteTexto}</p>
        ${selo({ estado: estadoFonte })}
      </article>
    </div></section>`;
}

/* ------------------------------------------------------------------ *
 * Navegacao
 * ------------------------------------------------------------------ */

function itemNav(m, rota) {
  const atual = m.rota === rota ? ' aria-current="page"' : "";
  const futuro = m.disponibilidade === "futuro";
  return `<li><a class="nav-item" href="#${esc(m.rota)}"${atual} data-disponibilidade="${esc(
    m.disponibilidade,
  )}"><span class="nav-item__icone">${icone(m.icone)}</span><span class="nav-item__texto"><span class="nav-item__nome">${esc(
    m.nome,
  )}</span><span class="nav-item__descricao">${esc(m.descricao)}</span>${
    futuro ? `<span class="linha-selos">${selo({ estado: m.estado })}</span>` : ""
  }</span></a></li>`;
}

function desenharNavegacao(rota) {
  const { grupos, modulos } = estado.navegacao;
  $("#navPrincipal").innerHTML = grupos
    .map((g) => {
      const doGrupo = modulos.filter((m) => m.grupo === g.id);
      if (doGrupo.length === 0) return "";
      return `<div class="nav-grupo"><h2 class="nav-grupo__titulo">${esc(
        g.nome,
      )}</h2><p class="nav-grupo__descricao">${esc(
        g.descricao,
      )}</p><ul class="nav-lista">${doGrupo
        .map((m) => itemNav(m, rota))
        .join("")}</ul></div>`;
    })
    .join("");


  // Caixa: top-level link only. Financial service is never served by this Worker.
  if (String(estado.unidade || "").toUpperCase() === "ITAIM") {
    $("#navPrincipal").insertAdjacentHTML("beforeend", "<div class=\"nav-grupo\"><h2 class=\"nav-grupo__titulo\">Financeiro</h2><ul class=\"nav-lista\"><li><a class=\"nav-item\" href=\"http://127.0.0.1:19009/app\" target=\"_blank\" rel=\"noopener noreferrer\" referrerpolicy=\"no-referrer\"><span class=\"nav-item__icone\" aria-hidden=\"true\">&#128274;</span><span class=\"nav-item__texto\"><span class=\"nav-item__nome\">TATÁ Caixa</span><span class=\"nav-item__descricao\">Somente no computador autorizado</span></span></a></li></ul></div>");
  }

  // Mobile: so os implementados. Modulo futuro nao ocupa dedo de quem opera.
  $("#navMobile").innerHTML = modulos
    .filter((m) => m.disponibilidade === "implementado")
    .map(
      (m) =>
        `<a class="nav-mobile__item" href="#${esc(m.rota)}"${
          m.rota === rota ? ' aria-current="page"' : ""
        }>${icone(m.icone, 18)}<span>${esc(m.nome)}</span></a>`,
    )
    .join("");
}

function desenharUnidades() {
  const sel = $("#seletorUnidade");
  sel.innerHTML = estado.navegacao.unidades
    .map((u) => `<option value="${esc(u.unit_id)}">${esc(u.nome)}</option>`)
    .join("");
  sel.value = estado.unidade;
  atualizarUnidadeVisivel();
  sel.addEventListener("change", () => {
    estado.unidade = sel.value;
    atualizarUnidadeVisivel();
    // A troca de unidade PRESERVA o contexto: a mesma rota e redesenhada.
    desenhar(estado.rotaAtual, { preservandoContexto: true });
  });
}

function atualizarUnidadeVisivel() {
  const u = estado.navegacao.unidades.find((x) => x.unit_id === estado.unidade);
  $("#unidadeAtiva").textContent = u
    ? `Unidade ativa · ${u.unit_id} · ${u.praca}`
    : "Unidade ativa · nao selecionada";
}

/**
 * A MOLDURA (selo do shell e unidade ativa) diz a origem do que a tela mostra
 * em PRIMEIRO PLANO. Sobre a leitura do servidor, "SOMENTE DEMONSTRACAO" e
 * "unidade ativa: demo-unit" eram a moldura desmentindo a tela (2026-10-09).
 */
const PROCEDENCIAS = ["real", "simulado", "controle", "controle_positivo_sintetico"];

function desenharMoldura(rota, vm) {
  const l = rota === "/entregas" && vm && vm.leitura && vm.leitura.disponivel === true ? vm.leitura : null;
  const sel = $("#seletorUnidade");
  $("#faixaAmbiente").textContent = "HOMOLOGAÇÃO · PEDIDOS FICTÍCIOS · SEM AÇÕES NO IFOOD";
  if (vm?.home_operacional) {
    $("#conexaoShell").innerHTML = selos([{ estado: vm.operacao_ifood?.disponivel ? "parcial" : "indisponivel" }]);
    sel.hidden = true;
    $("#unidadeAtiva").textContent = "Unidade da leitura · Itaim";
    return;
  }
  // Copiloto mistura proposta de demonstracao com leitura PARCIAL do servidor.
  // Nunca rotular essa composicao "SOMENTE DEMONSTRACAO" quando ha fatos lidos.
  const compartilhada = rota === "/copiloto" ? vm?.entregas_observadas : null;
  if (compartilhada?.estado === "observado" && compartilhada.fonte === "platform.event_log"
      && Array.isArray(compartilhada.grupos) && compartilhada.grupos.length > 0) {
    const modos = [...new Set(compartilhada.grupos.map((g) =>
      ({ real: "real", simulated: "simulado", control: "controle" })[g.source_mode] || "indisponivel"))];
    $("#conexaoShell").innerHTML = selos([{ estado: "parcial" }, ...modos.map((estado) => ({ estado }))]);
    sel.hidden = false;
    atualizarUnidadeVisivel();
    return;
  }
  if (!l) {
    $("#conexaoShell").innerHTML = selos(estado.molduraPadrao);
    sel.hidden = false;
    atualizarUnidadeVisivel();
    return;
  }
  // O modo dos fatos lidos (real, simulado, controle). Leitura sem fato com
  // modo fica com os selos dela mesma — nunca com a demonstracao por padrao.
  const modos = l.selos.filter((s) => PROCEDENCIAS.includes(s.estado));
  $("#conexaoShell").innerHTML = selos(modos.length ? modos : l.selos);
  // O seletor escolhe a unidade da DEMONSTRACAO; a leitura filtra pelas
  // unidades que o servidor encontrou. Um controle que nao age sobre a tela sai
  // dela enquanto a leitura esta em primeiro plano.
  sel.hidden = true;
  $("#unidadeAtiva").textContent = `Unidade da leitura · ${l.unidade_selecionada ?? "todas"}`;
}

function desenharContexto(modulo, preservandoContexto) {
  const anterior = estado.rotaAnterior;
  const voltar =
    anterior && anterior !== estado.rotaAtual
      ? `<button class="contexto__voltar" type="button" id="btnVoltar">Voltar para ${esc(
          nomeDaRota(anterior),
        )}</button>`
      : "";
  $("#contexto").innerHTML =
    `<p class="contexto__trilha">DeliveryOS / ${esc(
      grupoDaRota(modulo),
    )} / ${esc(modulo ? modulo.nome : "Desconhecido")}</p>${voltar}` +
    (preservandoContexto
      ? `<p class="contexto__trilha">Contexto preservado na troca de unidade</p>`
      : "");
  const btn = $("#btnVoltar");
  if (btn) btn.addEventListener("click", () => {
    window.location.hash = anterior;
  });
}

function nomeDaRota(rota) {
  const m = estado.navegacao.modulos.find((x) => x.rota === rota);
  return m ? m.nome : rota;
}
function grupoDaRota(modulo) {
  if (!modulo) return "—";
  const g = estado.navegacao.grupos.find((x) => x.id === modulo.grupo);
  return g ? g.nome : "—";
}

/* ------------------------------------------------------------------ *
 * Roteamento
 * ------------------------------------------------------------------ */

const SUPERFICIES = {
  "/": { api: "/api/home", tela: telaHome },
  "/entregas": { api: "/api/entregas", tela: telaEntregas },
  "/operacao-viva": { api: "/api/operacao-viva", tela: telaOperacaoViva },
  "/conference-brain": { api: "/api/conference-brain", tela: telaConferenceBrain },
  "/copiloto": { api: "/api/copiloto", tela: telaCopiloto },
};

/**
 * `#/entregas?unidade=ITAIM` = rota `/entregas` + consulta. A consulta e
 * NAVEGACAO (link, compartilhavel, sobrevive a recarga), nunca estado escondido.
 */
function hashAtual() {
  const [caminho, consulta = ""] = window.location.hash.replace(/^#/, "").split("?");
  return { caminho, consulta: new URLSearchParams(consulta) };
}

function rotaDoHash() {
  const h = hashAtual().caminho;
  // A rota inicial e a HOME OPERACIONAL. Entregas deixou de ser a home: ela
  // virou home por ter sido a primeira implementada, nao por decisao de produto.
  return h && h.startsWith("/") ? h : "/";
}

/**
 * A leitura da rua se declara LEITURA: ela envelhece na tela. A idade e medida
 * desde a CHEGADA da resposta, com `performance.now()` — nunca comparando o
 * relogio deste navegador com o do servidor. As janelas vem da propria
 * superficie (as mesmas da Operacao Viva), nao deste arquivo.
 */
function ligarLeitura(alvo, opcoes) {
  clearInterval(estado.relogioDaLeitura);
  estado.relogioDaLeitura = null;
  alvo.querySelectorAll("[data-reler]").forEach((b) => b.addEventListener("click", () => relerSemApagar(alvo)));
  if (opcoes.focar) {
    const el = alvo.querySelector(opcoes.focar);
    if (el) el.focus();
  }
  const rua = alvo.querySelector('[data-territorio="rua"][data-fresca-ate-s]');
  if (!rua) return;
  const fresca = Number(rua.dataset.frescaAteS);
  const envelhecendo = Number(rua.dataset.envelhecendoAteS);
  const idade = rua.querySelector("[data-idade-da-leitura]");
  const chegou = performance.now();
  const marcar = () => {
    const s = (performance.now() - chegou) / 1000;
    if (idade) idade.textContent = s < 60 ? "lida agora" : `lida ha ${Math.floor(s / 60)} min`;
    rua.dataset.envelhecida = s >= envelhecendo ? "sim" : s >= fresca ? "envelhecendo" : "nao";
  };
  marcar();
  estado.relogioDaLeitura = setInterval(marcar, 15000);
}

/**
 * Reler SEM apagar (2026-10-09). A leitura na tela se declara — hora e idade —
 * e continua sendo o que se sabe enquanto a nova nao chega: medido, reler leva
 * 2,5 s com 100 mil fatos no log e 8 s com 300 mil. Esqueleto no lugar dela
 * seria tela morta; erro no lugar dela apagaria o que se sabia. Sem leitura na
 * tela (estado tecnico), reler e um desenho comum.
 */
async function relerSemApagar(alvo) {
  const rua = alvo.querySelector('[data-territorio="rua"][data-lida-as]');
  const aviso = rua && rua.querySelector("[data-releitura]");
  if (!aviso) {
    desenhar(estado.rotaAtual, { focar: "[data-reler]" });
    return;
  }
  if (estado.relendo) return;
  estado.relendo = true;
  const geracao = estado.geracao;
  const rota = estado.rotaAtual;
  const botoes = alvo.querySelectorAll("[data-reler]");
  // `data-relendo`, nao `aria-busy`: dentro de regiao ocupada o leitor de tela
  // pode calar mudancas — e o aviso "relendo" (regiao viva) mora nela.
  rua.dataset.relendo = "sim";
  botoes.forEach((b) => b.setAttribute("aria-disabled", "true"));
  aviso.dataset.estado = "relendo";
  aviso.textContent = " · relendo…";
  try {
    const vm = await obter(apiDaRota(rota));
    if (geracao !== estado.geracao) return; // outra tela foi desenhada no meio
    alvo.innerHTML = SUPERFICIES[rota].tela(vm);
    desenharMoldura(rota, vm);
    ligarInspetores(alvo);
    ligarLeitura(alvo, { focar: "[data-reler]" });
  } catch (e) {
    if (geracao !== estado.geracao) return;
    delete rua.dataset.relendo;
    botoes.forEach((b) => b.removeAttribute("aria-disabled"));
    aviso.dataset.estado = "falhou";
    const sobrecarga = rota === "/entregas" ? mensagemDeSobrecarga(e, true) : null;
    if (sobrecarga) {
      // A sobrecarga é explicada em linguagem operacional, mas a falha da
      // releitura e o status observado continuam explícitos. A tela mantém
      // a leitura anterior, sem inventar zero e sem expor URLs/infraestrutura.
      aviso.textContent = `Nao foi possivel ler de novo (o servidor respondeu 503). Última leitura: ${rua.dataset.lidaAs}. ${sobrecarga}`;
    } else {
      const motivo = e && e.status ? `o servidor respondeu ${e.status}` : "sem resposta do servidor";
      aviso.textContent = `Nao foi possivel ler de novo (${motivo}). Esta continua sendo a leitura das ${rua.dataset.lidaAs}, e segue envelhecendo.`;
    }
  } finally {
    if (geracao === estado.geracao) estado.relendo = false;
  }
}

function apiDaRota(rota) {
  const s = SUPERFICIES[rota];
  // A cena so viaja para a HOME, e so porque esta build e de demonstracao.
  const cena = new URLSearchParams(window.location.search).get("cena");
  let api =
    rota === "/" && cena ? `${s.api}?cena=${encodeURIComponent(cena)}` : s.api;
  const unidadeCopiloto = rota === "/copiloto" ? hashAtual().consulta.get("unidade") : null;
  const unidade = unidadeCopiloto || estado.unidade;
  if ((rota === "/operacao-viva" || rota === "/copiloto") && unidade) {
    api += `${api.includes("?") ? "&" : "?"}unit_id=${encodeURIComponent(unidade)}`;
  }
  // Relatórios da loja: o período viaja na mesma leitura do Copiloto (só totais diários; nenhum pedido individual).
  const consultaCopiloto = rota === "/copiloto" ? hashAtual().consulta : null;
  if (consultaCopiloto?.get("menu") === "relatorios") {
    api += `${api.includes("?") ? "&" : "?"}historico=1`;
    for (const k of ["historico_de", "historico_ate"]) {
      const v = consultaCopiloto.get(k);
      if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) api += `&${k}=${v}`;
    }
  }
  // Entregas filtra pela unidade DA LEITURA (as que o servidor encontrou), nao
  // pelo seletor do shell, que e de apresentacao.
  const unidadeDaLeitura = rota === "/entregas" ? hashAtual().consulta.get("unidade") : null;
  if (unidadeDaLeitura) {
    api += `${api.includes("?") ? "&" : "?"}unidade=${encodeURIComponent(unidadeDaLeitura)}`;
  }
  return api;
}

function painelMotoboysAtivo() {
  const { caminho, consulta } = hashAtual();
  return caminho === "/copiloto" && consulta.get("unidade") === "ITAIM" && consulta.get("tela") === "motoboys";
}

let travaDaTela = null;
let pedindoTravaDaTela = false;
const tvProducaoAtiva = () => {const {caminho,consulta}=hashAtual();return caminho==="/copiloto"&&consulta.get("unidade")==="ITAIM"&&consulta.get("modo")!=="fila"&&(["sushi-combinados","sushi-enrolados","cozinha-v112"].includes(consulta.get("tela"))||consulta.get("menu")==="salao"&&["tv","producao"].includes(consulta.get("salao_view")));};
const manterTelaLigada = () => (painelMotoboysAtivo()||tvProducaoAtiva()) && !document.hidden;

async function sincronizarTravaDaTela() {
  if (!manterTelaLigada()) {
    const anterior = travaDaTela;
    travaDaTela = null;
    if (anterior && !anterior.released) await anterior.release().catch(() => {});
    return;
  }
  if (pedindoTravaDaTela || (travaDaTela && !travaDaTela.released) || !navigator.wakeLock) return;
  pedindoTravaDaTela = true;
  try {
    const nova = await navigator.wakeLock.request("screen");
    if (manterTelaLigada()) travaDaTela = nova;
    else await nova.release();
  } catch {
    // O navegador pode negar a trava. O painel continua lendo normalmente.
  } finally {
    pedindoTravaDaTela = false;
  }
}

function sincronizarModoPainel() {
  const ativo = painelMotoboysAtivo();
  document.body.classList.toggle("modo-painel", ativo);
  void sincronizarTravaDaTela();
  return ativo;
}

function ligarPainelMotoboys(alvo, geracao) {
  const endpoint = apiDaRota("/copiloto") + "&pedidos=1";
  let gravadoEm = null;
  let leituraEmCurso = null;
  const mostrar = fonte => {
    alvo.innerHTML = painelDosMotoboys(fonte, Date.now());
    alvo.setAttribute("aria-busy", "false");
  };
  const atualizar = async () => {
    if (document.hidden || leituraEmCurso) return;
    void sincronizarTravaDaTela();
    const controller = new AbortController();
    leituraEmCurso = controller;
    const limite = setTimeout(() => controller.abort(), 8000);
    try {
      const { operacao_ifood: fonte } = await obter(endpoint, controller.signal);
      if (geracao !== estado.geracao) return;
      if (fonte?.disponivel && !fonte.leitura_velha && Number.isFinite(Date.parse(fonte.gravado_em))) {
        gravadoEm = fonte.gravado_em;
      }
      mostrar({ ...fonte, gravado_em: fonte?.gravado_em || gravadoEm });
    } catch {
      if (geracao === estado.geracao) mostrar({ gravado_em: gravadoEm });
    } finally {
      clearTimeout(limite);
      leituraEmCurso = null;
    }
  };
  const intervalo = setInterval(atualizar, 15000);
  const aoVoltar = evento => { if (evento.persisted) void atualizar(); };
  document.addEventListener("visibilitychange", atualizar);
  window.addEventListener("online", atualizar);
  window.addEventListener("pageshow", aoVoltar);
  estado.pollingPedidos = () => {
    clearInterval(intervalo);
    leituraEmCurso?.abort();
    document.removeEventListener("visibilitychange", atualizar);
    window.removeEventListener("online", atualizar);
    window.removeEventListener("pageshow", aoVoltar);
  };
  void atualizar();
}

function renderizarHomeItaim(vm) {
  return telaHome({ ...vm.home_operacional, operacao_ifood: vm.operacao_ifood, historico_loja: vm.historico_loja,
    rota_home: "/copiloto?unidade=ITAIM" });
}

function trocarConteudo(bloco, novo) {
  if(!bloco&&!novo)return;
  if(!bloco||!novo)throw new Error("ESTRUTURA_DE_TELA_DIVERGENTE");
  if (bloco.innerHTML === novo.innerHTML) return;
  const dobras = new Map([...bloco.querySelectorAll("details[id]")].map(d => [d.id, d.open]));
  const ativo = bloco.contains(document.activeElement) ? document.activeElement : null;
  const foco = ativo?.closest("details[id]")?.id;
  const href = ativo?.getAttribute("href");
  const chave = ativo?.dataset?.pedidoDestacado === "sim" ? ativo.dataset.pedidoGestor : null;
  bloco.replaceChildren(...novo.childNodes);
  for (const dobra of bloco.querySelectorAll("details[id]")) {
    dobra.open = dobras.get(dobra.id) ?? dobra.open;
  }
  const contexto = foco ? document.getElementById(foco) : bloco;
  const link = href && [...(contexto?.querySelectorAll("a[href]") ?? [])].find(a => a.getAttribute("href") === href);
  const pedido = chave && [...(contexto?.querySelectorAll("[data-pedido-gestor]") ?? [])].find(p => p.dataset.pedidoGestor === chave);
  if (pedido) {
    pedido.tabIndex = -1;
    pedido.dataset.pedidoDestacado = "sim";
  }
  if (ativo) {
    (link || pedido || contexto?.querySelector("summary"))?.focus({ preventScroll: true });
  }
}

function atualizarHomeItaim(alvo, vm) {
  const atual = alvo.querySelector(".org");
  const molde = document.createElement("template");
  molde.innerHTML = renderizarHomeItaim(vm).trim();
  const nova = molde.content.firstElementChild;
  const seletores = [".org-topo", ".org-palco", "[data-copiloto-ifood]", "[data-resumo-operacao]"];
  for (const seletor of seletores) {
    trocarConteudo(atual.querySelector(seletor), nova.querySelector(seletor));
  }
  atual.dataset.modo = nova.dataset.modo;
  atual.dataset.degradado = nova.dataset.degradado;
}

function ligarPedidosDoCopiloto(alvo, api, geracao, inicial) {
  if (!alvo.querySelector("[data-copiloto-ifood]")) return;
  let relendo = false;
  // Pedido de releitura que chega DURANTE uma leitura em curso (um visto, uma conferência, a volta da rede): a leitura
  // em curso começou antes dele e pode estar velha para quem pediu. Antes ele era descartado e a tela só se acertava
  // no ciclo seguinte de 15 s (medido em 21/11 no ensaio da Bancada). Agora não se perde: roda mais uma ao terminar.
  let pedidaDuranteLeitura = false;
  const homeItaim = Boolean(inicial.home_operacional);
  // Hora da última leitura que chegou inteira: a falha diz desde quando não há dado válido.
  let ultimaLeituraValida = Date.now();
  let ultimoVM = inicial;
  const horaLocal = ms => new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  const atualizar = async () => {
    if (document.hidden) return;
    void sincronizarTravaDaTela();
    if (relendo) { pedidaDuranteLeitura = true; return; }
    relendo = true;
    let vm;
    try {
      const incluiRua = homeItaim && hashAtual().consulta.get("menu") === "rua";
      const endpoint = incluiRua ? api : api + (api.includes("?") ? "&" : "?") + "pedidos=1";
      vm = await obter(endpoint, AbortSignal.timeout(8000));
      if(vm?.home_operacional||!homeItaim){ultimaLeituraValida=Date.now();ultimoVM=vm;}
    } catch {
      vm = { operacao_ifood: { disponivel: false, titulo: "Leitura do iFood indisponível",
        explicacao: "Últimos dados válidos às " + horaLocal(ultimaLeituraValida) + ". A atualização será tentada novamente em 15 s." } };
    } finally {
      relendo = false;
    }
    if (geracao !== estado.geracao) return;
    try {
      if (homeItaim) {
        // Retira a orientação atual se uma atualização falhar. A próxima leitura
        // completa repõe os sinais e o modo de operação.
        if (!vm.home_operacional) {
          const q=hashAtual().consulta;
          if(q.get("menu")==="salao"||tvProducaoAtiva()){
            const previous=ultimoVM?.home_operacional??{};
            const safe={...ultimoVM,home_operacional:{...previous,salao_operacao_v117:null,salao_etapas_v117:null,salao_reader_v120:previous.salao_reader_v120?{schema:"deliveryos-salao-observacao@1",unit:"ITAIM",status:"UNKNOWN",history:previous.salao_reader_v120.history,estudo:previous.salao_reader_v120.estudo,inteligencia:previous.salao_reader_v120.inteligencia,setorial:previous.salao_reader_v120.setorial}:null,reposicao_v112:null,operacao_ifood:{disponivel:false,titulo:"Fonte indisponível",explicacao:"Leitura atual indisponível"},previsao_turno:null},operacao_ifood:{disponivel:false}};
            atualizarHomeItaim(alvo,safe);
            const root=alvo.querySelector("[data-copiloto-ifood]");
            const notice=document.createElement("p");notice.className="sync-notice";notice.setAttribute("role","status");notice.textContent="Leitura indisponível · última resposta às "+horaLocal(ultimaLeituraValida)+" · atualização automática";root.prepend(notice);
            return;
          }
          for (const bloco of alvo.querySelectorAll(".org-palco, [data-resumo-operacao]")) bloco.hidden = true;
          const novo = document.createElement("div");
          const consulta = hashAtual().consulta;
          novo.innerHTML = ["preparo", "boqueta"].includes(consulta.get("tela"))
            ? painelDaBancada(null, "/copiloto?unidade=ITAIM", consulta) : operacaoDoIfood(vm.operacao_ifood);
          trocarConteudo(alvo.querySelector("[data-copiloto-ifood]"), novo);
          return;
        }
        for (const bloco of alvo.querySelectorAll(".org-palco, [data-resumo-operacao]")) bloco.hidden = false;
        atualizarHomeItaim(alvo, vm);
      } else {
        const novo = document.createElement("div");
        novo.innerHTML = operacaoDoIfood(vm.operacao_ifood);
        trocarConteudo(alvo.querySelector("[data-copiloto-ifood]"), novo);
      }
    } finally {
      if (pedidaDuranteLeitura) { pedidaDuranteLeitura = false; void atualizar(); }
    }
  };
  const intervalo = setInterval(atualizar, 15000);
  const restaurouPagina = evento => { if (evento.persisted) void atualizar(); };
  document.addEventListener("visibilitychange", atualizar);
  window.addEventListener("pageshow", restaurouPagina);
  window.addEventListener("online", atualizar);
  estado.pollingPedidos = () => {
    clearInterval(intervalo);
    document.removeEventListener("visibilitychange", atualizar);
    window.removeEventListener("pageshow", restaurouPagina);
    window.removeEventListener("online", atualizar);
  };
}

const posicoesDoTurno = new Map();
let ultimaConsultaDoTurno = null;

function consultaDoTurno() {
  const { consulta } = hashAtual();
  const q = new URLSearchParams(consulta);
  q.delete("produto");
  if (!q.has("menu")) q.set("menu","mapa");
  q.sort();
  return q.toString();
}
function guardarPosicaoDoTurno() {
  if (!ultimaConsultaDoTurno) return;
  const painel = document.querySelector("[data-copiloto-ifood]");
  if (painel) {
    const abertos = [...painel.querySelectorAll("details[open][id]")].map(d => d.id);
    posicoesDoTurno.delete(ultimaConsultaDoTurno);
    posicoesDoTurno.set(ultimaConsultaDoTurno, { y: window.scrollY, abertos });
    if (posicoesDoTurno.size > 24) posicoesDoTurno.delete(posicoesDoTurno.keys().next().value);
  }
  ultimaConsultaDoTurno = null;
}

function mostrarDestinoDoCopiloto(alvo) {
  ultimaConsultaDoTurno = consultaDoTurno();
  const antes = posicoesDoTurno.get(ultimaConsultaDoTurno);
  if (antes) {
    for (const id of antes.abertos) {
      const d = document.getElementById(id);
      if (d && alvo.contains(d)) d.open = true;
    }
    window.scrollTo(0, antes.y);
  }
  const consulta = hashAtual().consulta;
  const codigoDePraca = id => /^[a-z_]+$/.test(id ?? "");
  const atrasos = consulta.get("atrasos");
  const filaEmPreparo = consulta.get("fila") === "preparo";
  const praca = consulta.get("praca");
  const avisoDeDestino = texto => {
    const aviso = document.createElement("p");
    aviso.className = "org-resto__nota";
    aviso.setAttribute("role", "status");
    aviso.textContent = texto;
    alvo.querySelector(".org-topo")?.after(aviso);
  };
  if (codigoDePraca(atrasos) || filaEmPreparo) {
    const geral = codigoDePraca(atrasos) ? "dobra-ifood-atrasos" : "dobra-ifood-em-preparo";
    const filtrado = codigoDePraca(atrasos) ? `dobra-ifood-atraso-${atrasos}`
      : codigoDePraca(praca) ? `dobra-ifood-preparo-${praca}` : geral;
    const alvoFiltrado = alvo.querySelector(`#${filtrado}`);
    const destino = alvoFiltrado ?? alvo.querySelector(`#${geral}`);
    if (!alvoFiltrado) avisoDeDestino(destino ? "A praça não aparece mais nesta fila. Mostrando a lista atual."
      : "Esta fila não está disponível na leitura atual do Gestor.");
    if (destino) {
      for (let dobra = destino; dobra; dobra = dobra.parentElement.closest("details")) dobra.open = true;
      destino.querySelector("summary")?.focus({ preventScroll: true });
      destino.scrollIntoView({ block: "center" });
    }
    return;
  }
  const chave = consulta.get("pedido");
  if (!/^[a-f0-9]{64}$/.test(chave ?? "")) return;
  const pedido = alvo.querySelector(`[data-copiloto-ifood] :is(#dobra-ifood-em-preparo, #dobra-ifood-prontos, #dobra-ifood-em-entrega, #dobra-ifood-conferencia) [data-pedido-gestor="${chave}"]`);
  if (!pedido) {
    avisoDeDestino("O pedido não está disponível nas filas atuais do Gestor.");
    return;
  }
  for (let dobra = pedido.closest("details"); dobra; dobra = dobra.parentElement.closest("details")) {
    dobra.open = true;
  }
  pedido.tabIndex = -1;
  pedido.dataset.pedidoDestacado = "sim";
  pedido.focus({ preventScroll: true });
  pedido.scrollIntoView({ block: "center" });
}

async function desenhar(rota, opcoes = {}) {
  guardarPosicaoDoTurno();
  estado.pollingPedidos?.();
  estado.pollingPedidos = null;
  const geracao = ++estado.geracao;
  estado.relendo = false;
  // A unidade configurada para LEITURA PARCIAL do Copiloto nao participa das
  // cenas das demais telas. Evita rotular uma HOME de fixture como Itaim real.
  const seletor = $("#seletorUnidade");
  for (const opcao of seletor.options) {
    const unidade = estado.navegacao.unidades.find((u) => u.unit_id === opcao.value);
    if (unidade?.praca === "leitura parcial") opcao.disabled = rota !== "/copiloto";
  }
  const escolhida = estado.navegacao.unidades.find((u) => u.unit_id === estado.unidade);
  if (rota !== "/copiloto" && escolhida?.praca === "leitura parcial") {
    estado.unidade = estado.navegacao.unidades[0]?.unit_id ?? null;
    seletor.value = estado.unidade ?? "";
  }
  const alvo = $("#superficie");
  const modulo = estado.navegacao.modulos.find((m) => m.rota === rota);
  // Copiloto do Itaim: uma navegação só, a do turno (home.css, "modo-itaim"). Fora dele o shell volta inteiro.
  document.body.classList.toggle("modo-itaim", rota === "/copiloto" && hashAtual().consulta.get("unidade") === "ITAIM");
  // Painel dos entregadores (TV da loja): sem faixa nem topo do shell; a tela diz a fonte no rodapé.
  if (sincronizarModoPainel()) {
    clearInterval(estado.relogioDaLeitura);
    alvo.setAttribute("aria-busy", "true");
    alvo.innerHTML = painelDosMotoboys(null, Date.now());
    ligarPainelMotoboys(alvo, geracao);
    return;
  }
  desenharNavegacao(rota);
  desenharContexto(modulo, opcoes.preservandoContexto === true);

  if (!modulo) {
    desenharMoldura(rota, null);
    alvo.innerHTML = estadoTela(
      "vazio",
      [{ estado: "indisponivel" }],
      "Esta rota nao existe",
      "O endereco pedido nao corresponde a nenhum modulo do DeliveryOS.",
    );
    return;
  }

  if (modulo.disponibilidade === "futuro") {
    desenharMoldura(rota, null);
    alvo.innerHTML = telaModuloFuturo(modulo);
    return;
  }

  const s = SUPERFICIES[rota];
  const api = apiDaRota(rota);
  clearInterval(estado.relogioDaLeitura);
  alvo.setAttribute("aria-busy", "true");
  alvo.innerHTML = skeleton(4);
  try {
    const vm = await obter(api);
    // Q-020 e um bloco auxiliar: a fonte TATA nunca altera a VM, os estados
    // operacionais nem a autoridade temporal da Operacao Viva.
    const tata = rota === "/operacao-viva" ? await blocoTataSomenteLeitura() : "";
    // Uma resposta de rota/unidade anterior nao pode substituir o contexto atual.
    if (geracao !== estado.geracao) return;
    if (vm.home_operacional) {
      alvo.innerHTML = renderizarHomeItaim(vm);
    } else {
      const pedidosIfood = rota === "/copiloto" && vm.operacao_ifood
        ? `<div class="org" data-copiloto-ifood>${operacaoDoIfood(vm.operacao_ifood)}</div>` : "";
      alvo.innerHTML = s.tela(vm) + pedidosIfood + tata;
    }
    ligarPedidosDoCopiloto(alvo, api, geracao, vm);
    desenharMoldura(rota, vm);
    ligarInspetores(alvo);
    ligarLeitura(alvo, opcoes);
    if (vm.home_operacional) mostrarDestinoDoCopiloto(alvo);
  } catch (e) {
    if (geracao !== estado.geracao) return;
    // Falha de leitura NAO vira tela vazia: vazio significaria "nao ha nada",
    // e o que houve foi "nao consegui perguntar".
    desenharMoldura(rota, null);
    const sobrecarga = rota === "/entregas" ? mensagemDeSobrecarga(e, false) : null;
    alvo.innerHTML = estadoTela(
      "degradado",
      [{ estado: "erro_recuperavel" }],
      sobrecarga ? "Leitura temporariamente ocupada" : "Nao foi possivel ler esta superficie",
      sobrecarga ??
        `A leitura falhou (${e.message}). Isto NAO significa que nao ha nada — significa que nao foi possivel perguntar. Nada nesta tela representa o estado atual.`,
    );
  } finally {
    if (geracao === estado.geracao) alvo.setAttribute("aria-busy", "false");
  }
}

function aoTrocarRota() {
  const nova = rotaDoHash();
  // Mesma rota, outra consulta (o filtro de unidade): o foco volta ao link
  // escolhido, em vez de cair no inicio da pagina.
  const soConsulta = estado.rotaAtual === nova;
  if (estado.rotaAtual && estado.rotaAtual !== nova) {
    estado.rotaAnterior = estado.rotaAtual;
  }
  estado.rotaAtual = nova;
  fecharMenu();
  desenhar(nova, soConsulta ? { focar: `a[href="${window.location.hash.replace(/["\\]/g, "")}"]` } : {});
}

/* ------------------------------------------------------------------ *
 * Menu mobile
 * ------------------------------------------------------------------ */

function fecharMenu() {
  const nav = $("#navPrincipal");
  const btn = $("#btnMenu");
  nav.dataset.aberto = "nao";
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-label", "Abrir navegacao");
}

function ligarMenu() {
  const nav = $("#navPrincipal");
  const btn = $("#btnMenu");
  btn.addEventListener("click", () => {
    const aberto = nav.dataset.aberto === "sim";
    nav.dataset.aberto = aberto ? "nao" : "sim";
    btn.setAttribute("aria-expanded", String(!aberto));
    btn.setAttribute("aria-label", aberto ? "Abrir navegacao" : "Fechar navegacao");
    if (!aberto) {
      const primeiro = nav.querySelector(".nav-item");
      if (primeiro) primeiro.focus();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.dataset.aberto === "sim") {
      fecharMenu();
      btn.focus();
    }
  });
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

async function iniciar() {
  const painel = sincronizarModoPainel();
  const alvo = $("#superficie");
  if (painel) {
    alvo.setAttribute("aria-busy", "true");
    alvo.innerHTML = painelDosMotoboys(null, Date.now());
  }
  try {
    const limite = painel ? AbortSignal.timeout(8000) : undefined;
    const [saude, estados, navegacao] = await Promise.all([
      obter("/api/health", limite),
      obter("/api/estados", limite),
      obter("/api/navegacao", limite),
    ]);
    carregarEstados(estados.estados);
    estado.navegacao = navegacao;
    estado.unidade = navegacao.unidades[0] ? navegacao.unidades[0].unit_id : null;

    estado.faixaPadrao = saude.banner;
    $("#faixaAmbiente").textContent = estado.faixaPadrao;
    estado.molduraPadrao = [{ estado: saude.demo ? "somente_demonstracao" : "real" }];
    $("#conexaoShell").innerHTML = selos(estado.molduraPadrao);

    desenharUnidades();
    ligarMenu();
    ligarImpressao();
    ligarRelatorios();
    window.addEventListener("hashchange", aoTrocarRota);
    aoTrocarRota();
  } catch (e) {
    if (sincronizarModoPainel()) {
      alvo.setAttribute("aria-busy", "false");
      alvo.innerHTML = painelDosMotoboys(null, Date.now());
      setTimeout(iniciar, 15000);
      return;
    }
    $("#superficie").innerHTML = estadoTela(
      "degradado",
      [{ estado: "erro_bloqueante" }],
      "O Product System nao conseguiu iniciar",
      `Falha ao carregar a base da aplicacao (${e.message}). Nenhuma superficie sera desenhada, porque desenhar sem o vocabulario de estados produziria uma tela que parece correta e nao e.`,
    );
  }
}

document.addEventListener("visibilitychange", sincronizarTravaDaTela);
window.addEventListener("pageshow", sincronizarTravaDaTela);
iniciar();
