import {
  snapshot,
  api,
  chip,
  renderError,
  connectionState,
  newCommandId,
  createPendingCommands,
} from "../shared/client.js";
import { ensureAccess } from "../shared/access-gate.js";
import {
  createDispatchLocation,
  renderLocationLine,
  renderTimeline,
} from "./dispatch-location.js";

const $ = (id) => document.getElementById(id);
let snap = null;
let filter = "all";
let selected = new Set();
let focusTripId = null;
const routeInputs = new Map();
let neemoRoutes = new Map();
let routeProof = null;
let routeRequest = 0;

const mins = seconds => Math.ceil(seconds / 60);
function discardPreview() {
  routeProof = null;
  routeRequest++;
  $("routeOrder").replaceChildren();
  $("routeStatus").textContent = "";
  $("btnRoutePreview").disabled = false;
}

function renderRouteInputs() {
  const panel = $("dispatchRoute");
  const intended = [...selected];
  panel.hidden = snap?.rider_self_dispatch === true || !intended.length || snap?.session_required !== true ||
    !["operador_expedicao","lider_delivery","gerente"].includes(snap?.actor?.role);
  if (panel.hidden) panel.open = false;
  for (const ref of routeInputs.keys()) if (!selected.has(ref)) routeInputs.delete(ref);
  const container = $("routeStops");
  container.replaceChildren();
  if (panel.hidden) return;
  for (const ref of intended) {
    const known = snap.ready_orders.find(order => order.order_ref === ref);
    const draft = routeInputs.get(ref) || {};
    const row = document.createElement("div");
    row.className = "item";
    const destination = document.createElement("input");
    destination.maxLength = 180;
    destination.value = draft.destination ?? neemoRoutes.get(ref) ?? "";
    destination.placeholder = "Rua e número ou coordenadas";
    destination.setAttribute("aria-label", "Destino de " + (known?.label || ref));
    const due = document.createElement("input");
    due.type = "number";
    due.min = "1";
    due.max = "180";
    due.value = draft.due || "";
    due.placeholder = "Prazo em min (opcional)";
    due.setAttribute("aria-label", "Prazo restante de " + (known?.label || ref));
    const change = () => {
      routeInputs.set(ref, { destination: destination.value, due: due.value });
      discardPreview();
    };
    destination.addEventListener("input", change);
    due.addEventListener("input", change);
    const label = document.createElement("strong");
    label.textContent = known?.label || ref;
    row.append(label, destination, due);
    container.append(row);
  }
}

$("btnRoutePreview").addEventListener("click", async () => {
  const stops = [...selected].map(ref => {
    const draft = routeInputs.get(ref);
    return { order_ref: ref, destination: draft?.destination ?? neemoRoutes.get(ref) ?? "", ...(draft?.due ? { due_minutes: Number(draft.due) } : {}) };
  });
  const status = $("routeStatus");
  discardPreview();
  const request = routeRequest;
  if (stops.some(stop => stop.destination.trim().length < 6)) {
    status.textContent = "Informe o destino dos pedidos selecionados.";
    return;
  }
  $("btnRoutePreview").disabled = true;
  status.textContent = "Calculando a rota…";
  try {
    const response = await fetch("/api/dispatch-route/preview", {
      method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({stops}),
    });
    const data = await response.json();
    if (request !== routeRequest) return;
    if (!response.ok || !data.ok) {
      const labels = (data.orders || []).map(ref => snap.ready_orders.find(o => o.order_ref === ref)?.label || ref);
      status.textContent = (data.human || "Rota indisponível neste momento.") + (labels.length ? " Confira " + labels.join(", ") + "." : "");
      return;
    }
    routeProof = data.proof;
    for (const stop of data.route.stops) {
      const item = document.createElement("li");
      const label = snap.ready_orders.find(o => o.order_ref === stop.order_ref)?.label || stop.order_ref;
      item.textContent = label + " · chegada em " + mins(stop.arrival_seconds) + " min" +
        (stop.late_seconds > 0 ? " · risco de atraso de " + mins(stop.late_seconds) + " min" : "");
      $("routeOrder").append(item);
    }
    status.textContent = "Ida, paradas e volta: " + mins(data.route.total_seconds) + " min · " +
      (data.route.total_meters / 1000).toLocaleString("pt-BR", {maximumFractionDigits:1}) + " km";
  } catch {
    if (request === routeRequest) status.textContent = "Não foi possível calcular. A montagem manual segue disponível.";
  } finally {
    if (request === routeRequest) $("btnRoutePreview").disabled = false;
  }
});

