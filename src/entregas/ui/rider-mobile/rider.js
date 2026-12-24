import {
  snapshot,
  chip,
  renderError,
  connectionState,
  api,
  newCommandId,
  createPendingCommands,
  escapeHtml,
  orderName,
} from "../shared/client.js";
import {
  createConsentScreen,
  renderConsentScreen,
  CONSENT_LABELS,
  DECLINE_CONSEQUENCE,
} from "./consent-screen.js";
import { createGpsStatus, renderGpsStatus } from "./gps-status.js";
import { gpsReviewNotice } from "./gps-review-status.js";
import {
  detectNativeBridge,
  listenNative,
  createNativeGeolocation,
  permissionFromNative,
  permissionFromStatus,
  gateReady,
  stoppedByPhone,
} from "./native-bridge.js";
import { captureDecision, OFF_REASON_TEXT } from "./capture-rule.js";
import {
  inspectOperationalEvents, queueHoldMessage, verifiedNativeQueueReceipt,
  queuedOperationalActionsMessage, rejectedOperationalActionMessage,
  canRequestNativeQueueSync, confirmedNativeQueueTransition,
  QUEUE_READ_BLOCK, QUEUE_WRITE_BLOCK,
} from "./queue-health.js";
import { ensureAccess } from "../shared/access-gate.js";
import { selectActiveRiderTrip } from "./rider-trip-scope.js";
import { riderCommandContext } from "./rider-command-context.js";

const $ = (id) => document.getElementById(id);
let snap = null;
const now = () => new Date().toISOString();
const cid = (p) => newCommandId(p);
/** A pergunta "o que aconteceu?" está aberta: os outros botões saem da frente até ele escolher ou voltar. */
let askingProblem = false;
// Toque repetido depois de queda de rede reenvia a MESMA ação (shared/client.js).
const pending = createPendingCommands();

/* ---------------- Captura nativa (Q-018) ----------------
 * A página decide quando PEDIR a captura (capture-rule.js) e mostra o que o
 * aparelho respondeu; o Kotlin captura, guarda e sincroniza. A página nunca
 * manda ponto ao servidor e nunca liga o GPS do navegador. */
const nativeFound = detectNativeBridge(window);
const native = nativeFound.bridge;
const nativeGeo = createNativeGeolocation();
// `send` fica no padrão (não envia nada): quem sincroniza é o Kotlin.
const gps = createGpsStatus({
  geolocation: nativeGeo,
  onRender: (st) => renderGpsStatus($("gpsStatus"), st),
});
const cap = {
  ready: false,
  initializing: false,
  initError: null,
  retryAt: 0,
  retryTimer: null,
  me: null,
  deviceId: null,
  deviceProof: null,
  appVersion: null,
  policies: null,
  ack: null,
  consent: null,
  permission: "unknown",
  permissionAsked: false,
  requestedTrip: null, // pedida ao nativo nesta página
  runningTrip: null, // confirmada pelo nativo (service_state)
  blockedTrip: null, // o portão nativo recusou; tenta de novo só com fato novo
  blockedUntil: 0,
  nativeDetail: null, // a frase do portão nativo, como veio
};
const POLL_MS = 15000;
let pollTimer = null;

function activeTrip() {
  // Sem identidade de motoboy válida, ou em conflito com a sessão nativa,
  // nenhuma viagem é selecionada. Nunca aceitar a primeira viagem de uma
  // resposta ampla antes de confirmar o ator.
  return selectActiveRiderTrip(snap, cap.me);
}

/* ---------------- Fila do aparelho (C5) ----------------
 * Com a fila ANUNCIADA pelo servidor (flag + recibos duráveis + delegação) e a
 * ponte nova, toda ação do motoboy entra primeiro no Room, com event_id
 * estável, e o SyncWorker a envia ao /api/events/batch. Sem anúncio — ou
 * aplicativo anterior —, segue online, com reenvio idêntico (shared/client.js). */
const OPEN_STATES = new Set(["pending", "failed", "sending"]);
let queuePoll = null;
let queueSeen = "";
// A primeira leitura nao e transicao. Nunca anunciar uma confirmacao antiga
// como se fosse resposta ao ultimo toque nesta pagina.
let lastValidQueue = null;
let lastConfirmedNotice = "";
let manualSyncRequested = false;
// Apenas estado de leitura/gravação LOCAL, sem inventar recibo do servidor.
let queueHold = null;

function deviceQueueOn() {
  return !!(
    native &&
    native.recordOperationalEvent &&
    native.operationalEvents &&
    cap.policies &&
    cap.policies.flags &&
    cap.policies.flags.offline_queue_enabled === true
  );
}

function deviceEvents() {
  if (!native || !native.operationalEvents) return [];
  try {
    const checked = inspectOperationalEvents(native.operationalEvents());
    if (!checked.ok) {
      if (queueHold !== QUEUE_WRITE_BLOCK) queueHold = QUEUE_READ_BLOCK;
      return [];
    }
    // Uma falha de leitura recuperou; falha de escrita exige intervenção
    // explícita e NUNCA é curada apenas por conseguir ler o Room.
    if (queueHold === QUEUE_READ_BLOCK) queueHold = null;
    return checked.events;
  } catch {
    if (queueHold !== QUEUE_WRITE_BLOCK) queueHold = QUEUE_READ_BLOCK;
    return [];
  }
}

/** Chave da ação → intenção que ela gravou. A fila diz que houve um aviso, não qual: esse só se reconhece por aqui. */
const queuedAs = new Map();

/** A mesma chave das ações: toque repetido numa intenção pendente não vira outra. */
function intentKey(e) {
  const trip = e.trip_id || "sem-viagem";
  switch (e.kind) {
    case "ConfirmTripDeparture":
      return `dep:${trip}`;
    case "RecordArrivalReported":
      return `arr:${trip}:${e.delivery_id}`;
    case "ConfirmDelivery":
      return `cf:${trip}:${e.delivery_id}`;
    case "RecordCustomerNotFound":
      return `nf:${trip}:${e.delivery_id}`;
    default:
      return `?:${e.event_id}`;
  }
}

function blockQueueActionsImmediately() {
  for (const id of ["btnSecondary", "btnNotFound", "btnProblem"]) {
    const button = $(id);
    if (button) button.disabled = true;
  }
  const primary = $("btnPrimary");
  if (primary && primary.textContent !== "Abrir rota") primary.disabled = true;
}

function queueOnDevice(key, build) {
  const events = deviceEvents();
  if (queueHold) {
    renderDeviceQueue(activeTrip());
    blockQueueActionsImmediately();
    throw new Error(queueHoldMessage(queueHold));
  }
  if (events.some((e) => OPEN_STATES.has(e.state) && (intentKey(e) === key || e.event_id === queuedAs.get(key)))) {
    return { result: { ok: true, queued: true, already_queued: true } };
  }
  const command = build();
  const event_id = newCommandId("ev");
  let r = null;
  try {
    r = native.recordOperationalEvent({ event_id, idempotency_key: event_id, command });
  } catch {
    // Não houve comprovante Room: nunca afirmar que foi salvo.
  }
  // Um ACK nativo precisa confirmar ESTA identidade, não apenas trazer ok=true.
  // Duplicate para um event_id recém-criado é colisão inesperada, não prova de escrita.
  if (!verifiedNativeQueueReceipt(r, event_id)) {
    queueHold = QUEUE_WRITE_BLOCK;
    renderDeviceQueue(activeTrip());
    blockQueueActionsImmediately();
    throw new Error(queueHoldMessage(queueHold));
  }
  // O recibo acima confirma a gravacao LOCAL desta identidade no Room.
  // Releia a fila imediatamente: o motoboy precisa ver "guardada" no mesmo
  // toque, sem aguardar timer/rede. A leitura continua fail-closed e jamais
  // afirma que o servidor recebeu o evento.
  queuedAs.set(key, event_id);
  lastConfirmedNotice = "";
  manualSyncRequested = false;
  renderDeviceQueue(activeTrip());
  if (queueHold) blockQueueActionsImmediately();
  scheduleQueuePoll();
  return { result: { ok: true, queued: true } };
}

/** Uma ação do motoboy: fila do aparelho quando anunciada; senão, online. */
function perform(key, build) {
  return deviceQueueOn() ? queueOnDevice(key, build) : pending.run(key, build);
}

/**
 * A viagem como o motoboy a deixou: o que está guardado no aparelho por cima
 * do que o servidor já aceitou. Marcado — nada aqui é confirmação do domínio,
 * e a captura de GPS continua lendo só a viagem do servidor.
 */
function withDeviceIntents(trip) {
  if (!trip || !deviceQueueOn()) return trip;
  const open = deviceEvents()
    .filter((e) => OPEN_STATES.has(e.state) && e.trip_id === trip.trip_id)
    .sort((a, b) => (a.sequence_local || 0) - (b.sequence_local || 0));
  if (!open.length) return trip;
  const t = { ...trip, deliveries: trip.deliveries.map((d) => ({ ...d })) };
  for (const e of open) {
    const d = e.delivery_id ? t.deliveries.find((x) => x.delivery_id === e.delivery_id) : null;
    if (e.kind === "ConfirmTripDeparture" && t.state === "preparando_saida") {
      t.state = "em_rota";
      t._pendingDeparture = true;
    } else if (e.kind === "RecordArrivalReported" && d) {
      d.state = "chegada_detectada";
      d._pending = "arrive";
    } else if (e.kind === "ConfirmDelivery" && d) {
      d.state = "entregue_confirmado";
      d._pending = "confirm";
    } else if (e.kind === "RecordCustomerNotFound" && d) {
      d.state = "cliente_nao_encontrado";
      d._pending = "notfound";
    }
  }
  return t;
}

