/* Central de acompanhamento — leitura pura. Nenhum comando de viagem sai daqui.
 * Atualiza sem piscar: camadas criadas uma vez por viagem e só reposicionadas; a vista do mapa
 * só muda por gesto humano (ou no primeiro carregamento). */
import { renewWhenPublished } from "../shared/client.js";

const L = window.L;
const POLL_MS = 8000;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");
const mins = (s) => (s == null ? "—" : s < 60 ? `${s}s` : `${Math.round(s / 60)} min`);
const km = (m) => (m == null ? "—" : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);
const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const STATE = { preparando_saida: "Preparando saída", em_rota: "Em rota", retornando: "Voltando à TATÁ" };
const stateOf = (t) => t.left_open ? "Viagem ficou aberta" : STATE[t.state] || t.state;

const map = L.map("cMap", { zoomControl: true, preferCanvas: true, attributionControl: true, minZoom: 12, maxZoom: 19 });
map.attributionControl.setPrefix(false);
const canvas = L.canvas({ padding: 0.3 });
let tiles = null, store = null, firstView = true, userMoved = false;
// A vista só se move por gesto humano: arrastar, rolar ou tocar marca o mapa como "do usuário".
map.on("dragstart", () => { userMoved = true; });
for (const ev of ["wheel", "touchstart", "dblclick"]) map.getContainer().addEventListener(ev, () => { userMoved = true; }, { passive: true });

const view = { trips: new Map(), selected: null, data: null, lastOk: 0 };

async function getJson(path) {
  const r = await fetch(path, { cache: "no-store" });
  if (r.status === 401) throw Object.assign(new Error("sem_sessao"), { code: 401 });
  if (r.status === 403) throw Object.assign(new Error("sem_permissao"), { code: 403 });
  const j = await r.json();
  if (!r.ok || !j.ok) throw new Error(j.human || "indisponível");
  return j;
}

/* —— Base local de ruas (do mesmo mapa do motor de rotas) —— */
async function loadStreets() {
  const s = await getJson("/api/central/ruas");
  const major = [], minor = [];
  for (const [cls, flat] of s.lines) {
    const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
    (cls === 1 ? major : minor).push(pts);
  }
  L.polyline(minor, { renderer: canvas, color: "#173226", weight: 1.4, interactive: false }).addTo(map);
  L.polyline(major, { renderer: canvas, color: "#1f4030", weight: 2.6, interactive: false }).addTo(map);
  map.attributionControl.addAttribution(`<a href="https://www.openstreetmap.org/copyright">${esc(s.credit)}</a>`);
  store = s.store;
  L.marker(store, { icon: L.divIcon({ className: "", html: '<div class="c-store">TATÁ</div>', iconSize: [30, 30], iconAnchor: [15, 15] }), keyboard: false, zIndexOffset: 1000 })
    .bindTooltip("TATÁ Itaim", { className: "c-tip", direction: "top", offset: [0, -14] }).addTo(map);
  map.setView(store, 15);
}

/* —— Mapa detalhado (OpenStreetMap pela internet), opcional —— */
function setTiles(on) {
  $("cTiles").setAttribute("aria-pressed", String(on));
  try { localStorage.setItem("central.tiles", on ? "1" : "0"); } catch {}
  if (on && !tiles) tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, opacity: 0.55 }).addTo(map);
  if (!on && tiles) { map.removeLayer(tiles); tiles = null; }
}
$("cTiles").addEventListener("click", () => setTiles($("cTiles").getAttribute("aria-pressed") !== "true"));