const now = () => new Date().toISOString();
const cid = (p) => newCommandId(p);
// Toque repetido depois de queda de rede reenvia a MESMA ação (shared/client.js).
const pending = createPendingCommands();

/* Encerramento ADMINISTRATIVO pelo console. Nunca é um clique só: o botão abre um painel que
   exige motivo escrito (mínimo CLOSE_REASON_MIN caracteres) e a declaração de que nada é
   confirmado como entregue. O responsável é quem entrou com o código: o servidor grava o ator
   da sessão no evento trip_closed_manual, com o motivo — o painel só mostra quem será. */
const CLOSE_REASON_MIN = 10;
const CLOSABLE_STATES = ["em_rota", "retornando", "sem_atualizacao"];
let closeDraft = null; // { tripId, reason, ack }
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function closeReasonOk(reason) {
  return String(reason ?? "").trim().length >= CLOSE_REASON_MIN;
}
const ROLE_LABEL = {
  operador_expedicao: "Operador",
  lider_delivery: "Líder",
  gerente: "Gerente",
  motoboy_interno: "Motoboy",
};

/** Rótulos de endereço só a partir de dados conhecidos (order label) — sem coordenadas inventadas */
function addressLabel(orderRef) {
  const o = (snap?.ready_orders || []).find((x) => x.order_ref === orderRef);
  if (o?.label) {
    const parts = o.label.split("·").map((s) => s.trim());
    return parts[parts.length - 1] || orderRef;
  }
  return orderRef;
}

function riderName(id) {
  const known = (snap?.internal_riders || []).find((r) => r.rider_id === id);
  if (known) return known.label;
  if (id === "rid-demo") return "Carlos";
  return id;
}

/**
 * Motoboy da casa para a próxima viagem. A lista vem do servidor (mesma fonte
 * que autentica). Um só: já vem escolhido. Mais de um: o operador escolhe —
 * nenhum padrão silencioso decide por ele.
 */
function renderRiderPick() {
  const sel = $("riderSelect");
  const btn = $("btnCreateTrip");
  if (!sel || !btn) return;
  if (snap?.rider_self_dispatch === true) {
    $("riderPick").hidden = true;
    if (!$("maxStops").hidden) {
      const limit = $("maxStops");
      limit.hidden = true;
      $("tripAssemblyHelp").replaceChildren("Confirme os pedidos prontos e acompanhe as viagens. Os motoboys montam e iniciam a rota pelo app.", limit);
    }
    $("ready-title").textContent = "Pedidos prontos";
    document.querySelector('a[href="#ready-title"]').textContent = "Pedidos prontos";
    btn.hidden = true;
    btn.disabled = true;
    selected.clear();
    return;
  }
  const roster = snap?.internal_riders || [];
  const current = sel.value;
  const options = roster.length > 1 ? [`<option value="">Escolha o motoboy</option>`] : [];
  for (const r of roster) {
    const label = String(r.label).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const id = String(r.rider_id).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    options.push(`<option value="${id}">${label}</option>`);
  }
  sel.innerHTML = options.join("");
  if (roster.some((r) => r.rider_id === current)) sel.value = current;
  $("riderPick").hidden = roster.length === 0;
  btn.disabled = roster.length === 0;
  if (roster.length === 0) {
    $("tripHint").textContent = "Nenhum motoboy da casa cadastrado neste piloto.";
  }
}

