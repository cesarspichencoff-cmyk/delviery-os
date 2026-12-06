/**
 * Telas informativas da Estação Tatá (06/12/2026): Sushi 1 · Sushi 2 · Sushi 3 · Cozinha 1 · Motoboys.
 *
 * Smart TV sem teclado, mouse ou toque: a tela se instala uma vez pelo link com o código dela
 * (…/tv#t=XXXX-XXXX-XXXX-XXXX), guarda o código no próprio aparelho e limpa o endereço. Daí em diante só lê.
 * O servidor sabe qual praça é pelo código; a TV não escolhe nada. Nenhum botão, nenhuma função administrativa,
 * nenhum dado de cliente (o servidor só entrega as projeções sem cliente: production_tv, motoboys_tv, salão sem atores).
 *
 * O desenho é o da TV passiva que já existe (refino-20261201/adapter.js → tv-passiva.js / tv-motoboys-publica.js).
 * O instante de avaliação é o do SERVIDOR (server_now + tempo decorrido no aparelho): relógio errado da TV não apaga
 * nem "rejuvenesce" a leitura. Sem rede, a última leitura envelhece na tela e a própria TV passiva diz
 * "Sem leitura atual"; a faixa de conexão diz há quanto tempo, e a TV tenta de novo sozinha (5 s → 60 s).
 */
import { createRefinedTV } from "./surfaces/refino-20261201/adapter.js";
import { extractHistoricalReference } from "./surfaces/anticipation-r29.js";
import { comLente } from "./surfaces/relogio-leitura.js";

export const CHAVE_TOKEN = "tata-tv-codigo";
export const normalizarCodigo = x => String(x ?? "").toUpperCase().replace(/[^A-Z2-7]/g, "");

/** Lê o código do fragmento (instalação) ou do aparelho; nunca da query (não vai a log de servidor). */
export function codigoDaTela(loc, armazenamento, historico) {
  const frag = new URLSearchParams(String(loc.hash ?? "").replace(/^#/, ""));
  const novo = normalizarCodigo(frag.get("t"));
  if (novo.length === 16) {
    try { armazenamento.setItem(CHAVE_TOKEN, novo); } catch {}
    try { historico.replaceState(null, "", loc.pathname); } catch {}
    return novo;
  }
  let salvo = null; try { salvo = normalizarCodigo(armazenamento.getItem(CHAVE_TOKEN)); } catch {}
  return salvo && salvo.length === 16 ? salvo : null;
}

/** Próxima espera depois de uma falha: 5 s, 10 s, 20 s, 40 s, 60 s, 60 s… */
export const espera = falhas => Math.min(60000, 5000 * 2 ** Math.max(0, falhas - 1));

export function montarTV({ doc = document, janela = window, request = (...a) => janela.fetch(...a), agoraMonotonico = () => janela.performance.now(), intervalo = 1000 } = {}) {
  const raiz = doc.getElementById("tv"), faixa = doc.getElementById("tv-conexao");
  const codigo = codigoDaTela(janela.location, janela.localStorage, janela.history);
  const tv = createRefinedTV();
  let ultimo = null, falhas = 0, desde = null, modo = null, timer = null, recusada = false;
  const dizer = t => { faixa.textContent = t; faixa.hidden = !t; };
  if (!codigo) { raiz.innerHTML = '<p class="tv-instalar">Tela não instalada.<br>Abra o link desta tela, com o código dela.</p>'; return null; }
  const agoraServidor = () => ultimo ? ultimo.server_now + (agoraMonotonico() - ultimo.recebido) : null;
  function desenhar() {
    if (!ultimo) return;
    const t = agoraServidor();
    comLente(Math.round(t), () => tv.draw(raiz, modo, ultimo.v, extractHistoricalReference(ultimo.v, t), Math.round(t)));
    if (desde !== null) { const min = Math.floor((agoraMonotonico() - desde) / 60000); dizer("Sem conexão" + (min ? " há " + min + " min" : "") + " · tentando de novo"); }
  }
  async function ler() {
    if (recusada) return;
    try {
      const r = await request("/api/tv/quadro", { headers: { Authorization: "Bearer " + codigo, Accept: "application/json" }, cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(10000) });
      if (r.status === 401 || r.status === 403) { recusada = true; raiz.innerHTML = '<p class="tv-instalar">Código desta tela não aceito.<br>Peça ao gerente o link novo desta tela.</p>'; dizer(""); return; }
      const b = await r.json();
      if (b?.schema !== "tata-tv-quadro@1" || !Number.isSafeInteger(b.server_now) || typeof b.mode !== "string") throw new Error("resposta inválida");
      modo = b.mode; ultimo = { ...b, recebido: agoraMonotonico() }; falhas = 0; desde = null; dizer("");
      doc.title = "Tatá · " + b.titulo;
    } catch {
      falhas++; if (desde === null) desde = agoraMonotonico();
    } finally {
      if (!recusada) { janela.clearTimeout(timer); timer = janela.setTimeout(ler, falhas ? espera(falhas) : 5000); }
      desenhar();
    }
  }
  // Tela acordada (quando o navegador da TV permite) e releitura imediata quando a rede volta.
  const acordar = async () => { try { if (doc.visibilityState === "visible") await janela.navigator.wakeLock?.request("screen"); } catch {} };
  doc.addEventListener("visibilitychange", () => { void acordar(); if (doc.visibilityState === "visible") { janela.clearTimeout(timer); void ler(); } });
  janela.addEventListener("online", () => { janela.clearTimeout(timer); void ler(); });
  void acordar();
  // Recarrega a página a cada 6 h, só com a conexão boa: código novo publicado chega sem ninguém tocar na TV.
  const inicio = agoraMonotonico();
  janela.setInterval(() => { if (desde === null && agoraMonotonico() - inicio > 6 * 3600e3) janela.location.reload(); }, 60000);
  janela.setInterval(desenhar, intervalo);
  void ler();
  return { ler, desenhar, estado: () => ({ modo, falhas, desde, recusada }) };
}

if (typeof document !== "undefined" && document.getElementById("tv")) montarTV();