function renderDeviceQueue(serverTrip) {
  const line = $("pendingLine");
  const rejected = $("rejectedLine");
  const hold = $("queueHoldLine");
  const requestLine = $("syncRequestLine");
  const confirmedLine = $("confirmedLine");
  const syncButton = $("btnSyncNow");
  if (!line || !rejected || !hold || !requestLine || !confirmedLine || !syncButton) return;
  if (!deviceQueueOn()) {
    hold.hidden = true;
    hold.textContent = "";
    line.hidden = true;
    line.textContent = "";
    rejected.hidden = true;
    rejected.textContent = "";
    requestLine.hidden = true;
    requestLine.textContent = "";
    confirmedLine.hidden = true;
    confirmedLine.textContent = "";
    lastValidQueue = null;
    lastConfirmedNotice = "";
    manualSyncRequested = false;
    return;
  }
  const events = deviceEvents();
  // Perda de leitura ou falha de gravacao invalida a continuidade da
  // observacao: nao ressuscitar um aviso antigo quando a ponte voltar.
  if (queueHold) {
    lastValidQueue = null;
    lastConfirmedNotice = "";
    manualSyncRequested = false;
  }
  // A ponte "sent" descreve confirmacao POR EVENTO no Room. Mostrar aviso
  // apenas quando a MESMA identidade passou de aberta a sent nesta pagina.
  if (!queueHold) {
    const transition = confirmedNativeQueueTransition(lastValidQueue, events);
    if (transition) {
      lastConfirmedNotice = transition;
      manualSyncRequested = false;
    }
    lastValidQueue = events.map((e) => ({
      event_id: e.event_id, sequence_local: e.sequence_local,
      kind: e.kind, state: e.state,
    }));
  }
  hold.textContent = queueHoldMessage(queueHold);
  hold.hidden = !queueHold;
  syncButton.hidden = !!queueHold ||
    !canRequestNativeQueueSync(events, typeof native?.syncNow === "function");
  syncButton.textContent = "Tentar sincronizar ações";
  confirmedLine.textContent = queueHold ? "" : lastConfirmedNotice;
  confirmedLine.hidden = !confirmedLine.textContent;
  const open = events.filter((e) => OPEN_STATES.has(e.state));
  if (open.length) {
    // Um 4xx pode ter chegado ao servidor, mas ainda nao e ACK da acao.
    line.textContent = queuedOperationalActionsMessage(events);
    line.hidden = false;
  } else {
    line.hidden = true;
    line.textContent = "";
  }
  // Recusa do domínio é terminal e visível: não some e não vira sucesso. Vale
  // para a viagem ativa e para a ação mais recente do aparelho — a viagem pode
  // ter sido encerrada pelo console enquanto a ação esperava rede.
  const maisRecente = events.reduce(
    (a, e) => (!a || (e.sequence_local || 0) > (a.sequence_local || 0) ? e : a),
    null,
  );
  const recusa =
    (serverTrip && events.find((e) => e.state === "rejected" && e.trip_id === serverTrip.trip_id)) ||
    (maisRecente && maisRecente.state === "rejected" ? maisRecente : null);
  if (recusa) {
    // last_error vem da fonte remota: nunca mostrar payload livre a um motoboy.
    rejected.textContent = rejectedOperationalActionMessage(recusa);
    rejected.hidden = false;
  } else {
    rejected.hidden = true;
    rejected.textContent = "";
  }
  // Um clique apenas solicita trabalho; NUNCA equivale a ACK do dominio.
  // Se um evento sumir da janela de leitura sem transicao comprovada, nao
  // transformar a ausencia em sucesso.
  if (manualSyncRequested && !queueHold && !open.length && !lastConfirmedNotice) {
    requestLine.textContent =
      "Não foi possível comprovar a confirmação no aparelho. Consulte o responsável antes de repetir.";
  } else {
    requestLine.textContent = manualSyncRequested && !queueHold
      ? "Tentativa solicitada ao aparelho. Aguardando confirmação do servidor."
      : "";
  }
  requestLine.hidden = !requestLine.textContent;
  if (open.length) scheduleQueuePoll();
}

/** Enquanto há algo guardado, relê a fila; quando ela anda, relê o domínio. */
function scheduleQueuePoll() {
  if (queuePoll) return;
  queuePoll = setTimeout(() => {
    queuePoll = null;
    const sig = deviceEvents()
      .map((e) => `${e.event_id}:${e.state}`)
      .join("|");
    const changed = sig !== queueSeen;
    queueSeen = sig;
    if (changed) {
      // O evento ja mudou no Room. A confirmacao LOCAL nao pode esperar
      // o snapshot HTTP, que pode demorar ou falhar mesmo com a fila legivel.
      // Este aviso so vem da transicao exacta validada pela ponte nativa.
      renderDeviceQueue(activeTrip());
      refresh().catch(() => render());
    } else render();
  }, 1500);
}

/**
 * Parada atual na sequência:
 * - primeira ativa não confirmada / não removida
 */
function currentStop(t) {
  if (!t) return null;
  return t.deliveries.filter(d=>d.active&&!["entregue_confirmado","cliente_nao_encontrado","cancelado","removido_da_viagem"].includes(d.state)).slice().sort((a,b)=>(a.planned_stop_order??99)-(b.planned_stop_order??99))[0]??null;
}

/**
 * Fase visual da parada (sem inventar GPS):
 * - depart: viagem preparando saída
 * - en_route: delivery em_rota → ação Abrir rota (+ Cheguei)
 * - arrived: chegada_detectada | entrega_sem_confirmacao → Confirmar entrega
 * - returning: viagem retornando
 */
function stopPhase(t, s) {
  if (!t) return "idle";
  if (t.state === "preparando_saida") return "depart";
  if (t.state === "retornando") return "returning";
  if (!s) return "idle";
  if (s.state === "chegada_detectada" || s.state === "entrega_sem_confirmacao")
    return "arrived";
  if (s.state === "em_rota" || s.state === "aguardando_saida") return "en_route";
  return "idle";
}

// 19/12 (César): endereços salvos das outras unidades. Ponto exato do Google (place_id) e coordenadas para o Waze,
// conferidos no Google Maps em 19/12/2026. Valem para "+ Nova parada", para o cartão "Endereços salvos" e para
// qualquer parada cujo destino seja um desses endereços.
const UNIDADES_SALVAS = Object.freeze([
  Object.freeze({ chave: "pinheiros", nome: "TATÁ Sushi Pinheiros", endereco: "Av. Brigadeiro Faria Lima, 120 - Pinheiros, São Paulo - SP, 05426-200", lat: -23.5603845, lng: -46.6960715, place_id: "ChIJL5feUgBXzpQRGavfaamMjRA", marca: /faria\s+lima,?\s*(n[º°o.]?\s*)?120(?!\d)/i }),
  Object.freeze({ chave: "poke", nome: "TATÁ Poke", endereco: "Rua Tucambira, 212 - Pinheiros, São Paulo - SP, 05428-020", lat: -23.5636791, lng: -46.697552, place_id: "ChIJUQUpbKVXzpQR5sJ9LDHukxE", marca: /tucambira,?\s*(n[º°o.]?\s*)?212(?!\d)/i }),
]);
function unidadeSalva(destination) {
  return typeof destination === "string" ? UNIDADES_SALVAS.find((u) => u.marca.test(destination)) ?? null : null;
}
function deliveryMapUrl(destination) {
  if (typeof destination !== "string" || !destination.trim()) return null;
  const u = unidadeSalva(destination);
  if (u) return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(u.nome + ", " + u.endereco) + "&destination_place_id=" + u.place_id;
  return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(destination.trim());
}
function wazeUrl(destination) {
  if (typeof destination !== "string" || !destination.trim()) return null;
  const u = unidadeSalva(destination);
  return u ? "https://waze.com/ul?ll=" + u.lat + "," + u.lng + "&navigate=yes" : "https://waze.com/ul?q=" + encodeURIComponent(destination.trim()) + "&navigate=yes";
}
// 19/12: no app instalado, o WebView recusa abrir endereço de fora e o "Abrir rota" não fazia nada.
// Agora o endereço é copiado no toque (ainda dentro do gesto) e, se a página continuar visível 1,5 s depois
// (o mapa não abriu), aparece o aviso para colar no Google Maps ou no Waze. Fora do app, nada muda.
function copyRouteText(t) {
  const fallback = () => { try { const a = document.createElement("textarea"); a.value = t; a.setAttribute("readonly", ""); a.style.position = "fixed"; a.style.opacity = "0"; document.body.append(a); a.select(); const ok = document.execCommand("copy"); a.remove(); return ok; } catch { return false; } };
  try { if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(t).catch(fallback); return true; } } catch {}
  return fallback();
}
function showRouteHint(destination, after) {
  let el = document.getElementById("routeHint");
  if (!el) { el = document.createElement("p"); el.id = "routeHint"; el.setAttribute("role", "status"); el.style.margin = ".5rem 0"; el.style.fontWeight = "600"; }
  if (after && el.previousElementSibling !== after) after.insertAdjacentElement("afterend", el);
  el.textContent = "Endereço copiado: " + destination + ". Se o mapa não abriu, abra o Google Maps ou o Waze e cole.";
  clearTimeout(showRouteHint.t); showRouteHint.t = setTimeout(() => el.remove(), 90000);
}
function openDeliveryMap(destination) {
  const url=deliveryMapUrl(destination); if(!url)return;
  const d = destination.trim(), btn = document.getElementById("btnPrimary");
  copyRouteText(d);
  let saiu = false; const onHide = () => { if (document.visibilityState === "hidden") saiu = true; };
  document.addEventListener("visibilitychange", onHide);
  setTimeout(() => { document.removeEventListener("visibilitychange", onHide); if (!saiu) showRouteHint(d, btn); }, 1500);
  window.location.assign(url);
}
// 19/12 (César): cartão "Endereços salvos" na tela sem viagem: abre o Google Maps ou o Waze direto no ponto da
// unidade (no app r54 o mapa abre fora; no r53 ou se não abrir, o endereço fica copiado e o aviso aparece).
const ESTILO_ACAO_SALVA = { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: "44px", padding: "0 .8rem", border: "1px solid #1f3e2e", borderRadius: "12px", background: "transparent", color: "#8cc63f", font: "inherit", fontWeight: "600", textDecoration: "none" };
function linkRota(rotulo, href, endereco, ancora) {
  const a = document.createElement("a");
  a.textContent = rotulo; a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; Object.assign(a.style, ESTILO_ACAO_SALVA);
  a.addEventListener("click", () => {
    copyRouteText(endereco);
    let saiu = false; const onHide = () => { if (document.visibilityState === "hidden") saiu = true; };
    document.addEventListener("visibilitychange", onHide);
    setTimeout(() => { document.removeEventListener("visibilitychange", onHide); if (!saiu) showRouteHint(endereco, ancora || a); }, 1500);
  });
  return a;
}
let cartaoSalvos = null;
function cartaoEnderecosSalvos() {
  const box = document.createElement("section");
  box.className = "card"; box.id = "enderecosSalvos"; box.setAttribute("aria-label", "Endereços salvos"); box.style.marginTop = ".75rem";
  const h = document.createElement("p"); h.className = "label-meta"; h.textContent = "Endereços salvos · outras unidades";
  box.append(h);
  for (const u of UNIDADES_SALVAS) {
    const item = document.createElement("div"); item.dataset.unidade = u.chave; item.style.margin = ".6rem 0 .9rem";
    const nome = document.createElement("strong"); nome.textContent = u.nome;
    const end = document.createElement("p"); end.className = "meta"; end.style.margin = ".15rem 0 .55rem"; end.textContent = u.endereco;
    const linha = document.createElement("div"); linha.style.display = "flex"; linha.style.flexWrap = "wrap"; linha.style.gap = ".4rem";
    const copiar = document.createElement("button"); copiar.type = "button"; copiar.textContent = "Copiar"; Object.assign(copiar.style, ESTILO_ACAO_SALVA, { color: "#a8bca0" });
    copiar.onclick = () => { copyRouteText(u.endereco); showRouteHint(u.endereco, item); };
    linha.append(linkRota("Google Maps", deliveryMapUrl(u.endereco), u.endereco, item), linkRota("Waze", wazeUrl(u.endereco), u.endereco, item), copiar);
    item.append(nome, end, linha); box.append(item);
  }
  return box;
}
let plannedTrip = null;
let routeEstimate = null;
let ownRouteMap = null;
let ownRouteMapFor = "";
let ownRouteMapAt = 0;
let briefByOrder = new Map();
let briefKey = "";
let briefCheckedAt = 0;
let briefRequest = 0;
const itaimClock = new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"});