async function refresh() {
  try {
    snap = await snapshot();
    $("maxStops").textContent = String(snap.policy.max_stops);
    const cs = connectionState(snap.connection, snap.pending_sync || 0);
    $("conn").textContent = cs.header;
    $("conn").dataset.mode = cs.mode;
    $("conn").className =
      "chip " +
      (cs.mode === "offline" ? "warn" : cs.mode === "pending_sync" ? "warn" : "neutral");
    const roleLabel = {
      operador_expedicao: "Operador",
      lider_delivery: "Líder",
      gerente: "Gerente",
      motoboy_interno: "Motoboy",
    }[snap.actor.role] || snap.actor.role;
    // Status de linha: nunca "sem rede" se online
    $("statusLine").textContent =
      cs.mode === "offline"
        ? `${roleLabel} · offline`
        : cs.mode === "pending_sync"
          ? `${roleLabel} · sincronização pendente (${snap.pending_sync || 0})`
          : `${roleLabel} · online`;
    // No piloto o papel vem do código de quem entrou: o seletor é da demonstração.
    if (snap.session_required === true) $("role").hidden = true;
    // O erro de cada ação é mostrado pela própria ação. Repintar aqui o último
    // erro do snapshot apagava o aviso de queda de rede e, antes de o erro ser
    // por ator, mostrava em todo terminal o DUPLICATE_COMMAND de outro.
    renderRiderPick();
    renderReady();
    renderRouteInputs();
    void refreshIntake();
    renderTrips();
    renderRiders();
    renderExpeditions();
    renderOcc();
    renderFocus();
    refreshFocusLocation();
  } catch (e) {
    renderError($("errorBox"), e.message || "Falha ao carregar");
    $("statusLine").textContent = "Erro técnico";
  }
}

function renderReady() {
  const box = $("readyList");
  // Canal explicito prevalece sobre prefixos do numero do pedido.
  // Canal ausente continua sujeito a conferencia manual e ao guarda do servidor.
  const own = (snap.ready_orders || []).filter(
    (o) =>
      o.channel === "proprio" ||
      o.channel === "app" ||
      (o.channel === undefined && !o.order_ref.startsWith("IF-")),
  );
  const eligible = new Set(own.map((o) => o.order_ref));
  for (const ref of selected) if (!eligible.has(ref)) selected.delete(ref);
  if (!own.length) {
    box.innerHTML = `<div class="empty">Nenhum pedido próprio pronto.</div>`;
    return;
  }
  box.innerHTML = own
    .map(
      (o) => `
    <div class="item" role="listitem">
      <label>
        ${snap.rider_self_dispatch === true ? "" : `<input type="checkbox" data-order="${o.order_ref}" ${selected.has(o.order_ref) ? "checked" : ""} />`}
        <span><strong>${o.label}</strong><div class="meta">${o.channel === undefined ? "Origem não informada · confirmar antes de montar viagem" : "Próprio · pronto para formação"}</div></span>
      </label>
    </div>`,
    )
    .join("");
  box.querySelectorAll("input[type=checkbox]").forEach((el) => {
    el.addEventListener("change", () => {
      const id = el.getAttribute("data-order");
      if (el.checked) selected.add(id);
      else selected.delete(id);
      discardPreview();
      renderRouteInputs();
    });
  });
}

function tripMatches(t) {
  if (filter === "all") return true;
  if (filter === "pendencias") {
    return t.deliveries.some(
      (d) =>
        d.active &&
        (d.state === "entrega_sem_confirmacao" || d.state === "cliente_nao_encontrado"),
    );
  }
  return t.state === filter;
}

/** Viagem encerrada: diz COMO. Administrativo nunca se parece com entrega confirmada. */
function closeLine(t) {
  if (t.state !== "encerrada" || !t.close) return "";
  if (t.close.mode !== "manual") return `<div class="meta">Encerrada no fluxo normal</div>`;
  const semConf = t.deliveries.filter((d) => d.active && d.state !== "entregue_confirmado").length;
  return `<div class="meta close-admin" data-close="manual">
    <strong>Encerramento administrativo</strong> · não confirma entrega${semConf ? ` · ${semConf} pedido(s) sem confirmação` : ""}
    <br>Motivo: ${esc(t.close.reason)}${t.close.actor_id ? ` · por ${esc(t.close.actor_id)}` : ""}
  </div>`;
}

function renderTrips() {
  const list = (snap.trips || []).filter(tripMatches);
  $("emptyTrips").hidden = list.length > 0;
  $("tripsList").innerHTML = list
    .map((t) => {
      const pend = t.deliveries.some(
        (d) => d.active && d.state === "entrega_sem_confirmacao",
      );
      const dels = t.deliveries
        .map(
          (d) =>
            `<div class="meta">${d.active ? "●" : "○"} ${d.order_ref} · ${chip(d.state)}${d.active ? "" : " (fora do ativo)"}</div>`,
        )
        .join("");
      return `<div class="item ${focusTripId === t.trip_id ? "active" : ""} ${pend ? "pend" : ""}" role="listitem" tabindex="0" data-focus="${t.trip_id}">
        <div style="width:100%;cursor:pointer">
          <div><strong>Viagem</strong> ${chip(t.state)} <span class="trip-id">${t.trip_id}</span></div>
          <div class="meta">Motoboy: ${riderName(t.courier_actor_id)}</div>
          ${closeLine(t)}
          ${dels}
        </div>
      </div>`;
    })
    .join("");
  $("tripsList").querySelectorAll("[data-focus]").forEach((el) => {
    el.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); el.click(); $("focus-title").focus(); }
    });
    el.addEventListener("click", () => {
      focusTripId = el.getAttribute("data-focus");
      renderFocus();
      renderTrips();
      refreshFocusLocation();
    });
  });
}


