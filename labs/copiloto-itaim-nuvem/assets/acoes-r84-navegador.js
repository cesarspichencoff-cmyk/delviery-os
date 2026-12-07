/**
 * Adaptador R84 da ficha do Copiloto (06/12/2026, missão final).
 *
 * O gesto que a equipe já faz na ficha — "Dar o visto: pronto no iFood" e "Conferi N sacolas" — vira uma ação no
 * Gestor do iFood pelo canal R84 que já existe: /api/actions/* (só o dono autenticado escreve), ponte assinada do
 * caixa (Ed25519) e o MESMO núcleo da 5397, que revalida loja, pedido, revisão, etapa, duplicidade e a suspensão por
 * tipo antes de o robô agir. Nenhum motor novo, nada disparado por tempo ou por previsão: só o toque de quem conferiu.
 *
 * Contrato com acoes-itaim.js (o mesmo do adaptador simulado):
 *   capacidade()                      → { autorizado, loja, acoes: { [modalidade]: acao }, motivo }   (síncrono: cache)
 *   enviar({ codigo, ... })           → { status }   2xx aceito · 4xx recusado (nada feito) · 5xx incerto
 *   consultar({ chave })              → { etapa }    pela leitura atual do Gestor
 *   enviarMensagem({ codigo, n, ...}) → { status }   aviso de N sacolas no chat do pedido
 *   consultarMensagem({ idempotencia }) → { entregue }
 *
 * Um resultado "incerto" (UNCERTAIN) não é repetido: a ficha manda conferir no Gestor; o núcleo suspende o tipo.
 */
import { ACAO_PRONTO } from "./surfaces/acoes-itaim.js";

export const FINAIS = { CONFIRMED: 200, ALREADY_READY: 200, SENT: 200, ALREADY_SENT: 200, BLOCKED: 422, UNCERTAIN: 500 };
const MOTIVO_BLOQUEIO = "O caixa recusou antes de agir (pedido mudou, já registrado, fora da etapa ou automação suspensa): nada foi feito.";

