/**
 * Situação de cada celular de motoboy que abriu o app: sem autorização, falta aceitar, pronto ou recusou.
 *
 * Só torna isso VISÍVEL. Autorizar continua sendo ato humano, pela ferramenta de administração da
 * plataforma, com o código deste aparelho: nada aqui escreve em identity.device nem libera GPS.
 *
 * Quem se apresentou fica guardado em disco. O app só se apresenta quando o motoboy o abre: em 23/12/2026 o computador
 * da loja foi desligado de madrugada e o celular que esperava autorização desde as 19h sumiu da lista.
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";

export type PhoneState = "waiting" | "authorized" | "accepted" | "declined";
export interface Phone {
  rider_id: string; device_id: string; proof: string | null; app_version: string | null;
  state: PhoneState; first_seen: string; last_seen: string;
}

const DAY_MS = 24 * 60 * 60_000, MAX = 40;
/** Quem espera autorização, ou ainda não aceitou, espera por uma pessoa, que pode levar dias. Dos outros, só interessa o turno. */
const kept = (p: Phone) => p.state === "waiting" || p.state === "authorized" ? 7 * DAY_MS : DAY_MS;
/** O app aberto pergunta de minuto em minuto: a hora do último contato não precisa ir ao disco toda vez. */
const SAVE_EVERY_MS = 10 * 60_000;
const ORDER: readonly PhoneState[] = ["waiting", "authorized", "declined", "accepted"];
const ID = /^[A-Za-z0-9_.:-]{1,128}$/, PROOF = /^[0-9a-f]{64}$/, VERSION = /^[A-Za-z0-9_.+-]{1,64}$/;

/** O arquivo pode ter sido cortado ou mexido: só volta o que tem a forma exata do que foi gravado. */
function readPhone(raw: unknown): Phone | null {
  const p = raw as Phone | null, ok = (re: RegExp, v: unknown) => typeof v === "string" && re.test(v), date = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
  if (!p || typeof p !== "object" || !ok(ID, p.rider_id) || !ok(ID, p.device_id) || !ORDER.includes(p.state) || !date(p.first_seen) || !date(p.last_seen)) return null;
  return { rider_id: p.rider_id, device_id: p.device_id, state: p.state, first_seen: p.first_seen, last_seen: p.last_seen,
    proof: ok(PROOF, p.proof) ? p.proof : null, app_version: ok(VERSION, p.app_version) ? p.app_version : null };
}

/** Do r55 em diante o aplicativo se atualiza sozinho; nos de antes alguém instala por cima, no próprio celular. */
export function updatesItself(appVersion: string | null): boolean | null {
  const m = /-r(\d{1,4})(?:-|$)/.exec(appVersion ?? "");
  return m ? Number(m[1]) >= 55 : null;
}

export class PhoneEnrollment {
  private readonly phones = new Map<string, Phone>();
  private savedAt = -Infinity;

  /** `file`: onde a lista sobrevive a um religamento. Sem ele, só memória. */
  constructor(private readonly file: string | null = null) {
    let saved: unknown = null;
    if (file) try { saved = JSON.parse(readFileSync(file, "utf8")); } catch { /* primeira vez, ou arquivo ilegível: a lista recomeça */ }
    if (Array.isArray(saved)) for (const p of saved.slice(-MAX).map(readPhone)) if (p) this.phones.set(p.rider_id + "\u0000" + p.device_id, p);
  }

  private save(at: number): void {
    if (!this.file) return;
    try {
      writeFileSync(this.file + ".novo", JSON.stringify([...this.phones.values()], null, 1));
      renameSync(this.file + ".novo", this.file);
      this.savedAt = at;
    } catch { /* sem disco, a lista em memória continua valendo; tenta de novo no próximo contato */ }
  }

  note(rider_id: string, device_id: string, state: PhoneState, from: { proof?: string | null; app_version?: string | null } = {}, now = new Date()): void {
    if (!ID.test(device_id)) return;
    const key = rider_id + "\u0000" + device_id, old = this.phones.get(key), at = now.toISOString();
    const phone: Phone = { rider_id, device_id, state, last_seen: at,
      first_seen: old && old.state === state ? old.first_seen : at,
      proof: from.proof && PROOF.test(from.proof) ? from.proof : old?.proof ?? null,
      app_version: from.app_version && VERSION.test(from.app_version) ? from.app_version : old?.app_version ?? null };
    this.phones.delete(key);
    this.phones.set(key, phone);
    while (this.phones.size > MAX) this.phones.delete(this.phones.keys().next().value!);
    const news = !old || old.state !== state || old.proof !== phone.proof || old.app_version !== phone.app_version;
    if (news || now.getTime() - this.savedAt >= SAVE_EVERY_MS) this.save(now.getTime());
  }

  /** A gerência autorizou e o app ainda não voltou a perguntar. O último contato continua sendo o que foi visto. */
  released(rider_id: string, device_id: string, now = new Date()): void {
    const p = this.phones.get(rider_id + "\u0000" + device_id);
    if (p?.state !== "waiting") return;
    p.state = "authorized"; p.first_seen = now.toISOString();
    this.save(now.getTime());
  }

  /** O que precisa de alguém vem primeiro; dentro da mesma situação, quem espera há mais tempo. */
  list(now = new Date()): Phone[] {
    for (const [key, p] of this.phones) if (now.getTime() - Date.parse(p.last_seen) > kept(p)) this.phones.delete(key);
    return [...this.phones.values()].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || Date.parse(a.first_seen) - Date.parse(b.first_seen));
  }

  /** O celular que este motoboy usou por último. Sem registro, não se sabe. */
  current(rider_id: string, now = new Date()): Phone | null {
    return this.list(now).filter(p => p.rider_id === rider_id).sort((a, b) => Date.parse(b.last_seen) - Date.parse(a.last_seen))[0] ?? null;
  }
}
