/**
 * Pedidos próprios de um dia inteiro, lidos dos eventos que o leitor da Teknisa já grava no caixa. Só leitura.
 *
 * A lista do motoboy usa o checkpoint do leitor, que guarda os 250 pedidos mais novos de TODOS os canais: menos
 * de um dia. No fim da noite, que é quando se confere quem levou o quê, o almoço já saiu dele.
 *
 * O arquivo se chama `<comanda>_<hash>.json`, e a comanda cresce com a hora de abertura (medido em 22/12: 3.953
 * comandas em 14 dias, no máximo 1 minuto fora de ordem, nenhuma em outro dia). Por isso o dia é achado por busca
 * binária, sem abrir os 45 mil arquivos da pasta. Arquivo publicado não muda: o que já foi lido fica na memória.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export const READER_ROOT = "C:/ProgramData/TataComandaReader";
const DAY_MS = 86_400_000, HOUR_MS = 3600_000;
/** Até as 4 da manhã ainda é o jantar da véspera. */
const TURN_MS = 4 * HOUR_MS;
const EVENT_FILE = /^\d{10}_[A-Fa-f0-9]{64}\.json$/;
const LIST_TTL_MS = 15_000, PARALLEL = 24, MAX_REMEMBERED = 12_000;

const spDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
export const serviceDay = (ms: number): string => spDay.format(ms - TURN_MS);
export const validDay = (day: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(day) && shiftDay(day, 0) === day;
/** O dia ainda está dentro de um prazo contado em dias? Prazo não definido não vence. */
export const withinDays = (day: string, now: number, days: number): boolean => !(days > 0) || day >= shiftDay(serviceDay(now), -days);
export function shiftDay(day: string, days: number): string {
  const at = Date.parse(day + "T12:00:00Z");
  return Number.isFinite(at) ? new Date(at + days * DAY_MS).toISOString().slice(0, 10) : "";
}
/** Número da comanda como aparece no caixa, a partir da chave nativa `filial|loja|venda|comanda`. */
export const comandaOf = (key: string): string => (key.split("|")[3] ?? "").replace(/^0+(?=.)/, "").slice(-6);
/** Como a equipe chama o pedido quando só resta a referência (par de `orderName` em ui/shared/client.js). */
export const orderName = (ref: string): string => ref.startsWith("teknisa:") ? "Comanda " + comandaOf(ref)
  : ref.startsWith("gestor:") ? "Pedido do iFood" : /^[A-Za-z0-9._-]{1,24}$/.test(ref) ? "Pedido " + ref : "Pedido";

export interface OwnOrder {
  order_ref: string;
  /** "Pedido 593 · App", "Lançado no celular". */
  label: string;
  comanda: string;
  opened_at: string;
  /** Estado "X" no caixa: cancelado ou retirado no balcão. O sistema não diz qual dos dois. */
  dropped: boolean;
}
export interface OwnOrdersRead { available: boolean; unreadable: number; orders: OwnOrder[] }

type Revision = { key: string; origin: string; state: string; short: string | null; opened: number; seen: number };

function parse(raw: string, name: string): Revision | null {
  try {
    const event = JSON.parse(raw.replace(/^\uFEFF/, "")), order = event?.order;
    const opened = Date.parse(String(order?.DTHRABERMESA ?? "").slice(0, 19) + "-03:00"), seen = Date.parse(event?.observed_at);
    const parts = String(event?.order_key ?? "").split("|");
    if (event?.schema !== "deliveryos.tata-reader-stable-order-event.v1" || parts.length !== 4 || parts[3] !== name.slice(0, 10) ||
        !Number.isFinite(opened) || !Number.isFinite(seen) || typeof order.IDORGCMDVENDA !== "string" || typeof order.IDSTCOMANDA !== "string") return null;
    return { key: event.order_key, origin: order.IDORGCMDVENDA, state: order.IDSTCOMANDA, opened, seen,
      short: typeof order.NRCOMANDAEXT === "string" && /^[0-9A-Za-z]{1,12}$/.test(order.NRCOMANDAEXT) ? order.NRCOMANDAEXT : null };
  } catch { return null; }
}

function describe(r: Revision): OwnOrder {
  const app = r.origin === "DLV_NMO", channel = app ? "App" : r.origin === "DLV_IFO" ? "iFood" : "Sistema";
  return { order_ref: "teknisa:" + r.key, comanda: comandaOf(r.key), opened_at: new Date(r.opened).toISOString(), dropped: r.state === "X",
    label: r.origin === "DLV_FOS" ? "Lançado no celular" : r.short ? `Pedido ${r.short} · ${channel}` : `Pedido · ${channel}` };
}

export class DayOrders {
  private listed: { at: number; names: Promise<string[]> } | null = null;
  private readonly known = new Map<string, Revision>();
  private readonly closed = new Map<string, { files: number; read: OwnOrdersRead }>();
  private readonly folder: string;

  constructor(root = READER_ROOT, private readonly now: () => number = Date.now) {
    this.folder = join(root, "state", "reader-events-v1");
  }

  /** Todo pedido próprio aberto no dia: do app (DLV_NMO) e lançado pelo celular (DLV_FOS). */
  async ofDay(day: string): Promise<OwnOrdersRead> {
    return (await this.ofDays(day, day)).get(day) ?? { available: false, unreadable: 0, orders: [] };
  }

  /** O mesmo para vários dias seguidos. Um mês são uns 15 mil arquivos: dia fechado é lido uma vez, e fica só a lista curta dele. */
  async ofDays(from: string, to: string): Promise<Map<string, OwnOrdersRead>> {
    const days = new Map<string, OwnOrdersRead>(), today = serviceDay(this.now());
    let names: string[];
    try { names = await this.names(); } catch { return days; }
    let start = await this.firstFrom(names, from);
    for (let day = from; day <= to; day = shiftDay(day, 1)) {
      const end = await this.firstFrom(names, shiftDay(day, 1)), files = end - start, before = this.closed.get(day);
      // Dia anterior ao primeiro arquivo da pasta: o leitor não estava gravando, então não dá para dizer nada dele.
      if (names.length && end > 0) {
        if (before?.files === files) days.set(day, before.read);
        else {
          // A folga cobre a comanda que abriu um minuto fora de ordem na virada.
          const { revisions, unreadable } = await this.read(names.slice(Math.max(0, start - 10), end + 10), day >= today);
          const orders = latest(revisions).filter(r => /^0001\|01\|/.test(r.key) && ["DLV_NMO", "DLV_FOS"].includes(r.origin) && serviceDay(r.opened) === day)
            .sort((a, b) => a.opened - b.opened).map(describe), read = { available: true, unreadable, orders };
          days.set(day, read);
          // Pedido que muda depois do dia fechado grava outro arquivo, e a conta de arquivos acusa.
          if (day < today && !unreadable) this.closed.set(day, { files, read });
        }
      }
      start = end;
    }
    return days;
  }

  /** Número e canal de pedidos já conhecidos pela referência, de qualquer dia. */
  async describe(refs: readonly string[]): Promise<Map<string, OwnOrder>> {
    const found = new Map<string, OwnOrder>();
    let names: string[];
    try { names = await this.names(); } catch { return found; }
    for (const ref of new Set(refs)) {
      const comanda = /^teknisa:0001\|01\|[^|]+\|(\d{10})$/.exec(ref)?.[1];
      if (!comanda) continue;
      const at = lowerBound(names, comanda + "_");
      const { revisions } = await this.read(names.slice(at, at + 40).filter(n => n.startsWith(comanda + "_")));
      const last = latest(revisions).find(r => "teknisa:" + r.key === ref);
      if (last) found.set(ref, describe(last));
    }
    return found;
  }

  private names(): Promise<string[]> {
    const at = this.now();
    if (!this.listed || at - this.listed.at > LIST_TTL_MS || at < this.listed.at) {
      const names = readdir(this.folder).then(all => all.filter(n => EVENT_FILE.test(n)).sort());
      const mine = this.listed = { at, names };
      names.catch(() => { if (this.listed === mine) this.listed = null; });
    }
    return this.listed.names;
  }

  /** Primeira posição cuja comanda abriu no dia ou depois dele. */
  private async firstFrom(names: string[], day: string): Promise<number> {
    let lo = 0, hi = names.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      let at = mid, found: Revision | null = null;
      while (at < hi && !(found = await this.revision(names[at]!))) at++;
      if (!found || serviceDay(found.opened) >= day) hi = mid; else lo = at + 1;
    }
    return lo;
  }

  private async revision(name: string, keep = true): Promise<Revision | null> {
    const cached = this.known.get(name);
    if (cached) return cached;
    const read = await readFile(join(this.folder, name), "utf8").then(raw => parse(raw, name), () => null);
    // Ilegível não fica na memória: pode ser só um arquivo ainda sendo gravado.
    if (read && keep) this.known.set(name, read);
    return read;
  }

  private async read(names: string[], keep = true): Promise<{ revisions: Revision[]; unreadable: number }> {
    if (this.known.size > MAX_REMEMBERED) this.known.clear();
    const revisions: Revision[] = [];
    let unreadable = 0;
    for (let i = 0; i < names.length; i += PARALLEL) {
      for (const r of await Promise.all(names.slice(i, i + PARALLEL).map(n => this.revision(n, keep)))) if (r) revisions.push(r); else unreadable++;
    }
    return { revisions, unreadable };
  }
}

/** Cada mudança do pedido é um arquivo: vale a última. */
function latest(revisions: Revision[]): Revision[] {
  const last = new Map<string, Revision>();
  for (const r of revisions) if ((last.get(r.key)?.seen ?? -Infinity) <= r.seen) last.set(r.key, r);
  return [...last.values()];
}

function lowerBound(sorted: string[], value: string): number {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid]! < value) lo = mid + 1; else hi = mid; }
  return lo;
}