const SELF_DISPATCH = "/api/rider/ready-orders";
let availableOrders = [];
let manualOrders = [];
let manualForm = null;
let chosenOrders = [];
const operationalRef = ref => typeof ref==="string" && ref.startsWith("OPS-");
const allRiderOrders=()=>[...availableOrders,...manualOrders];
const selectedManual=()=>manualOrders.filter(o=>chosenOrders.includes(o.order_ref)).map(o=>o.manual);
const stopLabel=ref=>operationalRef(ref)?(briefByOrder.get(ref)?.label||"Serviço operacional"):ref;
let selfLoading = false;
let selfBusy = false;
let selfReady = false;
let selfMessage = "";
let selfRequest = null;
let selfChecked = 0;
let selfAppReady = true;
let selfUnreadable = 0;
let selfMarkup = "";
let lastQueueRead = null;

function queueAfterRefresh(previous, current, appAvailable) {
  if (appAvailable) return current;
  const seen = new Set(current.map(order => order.order_ref));
  return [...current, ...previous.filter(order => order.automatic === true && !seen.has(order.order_ref)).map(order => ({...order, stale:true}))];
}

async function refreshReadyOrders(force = false) {
  if (!snap?.rider_self_dispatch || selfLoading || selfBusy ||
      (!force && Date.now() - selfChecked < 10_000)) return;
  selfLoading = true;
  selfChecked = Date.now();
  try {
    const data = await api(SELF_DISPATCH, {cache: "no-store", signal: AbortSignal.timeout(5000)});
    selfAppReady = data.app_source_available !== false;
    selfUnreadable = Number(data.app_unreadable) || 0;
    availableOrders = queueAfterRefresh(availableOrders, data.orders, selfAppReady);
    if (!selfRequest) chosenOrders = chosenOrders.filter(ref => allRiderOrders().some(o => o.order_ref === ref));
    selfReady = true;
    if (selfAppReady) lastQueueRead = Date.now();
  } catch (error) {
    selfReady = false;
    if (error.status === 401 || error.status === 403) {
      availableOrders = []; manualOrders = []; manualForm = null; chosenOrders = []; selfRequest = null; lastQueueRead = null;
      selfMessage = "Entre de novo para consultar os pedidos.";
    }
  } finally { selfLoading = false; render(); }
}

async function actSelfDispatch(action) {
  if (!chosenOrders.length || selfBusy || !selfReady ||
      (!selfRequest && availableOrders.some(o => o.stale && chosenOrders.includes(o.order_ref)))) return;
  selfBusy = true;
  selfMessage = "";
  render();
  try {
    if (action === "prepare" && !selfRequest) {
      selfRequest = {request_id: newCommandId("ct"), order_refs: chosenOrders.slice(), ...(selectedManual().length?{manual_stops:selectedManual()}: {})};
    }
    const data = await api(SELF_DISPATCH, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
      body: JSON.stringify({action, ...(action === "prepare" ? selfRequest : {order_refs: chosenOrders, ...(selectedManual().length?{request_id:newCommandId("ct"),manual_stops:selectedManual()}: {})})}),
    });
    if (action === "suggest") {
      if (data.route) {
        chosenOrders = data.route.stops.map(stop => stop.order_ref);
        selfMessage = `Sugestão aplicada. Mais atrasados primeiro; cerca de ${Math.ceil(data.route.total_seconds / 60)} min com a volta. Você pode mudar a ordem.`;
      } else if (data.order_by_wait) {
        chosenOrders = data.order_by_wait;
        selfMessage = "Coloquei os mais antigos primeiro. Falta endereço no mapa, então não calculei o caminho. Você pode mudar a ordem.";
      } else selfMessage = "Sem estimativa para esses endereços. Você pode escolher a ordem e montar a viagem.";
    } else {
      await refresh();
      if (activeTrip()) { chosenOrders = []; manualOrders=[]; manualForm=null; selfRequest = null; }
      else selfMessage = "Viagem registrada. Atualize para abrir a saída.";
    }
  } catch (error) {
    if (error.status >= 400 && error.status < 500) selfRequest = null;
    selfMessage = error.transport || error.status >= 500 ?
      "Sem resposta. Tente de novo quando a conexão voltar." : error.message;
  } finally {
    selfBusy = false;
    render();
    if (!selfRequest) void refreshReadyOrders(true);
  }
}

function renderManualForm(panel, locked, limit) {
  if (!manualForm) {
    const details=document.createElement("details");
    details.className="card";
    details.dataset.operationalForm="1";
    panel.querySelectorAll("[data-operational-form]").forEach(el=>el.remove());
    details.innerHTML='<summary>+ Nova parada</summary><form><label>Destino <select name="preset"><option value="pinheiros">TATÁ Sushi Pinheiros</option><option value="poke">TATÁ Poke</option><option value="other">Outro endereço</option></select></label><p class="meta" data-address>Av. Brigadeiro Faria Lima, 120 - Pinheiros, São Paulo - SP, 05426-200</p><label data-other hidden>Endereço completo <input name="address" maxlength="180" placeholder="Rua, número, cidade"></label><label>Finalidade <select name="purpose"><option value="transferencia">Transferência entre unidades</option><option value="retirada">Retirada</option><option value="entrega_avulsa">Entrega avulsa</option><option value="servico">Outro serviço</option></select></label><label>Observação (opcional) <input name="note" maxlength="160"></label><p class="meta" role="status"></p><button type="submit" class="ghost">Adicionar à rota</button></form>';
    const form=details.querySelector("form"),preset=form.elements.preset,other=form.querySelector("[data-other]"),addressText=form.querySelector("[data-address]"),status=form.querySelector("[role=status]");
    const presets=Object.fromEntries(UNIDADES_SALVAS.map(u=>[u.chave,[u.nome,u.endereco]]));
    function updateAddress(){const p=presets[preset.value];other.hidden=!!p;addressText.hidden=!p;addressText.textContent=p?p[1]:"";form.elements.address.required=!p;}
    preset.addEventListener("change",updateAddress);updateAddress();
    form.addEventListener("submit",event=>{
      event.preventDefault();
      if(selfBusy||!selfReady||selfRequest||activeTrip()||chosenOrders.length>=Math.min(snap.policy.max_stops,5))return;
      const p=presets[preset.value],address=form.elements.address.value.trim(),note=form.elements.note.value.trim(),purpose=form.elements.purpose.value;
      if(!p && (address.length<6||address.length>180)){status.textContent="Informe o endereço completo.";return;}
      const ref=newCommandId("OPS-DRAFT");
      const manual={client_ref:ref,purpose,note,...(p?{preset:preset.value}:{address})};
      if(manualOrders.some(o=>o.manual.purpose===purpose&&o.manual.preset===manual.preset&&o.manual.address===manual.address&&o.manual.note===note)){status.textContent="Essa parada já está na lista.";return;}
      manualOrders.push({order_ref:ref,label:(p?p[0]:address)+" · serviço avulso",manual});
      chosenOrders.push(ref);selfMessage="Parada adicionada.";status.textContent="";form.elements.note.value="";form.elements.address.value="";details.open=false;render();
    });
    manualForm=details;
  }
  if(manualForm.parentNode!==panel)panel.append(manualForm);
  const form=manualForm.querySelector("form");
  form.querySelector("button").disabled=locked||chosenOrders.length>=Math.min(limit,5);
  try{if(!cartaoSalvos)cartaoSalvos=cartaoEnderecosSalvos();if(cartaoSalvos.parentNode!==panel)panel.append(cartaoSalvos);}catch{}
}
/** Tempo desde a ABERTURA da comanda. A fonte não informa o prazo prometido, então não se chama atraso. */
const OLD_ORDER_MIN = 180;
const waitedMinutes = (order) => {
  const at = Date.parse(order?.opened_at || "");
  return Number.isFinite(at) ? Math.max(0, Math.floor((Date.now() - at) / 60000)) : null;
};
const minutesText = (m) => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
function orderDetail(order) {
  const waited = waitedMinutes(order);
  const parts = [];
  if (waited !== null) parts.push(`aberto às ${itaimClock.format(Date.parse(order.opened_at))}, há ${minutesText(waited)}`);
  if (order.quick) parts.push("pago on-line, só deixar");
  else if (order.payment === "levar_maquina") parts.push("levar a máquina");
  else if (order.payment === "dinheiro") parts.push("dinheiro");
  else if (order.payment === "pix") parts.push("Pix, conferir");
  if (order.stale) parts.push("aguardando nova leitura");
  return parts.join(" · ");
}
const orderRow = (order, inner) => {
  const waited = waitedMinutes(order), detail = orderDetail(order);
  return `<label class="pick-row"${waited !== null && waited >= 60 && waited <= OLD_ORDER_MIN ? ' data-late="true"' : ""}>${inner}<span><span class="pick-name">${escapeHtml(order.label)}</span>${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</span></label>`;
};
/** Os abertos há muito tempo podem ter saído por fora do app: ficam por último, com o aviso. */
const isOldOrder = (order) => (waitedMinutes(order) ?? 0) > OLD_ORDER_MIN;
const OLD_ORDERS_TITLE = '<p class="label-meta pick-old">Abertos há mais de 3 horas · confira se já não saíram</p>';

