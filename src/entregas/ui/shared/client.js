/* Cliente UI ENTREGAS — só HTTP para facade; sem estado de domínio próprio */
export async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch(path, {
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
      ...opts,
    });
  } catch (cause) {
    // Sem resposta HTTP: não se sabe se o servidor recebeu. Sem `payload`.
    const err = new Error("Sem conexão com o servidor.");
    err.transport = true;
    err.cause = cause;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.result?.error || data.error || data.human || res.statusText);
    err.payload = data;
    err.status = res.status;
    throw err;
  }
  if (data.result && data.result.ok === false) {
    const raw = data.result.error || "Ação não concluída";
    const err = new Error(humanizeDomainError(raw));
    err.payload = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * Identidade de UMA ação humana. Única entre terminais e entre aberturas da
 * página: o piloto recusa `command_id` repetido no processo inteiro, e o
 * contador por página (`ct-1`, `dep-1`) recomeçava a cada carregamento — o
 * segundo terminal e o app reaberto tinham ação legítima recusada como
 * duplicada. Sem gerador seguro, falha: identidade adivinhável é pior.
 */
export function newCommandId(prefix, c = globalThis.crypto) {
  const p = String(prefix || "cmd").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 16) || "cmd";
  if (c && typeof c.randomUUID === "function") return `${p}-${c.randomUUID()}`;
  if (c && typeof c.getRandomValues === "function") {
    const b = c.getRandomValues(new Uint8Array(16));
    return `${p}-${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
  }
  throw new Error("Este navegador não gera identidade segura para a ação.");
}

/**
 * Resposta que decide o destino da ação: o domínio respondeu, ou o servidor
 * recusou o pedido (4xx). Sem resposta, ou 5xx sem resultado do domínio, não
 * se sabe se a ação foi gravada — a nova tentativa precisa ser a MESMA ação.
 */
function definitive(e) {
  if (!e || !e.payload) return false;
  if (e.payload.result) return true;
  return Number(e.status) >= 400 && Number(e.status) < 500;
}

/**
 * Ações humanas pendentes, por intenção (`dep:<viagem>`, `cf:<viagem>:<parada>`).
 * O corpo da intenção — command_id, ids gerados e horário do toque — fica
 * congelado até o servidor responder. Toque repetido depois de queda de rede
 * reenvia o mesmo corpo; se o primeiro já tinha sido gravado e só a resposta
 * se perdeu, o piloto responde DUPLICATE_COMMAND para ESTE command_id, e isso
 * é a confirmação de que a ação já estava registrada — não erro nem segunda ação.
 */
export function createPendingCommands(send = command) {
  const pending = new Map();
  return {
    has: (key) => pending.has(key),
    /** `seen(body)` recebe o corpo efetivamente enviado (o congelado, no reenvio). */
    async run(key, build, seen) {
      const resent = pending.has(key);
      const body = resent ? pending.get(key) : build();
      pending.set(key, body);
      if (seen) seen(body);
      try {
        const res = await send(body);
        pending.delete(key);
        return res;
      } catch (e) {
        if (!definitive(e)) {
          const err = new Error(
            "Sem resposta do servidor. Toque de novo: a mesma ação é reenviada, sem duplicar.",
          );
          err.transport = true;
          err.cause = e;
          throw err;
        }
        pending.delete(key);
        if (resent && e.payload?.result?.code === "DUPLICATE_COMMAND") {
          return { result: { ok: true, already_registered: true }, snapshot: e.payload.snapshot };
        }
        throw e;
      }
    },
  };
}

/** Traduz rejeições técnicas do domínio para português operacional */
export function humanizeDomainError(msg) {
  const m = String(msg || "");
  if (/trip_started de retornando/i.test(m))
    return "Esta viagem já saiu. Não dá para confirmar saída de novo.";
  if (/trip_started de/i.test(m))
    return "Não é possível confirmar a saída neste momento.";
  if (/MAX_STOPS|Máximo de paradas/i.test(m))
    return "Essa viagem já tem o máximo de paradas permitido no piloto.";
  if (/HANDOFF_NOT_VERIFIED|verificado/i.test(m))
    return "Confira sacolas, nome do pedido e número do iFood antes de entregar ao motoboy.";
  if (/HANDOFF_VOLUMES|Volumes/i.test(m))
    return "A quantidade de sacolas precisa bater com o definido pela casa.";
  if (/Pedido deve estar identificado/i.test(m))
    return "Confira se o nome e o número do pedido estão corretos.";
  if (/conference_actor|handoff_actor|internos/i.test(m))
    return "Informe o responsável interno pela liberação.";
  if (/não autoriz/i.test(m)) return "Seu perfil não pode fazer esta ação.";
  if (/Trip não encontrada/i.test(m)) return "Viagem não encontrada.";
  return m;
}

export async function snapshot() {
  return api("/api/snapshot");
}

const RENEW_IDLE_MS = 20_000, RENEW_EVERY_MS = 600_000, RENEWED_AT = "entregas_tela_renovada";
let uiVersion = null, touchedAt = 0;
if (typeof addEventListener === "function")
  for (const type of ["pointerdown", "keydown", "scroll"]) addEventListener(type, () => { touchedAt = Date.now(); }, { passive: true, capture: true });

/**
 * Publicou versão nova com a tela aberta: ela se renova sozinha. A versão vem em toda leitura do servidor, e a primeira
 * que chega é a desta página. Com alguma coisa começada (`busy`) ou alguém mexendo agora, espera a próxima leitura.
 */
export function renewWhenPublished(version, busy = false) {
  if (typeof version !== "string" || !version) return;
  uiVersion ??= version;
  if (uiVersion === version || busy || Date.now() - touchedAt < RENEW_IDLE_MS) return;
  try {
    // No máximo uma vez a cada dez minutos: servidor indo e voltando de versão não põe a tela em laço.
    if (Date.now() - Number(sessionStorage.getItem(RENEWED_AT)) < RENEW_EVERY_MS) return;
    sessionStorage.setItem(RENEWED_AT, String(Date.now()));
  } catch { return; }
  location.reload();
}

/** "1 pedido", "3 pedidos". */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export async function command(body) {
  return api("/api/command", { method: "POST", body: JSON.stringify(body) });
}

export function setStatus(el, text, kind = "neutral") {
  if (!el) return;
  el.textContent = text;
  el.dataset.kind = kind;
}

export function renderError(box, msg) {
  if (!box) return;
  if (!msg) {
    box.hidden = true;
    box.textContent = "";
    return;
  }
  box.hidden = false;
  box.textContent = msg;
}

/**
 * Any identifier or unknown status received from a server is text, not HTML.
 * A rider order_ref can appear inside an innerHTML template; escaping at the
 * interpolation boundary prevents markup/event-handler injection.
 */
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;",
  })[ch]);
}

/** Rótulos humanos — sem jargão de domínio na UI */
export function chip(state) {
  const map = {
    preparando_saida: ["Preparando saída", "neutral"],
    em_rota: ["Em rota", ""],
    retornando: ["Retornando", "warn"],
    encerrada: ["Encerrada", "neutral"],
    sem_atualizacao: ["Sem atualização", "warn"],
    entrega_sem_confirmacao: ["Aguardando confirmação", "warn"],
    entregue_confirmado: ["Entrega confirmada", ""],
    cliente_nao_encontrado: ["Cliente não encontrado", "danger"],
    chegada_detectada: ["Chegada registrada", ""],
    aguardando_saida: ["Aguardando saída", "neutral"],
    disponivel: ["Disponível", ""],
    pausa: ["Em pausa", "warn"],
    apoio_expedicao: ["Apoio à expedição", "warn"],
    indisponivel: ["Indisponível", "danger"],
    repassado: ["Expedição concluída", ""],
    aguardando_courier: ["Aguardando entregador", "warn"],
    em_conferencia: ["Em conferência", "warn"],
    excecao: ["Problema na expedição", "danger"],
    cancelado: ["Cancelada", "neutral"],
  };
  // Ignore inherited keys such as "__proto__" and "constructor".
  // Those are not status labels, and treating them as tuple data would crash
  // the screen when an unknown state reaches the client.
  const pair = Object.prototype.hasOwnProperty.call(map, state)
    ? map[state] : [String(state ?? ""), "neutral"];
  const [label, cls] = pair;
  return `<span class="chip ${cls}" role="status">${escapeHtml(label)}</span>`;
}

/**
 * Fonte única de conectividade para cabeçalho + banner.
 * conn: "online" | "offline" | "syncing" (snapshot da facade)
 * pending: contagem de confirmações ainda não enviadas
 *
 * Distingue:
 * - aparelho offline
 * - aparelho online com sincronização pendente
 * - nunca usa "Sem rede" quando online
 */
export function connectionState(conn, pending = 0) {
  const offline = conn === "offline";
  const syncing = conn === "syncing";
  const hasPending = Number(pending) > 0;

  if (offline) {
    return {
      mode: "offline",
      header: "Offline",
      showBanner: true,
      bannerTitle: "Sem rede",
      bannerDetail: hasPending
        ? "Confirmações ficam neste aparelho e sobem sozinhas quando a rede voltar."
        : "Sem rede no momento. Confirmações ficam neste aparelho até a rede voltar.",
    };
  }
  if (syncing || hasPending) {
    return {
      mode: "pending_sync",
      header: "Online",
      showBanner: true,
      bannerTitle: "Sincronização pendente",
      bannerDetail: hasPending
        ? `${pending} atualização(ões) aguardando envio — aparelho com rede.`
        : "Enviando atualizações… aparelho com rede.",
    };
  }
  return {
    mode: "online",
    header: "Online",
    showBanner: false,
    bannerTitle: "",
    bannerDetail: "",
  };
}

/** Rótulo curto do cabeçalho — mesma fonte que o banner */
export function connectionLabel(conn, pending) {
  return connectionState(conn, pending).header;
}

/** Como a equipe chama o pedido quando só resta a referência (par de `orderName` em pilot/day-orders.ts). */
export function orderName(ref) {
  if (ref.startsWith("teknisa:")) return "Comanda " + (ref.split("|")[3] ?? "").replace(/^0+(?=.)/, "").slice(-6);
  if (ref.startsWith("gestor:")) return "Pedido do iFood";
  return /^[A-Za-z0-9._-]{1,24}$/.test(ref) ? "Pedido " + ref : "Pedido";
}