/* —— Camadas por viagem: criadas uma vez, depois só atualizadas —— */
function layersFor(t) {
  let v = view.trips.get(t.trip_id);
  if (v) return v;
  const g = L.layerGroup().addTo(map);
  v = {
    g,
    planned: L.polyline([], { renderer: canvas, color: "#2c5940", weight: 3, opacity: 0.8, interactive: false }).addTo(g),
    trail: L.layerGroup().addTo(g),
    gaps: L.layerGroup().addTo(g),
    pred: L.polyline([], { renderer: canvas, color: "#d9c9a3", weight: 3, dashArray: "7 7", interactive: false }).addTo(g),
    dests: L.layerGroup().addTo(g),
    stops: L.layerGroup().addTo(g),
    rider: null, anim: null, shownAt: null,
  };
  view.trips.set(t.trip_id, v);
  return v;
}
const sig = (a) => JSON.stringify(a);
function updateTrip(t) {
  const v = layersFor(t);
  const dim = view.selected && view.selected !== t.trip_id;
  // rota planejada e prevista: só mudam se a geometria mudou
  const pp = t.planned_path || [];
  if (v.sp !== sig(pp)) { v.planned.setLatLngs(pp); v.sp = sig(pp); }
  const pr = t.predicted_path || [];
  if (v.spr !== sig(pr)) { v.pred.setLatLngs(pr); v.spr = sig(pr); }
  // trilha real: segmento offline pontilhado; lacuna tracejada e cinza, rotulada
  const tsig = sig([t.trail, t.gaps]);
  if (v.st !== tsig) {
    v.trail.clearLayers(); v.gaps.clearLayers();
    for (const s of t.trail) L.polyline(s.path, { renderer: canvas, color: "#8cc63f", weight: 4, opacity: 0.9, dashArray: s.offline ? "2 6" : null, lineCap: "round", interactive: false }).addTo(v.trail);
    for (const g of t.gaps) L.polyline([g.from, g.to], { renderer: canvas, color: "#9aa7b0", weight: 2, dashArray: "4 6" })
      .bindTooltip(`Sem sinal por ${mins(g.seconds)} (${hhmm(g.start)}–${hhmm(g.end)}). Não é parada.`, { className: "c-tip", sticky: true }).addTo(v.gaps);
    v.st = tsig;
  }
  // destinos numerados
  const dsig = sig(t.next.map((n) => [n.order_ref, n.point, n.state, n.delay_s]));
  if (v.sd !== dsig) {
    v.dests.clearLayers();
    t.next.forEach((n, i) => {
      if (!n.point) return;
      const done = n.done === true;
      L.marker(n.point, { icon: L.divIcon({ className: "", html: `<div class="c-dest" data-done="${done}" data-late="${!!n.delay_s}">${i + 1}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] }), keyboard: false })
        .bindTooltip(`${i + 1}. ${esc(n.label || n.order_ref)}${n.predicted_at ? " · chega ~" + hhmm(n.predicted_at) : ""}`, { className: "c-tip", direction: "top", offset: [0, -10] }).addTo(v.dests);
    });
    v.sd = dsig;
  }
  const ssig = sig(t.stops_observed);
  if (v.ss !== ssig) {
    v.stops.clearLayers();
    for (const s of t.stops_observed) L.marker(s.at, { icon: L.divIcon({ className: "", html: '<div class="c-stopmark"></div>', iconSize: [11, 11], iconAnchor: [6, 6] }), keyboard: false })
      .bindTooltip(`Parado ${mins(s.seconds)} · ${hhmm(s.start)}${s.near === "entrega" ? " · na entrega" : s.near === "casa" ? " · na TATÁ" : " · fora das entregas"}`, { className: "c-tip" }).addTo(v.stops);
    v.ss = ssig;
  }
  // motoboy: posição real; movimento interpolado (semântico) só entre dois pontos reais
  if (t.position) {
    const html = `<div class="c-rider" data-signal="${t.signal.estado}" data-selected="${view.selected === t.trip_id}">${esc(initials(t.rider.label))}</div>`;
    if (!v.rider) {
      v.rider = L.marker(t.position.at, { icon: L.divIcon({ className: "", html, iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: 2000, keyboard: false })
        .on("click", () => select(t.trip_id)).addTo(v.g);
      v.shownAt = t.position.at; v.html = html;
    } else {
      if (v.html !== html) { v.rider.setIcon(L.divIcon({ className: "", html, iconSize: [34, 34], iconAnchor: [17, 17] })); v.html = html; }
      glide(v, t.position.at);
    }
    v.rider.unbindTooltip().bindTooltip(`${esc(t.rider.label)} · ${t.signal.estado === "ao_vivo" ? "ao vivo" : "última posição " + hhmm(t.signal.last_at)}`, { className: "c-tip", direction: "top", offset: [0, -16] });
  } else if (v.rider) { v.g.removeLayer(v.rider); v.rider = null; }
  for (const lyr of [v.planned, v.pred]) lyr.setStyle({ opacity: dim ? 0.2 : 0.85 });
  const dimAll = (grp) => grp.eachLayer((l) => { if (l.eachLayer) dimAll(l); else if (l.getElement && l.getElement()) l.getElement().classList.toggle("c-dim", !!dim); else if (l.setStyle && l !== v.planned && l !== v.pred) l.setStyle({ opacity: dim ? 0.2 : 0.9 }); });
  dimAll(v.g);
}
function glide(v, to) {
  const from = v.shownAt;
  if (!from || (from[0] === to[0] && from[1] === to[1])) return;
  cancelAnimationFrame(v.anim);
  v.shownAt = to;
  if (reduce) { v.rider.setLatLng(to); return; }
  const t0 = performance.now(), D = 900;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3);
    v.rider.setLatLng([from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e]);
    if (k < 1) v.anim = requestAnimationFrame(step);
  };
  v.anim = requestAnimationFrame(step);
}

/* —— Trilho lateral (células, não cards) —— */
function renderRail(d) {
  const ol = $("cTrips");
  $("cCalm").hidden = d.trips.length > 0;
  const html = d.trips.map((t) => {
    const nxt = t.next.find((n) => !n.done);
    const late = !t.left_open && t.next.some((n) => n.delay_s);
    const eta = t.left_open ? { at: null, lbl: "" } : t.state === "retornando" || !nxt ? { at: t.return_at, lbl: t.return_basis === "plano_vencido" ? "volta · passou" : "volta" }
      : { at: nxt.predicted_at, lbl: nxt.basis === "plano_vencido" ? "passou do previsto" : "próxima" };
    const sinal = t.signal.estado === "ao_vivo" ? "ao vivo" : t.signal.estado === "atrasado" ? "sinal atrasado" : t.signal.estado === "perdido" ? "sinal perdido" : t.signal.estado === "aguardando_saida" ? "aguardando saída" : "sem posição";
    return `<li class="c-trip" role="button" tabindex="0" data-trip="${esc(t.trip_id)}" aria-current="${view.selected === t.trip_id}">
      <span class="c-avatar" data-signal="${t.signal.estado}">${esc(initials(t.rider.label))}</span>
      <span class="c-trip-name">${esc(t.rider.label)}</span>
      <span class="c-trip-eta">${hhmm(eta.at)}<small>${eta.lbl}</small></span>
      <span class="c-trip-line">${stateOf(t)}${t.left_open ? "" : ` · ${sinal}`}${t.in_transit_s != null ? " · " + mins(t.in_transit_s) + " na rua" : ""}${late ? ' · <span class="c-late">atraso</span>' : ""}</span>
      ${t.whereabouts?.notice ? `<span class="c-where c-notice"><b>Aviso</b> ${esc(t.whereabouts.notice)}</span>` : ""}
      ${t.whereabouts ? `<span class="c-where"><b>Onde</b> ${esc(t.whereabouts.now)}</span>
      ${t.whereabouts.heading ? `<span class="c-where"><b>Destino</b> ${esc(t.whereabouts.heading)}${t.whereabouts.arrival ? " " + esc(t.whereabouts.arrival) : ""}</span>` : ""}
      ${t.whereabouts.after ? `<span class="c-where c-after">${esc(t.whereabouts.after)}</span>` : ""}` : ""}
    </li>`;
  }).join("");
  if (ol.dataset.sig !== html) { ol.innerHTML = html; ol.dataset.sig = html; }
  const r = d.references;
  $("cLearn").textContent = !r.total ? "Nenhuma viagem encerrada registrada ainda. As referências por região, horário e número de entregas aparecem a partir de " + r.min_n + " viagens reais em cada recorte."
    : r.geral.ratio == null ? `${r.total === 1 ? "1 viagem registrada" : r.total + " viagens registradas"}. Ainda sem número: são necessárias ${r.min_n} por recorte. Até lá, as previsões usam só o motor de rotas.`
    : `${r.total} viagens registradas. Na prática, as viagens levam ${Math.round(r.geral.ratio * 100)}% do tempo planejado (mediana de ${r.geral.n}).`;
}
$("cTrips").addEventListener("click", (e) => { const li = e.target.closest("[data-trip]"); if (li) select(li.dataset.trip, true); });
$("cTrips").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset.trip) { e.preventDefault(); select(e.target.dataset.trip, true); } });

/* —— Foco: a superfície se transforma —— */
function select(id, frame) {
  view.selected = view.selected === id ? null : id;
  $("cSurface").dataset.focus = view.selected ? "trip" : "none";
  if (view.data) { render(view.data); }
  if (view.selected && frame) {
    const t = view.data.trips.find((x) => x.trip_id === id);
    const pts = [store, t.position?.at, ...t.next.map((n) => n.point), ...(t.predicted_path || []), ...t.trail.flatMap((s) => s.path)].filter(Boolean);
    const mapW = map.getSize().x, panel = Math.min(400, window.innerWidth * 0.92);
    const side = window.innerWidth > 860 && mapW - panel > 360 ? panel : 0;
    const below = window.innerWidth > 860 ? 0 : Math.round(window.innerHeight * 0.4);
    if (pts.length > 1) map.flyToBounds(pts, { paddingTopLeft: [50, 50], paddingBottomRight: [side + 50, below + 50], maxZoom: 17, duration: reduce ? 0 : 0.6 });
  }
  if (view.selected) $("cDetailName").focus({ preventScroll: true });
}
$("cClose").addEventListener("click", () => select(view.selected));
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && view.selected) select(view.selected); });

function renderDetail(d) {
  const t = d.trips.find((x) => x.trip_id === view.selected);
  const box = $("cDetail");
  if (!t) { box.hidden = true; if (view.selected) { view.selected = null; $("cSurface").dataset.focus = "none"; } return; }
  box.hidden = false;
  $("cDetailState").textContent = stateOf(t) + " · viagem " + t.trip_id.slice(-6);
  $("cDetailName").textContent = t.rider.label;
  $("cDetailSignal").textContent = t.signal.frase;
  const facts = [
    ["Na rua há", mins(t.in_transit_s), t.started_at ? "saiu " + hhmm(t.started_at) : ""],
    ["Volta à TATÁ", hhmm(t.return_at), t.return_basis === "gps" ? "pela posição real" : t.return_basis === "plano" ? "pelo plano de saída" : t.return_basis === "plano_vencido" ? "passou do previsto no plano" : "sem previsão"],
    ["Falta percorrer", km(t.remaining_m), t.remaining_m != null ? "pelas ruas, até voltar" : "sem posição útil"],
    ["Percorrido", km(t.measured_m), t.signal.point_count + " pontos de GPS"],
    ["Última atualização", t.signal.last_at ? hhmm(t.signal.last_at) : "—", t.signal.age_s != null ? "há " + mins(t.signal.age_s) + (t.signal.accuracy_m != null ? " · ~" + t.signal.accuracy_m + " m" : "") : ""],
    ["Planejado", t.plan ? mins(t.plan.total_s) : "—", t.plan ? km(t.plan.total_m) + " no plano" : "sem previsão para esta rota"],
  ];
  $("cFacts").hidden = $("cBasis").hidden = !!t.left_open;
  $("cFacts").innerHTML = facts.map(([k, v, s]) => `<div><dt>${k}</dt><dd>${esc(v)}<small>${esc(s)}</small></dd></div>`).join("");
  $("cStops").innerHTML = t.next.map((n, i) => {
    const done = n.done === true;
    return `<li data-done="${done}"><span class="n">${i + 1}</span><span>${esc(n.label || "Endereço não disponível")}${n.delay_s ? ` <span class="c-late">+${mins(n.delay_s)}</span>` : ""}</span>
      <span class="t">${done ? (n.state === "entregue_confirmado" ? "entregue" : n.state === "cliente_nao_encontrado" ? "não encontrado" : "encerrada") : hhmm(n.predicted_at)}<small>${done ? "" : n.basis === "gps" ? "pelo GPS" : n.basis === "plano" ? "pelo plano" : n.basis === "plano_vencido" ? "passou do previsto" : "sem previsão"}</small></span></li>`;
  }).join("");
  const sg = $("cSuggest");
  if (t.suggestion) { sg.hidden = false; sg.textContent = `Sequência mais curta a partir de onde ele está: ${t.suggestion.order.map((r) => (t.next.findIndex((n) => n.order_ref === r) + 1)).join(" → ")} (economiza ~${mins(t.suggestion.saves_s)}). Só sugestão: a decisão é da equipe.`; }
  else sg.hidden = true;
  $("cBasis").textContent = t.learned ? `Tempos ajustados pelo histórico real: ${Math.round(t.learned.ratio * 100)}% do motor de rotas (${t.learned.n} viagens, ${t.learned.recorte}).`
    : "Tempos do motor de rotas, sem trânsito ao vivo. Ainda não há viagens reais suficientes para ajustar.";
  const obs = [];
  for (const s of t.stops_observed) obs.push(`<p class="c-obs"><b>Parado ${mins(s.seconds)}</b> às ${hhmm(s.start)} — ${s.near === "entrega" ? "no endereço de entrega" : s.near === "casa" ? "na TATÁ" : "fora dos endereços de entrega"}.</p>`);
  for (const g of t.gaps) obs.push(`<p class="c-obs"><b>Sem sinal ${mins(g.seconds)}</b> entre ${hhmm(g.start)} e ${hhmm(g.end)} — o sistema não sabe o que aconteceu nesse intervalo; não é contado como parada.</p>`);
  if (t.trail.some((s) => s.offline)) obs.push('<p class="c-obs">Parte do trajeto foi gravada sem internet e chegou depois — o GPS funcionou, a rede não.</p>');
  $("cObserved").innerHTML = obs.length ? '<p class="label-meta">Na rua</p>' + obs.join("") : "";
}

function render(d) {
  const ids = new Set(d.trips.map((t) => t.trip_id));
  for (const [id, v] of view.trips) if (!ids.has(id)) { map.removeLayer(v.g); view.trips.delete(id); }
  for (const t of d.trips) updateTrip(t);
  renderRail(d);
  renderDetail(d);
}

async function tick() {
  if (tick.busy) return; tick.busy = true;
  try {
    const d = await getJson("/api/central/mapa");
    view.data = d; view.lastOk = Date.now();
    renewWhenPublished(d.ui_version);
    render(d);
    if (firstView && !userMoved && d.trips.some((t) => t.position)) {
      map.fitBounds([store, ...d.trips.filter((t) => t.position).map((t) => t.position.at)], { padding: [80, 80], maxZoom: 16 });
    }
    firstView = false;
    clockTick();
  } catch (e) {
    if (e.code === 401) { $("cSync").textContent = "Entre pelo console para ver a central."; $("cCalm").hidden = false; $("cCalm").innerHTML = 'Sessão não encontrada.<br /><span><a href="/console/">Entrar pelo console</a> e voltar para cá.</span>'; clearInterval(timer); }
    else if (e.code === 403) { $("cSync").textContent = "A central é da Gerência e da Expedição."; clearInterval(timer); }
  } finally { tick.busy = false; }
}
function clockTick() {
  $("cClock").textContent = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  if (!view.lastOk) return;
  const age = Math.round((Date.now() - view.lastOk) / 1000), s = $("cSync");
  const fresh = age > 30 ? `sem atualizar há ${mins(age)}` : "atualizado agora";
  s.dataset.state = age > 30 ? "late" : "ok";
  s.textContent = view.data && !view.data.gps_active ? `GPS de viagem desligado · ${fresh}` : fresh[0].toUpperCase() + fresh.slice(1);
}

let timer = null;
(async () => {
  clockTick(); setInterval(clockTick, 1000);
  try { await loadStreets(); } catch (e) {
    map.setView([-23.5826319, -46.6784965], 15); store = [-23.5826319, -46.6784965];
    if (e.code === 401 || e.code === 403) return tick();
    setTiles(true);
  }
  try { if (localStorage.getItem("central.tiles") === "1") setTiles(true); } catch {}
  await tick();
  timer = setInterval(() => { if (!document.hidden) tick(); }, POLL_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
})();