function renderSelfDispatch() {
  const panel = $("stopCard");
  panel.hidden = false;
  const limit = snap.policy.max_stops;
  const waiting = selfBusy || !selfReady;
  const locked = waiting || !!selfRequest;
  const selectedAppUnavailable = availableOrders.some(o => o.stale && chosenOrders.includes(o.order_ref));
  const queueStatus = !selfReady || !selfAppReady ?
    (lastQueueRead ? "Reconectando · última leitura às " + itaimClock.format(lastQueueRead) :
      selfLoading ? "Buscando pedidos…" : "Aguardando conexão com o leitor de pedidos.") : "";
  const pending = selfRequest?.order_refs ?? [];
  const queue = pending.length ? pending.map(order_ref => allRiderOrders().find(o => o.order_ref === order_ref) ??
    {order_ref, label: "Pedido " + order_ref}) : allRiderOrders();
  const markup = `<p class="label-meta">Pedidos para entrega</p>
    ${queue.map((o, i) => {
      const position = chosenOrders.indexOf(o.order_ref);
      return (isOldOrder(o) && !queue.slice(0, i).some(isOldOrder) ? OLD_ORDERS_TITLE : "") + orderRow(o,
        `<input type="checkbox" data-pick="${i}" ${position >= 0 ? "checked" : ""}
        ${locked || (position < 0 && (chosenOrders.length >= limit || o.stale)) ? "disabled" : ""} />`);
    }).join("")}
    ${selfUnreadable ? `<p class="meta">${selfUnreadable} pedido(s) não puderam ser lidos no sistema e podem faltar aqui. Confira com o caixa.</p>` : ""}
    ${selfReady && selfAppReady && !queue.length ? "<p>Aguardando pedidos para entrega.</p>" : ""}
    ${chosenOrders.length ? `<p class="label-meta">Ordem das paradas</p><ol>${chosenOrders.map((ref, i) => {
      const label = queue.find(o => o.order_ref === ref)?.label ?? ref;
      return `<li>${escapeHtml(label)}
        <button type="button" class="ghost" data-up="${i}" aria-label="Subir ${escapeHtml(label)}" ${locked || i === 0 ? "disabled" : ""}>↑</button>
        <button type="button" class="ghost" data-down="${i}" aria-label="Descer ${escapeHtml(label)}" ${locked || i === chosenOrders.length - 1 ? "disabled" : ""}>↓</button></li>`;
    }).join("")}</ol>` : ""}
    <p class="meta" role="status">${escapeHtml(selfMessage && !lastQueueRead ? selfMessage : queueStatus || selfMessage)}</p>
    <button type="button" class="ghost" id="btnRiderSuggest" ${locked || selectedAppUnavailable || chosenOrders.length < 2 ? "hidden" : ""}>Sugerir melhor ordem</button>
    <button type="button" class="ghost" id="btnRiderRefresh" ${selfLoading || selfBusy ? "disabled" : ""}>Atualizar pedidos</button>`;
  if (markup !== selfMarkup || !panel.querySelector("#btnRiderRefresh")) {
    panel.innerHTML = markup;
    selfMarkup = markup;
  }
  renderManualForm(panel,locked,limit);
  panel.onchange = event => {
    if (!event.target.matches("[data-pick]")) return;
    const ref = queue[Number(event.target.dataset.pick)].order_ref;
    selfMessage = "";
    if (event.target.checked) chosenOrders.push(ref);
    else chosenOrders = chosenOrders.filter(value => value !== ref);
    render();
  };
  panel.onclick = event => {
    const up = event.target.dataset.up;
    const down = event.target.dataset.down;
    if (up === undefined && down === undefined) return;
    const index = Number(up ?? down);
    const next = index + (up === undefined ? 1 : -1);
    [chosenOrders[index], chosenOrders[next]] = [chosenOrders[next], chosenOrders[index]];
    selfMessage = "";
    render();
  };
  $("btnRiderSuggest").onclick = () => actSelfDispatch("suggest");
  $("btnRiderRefresh").onclick = () => refreshReadyOrders(true);
  const primary = $("btnPrimary");
  primary.hidden = !chosenOrders.length;
  primary.disabled = waiting || (!selfRequest && selectedAppUnavailable);
  primary.textContent = selfRequest ? "Retomar montagem" : "Montar minha viagem";
  primary.onclick = () => actSelfDispatch("prepare");
}

let readyPoll = null;
function watchReadyOrders() {
  if (!snap?.rider_self_dispatch || readyPoll !== null) return;
  const refreshWhileWaiting = () => {
    if (document.visibilityState === "visible") void refreshReadyOrders();
  };
  readyPoll = setInterval(refreshWhileWaiting, 15_000);
  document.addEventListener("visibilitychange", refreshWhileWaiting);
  window.addEventListener("online", refreshWhileWaiting);
}

async function refresh() {
  snap = await snapshot();
  watchReadyOrders();
  if (activeTrip() && selfRequest) { chosenOrders = []; manualOrders=[]; manualForm=null; selfRequest = null; selfMessage = ""; }
  void refreshReadyOrders();
  const trip = activeTrip();
  const id = trip?.trip_id || null;
  const scope = trip ? [id,trip.state,...trip.deliveries.map(d=>d.order_ref+":"+d.state)].join("|") : "";
  if (plannedTrip !== id) {
    plannedTrip = id;
    routeEstimate = null;
    ownRouteMap = null;
    briefByOrder = new Map();
    briefRequest++;
    briefKey = "";
  }
  if (id && (briefKey !== scope || Date.now()-briefCheckedAt >= 20_000)) {
    const request = ++briefRequest;
    briefKey = scope;
    briefCheckedAt = Date.now();
    const ref = encodeURIComponent(id);
    // O desenho das ruas é pesado para o plano de dados: só vem de novo se as paradas mudaram ou depois de 5 minutos.
    const stops = JSON.stringify([id, trip.deliveries.map(d=>[d.order_ref,d.state,d.active,d.planned_stop_order])]);
    const askMap = !ownRouteMap || ownRouteMapFor !== stops || Date.now()-ownRouteMapAt > 300_000;
    const load = route => fetch(route + "?trip_id=" + ref+(askMap&&route==="/api/trip/timeline"?"&map=plan":""),{cache:"no-store",signal:AbortSignal.timeout(5000)})
      .then(r=>r.ok?r.json():null).catch(()=>null);
    void Promise.all([load("/api/trip/timeline"),load("/api/trip/delivery-brief")]).then(([timeline,brief])=>{
      if (request!==briefRequest || activeTrip()?.trip_id!==id) return;
      if (timeline?.trip_id===id) {
        routeEstimate = timeline.route_summary ?? null;
        if (askMap) { ownRouteMap = timeline.route_map?.trip_id===id ? timeline.route_map : null; ownRouteMapFor = stops; ownRouteMapAt = Date.now(); }
      } else if (ownRouteMapFor !== stops) ownRouteMap = null; // sem internet, o mapa das mesmas paradas continua na tela
      if (brief?.trip_id===id && Array.isArray(brief.stops)) {
        briefByOrder = new Map(brief.stops.map(row=>[row.order_ref,row]));
      }
      render();
    });
  }
  render();
}

/** Pinta a partir do último snapshot e das intenções guardadas no aparelho. */
function renderOwnRouteMap(t){
  let panel=$("riderPlanMap");
  // Depois do endereço e dos dados da entrega, junto da lista de paradas: em cima, ele empurrava o endereço para trás do botão.
  if(!panel){panel=document.createElement("section");panel.id="riderPlanMap";panel.className="card stop-card";$("stopCard").insertAdjacentElement("afterend",panel);}
  if(!t){panel.hidden=true;panel.dataset.signature="";panel.replaceChildren();return;}
  const m=ownRouteMap?.trip_id===t.trip_id?ownRouteMap:null;
  const sig=JSON.stringify([t.trip_id,m]);panel.hidden=false;if(panel.dataset.signature===sig)return;panel.dataset.signature=sig;panel.replaceChildren();
  const title=document.createElement("strong");title.textContent="Mapa da viagem";panel.append(title);
  const caption=document.createElement("p");caption.className="meta";
  if(!m||!Array.isArray(m.store)||!Array.isArray(m.next)){caption.textContent="Aguardando o mapa da rota.";panel.append(caption);return;}
  const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  const points=[m.store,...m.next.map(n=>n.point),...(m.planned_path||[])].filter(valid);
  if(!points.length){caption.textContent="Mapa indisponível.";panel.append(caption);return;}
  const said=m.planned_path?.length?"Caminho sugerido. Este mapa não mostra onde você está agora.":m.unresolved?(m.unresolved===1?"Uma parada está":m.unresolved+" paradas estão")+" sem endereço no mapa, então o caminho não foi calculado.":"O caminho não foi calculado.";
  // Sem parada nenhuma no mapa, o desenho seria só a loja num fundo vazio.
  if(!m.next.some(n=>valid(n.point))){caption.textContent=said;panel.append(caption);return;}
  const minLat=Math.min(...points.map(p=>p[0]))-.002,maxLat=Math.max(...points.map(p=>p[0]))+.002,minLon=Math.min(...points.map(p=>p[1]))-.002,maxLon=Math.max(...points.map(p=>p[1]))+.002;
  const W=360,H=230,scale=Math.min((W-36)/((maxLon-minLon)*.92),(H-36)/(maxLat-minLat));
  const cx=(minLon+maxLon)/2,cy=(minLat+maxLat)/2,xy=p=>[W/2+(p[1]-cx)*.92*scale,H/2-(p[0]-cy)*scale];
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 360 230");svg.setAttribute("role","img");svg.setAttribute("aria-label","Mapa das paradas planejadas");svg.style.cssText="width:100%;display:block;background:#10251b;border-radius:14px;margin:.65rem 0;";
  const el=(tag,attrs)=>{const x=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));return x;};
  const line=(pts,color,width)=>{if(pts.length<2)return;svg.append(el("polyline",{points:pts.map(p=>xy(p).map(n=>n.toFixed(1)).join(",")).join(" "),fill:"none",stroke:color,"stroke-width":width,"stroke-linejoin":"round","stroke-linecap":"round"}));};
  for(const [cls,flat] of m.lines||[]){if(!Array.isArray(flat))continue;const p=[];for(let i=0;i+1<flat.length;i+=2)if(Number.isFinite(flat[i])&&Number.isFinite(flat[i+1]))p.push([flat[i],flat[i+1]]);line(p,cls===1?"#365141":"#234033",cls===1?2.8:1.4);}
  line((m.planned_path||[]).filter(valid),"#9cd65b",4);
  function marker(p,label,color){if(!valid(p))return;const [x,y]=xy(p);svg.append(el("circle",{cx:x,cy:y,r:11,fill:color,stroke:"#10251b","stroke-width":2}));const text=el("text",{x,y:y+4,"text-anchor":"middle","font-size":11,"font-weight":700,fill:"#10251b"});text.textContent=label;svg.append(text);}
  marker(m.store,"T","#9cd65b");for(const n of m.next)marker(n.point,String(n.order),["entregue_confirmado","cliente_nao_encontrado"].includes(n.state)?"#96a79c":"#f1ead8");
  panel.append(svg);
  caption.textContent=said;
  panel.append(caption);if(m.credit){const source=document.createElement("small");source.className="meta";source.textContent=m.credit;panel.append(source);}
}
/* ---------------- Editar a viagem já montada ----------------
 * O rascunho vive só na tela; o servidor recebe a lista inteira do que falta e registra a mudança.
 * Precisa de rede de propósito: ordem guardada no aparelho poderia valer depois de outra pessoa mexer. */
const DONE_STOP = ["entregue_confirmado", "cliente_nao_encontrado", "cancelada", "retorno_solicitado", "cancelado", "removido_da_viagem"];
const openStops = (t) => t.deliveries.filter((d) => d.active && !DONE_STOP.includes(d.state))
  .slice().sort((a, b) => (a.planned_stop_order ?? 99) - (b.planned_stop_order ?? 99));
let tripEdit = null;
/** O mesmo nome com que o pedido apareceu na lista. */
const orderTag = (ref) => briefByOrder.get(ref)?.pedido || orderName(ref);
const editLabel = (ref) => {
  const brief = briefByOrder.get(ref);
  return brief?.label || brief?.destino || allRiderOrders().find((o) => o.order_ref === ref)?.label ||
    (operationalRef(ref) ? "Serviço operacional" : orderTag(ref) + " · sem endereço no sistema");
};