/* Localizacao e linha do tempo da viagem em foco.
   Busca so' quando ha' viagem selecionada: sem foco, nada e' consultado. */
const dispatchLocation = createDispatchLocation({
  fetchJson: async (url) => {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    return r.ok ? r.json() : null;
  },
  onRender: (st) => {
    renderLocationLine($("locLine"), st);
    renderTimeline($("tripTimeline"), st);
    const info = $("tripRouteSummary");
    const route = st.route_summary;
    info.hidden = !route;
    info.textContent = route
      ? "Previsão na montagem: " + mins(route.plan.total_seconds) + " min" +
        (route.elapsed_seconds !== null ? " · até o encerramento: " + mins(route.elapsed_seconds) + " min" : "") +
        (route.route_changed ? " · paradas alteradas depois da previsão." : "")
      : "";
  },
});

function refreshFocusLocation() {
  if (!focusTripId) {
    dispatchLocation.refresh(null);
    return;
  }
  void dispatchLocation.refresh(focusTripId);
}

function renderFocus() {
  const trips = snap?.trips || [];
  const pendTrip = trips.find((t) =>
    t.deliveries.some(
      (d) => d.active && d.state === "entrega_sem_confirmacao",
    ),
  );
  const active =
    (focusTripId && trips.find((t) => t.trip_id === focusTripId)) ||
    pendTrip ||
    trips.find((t) => t.state === "em_rota") ||
    trips.find((t) => t.state === "preparando_saida") ||
    trips[0];

  focusTripId = active ? active.trip_id : null;

  const panel = $("focusPanel");
  const status = $("focusStatus");
  const title = $("focus-title");
  const sub = $("focusSub");
  const detail = $("focusDetail");
  const actions = $("focusActions");
  const seqBox = $("addressSeq");
  const mapNote = $("mapNote");
  if (panel) panel.classList.remove("is-attention", "is-deep");

  if (!active) {
    status.innerHTML = `<span class="dot green"></span> Em fluxo`;
    title.textContent = "Nada pedindo você agora.";
    sub.textContent =
      "Quando houver viagem em montagem ou pendência, o foco aparece aqui.";
    detail.innerHTML = "";
    actions.innerHTML = "";
    seqBox.hidden = true;
    seqBox.innerHTML = "";
    mapNote.hidden = false;
    return;
  }

  const pendDel = active.deliveries.find(
    (d) => d.active && d.state === "entrega_sem_confirmacao",
  );
  const openDels = active.deliveries.filter((d) => d.active);
  const isDispatchOperator = snap.actor?.role === "operador_expedicao";

  if (pendDel) {
    if (panel) panel.classList.add("is-attention");
    status.innerHTML = `<span class="dot amber"></span> Atenção`;
    title.textContent = `Parada ${pendDel.planned_stop_order} ainda não foi confirmada.`;
    sub.textContent = `${riderName(active.courier_actor_id)} está com a viagem. Sabemos o endereço e o estado — não a posição agora.`;
    detail.innerHTML = `<div class="card edge-amber">
      <strong>${pendDel.order_ref} · ${addressLabel(pendDel.order_ref)}</strong>
      <div class="meta">Aguardando confirmação</div>
    </div>`;
  } else if (active.state === "preparando_saida") {
    status.innerHTML = `<span class="dot green"></span> Montagem`;
    title.textContent = `${openDels.length} pedido(s) com ${riderName(active.courier_actor_id)}.`;
    sub.textContent = isDispatchOperator
      ? "A saída é confirmada pelo motoboy."
      : "Confirme a saída quando a equipe estiver pronta.";
    detail.innerHTML = "";
  } else if (active.state === "em_rota") {
    status.innerHTML = `<span class="dot green"></span> Em rota`;
    title.textContent = `Viagem com ${riderName(active.courier_actor_id)}.`;
    sub.textContent =
      "Acompanhamento por confirmações de parada. A localização ao vivo aparece abaixo quando o motoboy está com o GPS ligado.";
    detail.innerHTML = "";
  } else if (active.state === "retornando") {
    status.innerHTML = `<span class="dot amber"></span> Retorno`;
    title.textContent = `${riderName(active.courier_actor_id)} retornando à casa.`;
    sub.textContent = isDispatchOperator
      ? "Aguarde o encerramento da viagem."
      : "Aguarde o encerramento ou encerre manualmente se necessário.";
    detail.innerHTML = "";
  } else {
    status.innerHTML = `<span class="dot green"></span> Viagem`;
    title.textContent = chip(active.state).replace(/<[^>]+>/g, "") || "Viagem";
    title.textContent = `Viagem ${active.state.replace(/_/g, " ")}`;
    sub.textContent = riderName(active.courier_actor_id);
    detail.innerHTML = "";
  }

  // Sequência de endereços (nunca pins em mapa inventado)
  seqBox.hidden = false;
  seqBox.innerHTML = openDels
    .map((d) => {
      const st =
        d.state === "entregue_confirmado"
          ? "CONFIRMADA"
          : d.state === "entrega_sem_confirmacao"
            ? "AGUARDANDO CONFIRMAÇÃO"
            : d.state === "chegada_detectada"
              ? "CHEGADA REGISTRADA"
              : d.state === "em_rota"
                ? "NA SEQUÊNCIA"
                : d.state.replace(/_/g, " ").toUpperCase();
      const pend = d.state === "entrega_sem_confirmacao";
      return `<div class="addr-chip ${pend ? "pend" : ""}">
        <div class="n">${String(d.planned_stop_order).padStart(2, "0")} · ${st}</div>
        <div class="addr">${addressLabel(d.order_ref)} · ${d.order_ref}</div>
      </div>`;
    })
    .join("");

  mapNote.hidden = false;
  mapNote.textContent =
    "Destinos aparecem como sequência de endereços. O mapa da rota depende de geocodificação real e ainda não está ligado.";

  const btns = [];
  if (!isDispatchOperator && active.state === "preparando_saida") {
    btns.push(
      `<button type="button" class="primary" data-act="depart" data-trip="${active.trip_id}">Confirmar saída</button>`,
    );
  }
  if (!isDispatchOperator && active.state === "em_rota") {
    btns.push(
      `<button type="button" class="primary" data-act="return" data-trip="${active.trip_id}">Iniciar retorno</button>`,
    );
  }
  // Só onde o domínio aceita encerramento manual (antes o botão aparecia na montagem e falhava).
  if (!isDispatchOperator && CLOSABLE_STATES.includes(active.state) && closeDraft?.tripId !== active.trip_id) {
    btns.push(
      `<button type="button" data-act="close" data-trip="${active.trip_id}">Encerrar viagem…</button>`,
    );
  }
  if (["em_rota", "retornando", "preparando_saida"].includes(active.state)) {
    btns.push(
      `<button type="button" class="ghost" data-act="remove" data-trip="${active.trip_id}">Tirar um pedido</button>`,
    );
  }
  if (closeDraft && (isDispatchOperator || closeDraft.tripId !== active.trip_id || !CLOSABLE_STATES.includes(active.state))) closeDraft = null;
  actions.innerHTML = btns.join("") + (closeDraft ? closePanelHtml(active) : "");
  actions.querySelectorAll("button[data-act]").forEach((btn) => {
    btn.addEventListener("click", () => onTripAct(btn.dataset.act, btn.dataset.trip));
  });
  if (closeDraft) wireClosePanel();
}

