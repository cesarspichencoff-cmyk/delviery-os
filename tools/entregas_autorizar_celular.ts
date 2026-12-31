/**
 * Conectar o celular do motoboy sem digitar código nenhum.
 *
 * O celular se apresenta sozinho quando o motoboy abre o app com o código de entrada dele. Este programa
 * mostra quem está esperando, uma pessoa confirma, e a autorização é gravada pelo MESMO caminho revisado da
 * `entregas_device_admin`: plano, impressão digital do plano e gravação em uma transação. Quando o motoboy
 * tem código de entrada mas ainda não existe na plataforma, o plano mostra o cadastro e grava os dois juntos.
 *
 * Nada aqui aceita o termo nem liga GPS: depois de autorizado, o próprio motoboy aceita no celular dele.
 *
 *   entregas_autorizar_celular                                  pergunta na tela
 *   entregas_autorizar_celular --lista                          só mostra (não abre o banco, não grava)
 *   entregas_autorizar_celular --celular <id> --confirmar=SIM   autoriza sem perguntar
 *       [--desativar-antigos=SIM] [--por <responsável>]
 *
 * ENTREGAS_PILOT_CONFIG    cadastro do piloto: motoboys e a conta de gerência que lê a lista
 * ENTREGAS_PILOT_LOCAL     endereço do piloto nesta máquina (padrão http://127.0.0.1:5195)
 * DELIVERYOS_DATABASE_URL  banco da plataforma, com o dono do cadastro
 * ENTREGAS_RECIBOS_DIR     onde guardar o recibo de cada autorização (opcional)
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Phone } from "../src/entregas/pilot/phone-enrollment";
import {
  applyAuthorize, applyRevoke, type DeviceAdminPlan, type DeviceAuthorizeInput, PgDeviceAdminStore, planAuthorize, planFingerprint, planRevoke,
} from "../src/platform/admin/device-admin";
import { createPgClient, isLocalUrl } from "../src/platform/persistence/sql-client";

type ListedPhone = Phone & { label: string; needs_install: boolean };
interface Config { unit_id: string; users: { actor_id: string; role: string; label?: string; token: string }[] }

const flag = (name: string): string | undefined => {
  const a = process.argv.slice(2), i = a.findIndex(x => x === `--${name}` || x.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  return a[i].includes("=") ? a[i].slice(a[i].indexOf("=") + 1) : a[i + 1] && !a[i + 1].startsWith("--") ? a[i + 1] : "";
};
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const when = (iso: string) => clock.format(new Date(iso)).replace(", ", " às ");
const tail = (id: string) => id.slice(-4);

/** Recusas em português: quem lê é a loja, não quem programou. */
const REFUSAL: Record<string, string> = {
  unit_inactive: "a unidade está inativa na plataforma", unit_not_found: "a unidade não existe na plataforma",
  actor_not_found: "o motoboy não está cadastrado na plataforma", actor_inactive: "o cadastro deste motoboy está desativado",
  actor_unit_mismatch: "o motoboy é de outra unidade", actor_role_not_rider: "este acesso não é de motoboy",
  device_already_authorized_to_other_identity: "este celular já está autorizado para outra pessoa",
  device_revoked_requires_explicit_recovery: "este celular foi desativado antes e precisa ser reinstalado",
};

function loadConfig(): Config {
  const file = (process.env.ENTREGAS_PILOT_CONFIG || "").trim();
  if (!file || !existsSync(file)) throw new Error("ENTREGAS_PILOT_CONFIG não aponta para o cadastro do piloto");
  const cfg = JSON.parse(readFileSync(file, "utf8")) as Config;
  if (!cfg.unit_id || !Array.isArray(cfg.users)) throw new Error("cadastro do piloto ilegível");
  return cfg;
}

async function listPhones(cfg: Config): Promise<ListedPhone[]> {
  const base = new URL((process.env.ENTREGAS_PILOT_LOCAL || "http://127.0.0.1:5195").trim());
  // A conta de gerência só trafega dentro desta máquina.
  if (!["127.0.0.1", "localhost", "[::1]"].includes(base.hostname)) throw new Error("ENTREGAS_PILOT_LOCAL precisa ser um endereço desta máquina");
  const reader = cfg.users.find(u => u.role === "gerente" && u.token);
  if (!reader) throw new Error("o cadastro do piloto não tem conta de gerência");
  const r = await fetch(new URL("/api/snapshot", base), { headers: { authorization: `Bearer ${reader.token}` }, signal: AbortSignal.timeout(8_000) });
  const body = await r.json() as { phones?: ListedPhone[] };
  if (!r.ok) throw new Error(`o sistema do motoboy respondeu ${r.status}`);
  if (!Array.isArray(body.phones)) throw new Error("o sistema do motoboy ainda é a versão antiga, que não mostra os celulares");
  return body.phones;
}

