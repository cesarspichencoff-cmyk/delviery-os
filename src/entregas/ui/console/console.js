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
    const roleLabel = ROLE_LABEL[snap.actor.role] || snap.actor.role;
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
        <input type="checkbox" data-order="${o.order_ref}" ${selected.has(o.order_ref) ? "checked" : ""} />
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
    sub.textContent = "Confirme a saída quando a equipe estiver pronta.";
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
    sub.textContent = "Aguarde o encerramento ou encerre manualmente se necessário.";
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
  if (active.state === "preparando_saida") {
    btns.push(
      `<button type="button" class="primary" data-act="depart" data-trip="${active.trip_id}">Confirmar saída</button>`,
    );
  }
  if (active.state === "em_rota") {
    btns.push(
      `<button type="button" class="primary" data-act="return" data-trip="${active.trip_id}">Iniciar retorno</button>`,
    );
  }
  // Só onde o domínio aceita encerramento manual (antes o botão aparecia na montagem e falhava).
  if (CLOSABLE_STATES.includes(active.state) && closeDraft?.tripId !== active.trip_id) {
    btns.push(
      `<button type="button" data-act="close" data-trip="${active.trip_id}">Encerrar viagem…</button>`,
    );
  }
  if (["em_rota", "retornando", "preparando_saida"].includes(active.state)) {
    btns.push(
      `<button type="button" class="ghost" data-act="remove" data-trip="${active.trip_id}">Tirar um pedido</button>`,
    );
  }
  if (closeDraft && closeDraft.tripId !== active.trip_id) closeDraft = null;
  if (closeDraft && !CLOSABLE_STATES.includes(active.state)) closeDraft = null;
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
  $("ridersList").innerHTML = list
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
        actor: { actor_id: "ops-demo", role: $("role").value },
      }),
      (b) => { sent = b; },
    );
    const tripId = sent.trip_id;
    if (!res.result?.ok) {
      renderError($("errorBox"), res.result?.error || "Rejeitado");
    } else {
      orders.forEach((o) => selected.delete(o));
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