function closePanelHtml(trip) {
  const abertas = trip.deliveries.filter((d) => d.active && d.state !== "entregue_confirmado");
  const who = snap?.actor
    ? `${esc(ROLE_LABEL[snap.actor.role] || snap.actor.role)} · ${esc(snap.actor.actor_id)}`
    : "quem entrou com o código";
  return `<section class="close-panel" id="closePanel" role="dialog" aria-labelledby="closePanelTitle">
    <h3 id="closePanelTitle">Encerramento administrativo</h3>
    <p>Encerra a viagem no sistema. <strong>Não confirma entrega.</strong>
      ${abertas.length ? `${abertas.length} pedido(s) ficam como estão: ${abertas.map((d) => esc(d.order_ref)).join(", ")}.` : "Nenhum pedido aberto."}</p>
    <p class="meta">Responsável registrado: <strong id="closeWho">${who}</strong></p>
    <label for="closeReason">Motivo (obrigatório, mínimo ${CLOSE_REASON_MIN} caracteres)</label>
    <textarea id="closeReason" maxlength="280" rows="2" placeholder="Ex.: motoboy voltou e a viagem ficou aberta no aparelho">${esc(closeDraft.reason)}</textarea>
    <label class="ack"><input type="checkbox" id="closeAck" ${closeDraft.ack ? "checked" : ""}>
      Entendo que isto não confirma nenhuma entrega</label>
    <div class="actions">
      <button type="button" class="ghost" id="closeCancel">Cancelar</button>
      <button type="button" class="danger" id="closeConfirm" data-trip="${trip.trip_id}" disabled>Encerrar administrativamente</button>
    </div>
  </section>`;
}