type Db = Awaited<ReturnType<typeof createPgClient>>;
async function connect(): Promise<Db> {
  const url = (process.env.DELIVERYOS_DATABASE_URL || "").trim();
  if (!/^postgres(ql)?:\/\//.test(url) || !isLocalUrl(url)) throw new Error("DELIVERYOS_DATABASE_URL precisa ser o banco desta máquina");
  return createPgClient({ url, ssl: false, max: 2, connectionTimeoutMillis: 5_000, statementTimeoutMs: 15_000 });
}

interface Prepared { phone: ListedPhone; input: DeviceAuthorizeInput; plan: DeviceAdminPlan; others: { device_id: string; label: string; last_session_at: string | null }[] }

async function prepare(store: PgDeviceAdminStore, cfg: Config, phone: ListedPhone): Promise<Prepared> {
  const user = cfg.users.find(u => u.actor_id === phone.rider_id && u.role === "motoboy_interno");
  if (!user) throw new Error("este motoboy não tem código de entrada no cadastro do piloto");
  if (!phone.proof) throw new Error("o celular ainda não mandou o código dele: peça para fechar e abrir o app");
  const name = (user.label || phone.label).trim();
  const input: DeviceAuthorizeInput = { device_id: phone.device_id, unit_id: cfg.unit_id, actor_id: user.actor_id,
    label: `Celular do ${name}`, device_proof_sha256: phone.proof, rider_label: name };
  const plan = await planAuthorize(store, input);
  if (!plan.can_apply) throw new Error("a plataforma recusou: " + plan.conflicts.map(c => REFUSAL[c] ?? c).join("; "));
  return { phone, input, plan, others: await store.otherDevices(user.actor_id, phone.device_id) };
}

/** Tudo ou nada: cadastro, vínculo e desativação do antigo entram na mesma transação. */
async function authorize(sql: Db, p: Prepared, revokeOthers: boolean, by: string): Promise<Record<string, unknown>> {
  const done = await sql.transaction(async tx => {
    const store = new PgDeviceAdminStore(tx);
    const r = await applyAuthorize(store, p.input, planFingerprint(p.plan));
    const revoked: string[] = [];
    if (revokeOthers) for (const o of p.others) {
      const plan = await planRevoke(store, { device_id: o.device_id, revoked_by: by });
      await applyRevoke(store, { device_id: o.device_id, revoked_by: by }, planFingerprint(plan));
      revoked.push(o.device_id);
    }
    return { applied: r.applied, fingerprint: r.fingerprint, revoked };
  });
  const receipt = { schema: "entregas-autorizar-celular@1", at: new Date().toISOString(), by, unit_id: p.input.unit_id, rider_id: p.input.actor_id,
    device_id: p.input.device_id, app_version: p.phone.app_version, rider_created: done.applied && p.plan.target.creates_rider !== undefined,
    applied: done.applied, revoked_devices: done.revoked, plan_fingerprint: done.fingerprint };
  const dir = (process.env.ENTREGAS_RECIBOS_DIR || "").trim();
  if (dir) writeFileSync(join(dir, `RECIBO_AUTORIZACAO_${receipt.at.replace(/\D/g, "").slice(0, 14)}_${tail(p.input.device_id)}.json`), JSON.stringify(receipt, null, 2), { flag: "wx" });
  return receipt;
}

const STATE: Record<string, string> = { authorized: "autorizado, falta ele aceitar o termo no app", accepted: "GPS pronto, liga sozinho na saída", declined: "não aceitou o termo de localização" };
const app = (p: ListedPhone) => `${/-r\d+/.exec(p.app_version ?? "")?.[0].slice(1) ?? "versão não informada"}${p.needs_install ? " (ANTIGO: falta instalar a versão nova, por cima)" : ""}`;

/** `done`: autorizados agora há pouco, cujo app ainda não voltou a perguntar (ele pergunta de minuto em minuto). */
function render(phones: ListedPhone[], done: ReadonlySet<string>): { text: string; waiting: ListedPhone[] } {
  const waiting = phones.filter(p => p.state === "waiting" && !done.has(p.device_id)), rest = phones.filter(p => !waiting.includes(p));
  return { waiting, text: [
    waiting.length ? "Esperando autorização:" : "Nenhum celular esperando autorização.",
    ...waiting.map((p, i) => `  ${i + 1}) ${p.label} | celular final ${tail(p.device_id)} | app ${app(p)} | esperando desde ${when(p.first_seen)}`),
    ...(rest.length ? ["", "Já autorizados:", ...rest.map(p => `     ${p.label} | celular final ${tail(p.device_id)} | ${STATE[p.state] ?? "autorizado agora, esperando o app dele confirmar"}${p.needs_install ? " | app ANTIGO: falta instalar a versão nova" : ""}`)] : []),
  ].join("\n") };
}

async function interactive(cfg: Config): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const lines: string[] = []; let wake: (() => void) | null = null, closed = false;
  rl.on("line", l => { lines.push(l.trim()); wake?.(); });
  rl.on("close", () => { closed = true; wake?.(); });
  /** Próxima linha digitada; com prazo, devolve null quando nada foi digitado. */
  const next = async (ms?: number): Promise<string | null> => {
    if (!lines.length && !closed) await new Promise<void>(r => { const t = ms ? setTimeout(r, ms) : null; wake = () => { if (t) clearTimeout(t); r(); }; });
    wake = null;
    return lines.shift() ?? (closed ? "" : null);
  };
  const ask = async (q: string) => { process.stdout.write(q + " "); return (await next()) ?? ""; };
  const done = new Set<string>();
  let sql: Db | null = null, shown = "";
  console.log("TATÁ Entregas: conectar o celular do motoboy\nO motoboy abre o app com o código dele. O celular aparece aqui sozinho.\n");
  try {
    for (;;) {
      let waiting: ListedPhone[] = [], text: string;
      try { ({ waiting, text } = render(await listPhones(cfg), done)); }
      catch (e) { text = `Sem resposta do sistema do motoboy (${(e as Error).message}). Tentando de novo.`; }
      if (text !== shown) { console.log(text + "\n\nDigite o número para autorizar, ou Enter para sair. A lista se atualiza sozinha."); shown = text; }
      const typed = await next(10_000);
      if (typed === null) continue;
      if (typed === "") return;
      const phone = waiting[Number(typed) - 1];
      if (!phone) { console.log("Número fora da lista."); shown = ""; continue; }
      try {
        sql ??= await connect();
        const p = await prepare(new PgDeviceAdminStore(sql), cfg, phone);
        if (p.plan.no_op && !p.others.length) { console.log(`\nO celular do ${phone.label} já está autorizado. Falta abrir o app nele, aceitar o termo e permitir a localização.\n`); done.add(phone.device_id); shown = ""; continue; }
        console.log(`\nConfira no celular do ${phone.label}: o app mostra "Celular final ${tail(phone.device_id)}".`);
        if (!/^s(im)?$/i.test(await ask(`Autorizar este celular para o ${phone.label}? Digite S:`))) { console.log("Nada foi alterado.\n"); shown = ""; continue; }
        const revoke = p.others.length > 0 && /^s(im)?$/i.test(await ask(
          `O ${phone.label} já tem outro celular autorizado (${p.others.map(o => `final ${tail(o.device_id)}, ${o.last_session_at ? "usado " + when(o.last_session_at) : "nunca usado"}`).join("; ")}). Desativar o antigo? S ou N:`));
        await authorize(sql, p, revoke, flag("por") || "loja");
        done.add(phone.device_id);
        console.log(`\nPRONTO: celular do ${phone.label} autorizado.\nEm até 1 minuto o app mostra o termo. No celular: marcar o quadrado, concordar e permitir a localização, uma vez só.\nDepois disso o GPS liga sozinho em toda saída.\n`);
      } catch (e) { console.log(`\nNÃO autorizado: ${(e as Error).message}.\n`); }
      shown = "";
    }
  } finally { rl.close(); await sql?.close(); }
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  if (flag("lista") !== undefined) {
    console.log(JSON.stringify({ at: new Date().toISOString(), phones: await listPhones(cfg) }, null, 2));
    return;
  }
  const wanted = flag("celular");
  if (wanted === undefined) return interactive(cfg);
  if (!wanted) throw new Error("--celular precisa do ID do aparelho");
  const phone = (await listPhones(cfg)).find(p => p.device_id === wanted);
  if (!phone) throw new Error("este celular não está na lista de quem abriu o app");
  const sql = await connect();
  try {
    const p = await prepare(new PgDeviceAdminStore(sql), cfg, phone);
    if (flag("confirmar") !== "SIM") {
      const { device_proof_sha256: _proof, ...target } = p.plan.target;
      console.log(JSON.stringify({ write_performed: false, device_id: phone.device_id, app_version: phone.app_version, state: phone.state, target,
        no_op: p.plan.no_op, other_devices: p.others }, null, 2));
      return;
    }
    console.log(JSON.stringify(await authorize(sql, p, flag("desativar-antigos") === "SIM", flag("por") || "loja"), null, 2));
  } finally { await sql.close(); }
}

void main().catch(e => { console.error("Não foi possível: " + (e instanceof Error ? e.message : String(e))); process.exitCode = 1; });
