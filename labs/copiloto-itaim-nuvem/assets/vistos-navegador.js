/**
 * Vistos da Boqueta — o lado do navegador (Q-036, laboratório, 21/11/2026). Instala `__copilotoVistos`, que o painel da
 * Bancada consulta para saber se uma parte foi recebida e usa para registrar um visto. Contrato e projeção:
 * `surfaces/vistos-bancada-itaim.js` (o `trabalho_praca_observado@1` do catálogo canônico).
 *
 * Modos:
 *   - "aba" (padrão, uso real hoje): o log desta aba em sessionStorage. Sobrevive à recarga da página; nenhum outro
 *     aparelho o vê, e a tela diz isso.
 *   - "laboratorio": só quando o lançador de laboratório instala `__copilotoLaboratorioBancada` (nunca por endereço
 *     nem por parâmetro). Log append-only SIMULADO no ledger sombra, compartilhado entre aparelhos; fonte "fixture:".
 *   - produção compartilhada: o portão confiável do gesto de bancada no servidor — BLOQUEADO até a decisão do César.
 *
 * Autoria: um pseudônimo por aparelho (nunca IMEI, MAC ou nome). O conteúdo da parte vai só como hash: o texto da
 * observação não sai da tela. Sem rede, o visto fica na fila e é reenviado com a MESMA chave (idempotente).
 */
import { anexar, eventoDeVisto, FONTE_DA_ABA, FONTE_LABORATORIO, projetarVistos, proximaRevisao, situacaoDaParte, vistosSuperados } from "./surfaces/vistos-bancada-itaim.js";
import { versaoDoTexto } from "./surfaces/busca-itaim.js";

const CHAVE_LOG = "copiloto-itaim-vistos-v1";
const CHAVE_PENDENTES = "copiloto-itaim-vistos-pendentes-v1";
const CHAVE_INVALIDADAS = "copiloto-itaim-vistos-invalidados-v1";
const CHAVE_CONFLITOS = "copiloto-itaim-vistos-conflitos-v1";
const CHAVE_APARELHO = "copiloto-itaim-aparelho";
const LEITURA_MS = 4000;

const ler = (armazem, chave, padrao) => { try { const v = JSON.parse(armazem.getItem(chave) ?? "null"); return v ?? padrao; } catch { return padrao; } };
const gravar = (armazem, chave, valor) => { try { armazem.setItem(chave, JSON.stringify(valor)); return true; } catch { return false; } };

