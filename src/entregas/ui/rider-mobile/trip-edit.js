/**
 * Mudar a rota: o motoboy mexe na viagem já montada, antes ou depois de sair. Toma a tela inteira até salvar ou voltar.
 *
 * O rascunho vive só aqui; o servidor recebe a lista inteira do que falta e registra a diferença. Precisa de rede de
 * propósito: ordem guardada no aparelho poderia valer depois de outra pessoa mexer.
 */
import { api, escapeHtml, newCommandId } from "../shared/client.js";

const DONE_STOP = ["entregue_confirmado", "cliente_nao_encontrado", "cancelada", "retorno_solicitado", "cancelado", "removido_da_viagem"];
export const isDone = (stop) => DONE_STOP.includes(stop.state);
/** As paradas da viagem na ordem; `openStops`, só as que faltam. A primeira que falta é a parada de agora. */
export const tripStops = (t) => t.deliveries.filter((d) => d.active).sort((a, b) => (a.planned_stop_order ?? 99) - (b.planned_stop_order ?? 99));
export const openStops = (t) => tripStops(t).filter((d) => !isDone(d));
const isHere = (d) => ["chegada_detectada", "entrega_sem_confirmacao"].includes(d.state);
const $ = (id) => document.getElementById(id);

export function createTripEdit({ path, snap, describe, orders, orderRows, newStopForm, waiting, refresh, refreshOrders, undo, saved, render, fail }) {
  let draft = null, form = null, trip = null, tapped = false, painted = {};
  const canEdit = (t) => snap().rider_self_dispatch === true && !!t && ["preparando_saida", "em_rota"].includes(t.state);

  /** O endereço que ele escreveu, se for outro. Campo aberto e vazio não é mudança. */
  const written = (ref) => {
    const text = (draft.typed.get(ref) ?? "").replace(/\s+/g, " ").trim();
    return text === (describe(ref).address ?? "") ? "" : text;
  };
  const addresses = () => Object.fromEntries(draft.refs.map((ref) => [ref, written(ref)]).filter(([, text]) => text));
  const changed = () => draft.refs.join("|") !== draft.base.join("|") || Object.keys(addresses()).length > 0;
  const missing = () =>
    !draft.refs.length && draft.base.length && !doneCount()
      ? "Inclua outra parada" + (trip.state === "preparando_saida" ? " ou desfaça a viagem." : " para poder tirar esta.")
      : Object.values(addresses()).some((text) => text.length < 6) ? "Escreva a rua e o número." : "";

  function open(t, ref) {
    if (waiting(t)) return fail("Falta enviar uma ação que ficou guardada no celular. Espere a internet voltar para mudar a rota.");
    const refs = openStops(t).map((d) => d.order_ref);
    trip = t; painted = {};
    draft = { trip: t.trip_id, base: refs, refs: refs.slice(), made: [], typed: new Map(), request: null, busy: false, message: "" };
    form = newStopForm({
      ready: () => !!draft && !draft.busy && !full(),
      taken: (same) => draft.made.some((o) => draft.refs.includes(o.order_ref) && same(o.manual)),
      add: (order) => {
        draft.made.push(order); draft.refs.push(order.order_ref);
        touch();
        document.querySelector("#editStops li:last-child")?.scrollIntoView({ block: "center" });
      },
    });
    $("editNew").replaceChildren(form);
    if (ref) draft.typed.set(ref, describe(ref).address ?? "");
    touch();
    scrollTo(0, 0);
    if (ref) focusField(ref); else $("editTitle").focus({ preventScroll: true });
    void refreshOrders();
  }
  function close() {
    draft = form = null;
    render();
    scrollTo(0, 0);
  }
  /** Mexeu: o pedido anterior não vale mais, e a tela se redesenha mesmo com um campo aberto. */
  function touch() {
    draft.request = null; draft.message = ""; tapped = true;
    render();
  }
  function focusField(ref) {
    const el = [...document.querySelectorAll("#editStops [data-address]")].find((x) => x.dataset.address === ref);
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }
  const doneCount = () => tripStops(trip).filter(isDone).length;
  const full = () => doneCount() + draft.refs.length >= snap().policy.max_stops;

  /** A viagem mudou por fora (outra tela, ação que estava guardada): segue a de agora sem perder o que ele já mexeu. */
  function follow() {
    const left = openStops(trip), now = left.map((d) => d.order_ref), here = left.find(isHere)?.order_ref;
    if (now.join("|") !== draft.base.join("|")) {
      const kept = draft.refs.filter((ref) => now.includes(ref) || !draft.base.includes(ref));
      draft.refs = [...kept, ...now.filter((ref) => !draft.base.includes(ref) && !kept.includes(ref))];
      draft.base = now;
      draft.message = "As paradas mudaram enquanto você mexia. Confira a lista.";
    }
    // Pedido que ele ia incluir e saiu da fila não trava o salvar: sai da lista, com aviso.
    const mine = new Set([...draft.base, ...draft.made.map((o) => o.order_ref), ...(orders() ?? draft.refs.map((order_ref) => ({ order_ref }))).map((o) => o.order_ref)]);
    if (draft.refs.some((ref) => !mine.has(ref))) {
      draft.refs = draft.refs.filter((ref) => mine.has(ref));
      draft.message = "Um pedido que ia entrar saiu da lista. Confira e salve.";
    }
    if (here && draft.refs[0] !== here) draft.refs = [here, ...draft.refs.filter((ref) => ref !== here)];
  }

  /** O rascunho inteiro, como o servidor lê: o que falta, na ordem, as paradas que ele criou e os endereços que escreveu. */
  function body(action) {
    const made = draft.made.filter((o) => draft.refs.includes(o.order_ref)).map((o) => o.manual), typed = addresses();
    return JSON.stringify({ action, trip_id: draft.trip, order_refs: draft.refs, base_refs: draft.base, request_id: draft.request ?? newCommandId("ct"),
      ...(made.length ? { manual_stops: made } : {}), ...(Object.keys(typed).length ? { addresses: typed } : {}) });
  }
  const send = (action, ms) => api(path, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(ms), body: body(action) });

  async function save() {
    const mine = draft;
    // O mesmo rascunho reenviado usa o mesmo identificador: resposta perdida não repete a mudança.
    mine.request ??= newCommandId("ct");
    mine.busy = true; mine.message = "";
    render();
    try {
      await send("edit", 15_000);
      saved();
      // Só sai daqui com a viagem nova na mão: fechar antes mostrava a rota velha embaixo de "Rota salva".
      await refresh().catch(() => {});
      close();
      return void refreshOrders();
    } catch (error) {
      const lost = error.transport || !error.status || error.status >= 500;
      mine.busy = false;
      mine.message = !lost ? error.message : error.status === 503 && error.payload?.error || "Sem resposta. Toque em Salvar rota de novo quando a internet voltar.";
      if (!lost) mine.request = null;
    }
    await refresh().catch(render);
    await refreshOrders();
  }

  async function suggest() {
    const mine = draft;
    mine.busy = true; mine.message = "Calculando…";
    render();
    try {
      const { order, by } = await send("suggest", 10_000);
      if (order) { mine.refs = order; mine.request = null; tapped = true; }
      mine.message = by === "roads" ? "Mais atrasados primeiro, com o melhor caminho. Confira e salve."
        : by === "wait" ? "Mais antigos primeiro. Falta endereço no mapa, então não calculei o caminho." : "Sem dados para sugerir. Escolha a ordem.";
    } catch (error) { mine.message = error.transport ? "Sem internet para calcular agora." : error.message; }
    mine.busy = false;
    render();
  }

  const button = (what, ref, text, off, label) =>
    `<button type="button" class="ghost" data-edit="${what}" data-ref="${escapeHtml(ref)}"${label ? ` aria-label="${label}"` : ""}${draft.busy || off ? " disabled" : ""}>${text}</button>`;

  function stopsMarkup() {
    const here = openStops(trip).find(isHere)?.order_ref, first = here ? 1 : 0, many = draft.refs.length - first > 1;
    const made = (ref) => draft.made.find((o) => o.order_ref === ref);
    const who = (ref) => { const o = made(ref) ?? describe(ref); return { name: escapeHtml(o.name), detail: escapeHtml(ref === here ? "Você está nesta parada" : o.detail) }; };
    const rows = draft.refs.map((ref, i) => {
      const { name, detail } = who(ref), inTrip = draft.base.includes(ref), typing = draft.typed.has(ref);
      return `<li${typing ? ' class="typing"' : ""}><span class="edit-name">${name}${detail ? `<small>${detail}</small>` : ""}</span>${many && ref !== here ?
        `<span class="edit-move">${button("up", ref, "↑", i === first, "Subir " + name)}${button("down", ref, "↓", i === draft.refs.length - 1, "Descer " + name)}</span>` : ""}
        ${typing ? `<label class="edit-address">Endereço certo<textarea rows="2" maxlength="180" autocomplete="off" data-address="${escapeHtml(ref)}" placeholder="Rua, número, apartamento, bairro"></textarea></label>` : ""}
        ${ref === here ? "" : `<div class="edit-more">${typing ? button("same", ref, "Deixar como estava") : inTrip ? button("address", ref, describe(ref).no_address ? "Informar endereço" : "Trocar endereço") : ""}${button("remove", ref, "Tirar", false, "Tirar " + name)}</div>`}</li>`;
    });
    const gone = draft.base.filter((ref) => !draft.refs.includes(ref));
    return `${rows.length ? `<ol class="edit-stops" style="counter-reset: parada ${doneCount()}">${rows.join("")}</ol>` : ""}
      ${many ? button("suggest", "", "Sugerir melhor ordem") : ""}
      ${gone.length ? `<p class="label-meta">Sai desta viagem</p><ul class="edit-gone">${gone.map((ref) => `<li><span>${who(ref).name}</span>${button("keep", ref, "Manter", false, "Manter " + who(ref).name)}</li>`).join("")}</ul>` : ""}`;
  }
  function ordersMarkup() {
    const list = orders();
    if (!list) return '<p class="meta">Sem a lista de pedidos agora. Ela aparece quando a internet voltar.</p>';
    const free = list.filter((o) => !draft.base.includes(o.order_ref) && (!o.stale || draft.refs.includes(o.order_ref)));
    return free.length ? `<p class="label-meta">Incluir nesta viagem</p>${orderRows(free, ({ order_ref: ref }) => {
      const picked = draft.refs.includes(ref);
      return `<input type="checkbox" data-edit="toggle" data-ref="${escapeHtml(ref)}"${picked ? " checked" : ""}${draft.busy || (full() && !picked) ? " disabled" : ""} />`;
    })}` : "";
  }
  /** Só troca o que mudou: redesenhar por cima fecharia o teclado e apagaria a rolagem. */
  function paint(box, markup) {
    if (painted[box.id] === markup) return;
    box.innerHTML = markup; painted[box.id] = markup;
    for (const el of box.querySelectorAll("[data-address]")) el.value = draft.typed.get(el.dataset.address) ?? "";
  }

  function foot() {
    const why = missing(), primary = $("btnPrimary"), secondary = $("btnSecondary"), note = $("problemNote");
    primary.hidden = secondary.hidden = false;
    primary.textContent = draft.busy && draft.request ? "Salvando…" : "Salvar rota";
    primary.disabled = draft.busy || !!why || !changed();
    primary.onclick = save;
    secondary.textContent = "Voltar";
    secondary.disabled = draft.busy && !!draft.request;
    secondary.onclick = () => { if (!changed() || confirm("Sair sem salvar a rota?")) close(); };
    $("problemRow").hidden = $("problemChoices").hidden = $("btnNotFound").hidden = true;
    note.textContent = why || draft.message || (full() ? `No máximo ${snap().policy.max_stops} paradas por viagem.` : "");
    note.hidden = !note.textContent;
  }

  /** Desenha e responde se a tela é da edição agora. */
  function show(t) {
    trip = t;
    if (!canEdit(t) || (draft && draft.trip !== t.trip_id)) draft = form = null;
    document.body.toggleAttribute("data-editing", !!draft);
    $("tripEdit").hidden = !draft;
    if (!draft) return false;
    if (!draft.busy && !draft.request) follow();
    if (tapped || !document.activeElement?.matches("#editStops [data-address]")) paint($("editStops"), stopsMarkup());
    tapped = false;
    paint($("editQueue"), ordersMarkup());
    form.querySelector("button").disabled = draft.busy || full();
    $("btnEditUndo").hidden = t.state !== "preparando_saida";
    $("btnEditUndo").disabled = draft.busy;
    $("btnEditUndo").onclick = () => undo(t);
    foot();
    $("tripEdit").oninput = (event) => {
      const ref = event.target.dataset.address;
      if (ref === undefined) return;
      draft.typed.set(ref, event.target.value); draft.request = null; draft.message = "";
      foot();
    };
    $("tripEdit").onclick = (event) => {
      const el = event.target.closest("[data-edit]"), what = el?.dataset.edit, ref = el?.dataset.ref;
      if (!what || el.disabled) return;
      if (what === "suggest") return void suggest();
      const refs = draft.refs, i = refs.indexOf(ref), was = el.getBoundingClientRect().top;
      if (what === "up") [refs[i - 1], refs[i]] = [refs[i], refs[i - 1]];
      if (what === "down") [refs[i + 1], refs[i]] = [refs[i], refs[i + 1]];
      if (what === "remove" || (what === "toggle" && i >= 0)) { refs.splice(i, 1); draft.typed.delete(ref); }
      if (what === "keep" || (what === "toggle" && i < 0)) refs.push(ref);
      if (what === "address") draft.typed.set(ref, describe(ref).address ?? "");
      if (what === "same") draft.typed.delete(ref);
      touch();
      if (what === "address") return focusField(ref);
      const again = [...document.querySelectorAll("#tripEdit [data-edit]")].find((x) => x.dataset.edit === what && x.dataset.ref === ref);
      again?.focus({ preventScroll: true });
      // A lista de cima cresceu: o pedido que ele tocou fica debaixo do mesmo dedo.
      if (what === "toggle" && again) scrollBy(0, again.getBoundingClientRect().top - was);
    };
    return true;
  }

  return { canEdit, open, show, active: () => !!draft };
}