function wireClosePanel() {
  const reason = $("closeReason"), ack = $("closeAck"), ok = $("closeConfirm");
  const sync = () => {
    closeDraft.reason = reason.value;
    closeDraft.ack = ack.checked;
    ok.disabled = !(closeReasonOk(reason.value) && ack.checked);
  };
  reason.addEventListener("input", sync);
  ack.addEventListener("change", sync);
  $("closeCancel").addEventListener("click", () => { closeDraft = null; renderFocus(); });
  $("closePanel").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeDraft = null; renderFocus(); }
  });
  ok.addEventListener("click", () => onTripAct("close-confirm", ok.dataset.trip));
  sync();
}

async function onTripAct(act, tripId) {
  renderError($("errorBox"), null);
  try {
    if (act === "depart") {
      await pending.run(`dep:${tripId}`, () => ({
        type: "ConfirmTripDeparture",
        command_id: cid("dep"),
        occurred_at: now(),
        unit_id: "demo-unit",
        trip_id: tripId,
        actor: { actor_id: "rid-demo", role: "motoboy_interno" },
      }));
    } else if (act === "return") {
      await pending.run(`ret:${tripId}`, () => ({
        type: "StartTripReturn",
        command_id: cid("ret"),
        occurred_at: now(),
        unit_id: "demo-unit",
        trip_id: tripId,
        actor: { actor_id: "rid-demo", role: "motoboy_interno" },
      }));
    } else if (act === "close") {
      // Primeiro toque só abre o painel: nada é enviado.
      closeDraft = { tripId, reason: "", ack: false };
      renderFocus();
      $("closeReason")?.focus();
      return;
    } else if (act === "close-confirm") {
      const draft = closeDraft;
      if (!draft || draft.tripId !== tripId || !draft.ack || !closeReasonOk(draft.reason)) {
        throw new Error("Encerramento exige motivo e confirmação");
      }
      const reason = draft.reason.trim();
      await pending.run(`cls:${tripId}`, () => ({
        type: "CloseTripManually",
        command_id: cid("cls"),
        occurred_at: now(),
        unit_id: "demo-unit",
        trip_id: tripId,
        reason,
        // Na demonstração vale este ator; no piloto o servidor troca pelo da sessão.
        actor: { actor_id: "lid-demo", role: "lider_delivery" },
      }));
      closeDraft = null;
    } else if (act === "remove") {
      const t = snap.trips.find((x) => x.trip_id === tripId);
      const d = t?.deliveries.find((x) => x.active);
      if (!d) throw new Error("Nenhuma entrega ativa");
      await pending.run(`rm:${tripId}:${d.delivery_id}`, () => ({
        type: "RemoveDeliveryFromTrip",
        command_id: cid("rm"),
        occurred_at: now(),
        unit_id: "demo-unit",
        trip_id: tripId,
        delivery_id: d.delivery_id,
        reason: "Remoção pelo console",
      }));
    }
    await refresh();
  } catch (e) {
    renderError($("errorBox"), e.payload?.result?.error || e.message);
  }
}

