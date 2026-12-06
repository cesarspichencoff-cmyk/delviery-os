const activeStates = new Set(["preparando_saida","em_rota","retornando","sem_atualizacao"]);
const maximumTrips = 30;

function validTrip(trip) {
  return !!trip && Object.keys(trip).sort().join(",") === "delivered,rider,state,stops" &&
    typeof trip.rider === "string" && /^[\p{L}\p{N} .'-]{1,45}$/u.test(trip.rider) &&
    activeStates.has(trip.state) && Number.isInteger(trip.stops) && trip.stops >= 0 && trip.stops <= 50 &&
    Number.isInteger(trip.delivered) && trip.delivered >= 0 && trip.delivered <= trip.stops;
}

export function validDispatchOverview(view, capturedAt, now) {
  return !!view && Object.keys(view).sort().join(",") === "observed_at,trips" &&
    Number.isSafeInteger(view.observed_at) && view.observed_at === capturedAt &&
    view.observed_at <= now && now - view.observed_at <= 120000 &&
    Array.isArray(view.trips) && view.trips.length <= maximumTrips && view.trips.every(validTrip);
}

export function dispatchOverview(snapshot, capturedAt) {
  if (snapshot?.unit_id !== "ITAIM" || snapshot.rider_self_dispatch !== true ||
      !Array.isArray(snapshot.trips) || !Array.isArray(snapshot.internal_riders)) return null;
  const labels = new Map(snapshot.internal_riders.map(rider => [rider.rider_id, rider.label]));
  const trips = snapshot.trips.filter(trip => trip.state !== "encerrada").map(trip => {
    const deliveries = trip.deliveries.filter(stop => stop.active);
    const label = labels.get(trip.courier_actor_id);
    return {
      rider: typeof label === "string" && /^[\p{L}\p{N} .'-]{1,45}$/u.test(label) ? label : "Motoboy da casa",
      state: trip.state,
      stops: deliveries.length,
      delivered: deliveries.filter(stop => stop.state === "entregue_confirmado").length,
    };
  });
  const view = {observed_at: capturedAt, trips};
  return validDispatchOverview(view, capturedAt, capturedAt) ? view : null;
}
