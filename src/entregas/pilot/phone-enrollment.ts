/**
 * Celulares que pediram localização e ainda não foram autorizados.
 *
 * Só torna o pedido VISÍVEL. Autorizar continua sendo ato humano, pela ferramenta de administração da
 * plataforma, com o código deste aparelho: nada aqui escreve em identity.device nem libera GPS.
 * Vive em memória: o aparelho pede de novo sozinho, então perder no reinício não perde nada.
 */
export interface PendingPhone { rider_id: string; device_id: string; proof: string | null; first_seen: string; last_seen: string }

const TTL_MS = 24 * 60 * 60_000, MAX = 40;

export class PhoneEnrollment {
  private readonly pending = new Map<string, PendingPhone>();

  note(rider_id: string, device_id: string, proof: string | null, now = new Date()): void {
    if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(device_id)) return;
    const key = rider_id + "\u0000" + device_id, old = this.pending.get(key), at = now.toISOString();
    this.pending.delete(key);
    this.pending.set(key, { rider_id, device_id, first_seen: old?.first_seen ?? at, last_seen: at,
      proof: proof && /^[0-9a-f]{64}$/.test(proof) ? proof : old?.proof ?? null });
    while (this.pending.size > MAX) this.pending.delete(this.pending.keys().next().value!);
  }

  authorized(rider_id: string, device_id: string): void { this.pending.delete(rider_id + "\u0000" + device_id); }

  list(now = new Date()): PendingPhone[] {
    for (const [key, p] of this.pending) if (now.getTime() - Date.parse(p.last_seen) > TTL_MS) this.pending.delete(key);
    return [...this.pending.values()].reverse();
  }

  waiting(rider_id: string, now = new Date()): boolean { return this.list(now).some(p => p.rider_id === rider_id); }
}