function renderRiders() {
  const list = snap.riders || [];
  $("emptyRiders").hidden = list.length > 0;
  // Celular que pediu GPS e ninguém autorizou: enquanto isso, a viagem dele fica sem posição.
  const phones = snap.phones_waiting || [];
  if (phones.length) $("emptyRiders").hidden = true;
  $("ridersList").innerHTML = phones.map((p) => `<div class="item" role="listitem" data-phone-waiting>
      <div><strong>${esc(p.label)}</strong> <span class="chip warn">Celular sem autorização</span>
        <div class="meta">O GPS dele não liga até este celular ser autorizado.</div>
        <div class="meta" style="overflow-wrap:anywhere">Aparelho: ${esc(p.device_id)}<br>Vínculo: ${esc(p.proof || "abra o app atualizado neste celular")}</div></div>
    </div>`).join("") + list
    .map(
      (r) => `<div class="item" role="listitem">
      <div>
        <strong>${riderName(r.rider_id)}</strong> ${chip(r.availability)}
        <div class="meta">${r.active_trip_id ? "Em viagem" : "Sem viagem ativa"}
        ${r.occurrence_blocking_availability ? " · ocorrência bloqueia disponibilidade" : ""}</div>
      </div>
      <div class="actions">
        <button type="button" data-rider="${r.rider_id}" data-pause="1">Pausa</button>
        <button type="button" data-rider="${r.rider_id}" data-support="1">Apoio</button>
      </div>
    </div>`,
    )
    .join("");
  $("ridersList").querySelectorAll("button[data-rider]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        if (btn.dataset.pause) {
          await pending.run(`p:${btn.dataset.rider}`, () => ({
            type: "SetRiderPause",
            command_id: cid("p"),
            occurred_at: now(),
            unit_id: "demo-unit",
            rider_id: btn.dataset.rider,
            paused: true,
            actor: { actor_id: btn.dataset.rider, role: "motoboy_interno" },
          }));
        } else {
          await pending.run(`s:${btn.dataset.rider}`, () => ({
            type: "SetRiderSupport",
            command_id: cid("s"),
            occurred_at: now(),
            unit_id: "demo-unit",
            rider_id: btn.dataset.rider,
            support: true,
            actor: { actor_id: btn.dataset.rider, role: "motoboy_interno" },
          }));
        }
        await refresh();
      } catch (e) {
        renderError($("errorBox"), e.payload?.result?.error || e.message);
      }
    });
  });
}

function renderExpeditions() {
  const list = snap.handoffs || [];
  $("handoffList").innerHTML = list.length
    ? list
        .map(
          (h) => `<div class="item"><div>
      <strong>${h.external_order_ref}</strong> ${chip(h.state)}
      <div class="meta">${h.confirmed ? "Entregue ao motoboy do iFood" : "Aguardando entregador / conferência"}</div>
    </div></div>`,
        )
        .join("")
    : `<div class="empty">Nenhuma expedição iFood nesta sessão.</div>`;
}

function renderOcc() {
  const list = snap.occurrences || [];
  $("occList").innerHTML = list.length
    ? list
        .map(
          (o) => `<div class="item"><div>
      <strong>Ocorrência</strong> ${chip(o.state)}
      <div class="meta">${o.report}${o.blocks_availability ? " · bloqueia disponibilidade" : ""}</div>
    </div></div>`,
        )
        .join("")
    : `<div class="empty">Nenhuma ocorrência aberta.</div>`;
}

$("btnCreateTrip").addEventListener("click", async () => {
  renderError($("errorBox"), null);
  const orders = [...selected];
  if (!orders.length) {
    renderError($("errorBox"), "Selecione ao menos um pedido próprio.");
    return;
  }
  const max = snap.policy.max_stops;
  const rider = $("riderSelect")?.value || "";
  if (!rider) {
    renderError($("errorBox"), "Escolha o motoboy da casa para esta viagem.");
    return;
  }
  const deliveries = orders.map((order_ref) => {
    const entry = (snap.ready_orders || []).find((o) => o.order_ref === order_ref);
    return {
      delivery_id: `D-${order_ref}`,
      order_ref,
      ...(entry?.channel ? { channel: entry.channel } : {}),
    };
  });
  try {
    let sent = null;
    const res = await pending.run(
      `ct:${[...orders].sort().join(",")}:${rider}`,
      () => ({
        type: "CreateTrip",
        command_id: cid("ct"),
        occurred_at: now(),
        unit_id: "demo-unit",
        trip_id: newCommandId("T"),
        courier_actor_id: rider,
        deliveries,
        ...(routeProof ? { route_preview: routeProof } : {}),
        actor: { actor_id: "ops-demo", role: $("role").value },
      }),
      (b) => { sent = b; },
    );
    const tripId = sent.trip_id;
    if (!res.result?.ok) {
      renderError($("errorBox"), res.result?.error || "Rejeitado");
    } else {
      orders.forEach((o) => selected.delete(o));
      discardPreview();
      focusTripId = tripId;
      $("tripHint").textContent = `Viagem montada (limite ${max} paradas).`;
    }
    await refresh();
  } catch (e) {
    renderError($("errorBox"), e.payload?.result?.error || e.message);
    await refresh();
  }
});

