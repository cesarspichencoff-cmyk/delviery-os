/**
 * Situação de cada celular de motoboy que abriu o app: sem autorização, falta aceitar, pronto ou recusou.
 *
 * Só torna isso VISÍVEL. Autorizar continua sendo ato humano, pela ferramenta de administração da
 * plataforma, com o código deste aparelho: nada aqui escreve em identity.device nem libera GPS.
 * Vive em memória: o aparelho se apresenta de novo sozinho, então perder no reinício não perde nada.
 */
export type PhoneState = "waiting" | "authorized" | "accepted" | "declined";
export interface Phone {
  rider_id: string; device_id: string; proof: string | null; app_version: string | null;
  state: PhoneState; first_seen: string; last_seen: string;
}

const TTL_MS = 24 * 60 * 60_000, MAX = 40;
const ORDER: readonly PhoneState[] = ["waiting", "authorized", "declined", "accepted"];

/** Antes do r54 o app não manda a concessão da viagem junto, e a plataforma recusa o ponto. */
export function sendsTripGrant(appVersion: string | null): boolean | null {
  const m = /-r(\d{1,4})(?:-|$)/.exec(appVersion ?? "");
  return m ? Number(m[1]) >= 54 : null;
}

export class PhoneEnrollment {
  private readonly phones = new Map<string, Phone>();

  note(rider_id: string, device_id: string, state: PhoneState, from: { proof?: string | null; app_version?: string | null } = {}, now = new Date()): void {
    if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(device_id)) return;
    const key = rider_id + "\u0000" + device_id, old = this.phones.get(key), at = now.toISOString();
    this.phones.delete(key);
    this.phones.set(key, { rider_id, device_id, state, last_seen: at,
      first_seen: old && old.state === state ? old.first_seen : at,
      proof: from.proof && /^[0-9a-f]{64}$/.test(from.proof) ? from.proof : old?.proof ?? null,
      app_version: from.app_version && /^[A-Za-z0-9_.+-]{1,64}$/.test(from.app_version) ? from.app_version : old?.app_version ?? null });
    while (this.phones.size > MAX) this.phones.delete(this.phones.keys().next().value!);
  }

  /** O que precisa de alguém vem primeiro; dentro da mesma situação, quem espera há mais tempo. */
  list(now = new Date()): Phone[] {
    for (const [key, p] of this.phones) if (now.getTime() - Date.parse(p.last_seen) > TTL_MS) this.phones.delete(key);
    return [...this.phones.values()].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || Date.parse(a.first_seen) - Date.parse(b.first_seen));
  }

  /** O celular que este motoboy usou por último. Sem registro, não se sabe. */
  current(rider_id: string, now = new Date()): Phone | null {
    return this.list(now).filter(p => p.rider_id === rider_id).sort((a, b) => Date.parse(b.last_seen) - Date.parse(a.last_seen))[0] ?? null;
  }
}
