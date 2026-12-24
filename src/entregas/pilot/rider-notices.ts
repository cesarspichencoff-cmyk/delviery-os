/**
 * O que o motoboy avisou no meio da viagem, com a opção que ele tocou no app. O celular, o console, a central e a folha
 * do dia leem daqui.
 *
 * Só entra o aviso dele mesmo, na viagem dele: ocorrência aberta no balcão ou de demonstração não é recado da rua.
 * O sistema sabe que ele avisou. Que alguém na loja leu, não sabe, e por isso nunca diz.
 */
import type { Trip } from "../foundation/types";
import type { Occurrence } from "../operational/occurrence";

/** `what`: a opção tocada. Vazio no app antigo, que gravava sempre a mesma frase "(demo)" sem perguntar o que era. */
export interface RiderNotice { at: string; what: string | null }

/** O mesmo aviso tocado de novo logo em seguida é um aviso só. */
const SAME_NOTICE_MS = 10 * 60_000;

export function noticesOf(trip: Pick<Trip, "trip_id" | "courier_actor_id">, all: readonly Occurrence[]): RiderNotice[] {
  const notices: RiderNotice[] = [];
  const his = all.filter(o => o.related_trip_id === trip.trip_id && o.opened_by === String(trip.courier_actor_id));
  for (const o of his.sort((a, b) => Date.parse(a.opened_at) - Date.parse(b.opened_at))) {
    const said = o.report.trim().slice(0, 80), what = !said || /\(demo\)/.test(said) ? null : said[0].toLowerCase() + said.slice(1);
    if (!notices.some(n => n.what === what && Date.parse(o.opened_at) - Date.parse(n.at) < SAME_NOTICE_MS)) notices.push({ at: o.opened_at, what });
  }
  return notices;
}

export const noticeText = (n: RiderNotice): string => n.what ? `Avisou problema: ${n.what}` : "Avisou um problema, sem dizer qual";