async function saveTripEdit(t) {
  if (!tripEdit || tripEdit.busy) return;
  const removed = tripEdit.base.filter((ref) => !tripEdit.refs.includes(ref));
  if (removed.length && !confirm(`Tirar ${removed.length} pedido(s) desta viagem?`)) return;
  // O mesmo rascunho reenviado usa o mesmo identificador: resposta perdida não repete a mudança.
  tripEdit.request ??= newCommandId("ct");
  tripEdit.busy = true; tripEdit.message = "Salvando…"; render();
  try {
    await api(SELF_DISPATCH, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ action: "edit", trip_id: t.trip_id, order_refs: tripEdit.refs, base_refs: tripEdit.base, request_id: tripEdit.request }) });
    tripEdit = null;
    briefKey = "";
  } catch (error) {
    const lost = error.transport || !error.status || error.status >= 500;
    tripEdit.busy = false;
    tripEdit.message = lost ? "Sem resposta. Toque em Salvar de novo quando a conexão voltar." : error.message;
    if (!lost) tripEdit.request = null;
  }
  await refresh().catch(() => render());
  void refreshReadyOrders(true);
}

async function suggestTripEdit(t) {
  if (!tripEdit || tripEdit.busy) return;
  const draft = tripEdit;
  draft.busy = true; render();
  try {
    const data = await api(SELF_DISPATCH, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ action: "suggest", trip_id: t.trip_id, order_refs: draft.refs }) });
    const refs = data.route?.stops.map((s) => s.order_ref) ?? data.order_by_wait;
    if (refs) { draft.refs = refs; draft.request = null; }
    draft.message = data.route ? "Mais atrasados primeiro, com o melhor caminho. Confira e salve."
      : refs ? "Mais antigos primeiro. Falta endereço no mapa, então não calculei o caminho." : "Sem dados para sugerir. Escolha a ordem.";
  } catch (error) { draft.message = error.message || "Não foi possível sugerir agora."; }
  draft.busy = false;
  render();
}

function renderTripEdit(t) {
  let panel = $("tripEdit");
  if (!panel) { panel = document.createElement("section"); panel.id = "tripEdit"; panel.className = "card stop-card"; $("riderOverview").insertAdjacentElement("afterend", panel); }
  const can = snap.rider_self_dispatch === true && t && ["preparando_saida", "em_rota"].includes(t.state) && openStops(t).length > 0;
  if (!can || (tripEdit && tripEdit.trip !== t.trip_id)) tripEdit = null;
  panel.hidden = !can;
  if (!can) { panel.replaceChildren(); panel.dataset.markup = ""; return; }
  const preparing = t.state === "preparando_saida";
  let markup;
  if (!tripEdit) markup = '<button type="button" class="ghost" data-edit="open">Alterar a rota</button>';
  else {
    const e = tripEdit, open = openStops(t);
    const here = open.find((d) => ["chegada_detectada", "entrega_sem_confirmacao"].includes(d.state))?.order_ref;
    const queue = preparing && selfReady ? availableOrders.filter((o) => !o.stale && !e.refs.includes(o.order_ref)) : [];
    const full = t.deliveries.filter((d) => d.active).length - open.length + e.refs.length >= snap.policy.max_stops;
    const off = (x) => (e.busy || x ? "disabled" : "");
    markup = `<strong>Alterar a rota</strong><ol class="edit-stops">${e.refs.map((ref, i) => {
      const label = escapeHtml(editLabel(ref)), fixed = ref === here;
      return `<li><span>${label}${fixed ? "<small>Você está nesta parada</small>" : ""}</span><span class="edit-actions">
        <button type="button" class="ghost" data-edit="up" data-i="${i}" aria-label="Subir ${label}" ${off(i === 0 || fixed || (i === 1 && here))}>↑</button>
        <button type="button" class="ghost" data-edit="down" data-i="${i}" aria-label="Descer ${label}" ${off(i === e.refs.length - 1 || fixed)}>↓</button>
        <button type="button" class="ghost" data-edit="remove" data-i="${i}" aria-label="Tirar ${label}" ${off(fixed || e.refs.length === 1)}>Tirar</button></span></li>`;
    }).join("")}</ol>
      ${queue.length ? `<p class="label-meta">Incluir nesta viagem</p>${queue.map((o) => orderRow(o,
        `<input type="checkbox" data-edit="add" data-ref="${escapeHtml(o.order_ref)}" ${off(full)} />`)).join("")}` : ""}
      ${preparing ? "" : '<p class="meta">Depois da saída dá para trocar a ordem ou tirar uma parada. Pedido novo entra na próxima viagem.</p>'}
      <p class="meta" role="status">${escapeHtml(e.message || "")}</p>
      ${preparing && e.refs.length > 1 ? `<button type="button" class="ghost" data-edit="suggest" ${off(false)}>Sugerir melhor ordem</button>` : ""}
      <button type="button" class="ghost" data-edit="cancel" ${off(false)}>Cancelar</button>
      <button type="button" class="ghost edit-save" data-edit="save" ${off(e.refs.join("|") === e.base.join("|"))}>Salvar rota</button>`;
  }
  if (panel.dataset.markup !== markup) { panel.innerHTML = markup; panel.dataset.markup = markup; }
  panel.onclick = (event) => {
    const button = event.target.closest("[data-edit]"), what = button?.dataset.edit;
    if (!what || button.disabled) return;
    if (what === "open") {
      if (pendingIntents(t)) { renderError($("errorBox"), "Há uma ação guardada no aparelho. Espere ela ser enviada antes de alterar a rota."); return; }
      const refs = openStops(t).map((d) => d.order_ref);
      tripEdit = { trip: t.trip_id, base: refs, refs: refs.slice(), request: null, busy: false, message: "" };
      void refreshReadyOrders(true);
    } else if (what === "cancel") tripEdit = null;
    else if (what === "save") return void saveTripEdit(t);
    else if (what === "suggest") return void suggestTripEdit(t);
    else {
      const i = Number(button.dataset.i), refs = tripEdit.refs;
      if (what === "up") [refs[i - 1], refs[i]] = [refs[i], refs[i - 1]];
      if (what === "down") [refs[i + 1], refs[i]] = [refs[i], refs[i + 1]];
      if (what === "remove") refs.splice(i, 1);
      if (what === "add") refs.push(button.dataset.ref);
      tripEdit.request = null; tripEdit.message = "";
    }
    render();
  };
}
/** Chegada ou entrega ainda na fila do aparelho: a ordem do servidor está atrás do que ele já fez. */
const pendingIntents = (t) => (withDeviceIntents(t)?.deliveries ?? []).some((d) => d._pending);