export function criarAdaptadorR84({ request = (...a) => globalThis.fetch(...a), clock = Date.now, esperar = ms => new Promise(ok => setTimeout(ok, ms)),
  aleatorio = () => globalThis.crypto.randomUUID().replaceAll("-", ""), leitura = null, capacidadeMs = 30000 } = {}) {
  let cap = { autorizado: false, loja: "ITAIM", acoes: {}, motivo: "Verificando o canal do caixa…" }, capEm = -Infinity, capVoo = null;
  const ids = new Map(); // idempotência da ficha → id R84 (consulta de resultado incerto)
  const chamar = async (rota, corpo) => {
    const r = await request("/api/actions/" + rota, { method: corpo ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json" }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), signal: AbortSignal.timeout(8000) });
    if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
    return r.json();
  };
  async function atualizarCapacidade() {
    if (capVoo) return capVoo;
    capVoo = (async () => {
      try {
        const v = await chamar("capability");
        // 07/12-p: contas da equipe (Delivery, gerência individual) recebem types ["AVISO"]: o canal envia o aviso de
        // sacolas e o Pronto fica no Gestor. Sem `types` (formato antigo) vale o de antes.
        const pronto = !Array.isArray(v.types) || v.types.includes("PRONTO");
        cap = v.enabled === true && v.unit === "ITAIM"
          ? { autorizado: true, loja: "ITAIM", acoes: pronto ? { "entrega iFood": ACAO_PRONTO, retirada: ACAO_PRONTO } : {}, motivo: null, canal: "R84", ...(pronto ? {} : { pronto_no_gestor: true }) }
          : { autorizado: false, loja: "ITAIM", acoes: {}, motivo: "O caixa não está conectado ao canal agora: faça à mão no Gestor." };
      } catch (e) {
        cap = { autorizado: false, loja: "ITAIM", acoes: {}, motivo: e?.status === 401 ? "Esta tela não tem a sessão que autoriza ações no iFood." : "Canal do caixa indisponível agora: faça à mão no Gestor." };
      } finally { capEm = clock(); capVoo = null; }
      return cap;
    })();
    return capVoo;
  }
  // Uma ação do começo ao fim: PREPARE → (caixa prova o pedido) → PREPARED → confirmação do gesto → FINAL.
  async function executar({ tipo, codigo, n = null, idempotencia }) {
    if (!/^\d{4}$/.test(String(codigo ?? ""))) return { status: 422, motivo: "pedido sem código de 4 dígitos" };
    const id = aleatorio(), pedido = { id, code: String(codigo), type: tipo, n: tipo === "AVISO" ? n : null };
    if (idempotencia) ids.set(idempotencia, id);
    // Canal ocupado por outra ação (uma de cada vez no caixa): espera a vez, sem nada autorizado.
    let p = null;
    for (let i = 0; i < 30; i++) {
      p = await chamar("prepare", pedido);
      if (p.state !== "BUSY_OR_STORE_UNAVAILABLE") break;
      await esperar(3000);
    }
    if (p.state === "BUSY_OR_STORE_UNAVAILABLE") return { status: 429, motivo: "canal do caixa ocupado; nada foi feito, tente de novo" };
    if (p.state === "INVALID") return { status: 422, motivo: "pedido recusado pelo canal" };
    if (p.state === "FINAL") return { status: FINAIS[p.result] ?? 500, motivo: p.result === "BLOCKED" ? MOTIVO_BLOQUEIO : undefined };
    // Espera o caixa provar o pedido (identidade, revisão e etapa na leitura do Gestor).
    let v = p;
    for (let i = 0; i < 45 && v.state !== "PREPARED"; i++) {
      await esperar(2000);
      try { v = await chamar("status", { id }); } catch { continue; }
      if (v.state === "FINAL") return { status: FINAIS[v.result] ?? 500, motivo: v.result === "BLOCKED" ? MOTIVO_BLOQUEIO : undefined };
      if (v.state === "EXPIRED" || v.state === "UNKNOWN") return { status: 408, motivo: "o caixa não confirmou o pedido a tempo; nada foi feito" };
    }
    if (v.state !== "PREPARED" || !v.confirmation) return { status: 408, motivo: "o caixa não confirmou o pedido a tempo; nada foi feito" };
    // A confirmação é o próprio gesto (visto de pedido inteiro / sacolas conferidas). Daqui em diante pode ter agido:
    // erro de rede vira INCERTO (exceção), nunca "nada feito".
    const c = await chamar("confirm", { id, confirmation: v.confirmation });
    if (c.state === "INVALID" || c.state === "BLOCKED") return { status: 409, motivo: "a confirmação expirou antes do caixa assumir; consulte antes de repetir" };
    for (let i = 0; i < 60; i++) {
      await esperar(2000);
      let s; try { s = await chamar("status", { id }); } catch { continue; }
      if (s.state === "FINAL") return { status: FINAIS[s.result] ?? 500, resultado: s.result, motivo: s.result === "BLOCKED" ? MOTIVO_BLOQUEIO : undefined };
    }
    throw new Error("sem resultado do caixa em 2 min");
  }
  return {
    canal: "R84",
    capacidade() { if (clock() - capEm > capacidadeMs) void atualizarCapacidade(); return cap; },
    atualizarCapacidade,
    async enviar({ codigo, idempotencia }) {
      if (cap.pronto_no_gestor) return { status: 422, motivo: "nesta conta o Pronto é dado no Gestor" };
      return executar({ tipo: "PRONTO", codigo, idempotencia });
    },
    async consultar({ chave }) {
      const o = leitura ? await leitura() : null;
      const xs = (o?.pedidos ?? []).filter(p => p.chave_gestor === chave);
      if (!o?.disponivel || o.leitura_velha || xs.length !== 1) throw new Error("sem leitura atual do pedido");
      return { etapa: xs[0].etapa };
    },
    async enviarMensagem({ codigo, n, idempotencia, correcao = false }) {
      if (correcao) return { status: 422, motivo: "correção sem texto aprovado: avise o cliente à mão" };
      if (!Number.isInteger(n) || n < 2 || n > 9) return { status: 422, motivo: "contagem inválida" };
      return executar({ tipo: "AVISO", codigo, n, idempotencia });
    },
    async consultarMensagem({ idempotencia }) {
      const id = ids.get(idempotencia); if (!id) return { entregue: false };
      const s = await chamar("status", { id });
      return { entregue: s.state === "FINAL" && (s.result === "SENT" || s.result === "ALREADY_SENT"), em: clock() };
    },
  };
}

/** Configuração do aviso de sacolas pelo canal (César, missão final 06/12): destinatário é o cliente do próprio pedido. */
export const CONFIG_AVISO_R84 = Object.freeze({ aprovado_por: "César · missão final 06/12", destinatario: "cliente do pedido (chat do iFood)", canal: "chat do iFood pelo Gestor" });
