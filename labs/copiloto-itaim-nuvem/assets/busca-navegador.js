/**
 * Busca do Copiloto do Itaim — o lado do navegador (21/11/2026). Tudo por delegação no documento, para sobreviver à
 * troca do conteúdo a cada atualização de 15 s; nada aqui lê ou escreve pedido fora da leitura que a tela já tem.
 *
 * - Enter na busca vai para `menu=busca&q=…&abrir=1`; se um único pedido bate, a tela abre a ficha e o endereço passa a
 *   `ficha=<chave>` (a atualização reabre a MESMA ficha; uma coincidência que apareça depois não troca de pedido).
 * - Digitar fora de um campo (ou um leitor de código, que "digita" e manda Enter) leva à busca sem perder tecla.
 * - O que está sendo digitado e o foco sobrevivem à atualização periódica (`data-manter`).
 * - Marca de observação conferida: desta tela (localStorage), presa à versão do texto, some em 16 h.
 * - Voz: apertar para falar, pt-BR, só com reconhecimento LOCAL e só numa máquina ligada de propósito (`voz=local`):
 *   no Chromium do laboratório o modo local derrubou a aba, e o modo em nuvem mandaria o áudio da loja para fora
 *   (decisão do César, Q-032). Desligada, nenhuma API de fala é tocada. O teclado sempre funciona.
 */
import { lerFala } from "./surfaces/voz-itaim.js";

const CHAVE_MARCAS = "copiloto-itaim-marcas-v1";
const CHAVE_VOZ = "copiloto-itaim-voz";
const VALIDADE_MARCA_MS = 16 * 3600_000;
const ESPERA_DO_CAMPO_MS = 4000;
const ESCUTA_MAXIMA_MS = 8000;

export function lojaDeMarcas(janela) {
  const ler = () => {
    try {
      const xs = JSON.parse(janela.localStorage.getItem(CHAVE_MARCAS) ?? "[]");
      const agora = Date.now();
      return Array.isArray(xs) ? xs.filter(m => m && typeof m.chave === "string" && typeof m.lugar === "string" &&
        typeof m.versao === "string" && Number.isFinite(m.em) && agora - m.em < VALIDADE_MARCA_MS) : [];
    } catch { return []; }
  };
  const gravar = xs => { try { janela.localStorage.setItem(CHAVE_MARCAS, JSON.stringify(xs.slice(-500))); return true; } catch { return false; } };
  return {
    ler,
    conferir(chave, lugar, versao) { const xs = ler().filter(m => !(m.chave === chave && m.lugar === lugar)); xs.push({ chave, lugar, versao, em: Date.now() }); return gravar(xs); },
    apagar(chave, lugar) { return gravar(ler().filter(m => !(m.chave === chave && m.lugar === lugar))); },
  };
}

const CHAVE_BUSCAS = "copiloto-itaim-buscas-v1";
/**
 * O que a busca aprende NESTA tela, por dia de São Paulo: quantas buscas falharam por FORMATO e quantos "parecidos"
 * foram abertos. Nunca o número nem o texto digitado (21/11).
 */
export function lojaDeBuscas(janela) {
  const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const vazio = () => ({ dia: hoje(), falhas: {}, aceitos: 0 });
  const ler = () => {
    try { const x = JSON.parse(janela.localStorage.getItem(CHAVE_BUSCAS) ?? "null"); return x?.dia === hoje() && x.falhas ? x : vazio(); } catch { return vazio(); }
  };
  const gravar = x => { try { janela.localStorage.setItem(CHAVE_BUSCAS, JSON.stringify(x)); } catch { /* armazenamento bloqueado */ } };
  return {
    falhou(formato) { const x = ler(); x.falhas[formato] = (x.falhas[formato] ?? 0) + 1; gravar(x); },
    aceitou() { const x = ler(); x.aceitos++; gravar(x); },
    resumo() {
      const x = ler();
      const porFormato = Object.entries(x.falhas).sort((a, b) => b[1] - a[1]);
      return { falhas: porFormato.reduce((s, [, n]) => s + n, 0), porFormato, parecidosAceitos: x.aceitos };
    },
  };
}