function riderOverview(t) {
  let panel=$("riderOverview");
  if(!panel){panel=document.createElement("section");panel.id="riderOverview";panel.className="card stop-card";$("riderPlanMap").insertAdjacentElement("afterend",panel);}
  if(!t){panel.hidden=true;return;}
  const stops=t.deliveries.filter(d=>d.active).slice().sort((a,b)=>(a.planned_stop_order??99)-(b.planned_stop_order??99));
  const terminal=DONE_STOP;
  const rows=stops.map(d=>({ref:d.order_ref,n:d.planned_stop_order,state:d.state,address:plannedTrip===t.trip_id?briefByOrder.get(d.order_ref)?.destino??null:null,label:plannedTrip===t.trip_id?briefByOrder.get(d.order_ref)?.label??null:null}));
  const fresh=selfReady&&selfAppReady&&lastQueueRead&&Date.now()-lastQueueRead<45000;
  const queue=fresh?availableOrders.filter(o=>!o.stale&&!stops.some(d=>d.order_ref===o.order_ref)):[];
  const signature=JSON.stringify([t.trip_id,t.state,rows,fresh,queue.map(o=>o.order_ref)]);
  panel.hidden=false;if(panel.dataset.signature===signature)return;panel.dataset.signature=signature;panel.replaceChildren();
  const heading=document.createElement("strong");heading.textContent="Minha viagem · "+rows.filter(r=>terminal.includes(r.state)).length+"/"+rows.length+" concluídas";panel.append(heading);
  const list=document.createElement("ol");list.style.paddingLeft="1.4rem";
  for(const r of rows){const li=document.createElement("li");li.style.margin=".6rem 0";const name=document.createElement("span");name.textContent=editLabel(r.ref);li.append(name);const state=document.createElement("small");state.className="meta";state.style.display="block";state.textContent=terminal.includes(r.state)?(r.state==="entregue_confirmado"?"Concluída":r.state.replace(/_/g," ")):"Pendente";li.append(state);if(r.address&&!terminal.includes(r.state)){const link=document.createElement("a");link.className="ghost";link.href=deliveryMapUrl(r.address);link.target="_blank";link.rel="noopener noreferrer";link.textContent="Abrir rota";li.append(link);}list.append(li);}
  panel.append(list);
  const next=document.createElement("p");next.className="meta";next.textContent=!fresh?"Próximos pedidos: aguardando leitura.":queue.length?queue.length+" pedido(s) disponível(is) para a próxima viagem.":"Nenhum novo pedido disponível para a próxima viagem.";
  panel.append(next);if(fresh&&queue.length){const hint=document.createElement("p");hint.className="meta";hint.textContent="Finalize esta viagem para montar a próxima.";panel.append(hint);}
}
function render() {
  if (!snap) return;
  // Uma única fonte: snap.connection + pending_sync (nunca misturar com outro canal)
  const cs = connectionState(snap.connection, snap.pending_sync || 0);
  const offline = cs.mode === "offline";

  $("connLine").textContent = cs.header;
  $("connLine").dataset.mode = cs.mode;

  const syncBar = $("syncBar");
  if (cs.showBanner) {
    syncBar.hidden = false;
    syncBar.removeAttribute("hidden");
    $("syncTitle").textContent = cs.bannerTitle;
    $("syncDetail").textContent = cs.bannerDetail;
    // Guardrail: se cabeçalho é Online, título do banner não pode ser "Sem rede"
    if (cs.header === "Online" && /sem rede/i.test(cs.bannerTitle)) {
      $("syncTitle").textContent = "Sincronização pendente";
    }
  } else {
    // Ausência real: hidden + limpar texto residual (CSS display:flex não pode vazar o aviso)
    syncBar.hidden = true;
    syncBar.setAttribute("hidden", "");
    $("syncTitle").textContent = "";
    $("syncDetail").textContent = "";
  }
  // Link secundário só em offline real — não em sync pendente online
  // No Android, a tela nao pode mudar a conexao da fachada DEMO.
  // O botao nativo e controlado pelo estado legivel da outbox Room abaixo.
  $("btnSyncNow").hidden = nativeFound.present || !offline;
  $("btnSyncNow").textContent = "Enviar agora (se a rede voltou)";

  // GPS segue o DOMÍNIO (saída aceita no servidor), nunca a intenção guardada.
  const serverTrip = activeTrip();
  syncCapture(serverTrip);
  const t = withDeviceIntents(serverTrip);
  const s = currentStop(t);
  const phase = stopPhase(t, s);
  renderOwnRouteMap(t);
  riderOverview(t);
  renderTripEdit(serverTrip);
  const estimate = $("riderRouteEstimate");
  if (estimate) {
    const plan = plannedTrip === serverTrip?.trip_id ? routeEstimate : null;
    const sameStops = plan && !plan.route_changed &&
      serverTrip.deliveries.filter(d => d.active).every((d, i) => d.order_ref === plan.plan.stops[i]?.order_ref) &&
      serverTrip.deliveries.filter(d => d.active).length === plan.plan.stops.length;
    estimate.hidden = !sameStops;
    const leg = sameStops ? plan.plan.stops.find(stop => stop.order_ref === s?.order_ref) : null;
    const seconds = sameStops ? leg?.arrival_seconds ?? plan.plan.total_seconds : null;
    const start = Date.parse(plan?.started_at || "");
    const predictedTime = seconds !== null && Number.isFinite(start) ? itaimClock.format(start+seconds*1000) : null;
    estimate.textContent = seconds === null ? "" : predictedTime
      ? (leg ? "Chegada prevista às " : "Volta prevista às ") + predictedTime +
        (Date.now() > start+seconds*1000 ? " · passou da previsão inicial" : "")
      : "Previsão desde a saída: " + Math.ceil(seconds / 60) + " min" + (leg ? " até esta parada." : " com retorno.");
  }
  renderDeviceQueue(serverTrip);

  const orderBrief = t && s && plannedTrip === t.trip_id ? briefByOrder.get(s.order_ref) : null;
  const briefPanel = $("riderDeliveryBrief");
  if (briefPanel) {
    const needsMachine=phase==="depart" && [...briefByOrder.values()].some(item=>item.acao_pagamento==="levar_maquina");
    briefPanel.hidden = !needsMachine && (!orderBrief || !["depart","en_route","arrived"].includes(phase));
    briefPanel.replaceChildren();
    if (!briefPanel.hidden) {
      const rows = [];
      if (needsMachine && orderBrief?.acao_pagamento !== "levar_maquina") rows.push(["Antes de sair", "Levar a máquina para esta viagem"]);
      if(orderBrief?.operational){rows.push(["Serviço",orderBrief.label||"Serviço operacional"],["Destino",orderBrief.destino||"A conferir"]);if(orderBrief.observacao_entrega)rows.push(["Observação",orderBrief.observacao_entrega]);}
      else if (orderBrief) {
        const payment = {online:"Pagamento on-line informado",pix:"Pix",levar_maquina:"Levar a máquina",dinheiro:"Dinheiro — conferir valor e troco"}[orderBrief.acao_pagamento];
        rows.push(["Cliente",orderBrief.cliente || "A conferir com a expedição"],
          ["Destino",orderBrief.destino || "A conferir com a expedição"],
          ["Forma de pagamento",orderBrief.forma_pagamento || "Não informada"],
          ["Pagamento",payment || "A conferir com a expedição"],
          ["Modalidade",orderBrief.pagamento_online===true?"On-line informada":orderBrief.pagamento_online===false?"Não on-line informada":"Não informada"],
          ["Valor a receber","A conferir — pagamento não confirmado"]);
        if (typeof orderBrief.valor_pedido==="number" && Number.isFinite(orderBrief.valor_pedido)) rows.push(["Total do pedido",new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(orderBrief.valor_pedido)]);
        if (orderBrief.contato) rows.push(["Contato",orderBrief.contato]);
        if (orderBrief.observacao_entrega) rows.push(["Observação do cliente",orderBrief.observacao_entrega]);
        if (orderBrief.horario_fonte) rows.push(["Prazo informado pelo pedido",orderBrief.horario_fonte]);
      }
      for (const [label, value] of rows) {
        const row = document.createElement("p");
        const title = document.createElement("strong");
        title.textContent = label + " · ";
        row.append(title, document.createTextNode(value));
        briefPanel.append(row);
      }
      if(orderBrief?.destino){for(const [label,href] of [["Google Maps",deliveryMapUrl(orderBrief.destino)],["Waze",wazeUrl(orderBrief.destino)]]){const link=document.createElement("a");link.className="ghost";link.textContent=label;link.href=href;link.target="_blank";link.rel="noopener noreferrer";briefPanel.append(link);}const copiar=document.createElement("button");copiar.type="button";copiar.className="ghost";copiar.textContent="Copiar endereço";const destinoCopia=String(orderBrief.destino).trim();copiar.onclick=()=>{const d=destinoCopia;copyRouteText(d);showRouteHint(d,copiar);};briefPanel.append(copiar);}
    }
  }

  // Reset actions
  const primary = $("btnPrimary");
  primary.disabled = false;
  const secondary = $("btnSecondary");
  const notFound = $("btnNotFound");
  const problemRow = $("problemRow");
  const btnProblem = $("btnProblem");

  $("problemChoices").hidden = $("problemNote").hidden = true;
  primary.hidden = true;
  secondary.hidden = true;
  notFound.hidden = true;
  problemRow.hidden = true;
  primary.onclick = null;
  secondary.onclick = null;

  if (!t) {
    askingProblem = false;
    $("stageRail").innerHTML = "";
    $("stopMeta").textContent = "Viagem";
    $("stopTitle").textContent = "Nenhuma viagem ativa";
    $("stopSub").textContent = snap.rider_self_dispatch ?
      "Escolha seus pedidos e organize as paradas." : "Peça ao console para montar e atribuir uma viagem.";
    $("stopCard").hidden = true;
    $("nextLine").textContent = "";
    $("tripFoot").textContent = "";
    if (snap.rider_self_dispatch) renderSelfDispatch();
    return;
  }

  const total = t.deliveries.filter((d) => d.active).length;
  const order = s?.planned_stop_order;

  if (phase === "depart") {
    $("stageRail").innerHTML = `<span class="stage on">Saída</span><span class="stage">A caminho</span><span class="stage">Entregar</span>`;
    $("stopMeta").textContent = "Preparando saída";
    $("stopTitle").textContent = "Confirme a saída da casa";
    $("stopSub").textContent = `${total} parada(s) nesta viagem.`;
    $("stopCard").hidden = false;
    $("stopCard").innerHTML = openStops(t)
      .map(
        (d, i) =>
          `<div class="meta">${i + 1}. ${escapeHtml(editLabel(d.order_ref))} ${chip(d.state)}</div>`,
      )
      .join("");
    $("nextLine").textContent = "";
    primary.hidden = false;
    primary.textContent = "Confirmar saída";
    primary.onclick = () => actDepart(t);
    problemRow.hidden = false;
    btnProblem.hidden = false;
  } else if (phase === "en_route") {
    // A caminho → Abrir rota (soberana). Cheguei disponível para registrar chegada.
    // NÃO mostrar Cliente não encontrado.
    $("stageRail").innerHTML = `<span class="stage on">A caminho</span><span class="stage">No local</span><span class="stage">Entregar</span>`;
    $("stopMeta").textContent = `Parada ${order} de ${total}${t._pendingDeparture ? " · saída guardada no aparelho" : ""}`;
    $("stopTitle").textContent = editLabel(s.order_ref);
    $("stopSub").textContent = orderBrief?.cliente ? `Cliente ${orderBrief.cliente}` : "";
    $("stopCard").hidden = false;
    $("stopCard").className = "card stop-card";
    $("stopCard").innerHTML = `<div style="font-weight:600">${escapeHtml(operationalRef(s.order_ref)?stopLabel(s.order_ref):orderTag(s.order_ref))}</div>
      <div class="meta">${chip(s.state)}</div>`;
    const next = t.deliveries.find(
      (d) => d.active && d.planned_stop_order === order + 1,
    );
    $("nextLine").textContent = next
      ? `Próxima: ${editLabel(next.order_ref)}`
      : "Última parada desta viagem";

    primary.hidden = !orderBrief?.destino;
    primary.textContent = "Abrir rota";
    primary.onclick = () => openDeliveryMap(orderBrief?.destino);

    secondary.hidden = false;
    secondary.textContent = "Cheguei";
    secondary.onclick = () => actArrive(t, s);

    problemRow.hidden = false;
    notFound.hidden = true; // obrigatório: não no estado a caminho
    btnProblem.hidden = false;
  } else if (phase === "arrived") {
    // Chegada registrada → Confirmar entrega; Cliente não encontrado aplicável
    $("stageRail").innerHTML = `<span class="stage done">A caminho</span><span class="stage done">Cheguei</span><span class="stage on">Entregar</span>`;
    $("stopMeta").textContent =
      s._pending === "arrive"
        ? `Parada ${order} de ${total} · chegada guardada no aparelho`
        : `Parada ${order} de ${total} · chegada registrada`;
    $("stopTitle").textContent = editLabel(s.order_ref);
    $("stopSub").textContent = "Entregue o pedido e confirme quando o cliente receber.";
    $("stopCard").hidden = false;
    $("stopCard").className = "card stop-card edge-green";
    $("stopCard").innerHTML = `<div style="font-weight:600">${escapeHtml(operationalRef(s.order_ref)?stopLabel(s.order_ref):orderTag(s.order_ref))}</div>
      <div class="meta">${chip(s.state)}</div>
      <div class="mark">${s._pending === "arrive" ? "CHEGADA GUARDADA · AGUARDANDO ENVIO" : "CHEGADA REGISTRADA"}</div>`;
    $("nextLine").textContent = "";

    primary.hidden = false;
    primary.textContent = operationalRef(s.order_ref)?"Concluir serviço":"Confirmar entrega";
    primary.onclick = () => actConfirm(t, s);

    problemRow.hidden = false;
    notFound.hidden = operationalRef(s.order_ref);
    btnProblem.hidden = false;
  } else if (phase === "returning") {
    $("stageRail").innerHTML = `<span class="stage done">Rota</span><span class="stage on">Retorno</span>`;
    $("stopMeta").textContent = "Retorno";
    const resolved=serverTrip?.deliveries?.filter(d=>d.active)||[];
    const canFinish=!deviceQueueOn()&&resolved.length>0&&resolved.every(d=>["entregue_confirmado","cliente_nao_encontrado"].includes(d.state));
    $("stopTitle").textContent = t.left_open ? "Esta viagem ficou aberta" : "Voltando para a casa";
    $("stopSub").textContent = t.left_open ? `Seu último registro foi ${t.left_open}. ${canFinish ? "Toque em Cheguei à loja para terminar." : "Peça à loja para encerrar."}`
      : "Confirme o retorno somente depois de chegar à loja.";
    if(canFinish){primary.hidden=false;primary.textContent="Cheguei à loja";primary.onclick=()=>actReportedReturn(t);}
    $("stopCard").hidden = true;
    $("nextLine").textContent = "";
    problemRow.hidden = false;
    btnProblem.hidden = false;
  } else if (t.state === "em_rota" && !s) {
    // All remaining stops are terminal in the local view. Only the server
    // snapshot can establish confirmation; pending local intents do not.
    const done = serverTrip?.deliveries?.filter((d) => d.active) || [];
    const confirmed = done.length > 0 && done.every((d) => ["entregue_confirmado", "cliente_nao_encontrado"].includes(d.state));
    const allDelivered = confirmed && done.every((d) => d.state === "entregue_confirmado");
    $("stageRail").innerHTML = `<span class="stage done">Rota</span><span class="stage on">Retorno</span>`;
    $("stopMeta").textContent = "Fim das paradas";
    $("stopTitle").textContent = allDelivered ? "Entrega confirmada" : confirmed ? "Paradas finalizadas" : "Aguardando confirmação";
    $("stopSub").textContent = confirmed ? "Paradas finalizadas. Inicie o retorno antes de montar outra rota." : "Aguarde a sincronização com o servidor antes do retorno.";
    if(confirmed&&!deviceQueueOn()){primary.hidden=false;primary.textContent="Iniciar retorno";primary.onclick=()=>actReturn(t);}
    else if(confirmed)$("stopSub").textContent="Paradas finalizadas. Peça ao líder para iniciar o retorno desta viagem.";
    $("stopCard").hidden = true;
    $("nextLine").textContent = "";
    problemRow.hidden = false;
    btnProblem.hidden = false;
  } else {
    $("stageRail").innerHTML = "";
    $("stopMeta").textContent = "Viagem";
    $("stopTitle").textContent = chip(t.state).replace(/<[^>]+>/g, "");
    $("stopSub").textContent = "";
    $("stopCard").hidden = true;
  }

  $("tripFoot").textContent = `Viagem · ${t.deliveries.filter((d) => d.active).length} parada(s)`;
  // HOLD de armazenamento: comandos de confirmação não podem alegar sucesso.
  // Abrir rota não é escrita nem confirmação e permanece disponível.
  const blocked = deviceQueueOn() && !!queueHold;
  primary.disabled = blocked && primary.textContent !== "Abrir rota";
  secondary.disabled = blocked;
  notFound.disabled = blocked;
  btnProblem.disabled = blocked;
  // O que o servidor já tem. Que alguém na loja leu, ninguém sabe: por isso o telefone.
  const told = t.notices?.[t.notices.length - 1];
  const note = t.left_open ? (phase === "returning" ? "" : `Esta viagem ficou aberta: seu último registro foi ${t.left_open}. Termine por aqui para pegar a próxima.`)
    : told ? `Você avisou às ${itaimClock.format(new Date(told.at))}${told.what ? `: ${told.what}` : ""}. Se for urgente, ligue para a loja.` : "";
  $("problemNote").hidden = !note;
  $("problemNote").textContent = note;
  if (askingProblem && !problemRow.hidden && !blocked) {
    $("problemChoices").hidden = false;
    primary.hidden = secondary.hidden = problemRow.hidden = $("problemNote").hidden = true;
  }
}

