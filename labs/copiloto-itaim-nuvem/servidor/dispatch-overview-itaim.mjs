const activeStates = new Set(["preparando_saida","em_rota","retornando","sem_atualizacao"]);
const maximumTrips = 30;
// Q-042 (autorizada pelo César em 08/12): além do resumo das viagens próprias, a Central do caixa pode mandar, por
// viagem, SÓ a hora prevista de volta e a base dela, e o número de motoboys da casa cadastrados. Nenhuma coordenada,
// trilha, endereço ou cliente. O formato antigo continua válido, para a nuvem aceitar a ponte de antes e a de depois.
const returnBases = new Set(["gps","plano","plano_vencido"]);
const maximumRiders = 60, returnWindowMs = 6 * 3600_000;
const OLD_TRIP = "delivered,rider,state,stops", NEW_TRIP = "delivered,return_at,return_basis,rider,state,stops";

function validTrip(trip, observedAt, withReturn) {
  if (!trip || Object.keys(trip).sort().join(",") !== (withReturn ? NEW_TRIP : OLD_TRIP)) return false;
  if (!(typeof trip.rider === "string" && /^[\p{L}\p{N} .'-]{1,45}$/u.test(trip.rider) &&
    activeStates.has(trip.state) && Number.isInteger(trip.stops) && trip.stops >= 0 && trip.stops <= 50 &&
    Number.isInteger(trip.delivered) && trip.delivered >= 0 && trip.delivered <= trip.stops)) return false;
  if (!withReturn) return true;
  if (trip.return_basis === null || trip.return_basis === "plano_vencido") return trip.return_at === null;
  return returnBases.has(trip.return_basis) && Number.isSafeInteger(trip.return_at) && Math.abs(trip.return_at - observedAt) <= returnWindowMs;
}

export function validDispatchOverview(view, capturedAt, now) {
  if (!view || typeof view !== "object" || Array.isArray(view)) return false;
  const keys = Object.keys(view).sort().join(","), withReturn = keys === "observed_at,riders_registered,trips";
  return (withReturn || keys === "observed_at,trips") &&
    Number.isSafeInteger(view.observed_at) && view.observed_at === capturedAt &&
    view.observed_at <= now && now - view.observed_at <= 120000 &&
    (!withReturn || Number.isSafeInteger(view.riders_registered) && view.riders_registered >= 0 && view.riders_registered <= maximumRiders) &&
    Array.isArray(view.trips) && view.trips.length <= maximumTrips && view.trips.every(trip => validTrip(trip, view.observed_at, withReturn));
}

// Da resposta da Central (/api/central/mapa, mesmo caixa) sai só, por viagem, a hora prevista de volta e a base dela.
// Central velha (mais de 2 min da captura), fora do contrato ou ausente: null, e o resumo sai no formato antigo.
export function centralReturns(central, capturedAt) {
  if (!central || central.ok !== true || !Array.isArray(central.trips)) return null;
  const at = Date.parse(central.now);
  if (!Number.isFinite(at) || Math.abs(capturedAt - at) > 120000) return null;
  const out = new Map();
  for (const trip of central.trips) {
    if (typeof trip?.trip_id !== "string") continue;
    const basis = returnBases.has(trip.return_basis) ? trip.return_basis : null;
    const ms = typeof trip.return_at === "string" ? Date.parse(trip.return_at) : NaN;
    if (basis === "plano_vencido") out.set(trip.trip_id, {at: null, basis});
    else if (basis && Number.isSafeInteger(ms) && Math.abs(ms - capturedAt) <= returnWindowMs) out.set(trip.trip_id, {at: ms, basis});
  }
  return out;
}

export function dispatchOverview(snapshot, capturedAt, central = null) {
  if (snapshot?.unit_id !== "ITAIM" || snapshot.rider_self_dispatch !== true ||
      !Array.isArray(snapshot.trips) || !Array.isArray(snapshot.internal_riders)) return null;
  const labels = new Map(snapshot.internal_riders.map(rider => [rider.rider_id, rider.label]));
  const back = centralReturns(central, capturedAt);
  const trips = snapshot.trips.filter(trip => trip.state !== "encerrada").map(trip => {
    const deliveries = trip.deliveries.filter(stop => stop.active);
    const label = labels.get(trip.courier_actor_id);
    const view = {
      rider: typeof label === "string" && /^[\p{L}\p{N} .'-]{1,45}$/u.test(label) ? label : "Motoboy da casa",
      state: trip.state,
      stops: deliveries.length,
      delivered: deliveries.filter(stop => stop.state === "entregue_confirmado").length,
    };
    if (!back) return view;
    const r = back.get(trip.trip_id) ?? null;
    return {...view, return_at: r ? r.at : null, return_basis: r ? r.basis : null};
  });
  const view = back ? {observed_at: capturedAt, riders_registered: labels.size, trips} : {observed_at: capturedAt, trips};
  if (validDispatchOverview(view, capturedAt, capturedAt)) return view;
  // A parte nova nunca derruba a antiga: se ela sair do contrato, vai o resumo de antes.
  const old = {observed_at: capturedAt, trips: trips.map(({return_at, return_basis, ...rest}) => rest)};
  return validDispatchOverview(old, capturedAt, capturedAt) ? old : null;
}