export function ligarVistos(janela = window) {
  const lab = typeof janela.__copilotoLaboratorioBancada === "string" ? janela.__copilotoLaboratorioBancada : null;
  const unidade = new URLSearchParams(janela.location.hash.split("?")[1] ?? "").get("unidade") || "ITAIM";
  const fonte = lab ? FONTE_LABORATORIO : FONTE_DA_ABA;
  let aparelho = ler(janela.localStorage, CHAVE_APARELHO, null);
  if (!/^ap-[a-z0-9]{6,24}$/.test(aparelho ?? "")) {
    aparelho = "ap-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    gravar(janela.localStorage, CHAVE_APARELHO, aparelho);
  }
  let log = ler(janela.sessionStorage, CHAVE_LOG, []);
  let pendentes = ler(janela.sessionStorage, CHAVE_PENDENTES, []);
  const invalidadas = new Map(ler(janela.sessionStorage, CHAVE_INVALIDADAS, []));
  const recusas = new Map();
  const conflitos = new Set(ler(janela.sessionStorage, CHAVE_CONFLITOS, []));
  let ultimoSeq = log.reduce((m, e) => Math.max(m, e.log_seq ?? 0), 0);
  let semConexao = false;
  const persistir = () => {
    gravar(janela.sessionStorage, CHAVE_LOG, log.slice(-3000));
    gravar(janela.sessionStorage, CHAVE_PENDENTES, pendentes);
    gravar(janela.sessionStorage, CHAVE_INVALIDADAS, [...invalidadas].slice(-3000));
    gravar(janela.sessionStorage, CHAVE_CONFLITOS, [...conflitos]);
  };
  // O app relê e redesenha no evento "online" (app.js); é o mesmo caminho de quando a rede volta.
  const redesenhar = () => janela.dispatchEvent(new janela.Event("online"));

  function projecao() {
    // O que ainda não voltou do log entra por último: é observação deste aparelho, dita como "enviando".
    const extra = pendentes.map((e, i) => ({ ...e, log_seq: ultimoSeq + 1 + i }));
    return projetarVistos([...log, ...extra], { unidade, fontes: [fonte] });
  }

  async function enviarPendentes() {
    if (!lab || !pendentes.length) return;
    for (const e of [...pendentes]) {
      if (!pendentes.includes(e)) continue; // descartado por um conflito acima
      let recibo;
      try {
        const r = await janela.fetch(lab + "/eventos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(e), signal: janela.AbortSignal?.timeout?.(5000) });
        recibo = await r.json();
        semConexao = false;
      } catch { semConexao = true; break; } // sem rede ou sem resposta: fica na fila e volta com a MESMA chave
      // gravado / duplicata: o log tem o fato. conflito: o log tem outro fato com a mesma chave — vale o do log.
      // recusado: sai da fila, e a tela diz que o visto não valeu.
      const parteId = e.payload.pedido_id + "/" + e.payload.praca_id;
      if (recibo.tipo === "recusado") recusas.set(parteId, recibo.motivo ?? "recusado");
      // Conflito = outro aparelho já gravou ESTA transição (mesma revisão, mesmo estado). Sozinha, é concordância. Mas se
      // este aparelho seguiu mexendo na parte, os passos seguintes partiram de uma base que não era a do log: saem da
      // fila e a parte pede conferência aqui, em vez de um lado vencer em silêncio.
      if (recibo.tipo === "conflito") {
        const depois = pendentes.filter(x => x.payload.trabalho_id === e.payload.trabalho_id && x.payload.source_revision > e.payload.source_revision);
        if (depois.length) { conflitos.add(parteId); pendentes = pendentes.filter(x => !depois.includes(x)); }
      }
      if (["gravado", "duplicata_identica", "conflito", "recusado"].includes(recibo.tipo)) pendentes = pendentes.filter(x => x.event_id !== e.event_id);
    }
    persistir();
  }

  async function lerDoLog() {
    if (!lab) return;
    try {
      const r = await janela.fetch(lab + "/eventos?unidade=" + encodeURIComponent(unidade) + "&desde=" + ultimoSeq, { signal: janela.AbortSignal?.timeout?.(5000) });
      const { eventos } = await r.json();
      const novos = (eventos ?? []).filter(e => Number.isSafeInteger(e.log_seq) && e.log_seq > ultimoSeq);
      if (!novos.length) return;
      log = [...log, ...novos];
      ultimoSeq = novos.reduce((m, e) => Math.max(m, e.log_seq), ultimoSeq);
      // Só sai da fila o que é DESTE aparelho e já está no log. A mesma chave gravada por outro aparelho não prova que o
      // nosso passo chegou: ele segue para o envio, e o recibo de conflito diz se a base divergiu.
      pendentes = pendentes.filter(p => !novos.some(n => n.event_id === p.event_id && n.terminal_opaco === p.terminal_opaco && n.occurred_at === p.occurred_at));
      persistir();
      redesenhar();
    } catch { semConexao = true; }
  }
  const ciclo = () => enviarPendentes().then(lerDoLog);

  const api = {
    modo: lab ? "laboratorio" : "aba",
    aparelho,
    get descricao() {
      if (!lab) return "Os vistos ficam nesta aba (recarregar não apaga); outros aparelhos não os veem.";
      return "SIMULAÇÃO de laboratório: vistos compartilhados entre aparelhos por um log de eventos." +
        (semConexao || pendentes.length ? " " + pendentes.length + " visto(s) deste aparelho aguardando o log." : "");
    },
    situacao(parteId, assinaturaTexto) {
      const hash = versaoDoTexto(assinaturaTexto);
      const proj = projecao();
      let mudou = false;
      for (const [id, rev] of vistosSuperados(proj, parteId, hash)) if ((invalidadas.get(id) ?? 0) < rev) { invalidadas.set(id, rev); mudou = true; }
      if (mudou) persistir();
      const s = conflitos.has(parteId) ? { recebida: false, estado: "conflito", revisao: 0 } : situacaoDaParte(proj, parteId, hash, { invalidadas });
      const [chave, praca] = parteId.split("/");
      return { ...s, pendente: pendentes.some(e => e.payload.pedido_id === chave && e.payload.praca_id === praca), recusa: recusas.get(parteId) ?? null };
    },
    /** `acao` vem do que a pessoa VIU no botão ("receber" ou "desfazer"), nunca de inverter o estado às cegas. */
    registrar({ acao, parteId, assinaturaTexto, quantidade = null, agora = Date.now() }) {
      const [chave, praca] = parteId.split("/");
      const hash = versaoDoTexto(assinaturaTexto);
      recusas.delete(parteId);
      conflitos.delete(parteId); // conferir de novo e dar o visto resolve, a partir do que o log diz agora
      const e = eventoDeVisto({ acao, unidade, chave, praca, assinatura: hash, quantidade, revisao: proximaRevisao(projecao(), parteId, hash),
        ocorrido_em: agora, fonte, terminal: aparelho });
      if (lab) { pendentes.push(e); persistir(); void ciclo(); return e; }
      const r = anexar(log, e, { unidade, fontes: [fonte] });
      if (r.tipo === "recusado") recusas.set(parteId, r.motivo);
      if (r.tipo === "gravado") { ultimoSeq = Math.max(ultimoSeq, r.log_seq); persistir(); }
      return e;
    },
  };
  janela.__copilotoVistos = api;
  if (lab) {
    janela.setInterval(() => { if (!janela.document.hidden) void ciclo(); }, LEITURA_MS);
    janela.addEventListener("online", () => { void enviarPendentes(); });
    void ciclo();
  }
  return api;
}

if (typeof window !== "undefined" && typeof document !== "undefined") ligarVistos(window);