async function act(fn) {
  renderError($("errorBox"), null);
  try {
    const res = await fn();
    try {
      await refresh();
    } catch (e) {
      // Guardada no aparelho e sem rede para reler o domínio: mostra a
      // intenção guardada, sem erro — a ação não falhou.
      if (res?.result?.queued && e?.transport) render();
      else throw e;
    }
  } catch (e) {
    renderError($("errorBox"), e.payload?.result?.error || e.message);
  }
}

/**
 * Native commands must belong to the authenticated Itaim rider, never to
 * the hard-coded demo actor. Validate BEFORE creating the Room event.
 * Standalone browser demo retains its original synthetic identity.
 */
function commandContext(trip) {
  return riderCommandContext({
    nativePresent: nativeFound.present,
    nativeAvailable: !!native,
    snapshot: snap,
    sessionActor: cap.me,
    // Saída ainda guardada no aparelho: a tela já andou, o servidor não. Quem identifica a viagem é a dele.
    trip: trip?._pendingDeparture ? activeTrip() : trip,
  });
}

function actDepart(t) {
  return act(async () => {
    if (!confirm("Confirmar saída da loja?")) return;
    return perform(`dep:${t.trip_id}`, () => ({
      type: "ConfirmTripDeparture",
      command_id: cid("dep"),
      occurred_at: now(),
      ...commandContext(t),
      trip_id: t.trip_id,
    }));
  });
}

function actReturn(t) {return act(async()=>{if(!confirm("Iniciar retorno à loja?"))return;return perform("ret:"+t.trip_id,()=>({type:"StartTripReturn",command_id:cid("ret"),occurred_at:now(),...commandContext(t),trip_id:t.trip_id}));});}
function actReportedReturn(t){return act(async()=>{if(!confirm("Você já retornou à loja?"))return;return perform("ret-close:"+t.trip_id,()=>({type:"CloseTripManually",command_id:cid("ret-close"),occurred_at:now(),...commandContext(t),trip_id:t.trip_id,reason:"Retorno à loja declarado pelo próprio motoboy"}));});}
function actArrive(t, s) {
  return act(async () => {
    return perform(`arr:${t.trip_id}:${s.delivery_id}`, () => ({
      // "Cheguei" e' ato humano: relato, nao deteccao de sensor.
      type: "RecordArrivalReported",
      command_id: cid("arr"),
      occurred_at: now(),
      ...commandContext(t),
      trip_id: t.trip_id,
      delivery_id: s.delivery_id,
    }));
  });
}

function actConfirm(t, s) {
  return act(async () => {
    if (!confirm("Confirmar entrega ao cliente?")) return;
    return perform(`cf:${t.trip_id}:${s.delivery_id}`, () => ({
      type: "ConfirmDelivery",
      command_id: cid("cf"),
      occurred_at: now(),
      ...commandContext(t),
      trip_id: t.trip_id,
      delivery_id: s.delivery_id,
    }));
  });
}

$("btnNotFound").addEventListener("click", () =>
  act(async () => {
    const t = withDeviceIntents(activeTrip());
    const s = currentStop(t);
    if (!t || !s) throw new Error("Sem parada");
    // Só permitido após chegada (UI); domínio valida o restante
    if (!["chegada_detectada", "entrega_sem_confirmacao", "em_rota"].includes(s.state)) {
      throw new Error("Só após registrar a chegada.");
    }
    if (s.state === "em_rota") {
      throw new Error("Registre a chegada (Cheguei) antes de informar cliente não encontrado.");
    }
    return perform(`nf:${t.trip_id}:${s.delivery_id}`, () => ({
      type: "RecordCustomerNotFound",
      command_id: cid("nf"),
      occurred_at: now(),
      ...commandContext(t),
      trip_id: t.trip_id,
      delivery_id: s.delivery_id,
    }));
  }),
);

function askProblem(open) {
  askingProblem = open;
  render();
  (open ? $("problemChoices").querySelector("button") : $("btnProblem")).focus({ preventScroll: true });
}
$("btnProblem").addEventListener("click", () => askProblem(true));
$("btnProblemBack").addEventListener("click", () => askProblem(false));
for (const choice of document.querySelectorAll("[data-problem]")) choice.addEventListener("click", () =>
  act(async () => {
    const t = activeTrip();
    if (!t || !askingProblem) return;
    askingProblem = false; // toque duplo é um aviso só
    try {
      return await perform(`oc:${t.trip_id}:${choice.dataset.problem}`, () => ({
        type: "CreateOccurrence",
        command_id: cid("oc"),
        occurred_at: now(),
        ...commandContext(t),
        occurrence_id: newCommandId("OCC-M"),
        occurrence_type: choice.dataset.problem,
        report: choice.textContent,
        blocks_availability: false,
        related_trip_id: t.trip_id,
      }));
    } catch (e) {
      askProblem(true);
      throw e;
    }
  }),
);

$("btnSyncNow").addEventListener("click", async () => {
  if (nativeFound.present) {
    // O WorkManager decide quando ha rede. A ponte NAO retorna recibo remoto.
    // Aplicativo antigo, politica ausente e outbox ilegivel nao fazem fallback
    // silencioso para o endpoint de demonstracao.
    if (!deviceQueueOn() || queueHold ||
        typeof native?.syncNow !== "function" ||
        !canRequestNativeQueueSync(deviceEvents(), true) || queueHold) {
      renderError($("errorBox"), "Não foi possível solicitar a sincronização nativa. Confira a fila ou peça ajuda.");
      return;
    }
    try {
      native.syncNow();
      manualSyncRequested = true;
      renderDeviceQueue(activeTrip());
      scheduleQueuePoll();
    } catch {
      renderError($("errorBox"), "Não foi possível solicitar a sincronização no aparelho.");
    }
    return;
  }
  // Somente a demonstracao no navegador altera a conexao da fachada demo.
  try {
    await api("/api/connection", {
      method: "POST",
      body: JSON.stringify({ connection: "online" }),
    });
    await refresh();
  } catch (e) {
    renderError($("errorBox"), e.message);
  }
});

// Demo: long-press status to toggle offline (não exposto como “admin de sync”)
$("connLine").addEventListener("dblclick", async () => {
  const next = snap?.connection === "offline" ? "online" : "offline";
  await api("/api/connection", {
    method: "POST",
    body: JSON.stringify({ connection: next }),
  });
  await refresh();
});

/* ---------------- Captura nativa (Q-018) ---------------- */

/** O aparelho recusou ou caiu. O intervalo impede que recusa seguida de pedido vire laço. */
function blockCapture(tripId) {
  cap.requestedTrip = null;
  cap.blockedTrip = tripId;
  cap.blockedUntil = Date.now() + 10_000;
}

/** Liga, desliga e mostra — sempre a partir da regra e do que o nativo disse. */
function syncCapture(t) {
  if (!native) {
    // Navegador comum (ou aplicativo sem a ponte nova): não há GPS nenhum.
    gps.setOffReason(t ? OFF_REASON_TEXT[nativeFound.present ? "ponte_incompativel" : "sem_ponte"] : null);
    $("locLine").textContent = nativeFound.present
      ? "Atualize o aplicativo para a localização funcionar."
      : "A localização é capturada só pelo aplicativo Android, durante a viagem.";
    return;
  }
  if (!cap.ready) {
    // Falha espera antes de tentar de novo. Sem a pausa, cada desenho da tela pedia o termo outra vez.
    if (!cap.initializing && Date.now() >= cap.retryAt) void initCapture();
    return;
  }
  const d = captureDecision({
    native: true,
    actor: cap.me,
    policies: cap.policies,
    ack: cap.ack,
    deviceId: cap.deviceId,
    permission: cap.permission,
    trip: t || null,
  });

  // Desligar: o que foi pedido ou está rodando não vale mais — a viagem
  // acabou, trocou, ou a permissão caiu. GPS só durante viagem ativa (L6).
  const bound = cap.requestedTrip || cap.runningTrip;
  if (bound && (!d.capture || d.trip_id !== bound)) {
    cap.requestedTrip = null;
    cap.runningTrip = null;
    native.stopTripCapture();
  }
  // Recusa do portão nativo só é tentada de novo com fato novo: permissão relida, volta das
  // configurações, ou o próprio aparelho dizendo que o obstáculo saiu. No primeiro aceite é sempre
  // assim: ele só reconhece o motoboy depois de sincronizar, segundos depois do toque.
  if (cap.blockedTrip && (cap.blockedTrip !== d.trip_id || (Date.now() >= cap.blockedUntil && gateReady(native.status())))) cap.blockedTrip = null;
  // Ligar: uma vez por viagem nesta página, e só com ela à vista (o Android não deixa abrir de trás).
  if (d.capture && cap.requestedTrip !== d.trip_id && cap.blockedTrip !== d.trip_id && document.visibilityState !== "hidden") {
    cap.requestedTrip = d.trip_id;
    cap.nativeDetail = null;
    try {
      native.startTripCapture(d.trip_id);
    } catch {
      blockCapture(d.trip_id);
    }
  }
  renderCapture(t, d);
  schedulePoll();
}