function hashItaim(janela) {
  const [caminho, busca = ""] = janela.location.hash.replace(/^#/, "").split("?");
  return { caminho, consulta: new URLSearchParams(busca) };
}

/** Vai para outra consulta do Copiloto mantendo a unidade. `substituir` não cria histórico nem redesenha. */
function irPara(janela, campos, { substituir = false } = {}) {
  const { caminho, consulta } = hashItaim(janela);
  const nova = new URLSearchParams();
  if (consulta.get("unidade")) nova.set("unidade", consulta.get("unidade"));
  for (const [k, v] of Object.entries(campos)) if (v != null && v !== "") nova.set(k, v);
  const hash = "#" + (caminho || "/copiloto") + "?" + nova.toString();
  if (substituir) janela.history.replaceState(janela.history.state, "", hash);
  else janela.location.hash = hash;
}

const editavel = el => Boolean(el?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']"));

export function ligarBusca(doc = document, janela = window) {
  const marcas = lojaDeMarcas(janela);
  janela.__copilotoMarcas = { ler: marcas.ler };
  const buscas = lojaDeBuscas(janela);
  janela.__copilotoBuscas = { resumo: buscas.resumo };
  let ultimaFalhaContada = null;
  let pendente = { texto: "", enter: false, desde: 0 };
  let ativo = null;
  let fala = null;
  let vozEstado = null;
  let focarResultado = false;

  /* -------- busca: Enter, abrir direto, ficha presa à chave -------- */
  doc.addEventListener("submit", e => {
    const form = e.target instanceof janela.Element ? e.target.closest("form[data-busca], form[data-busca-bancada]") : null;
    if (!form) return;
    e.preventDefault();
    const q = String(form.elements.namedItem("q")?.value ?? "").trim().slice(0, 120);
    // Bancada (Preparo/Boqueta): a busca filtra a própria tela, mantendo a tela e a praça escolhidas.
    if (form.hasAttribute("data-busca-bancada")) {
      const atual = hashItaim(janela).consulta;
      irPara(janela, { tela: atual.get("tela"), praca: atual.get("praca"), q });
      return;
    }
    irPara(janela, q ? { menu: "busca", q, abrir: "1" } : { menu: "busca" });
  });

  function depoisDoDesenho() {
    const { consulta } = hashItaim(janela);
    if (consulta.get("menu") === "busca" && consulta.get("abrir") === "1") {
      const ficha = doc.querySelector("[data-copiloto-ifood] [data-ficha-obs][data-chave]")?.dataset.chave;
      const pagina = doc.querySelector("[data-copiloto-ifood] form[data-busca]");
      if (ficha || pagina) {
        const campos = Object.fromEntries(consulta);
        delete campos.abrir; delete campos.unidade;
        if (ficha) campos.ficha = ficha;
        irPara(janela, campos, { substituir: true });
      }
    }
    // Busca sem resultado: conta UMA vez por consulta (a atualização de 15 s redesenha a mesma tela e não conta de novo).
    const falha = doc.querySelector("[data-copiloto-ifood] [data-busca-sem-resultado]");
    const q = consulta.get("menu") === "busca" ? consulta.get("q") : null;
    if (falha && q && ultimaFalhaContada !== q) { ultimaFalhaContada = q; buscas.falhou(falha.dataset.formato || "outro"); }
    if (!falha && q !== ultimaFalhaContada) ultimaFalhaContada = null;
    restaurarCampo();
    aplicarPendente();
    if (focarResultado) {
      const primeiro = doc.querySelector("[data-copiloto-ifood] .busca__resultados a.turno-pedido");
      if (primeiro) { focarResultado = false; primeiro.focus({ preventScroll: false }); }
    }
    mostrarVoz();
  }

  /* -------- digitar fora do campo, leitor de código -------- */
  function aplicarPendente() {
    if (!pendente.texto) return;
    if (Date.now() - pendente.desde > ESPERA_DO_CAMPO_MS) { pendente = { texto: "", enter: false, desde: 0 }; return; }
    const campo = doc.getElementById("busca-q");
    if (!campo) return;
    campo.value = pendente.texto;
    campo.focus({ preventScroll: true });
    campo.setSelectionRange?.(campo.value.length, campo.value.length);
    const enviar = pendente.enter;
    pendente = { texto: "", enter: false, desde: 0 };
    ativo = registro(campo);
    if (enviar) campo.form?.requestSubmit();
  }

  doc.addEventListener("keydown", e => {
    if (!doc.body?.classList.contains("modo-itaim") || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const tela = hashItaim(janela).consulta.get("tela");
    if (editavel(e.target) || tela === "motoboys") return;
    if (e.key === "Enter" && pendente.texto) { e.preventDefault(); pendente.enter = true; aplicarPendente(); return; }
    if (e.key.length !== 1 || !/^[0-9a-zA-Z#]$/.test(e.key)) return;
    // Na bancada (Preparo/Boqueta) o campo mora no cabeçalho da própria tela: o leitor de código cai nele.
    const campo = tela ? doc.querySelector("form[data-busca-bancada] input[name=q]") : doc.getElementById("busca-q");
    if (tela && !campo) return;
    e.preventDefault();
    if (campo && !pendente.texto) {
      // Fora do campo, a primeira tecla começa uma busca NOVA: o leitor de código não pode emendar na anterior.
      campo.focus({ preventScroll: true });
      campo.value = e.key;
      campo.setSelectionRange?.(campo.value.length, campo.value.length);
      ativo = registro(campo);
      return;
    }
    if (!pendente.texto) irPara(janela, { menu: "busca" });
    pendente = { texto: pendente.texto + e.key, enter: false, desde: Date.now() };
    aplicarPendente();
  });

  /* -------- o que está sendo digitado sobrevive à atualização -------- */
  function registro(el) {
    return { id: el.dataset.manter, el, valor: el.tagName === "INPUT" ? el.value : null, ini: el.selectionStart ?? null, fim: el.selectionEnd ?? null };
  }
  doc.addEventListener("focusin", e => { const el = e.target?.closest?.("[data-manter]"); ativo = el ? registro(el) : null; });
  for (const tipo of ["input", "keyup", "mouseup"]) doc.addEventListener(tipo, e => {
    const el = e.target?.closest?.("[data-manter]");
    if (el && ativo?.el === el) ativo = registro(el);
  });
  doc.addEventListener("focusout", e => {
    const el = e.target;
    janela.setTimeout(() => { if (ativo?.el === el && el.isConnected && doc.activeElement !== el) ativo = null; }, 0);
  });
  function restaurarCampo() {
    if (!ativo || ativo.el.isConnected) return;
    const novo = doc.querySelector('[data-manter="' + janela.CSS.escape(ativo.id) + '"]');
    if (!novo) { ativo = null; return; }
    if (ativo.valor != null && novo.tagName === "INPUT" && novo.value === (novo.getAttribute("value") ?? "") && novo.value !== ativo.valor) novo.value = ativo.valor;
    novo.focus({ preventScroll: true });
    if (ativo.ini != null && typeof novo.setSelectionRange === "function") { try { novo.setSelectionRange(ativo.ini, ativo.fim); } catch { /* campo sem seleção */ } }
    ativo = registro(novo);
  }

  // Um "parecido" aberto conta como acerto da sugestão (só o número de vezes).
  doc.addEventListener("click", e => {
    if (e.target instanceof janela.Element && e.target.closest("a[data-sugestao]")) buscas.aceitou();
  });

  /* -------- marca de observação conferida, desta tela -------- */
  doc.addEventListener("click", e => {
    const b = e.target instanceof janela.Element ? e.target.closest("[data-conferir-obs]") : null;
    if (!b) return;
    e.preventDefault();
    const ok = b.dataset.acao === "conferir" ? marcas.conferir(b.dataset.chave, b.dataset.lugar, b.dataset.versao) : marcas.apagar(b.dataset.chave, b.dataset.lugar);
    if (!ok) {
      b.insertAdjacentHTML("afterend", '<span class="turno-nota" role="status">Esta tela não deixou guardar a marca (armazenamento bloqueado).</span>');
      return;
    }
    // A releitura redesenha a ficha com a marca (o mesmo caminho da atualização de 15 s).
    janela.dispatchEvent(new janela.Event("online"));
  });

  /* -------- voz: apertar para falar, desligada por padrão -------- */
  // MEDIDO em 21/11 no Chromium do laboratório: SpeechRecognition.available({processLocally}) e start() com
  // processLocally=true DERRUBAM A ABA. Sem processLocally o áudio iria para a nuvem do navegador. Por isso nada de
  // voz é tocado ao carregar: só liga por chave explícita desta máquina (`voz=local` no endereço, depois do teste de
  // bancada no Chrome do caixa) e sempre com reconhecimento local. `voz=desligar` volta ao padrão. Decisão: Q-032.
  function chaveDaVoz() {
    const { consulta } = hashItaim(janela);
    const pedida = consulta.get("voz");
    if (pedida === "local" || pedida === "desligar") {
      try { if (pedida === "local") janela.localStorage.setItem(CHAVE_VOZ, "local"); else janela.localStorage.removeItem(CHAVE_VOZ); } catch { /* armazenamento bloqueado */ }
      const campos = Object.fromEntries(consulta); delete campos.voz; delete campos.unidade;
      irPara(janela, campos, { substituir: true });
    }
    try { return janela.localStorage.getItem(CHAVE_VOZ) === "local"; } catch { return false; }
  }
  function avaliarVoz() {
    const R = janela.SpeechRecognition || janela.webkitSpeechRecognition;
    if (!chaveDaVoz()) return { estado: "desligada", texto: "" };
    if (!R) return { estado: "sem_api", texto: "Voz ligada nesta máquina, mas este navegador não tem reconhecimento de fala. Use o teclado." };
    return { estado: "local", R, texto: "" };
  }
  vozEstado = avaliarVoz();
  const promessaVoz = Promise.resolve(vozEstado);
  janela.addEventListener("hashchange", () => { if (hashItaim(janela).consulta.has("voz")) { vozEstado = avaliarVoz(); mostrarVoz(); } });

  function mostrarVoz() {
    const botao = doc.querySelector("form[data-busca] [data-voz]");
    const estado = doc.querySelector("form[data-busca] [data-voz-estado]");
    if (!botao || !vozEstado) return;
    botao.hidden = vozEstado.estado !== "local";
    botao.disabled = vozEstado.estado !== "local";
    const texto = fala && Date.now() - fala.em < 15_000 ? fala.texto : vozEstado.texto;
    // Só escreve quando muda: escrever o mesmo texto já é uma mutação, e o observador voltaria aqui sem parar.
    if (estado) { estado.hidden = !texto; if (estado.textContent !== texto) estado.textContent = texto; }
  }
  function dizer(texto) { fala = { texto, em: Date.now() }; mostrarVoz(); }

  let escuta = null;
  async function comecar(botao) {
    const v = vozEstado ?? await promessaVoz;
    if (v.estado !== "local" || escuta) return;
    const rec = new v.R();
    rec.lang = "pt-BR"; rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = false;
    try { if (!("processLocally" in rec)) throw Error("local indisponível"); rec.processLocally = true; if (rec.processLocally !== true) throw Error("local indisponível"); } catch { dizer("Reconhecimento local não comprovado. Use o teclado."); return; }
    escuta = { rec, limite: janela.setTimeout(() => parar(), ESCUTA_MAXIMA_MS) };
    botao.setAttribute("aria-pressed", "true");
    dizer("Ouvindo… solte para terminar.");
    rec.onresult = ev => {
      const r = [...ev.results];
      const texto = r.map(x => x[0]?.transcript ?? "").join(" ").trim();
      const final = r.length && r.every(x => x.isFinal);
      if (!final) { dizer("Ouvindo: “" + texto + "”"); return; }
      const conf = r[0][0]?.confidence;
      const lido = lerFala(texto, Number.isFinite(conf) && conf > 0 ? conf : null);
      const campo = doc.getElementById("busca-q");
      if (!lido.confiavel || !lido.destino) {
        dizer("Ouvi “" + texto + "”. " + (lido.motivo ?? "Confira e confirme no teclado."));
        if (campo && lido.consulta) { campo.value = lido.consulta; campo.focus(); }
        return;
      }
      dizer("Entendi: " + lido.entendido + ". Toque no pedido certo para abrir.");
      focarResultado = lido.intencao === "abrir" || lido.intencao === "buscar";
      irPara(janela, lido.destino);
    };
    rec.onerror = ev => {
      const motivo = { "not-allowed": "Microfone negado neste navegador.", "service-not-allowed": "Reconhecimento de voz bloqueado neste navegador.",
        "no-speech": "Não ouvi nada.", "audio-capture": "Nenhum microfone encontrado.", "network": "Reconhecimento de voz indisponível agora.",
        "language-not-supported": "Português não disponível no reconhecimento local.", "aborted": "Escuta interrompida." }[ev.error] ?? "A voz falhou (" + ev.error + ").";
      dizer(motivo + " A busca pelo teclado continua.");
    };
    rec.onend = () => { if (escuta?.rec === rec) { janela.clearTimeout(escuta.limite); escuta = null; } botao.setAttribute("aria-pressed", "false"); };
    try { rec.start(); } catch (err) { escuta = null; dizer("A voz não começou (" + (err?.name ?? "erro") + "). Use o teclado."); }
  }
  function parar() { try { escuta?.rec.stop(); } catch { /* já parou */ } }
  doc.addEventListener("pointerdown", e => { const b = e.target?.closest?.("form[data-busca] [data-voz]"); if (b && !b.disabled) { e.preventDefault(); void comecar(b); } });
  for (const tipo of ["pointerup", "pointercancel"]) doc.addEventListener(tipo, () => { if (escuta) parar(); });
  doc.addEventListener("keydown", e => { const b = e.target?.closest?.("form[data-busca] [data-voz]"); if (b && !b.disabled && (e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); void comecar(b); } });
  doc.addEventListener("keyup", e => { if (escuta && e.target?.closest?.("form[data-busca] [data-voz]") && (e.key === " " || e.key === "Enter")) parar(); });

  new janela.MutationObserver(depoisDoDesenho).observe(doc.body, { childList: true, subtree: true });
}

if (typeof document !== "undefined" && typeof window !== "undefined") ligarBusca(document, window);
