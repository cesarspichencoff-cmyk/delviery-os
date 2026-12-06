/**
 * Ações do Copiloto do Itaim — o lado do navegador (21/11/2026). Delegação no documento, como a impressão e a busca.
 *
 * O visto e a conferência de sacolas são avaliados contra a leitura MAIS RECENTE do servidor (não a que está desenhada),
 * e depois a tela é relida pelo mesmo caminho da atualização de 15 s. O livro é desta aba.
 *
 * Adaptador: o laboratório instala o SIMULADO (window.__copilotoLaboratorio, nunca por endereço) e a tela diz SIMULAÇÃO.
 * Em uso real (06/12, missão final) o adaptador é o canal R84 (acoes-r84-navegador.js): o visto e as sacolas conferidas
 * vão ao núcleo da 5397 pelo caixa. Sem o canal conectado ou sem a sessão do dono, a capacidade fica "não autorizada"
 * e a ficha volta à operação assistida, como antes.
 */
import { criarAdaptadorR84, CONFIG_AVISO_R84 } from "./acoes-r84-navegador.js";
import { adaptadorSimulado, avisoEnviadoPeloCanal, conferirVolumes, consultarIncerto, darVisto, enviarAvisos, novoLivro } from "./surfaces/acoes-itaim.js";

export function ligarAcoes(doc = document, janela = window) {
  const livro = novoLivro();
  const lab = janela.__copilotoLaboratorio ?? null;
  // O iFood de mentira do laboratório existe desde o início (a ficha precisa saber que há capacidade) e aprende cada
  // pedido na primeira leitura em que o vê; depois disso só ele muda o próprio estado (como o iFood de verdade).
  const adaptador = lab ? adaptadorSimulado({ pedidos: [], falhas: lab.falhas ?? {} })
    : criarAdaptadorR84({ request: (...a) => janela.fetch(...a), leitura: () => leituraAtual() });
  const configAviso = lab ? lab.config ?? null : CONFIG_AVISO_R84;
  if (!lab) { void adaptador.atualizarCapacidade(); janela.setInterval(() => void adaptador.atualizarCapacidade(), 30000); }
  // Mensagens: nenhuma integração lê o chat nesta loja. Só o laboratório põe uma fonte de mentira aqui.
  const acoes = { livro, get adaptador() { return adaptador; }, simulado: Boolean(lab), mensagens: lab?.mensagens ?? { cobertura: "sem_integracao" },
    // Canal da instalação (22/11): informa o envio confirmado no chat; o livro desta aba passa a dizer "Aviso enviado".
    avisoEnviadoPeloCanal: (chave, n) => avisoEnviadoPeloCanal(livro, chave, Number(n)) };
  janela.__copilotoAcoes = acoes;
  const pedidoAtual = (o, chave) => {
    if (!o?.disponivel || o.leitura_velha || !/^[a-f0-9]{64}$/.test(chave ?? "")) return null;
    const xs = o.pedidos.filter(p => p.chave_gestor === chave);
    return xs.length === 1 && xs[0].ativo ? xs[0] : null;
  };
  async function leituraAtual() {
    const consulta = new URLSearchParams(janela.location.hash.replace(/^#/, "").split("?")[1] ?? "");
    const unidade = consulta.get("unidade") ?? "ITAIM";
    const r = await janela.fetch("/api/copiloto?unit_id=" + encodeURIComponent(unidade) + "&pedidos=1",
      { headers: { accept: "application/json" }, signal: janela.AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const o = (await r.json()).operacao_ifood;
    if (adaptador?.simulado && o?.disponivel) for (const p of o.pedidos ?? [])
      if (p.chave_gestor && !adaptador.estadoDe(p.chave_gestor)) adaptador.mudarPedido(p.chave_gestor, { etapa: p.etapa, revisao: p.revisao_gestor, modalidade: p.modalidade });
    return o;
  }
  const reler = () => janela.dispatchEvent(new janela.Event("online"));
  const avisar = (botao, texto) => {
    botao.closest("section, li")?.querySelector("[data-acao-aviso]")?.remove();
    botao.insertAdjacentHTML("afterend", '<span class="turno-nota" role="status" data-acao-aviso>' + texto.replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";") + "</span>");
  };

  // "Copiar texto" do aviso ao cliente (22/11): vale em qualquer instalação, com ou sem canal. Sem a área de
  // transferência (permissão ou navegador antigo), o texto fica selecionado para Ctrl+C — nunca some em silêncio.
  doc.addEventListener("click", async e => {
    const botao = e.target instanceof janela.Element ? e.target.closest("[data-copiar-aviso]") : null;
    const q = botao?.closest("[data-aviso-cliente]")?.querySelector("q");
    if (!q) return;
    e.preventDefault();
    const texto = q.textContent ?? "";
    let copiou = false;
    try { await janela.navigator.clipboard.writeText(texto); copiou = true; } catch {
      const faixa = doc.createRange();
      faixa.selectNodeContents(q);
      janela.getSelection()?.removeAllRanges();
      janela.getSelection()?.addRange(faixa);
    }
    botao.textContent = copiou ? "Copiado ✓" : "Texto selecionado: Ctrl+C";
    janela.setTimeout(() => { botao.textContent = "Copiar texto"; }, 2500);
  });

  doc.addEventListener("click", async e => {
    const botao = e.target instanceof janela.Element ? e.target.closest("[data-visto-pronto], [data-consultar-pronto], [data-conferir-volumes]") : null;
    if (!botao || botao.disabled || botao.dataset.ocupado === "sim") return;
    e.preventDefault();
    botao.dataset.ocupado = "sim";
    botao.setAttribute("aria-busy", "true");
    try {
      if (botao.hasAttribute("data-consultar-pronto")) {
        if (!adaptador) throw new Error("sem integração");
        await consultarIncerto(livro, botao.dataset.chaveIdem, { adaptador });
      } else {
        const o = await leituraAtual();
        if (botao.hasAttribute("data-visto-pronto")) {
          const r = await darVisto(livro, o, botao.dataset.chave, { pedidoAtual, adaptador, operador: "esta tela" });
          if (r.estado === "bloqueado" || r.estado === "nao_aplicavel") avisar(botao, r.motivo + (r.assistido ? " " + r.assistido : ""));
        } else {
          const r = conferirVolumes(livro, o, botao.dataset.chave, Number(botao.dataset.n), { pedidoAtual, operador: "esta tela" });
          if (r.estado === "fora_da_leitura") avisar(botao, "Este pedido não está mais na leitura atual.");
          else if (!lab && !adaptador.capacidade().autorizado) await enviarAvisos(livro, botao.dataset.chave, { adaptador: null, config: null });
          else await enviarAvisos(livro, botao.dataset.chave, { adaptador, config: configAviso });
        }
      }
      reler();
    } catch (err) {
      avisar(botao, "Não deu para ler o pedido agora (" + (err?.message ?? "erro") + "). Nada foi enviado; tente de novo.");
    } finally {
      delete botao.dataset.ocupado;
      botao.removeAttribute("aria-busy");
    }
  });
}

if (typeof document !== "undefined" && typeof window !== "undefined") ligarAcoes(document, window);
