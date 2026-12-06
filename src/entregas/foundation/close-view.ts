/**
 * Como uma viagem encerrada foi encerrada, para a tela. Só existe em viagem com `close_mode`.
 * "manual" é ato ADMINISTRATIVO: registra quem encerrou e por quê, e NÃO confirma nenhuma entrega
 * (as entregas ficam no último estado que tinham). "automatic" é o fim natural da viagem.
 */
import type { Trip } from "./types";

export function closeView(
  trip: Pick<Trip, "close_mode" | "closed_at" | "manual_close_reason" | "manual_close_actor">,
): { close?: { mode: string; closed_at?: string; reason?: string; actor_id?: string } } {
  if (!trip.close_mode) return {};
  return {
    close: {
      mode: trip.close_mode,
      ...(trip.closed_at ? { closed_at: trip.closed_at } : {}),
      ...(trip.manual_close_reason ? { reason: trip.manual_close_reason } : {}),
      ...(trip.manual_close_actor ? { actor_id: String(trip.manual_close_actor) } : {}),
    },
  };
}