/** Aviso de fila GPS retida, separado da captura e das acoes de entrega.
 * Nem HTTP 200, nem painel demo, nem erro remoto viram prova aqui: so Room
 * agregado via status() nativo. Uma ponte antiga nao inventa zero. */
function renderGpsReview() {
  const line = $("gpsReviewLine");
  if (!line) return;
  let notice;
  try {
    notice = gpsReviewNotice(native.status());
  } catch {
    notice = gpsReviewNotice(null);
  }
  // Evita anunciar o mesmo alerta repetidamente a leitores de tela.
  if (line.textContent !== notice.message) line.textContent = notice.message;
  line.hidden = !notice.message;
}

function renderCapture(t, d) {
  renderGpsReview();
  if (cap.runningTrip && d.capture && cap.runningTrip === d.trip_id) {
    gps.start(d.trip_id); // idempotente para a mesma viagem
    gps.setOffReason(null);
  } else {
    if (gps.isRunning()) gps.stop();
    let reason = d.reason;
    if (d.capture) reason = cap.blockedTrip === d.trip_id ? "bloqueado_no_aparelho" : "ligando";
    gps.setOffReason(t ? OFF_REASON_TEXT[reason] : null);
  }
  // A linha de apoio usa as frases que já existem (portão nativo, termo).
  let line = "";
  if (cap.initError) line = cap.initError;
  else if (cap.nativeDetail && !cap.runningTrip) line = cap.nativeDetail;
  else if (d.reason === "termo_recusado") line = DECLINE_CONSEQUENCE;
  else if (d.reason === "sem_permissao" && cap.permission === "denied")
    line = "A permissão de localização está negada nas configurações do aparelho.";
  else if (d.reason === "gps_desligado") line = "A localização está desligada na configuração do sistema.";
  else if (d.reason === "termo_indisponivel") line = "O termo de localização ainda não foi liberado pelo responsável.";
  else if (d.reason === "sem_aceite" || d.reason === "termo_desatualizado")
    line = "Você precisa ler e aceitar o termo de localização.";
  $("locLine").textContent = line;
  $("btnLocationSettings").hidden = !(d.reason === "sem_permissao" && cap.permission === "denied");
}

/** Enquanto houver captura pedida ou rodando, relê a viagem: é assim que o fim chega. */
function schedulePoll() {
  const need = Boolean(cap.requestedTrip || cap.runningTrip || cap.blockedTrip);
  if (need && !pollTimer) {
    pollTimer = setInterval(() => {
      refresh().catch(() => {
        /* sem leitura não há prova de fim: a captura segue até ler de novo */
      });
    }, POLL_MS);
  } else if (!need && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function onNativeMessage(m) {
  if (m.type === "service_state") {
    // Do MainActivity (onResume, resultado do pedido): só a permissão.
    if (typeof m.permission_state === "string") {
      cap.permission = permissionFromNative(m.permission_state);
      cap.blockedTrip = null; // fato novo: vale tentar de novo
    } else if (m.foreground_service_running === true && m.bound_trip_id) {
      cap.runningTrip = String(m.bound_trip_id);
      cap.blockedTrip = null;
      cap.nativeDetail = null;
    } else if (m.foreground_service_running === false && "stop_reason" in m) {
      cap.runningTrip = null; // o serviço parou (encerramento ou portão)
      if (cap.requestedTrip && stoppedByPhone(m.stop_reason)) blockCapture(cap.requestedTrip);
    }
  } else if (m.type === "error") {
    // O portão do Kotlin recusou: a frase é a dele (CaptureGate).
    // Aceite já registrado: falta só o aparelho sincronizar. Pedir para aceitar de novo confundiria.
    cap.nativeDetail = m.block === "term_not_acknowledged" && cap.ack && cap.ack.status === "accepted"
      ? "Aceite registrado. O GPS liga sozinho em instantes."
      : m.detail ? String(m.detail) : null;
    if (cap.requestedTrip) blockCapture(cap.requestedTrip);
  }
  nativeGeo.feed(m);
  syncCapture(activeTrip());
}

function renderDeviceIdentity() {
  const box = $("deviceEnrollment");
  const idValue = $("deviceIdValue");
  const proofValue = $("deviceProofValue");
  if (!box || !idValue || !proofValue) return;
  if (!cap.deviceId || !cap.deviceProof) {
    box.hidden = true;
    idValue.textContent = "";
    proofValue.textContent = "";
    return;
  }
  // Pseudônimo + SHA-256 do segredo. O segredo bruto nunca entra na WebView.
  idValue.textContent = cap.deviceId;
  proofValue.textContent = cap.deviceProof;
  box.hidden = false;
}

const CAPTURE_RETRY_MS = 60_000;
async function initCapture() {
  cap.initializing = true;
  try {
    // A identidade do aparelho vem do nativo e precisa ser visível até antes
    // do login/autorização: é justamente o valor que o responsável cadastra.
    const caps = native.capabilities() || {};
    cap.deviceId = typeof caps.device_id === "string" && caps.device_id ? caps.device_id : null;
    cap.deviceProof = typeof caps.device_proof_sha256 === "string" && /^[0-9a-f]{64}$/.test(caps.device_proof_sha256)
      ? caps.device_proof_sha256
      : null;
    cap.appVersion = typeof caps.app_version === "string" ? caps.app_version : null;
    renderDeviceIdentity();
    // O aviso vem do Room local e nao deve esperar sessao/termo via rede.
    renderGpsReview();

    const sess = await api("/api/session");
    cap.me = sess.actor || null;
    const st = native.status();
    cap.permission = permissionFromStatus(st);
    cap.runningTrip = st && st.active_trip_id ? String(st.active_trip_id) : null;
    if (cap.me && cap.me.role === "motoboy_interno") {
      // Políticas: busca com a sessão do motoboy e repassa ao Kotlin o corpo
      // EXATO que o servidor deu — a página não reconstrói política.
      const res = await fetch("/api/policies");
      const body = await res.text();
      if (!res.ok) throw new Error("Não foi possível ler a configuração de localização.");
      native.applyServerPolicies(body);
      cap.policies = JSON.parse(body);
      const flagOn = cap.policies.flags && cap.policies.flags.gps_capture_enabled === true;
      const publishable = cap.policies.term && cap.policies.term.publishable === true;
      if (flagOn && publishable && cap.deviceId) {
        const q = new URLSearchParams({ device_id: cap.deviceId });
        if (cap.deviceProof) q.set("device_proof", cap.deviceProof);
        if (cap.appVersion) q.set("app_version", cap.appVersion);
        const tr = await api(`/api/term?${q}`);
        if (tr.acknowledgement) adoptAck(tr.acknowledgement);
        else if (tr.term) showConsent(tr.term);
      }
    }
    cap.initError = null;
    cap.ready = true;
  } catch (e) {
    cap.initError = e && e.message ? e.message : "Não foi possível preparar a localização.";
    // Tenta sozinho de minuto em minuto: autorizado o celular, o GPS liga sem ninguém reabrir o app.
    cap.retryAt = Date.now() + CAPTURE_RETRY_MS;
    clearTimeout(cap.retryTimer);
    cap.retryTimer = setTimeout(() => { if (!cap.ready && !cap.initializing) void initCapture(); }, CAPTURE_RETRY_MS + 50);
    $("locLine").textContent = cap.initError;
  } finally {
    cap.initializing = false;
  }
  if (cap.ready) syncCapture(activeTrip());
  // Políticas lidas: a fila do aparelho pode estar anunciada — repinta com ela.
  if (snap) render();
}

/** O registro é do servidor; o Kotlin guarda a cópia e confere o aparelho. */
function adoptAck(record) {
  const r = native.recordTermAcknowledgement(record);
  if (!r || r.ok !== true) throw new Error("O aparelho não aceitou o registro do termo.");
  cap.ack = record;
  $("consent").hidden = true;
  // Permissão só DEPOIS do termo registrado (ordem do primeiro acesso).
  if (record.status === "accepted" && cap.permission !== "granted" && !cap.permissionAsked) {
    cap.permissionAsked = true;
    native.requestLocationPermission();
  }
}

function showConsent(term) {
  cap.consent = createConsentScreen({
    term,
    summary: term.summary || "",
    onAccept: () => answerTerm("accepted"),
    onDecline: () => answerTerm("declined"),
    onRender: renderConsent,
  });
  $("consent").hidden = false;
  renderConsent(cap.consent.state());
}

function renderConsent(st) {
  renderConsentScreen($("consentText"), st);
  $("btnConsentFull").textContent = CONSENT_LABELS.read_full;
  $("consentCheckLabel").textContent = CONSENT_LABELS.checkbox;
  $("consentCheck").checked = st.checked;
  $("btnConsentAccept").textContent = CONSENT_LABELS.accept;
  $("btnConsentAccept").disabled = !st.can_accept;
  $("btnConsentDecline").textContent = CONSENT_LABELS.decline;
  $("btnConsentDecline").disabled = !st.can_decline;
}

/** A página manda só a escolha e o aparelho; o servidor monta o registro. */
async function answerTerm(status) {
  const res = await fetch("/api/term/acknowledge", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, device_id: cap.deviceId, app_version: cap.appVersion || undefined }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok !== true || !data.record) {
    throw new Error(data.human || "Não foi possível registrar a resposta ao termo.");
  }
  adoptAck(data.record);
  syncCapture(activeTrip());
  return { ok: true };
}

$("consentCheck").addEventListener("change", (e) => {
  if (cap.consent) cap.consent.setChecked(e.target.checked === true);
});
$("btnConsentFull").addEventListener("click", () => {
  if (cap.consent) cap.consent.toggleFull();
});
$("btnConsentAccept").addEventListener("click", () => {
  if (cap.consent) void cap.consent.accept({});
});
$("btnConsentDecline").addEventListener("click", () => {
  if (cap.consent) cap.consent.decline({}).catch((e) => renderError($("errorBox"), e.message));
});
const withdrawButton=$("btnWithdrawConsent");
if (withdrawButton && native?.requestConsentWithdrawal) {
  withdrawButton.hidden=false;
  withdrawButton.addEventListener("click",()=>native.requestConsentWithdrawal());
}
$("btnLocationSettings").addEventListener("click", () => {
  if (native) native.openAppSettings();
});
document.addEventListener("visibilitychange", () => {
  // Volta do mapa ou das configurações: relê a viagem na hora.
  if (native && document.visibilityState === "visible") {
    // Volta do mapa/ajustes tambem relê pontos retidos sem aguardar API.
    renderGpsReview();
    refresh().catch(() => {});
  }
});

if (native) {
  listenNative(window, onNativeMessage);
  // Começa pelo nativo para expor o device_id pseudônimo mesmo antes de o
  // login do piloto existir. A autorização do aparelho depende desse valor.
  void initCapture();
}
// Sem código guardado, a entrada aparece no topo; a identidade do aparelho
// continua visível (o responsável a cadastra antes do primeiro acesso).
ensureAccess({
  gateBefore: $("main").firstElementChild,
  logoutIn: document.querySelector(".m-header"),
  recoverSavedAccess: true,
}).then((actor) => {
  if (actor) refresh().catch((e) => renderError($("errorBox"), e.message));
});