$("btnOcc").addEventListener("click", async () => {
  try {
    await pending.run("occ:demo", () => ({
      type: "CreateOccurrence",
      command_id: cid("occ"),
      occurred_at: now(),
      unit_id: "demo-unit",
      occurrence_id: newCommandId("OCC"),
      occurrence_type: "demo",
      report: "Relato simulado de demonstração",
      blocks_availability: false,
    }));
    await refresh();
  } catch (e) {
    renderError($("errorBox"), e.payload?.result?.error || e.message);
  }
});

$("role").addEventListener("change", async () => {
  focusTripId = null;
  dispatchLocation.setTrip(null);
  await api("/api/actor", {
    method: "POST",
    body: JSON.stringify({ actor_id: "ops-demo", role: $("role").value }),
  });
  await refresh();
});

document.querySelectorAll(".tabs [role=tab]").forEach((tab) => {
  tab.addEventListener("click", () => {
    filter = tab.dataset.filter;
    document.querySelectorAll(".tabs [role=tab]").forEach((t) =>
      t.setAttribute("aria-selected", t === tab ? "true" : "false"),
    );
    renderTrips();
  });
});

// Sem código guardado, a entrada aparece e nada é buscado antes dela.
ensureAccess({
  gateBefore: $("main"),
  hideWhileLocked: true,
  logoutIn: document.querySelector(".shell-meta"),
}).then((actor) => {
  if (actor) refresh();
});

// Atualiza apenas a viagem em foco; ao ocultar a página, invalida o cache.
setInterval(() => {
  if (!document.hidden) refreshFocusLocation();
}, 20000);
document.addEventListener("visibilitychange", () => {
  dispatchLocation.setTrip(null);
  if (!document.hidden) refreshFocusLocation();
});

let intakeBusy=false;
async function refreshIntake(){
 if(intakeBusy)return;
 const panel=$("dispatchIntake"),list=$("dispatchIntakeList"),status=$("dispatchIntakeStatus");
 if(!panel||!["gerente","lider_delivery","operador_expedicao"].includes(snap?.actor?.role)){if(panel)panel.hidden=true;return;}
 intakeBusy=true;
 try{
  const data=await api("/api/dispatch-intake");
  panel.hidden=data.enabled!==true;
  const nextRoutes=new Map((data.route_hints || []).map(o=>[o.order_ref,o.destination]));
  const routeChanged=[...selected].some(ref=>!routeInputs.has(ref)&&nextRoutes.get(ref)!==neemoRoutes.get(ref));
  neemoRoutes=nextRoutes;
  if(routeChanged){discardPreview();renderRouteInputs();}
  if(panel.hidden)return;
  list.replaceChildren();status.textContent=data.unavailable?.length?"Uma fonte está indisponível. Confira a expedição.":data.candidates.length?"Confirme somente os pedidos já prontos.":"Nenhum pedido disponível.";
  for(const order of data.candidates){
   const row=document.createElement("div");row.className="item";
   const label=document.createElement("span");label.textContent=order.label+" · "+order.modality+(order.readyObserved?" · pronto no Gestor":" · conferir pronto");
   const b=document.createElement("button");b.type="button";b.className="ghost";b.textContent="Confirmar pronto";
   b.addEventListener("click",async()=>{b.disabled=true;try{const r=await api("/api/dispatch-intake",{method:"POST",body:JSON.stringify({order_ref:order.order_ref,confirmed_ready:true})});if(!r.ok)throw Error(r.human||"Não foi possível registrar.");row.remove();await refresh();intakeBusy=false;await refreshIntake();}catch(e){status.textContent=e.message;b.disabled=false;}});
   row.append(label,b);list.append(row);
  }
 }catch(e){if(!panel.hidden)status.textContent="Não foi possível atualizar os pedidos.";}finally{intakeBusy=false;}
}
$("dispatchIntakeRefresh")?.addEventListener("click",()=>void refreshIntake());
setInterval(()=>{if(!document.hidden&&snap)void refreshIntake();},20000);
