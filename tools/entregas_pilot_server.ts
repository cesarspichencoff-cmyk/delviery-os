import { prepareOperationalSelection, isOperationalRef, operationalPurpose, operationalLabel } from "../src/entregas/pilot/operational-stops";
import { loadAppDispatchOrders, loadDispatchIntake, loadGestorDeliveryBrief, loadNeemoDeliveryBrief } from "../src/entregas/pilot/dispatch-intake";
import { DispatchRouting, tripRouteSummary, type StopFacts } from "../src/entregas/pilot/dispatch-routing";
import { PhoneEnrollment, sendsTripGrant } from "../src/entregas/pilot/phone-enrollment";
import { handlingFor, orderByWait } from "../src/entregas/foundation/dispatch-priority";
import { DELIVERY_RESOLVED_STATES } from "../src/entregas/foundation/enums";
import { createCentralMapa } from "../src/entregas/pilot/central-mapa"; /* central-mapa D120 */
import { DayOrders, serviceDay, shiftDay, validDay, withinDays, type OwnOrder, type OwnOrdersRead } from "../src/entregas/pilot/day-orders";
import { buildDayReport } from "../src/entregas/pilot/day-report";
import { buildMonthReport, monthSpan, shiftMonth, validMonth } from "../src/entregas/pilot/month-report";
import { stopsMade } from "../src/entregas/pilot/trip-reading";
/**
 * Servidor PILOTO CONTROLADO — ENTREGAS
 * - FileUnitOfWork single-instance
 * - Sessão por token (não nome livre para ações)
 * - Sem seed de demo
 * - Banner de piloto
 * Não é produção multi-unidade.
 */
import http from "node:http";
import https from "node:https";
import { createHash, createPublicKey, type KeyObject } from "node:crypto";
import { readFileSync, existsSync, mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { join, extname, isAbsolute } from "node:path";
import { loadPilotConfig, resolveBanner, findUserByToken } from "../src/entregas/pilot/pilot-config";
import {
  carregarAssinanteDeProdutor,
  fonteComAtestacaoDeProdutor,
} from "../src/entregas/pilot/producer-signing";
import { createPilotLogger } from "../src/entregas/pilot/pilot-log";
import { PilotApplicationFacade } from "../src/entregas/pilot/pilot-facade";
import {
  createPilotPersistenceBackend,
  type PilotPersistenceBackend,
} from "../src/entregas/pilot/pilot-persistence-backend";
import type { ActorContext } from "../src/entregas/operational/auth";
import {
  createBackup,
  restoreBackup,
  listBackups,
} from "../src/entregas/pilot/pilot-backup";
import { asInternalRiderActorId, asExternalCourierRef } from "../src/entregas/foundation/brands";
import { resolveHttps, resolveBind, startupSummary } from "../src/entregas/pilot/https-config";
import {
  loadCloudConfig,
  describe as describeCloudConfig,
  resolveCorsOrigin,
} from "../src/entregas/pilot/cloud-config";
import {
  buildPolicies,
  ingestGpsBatch,
  handleTermAcknowledge,
  handleTermAcknowledgeFromSession,
  buildTermPresentation,
  authorizeRouteAccess,
  buildRouteAudit,
  DEVICE_API_VERSION,
} from "../src/entregas/pilot/device-api";
import { loadFlags } from "../src/entregas/gps/flags";
import { TERM_ITAIM_V1, TERM_SUMMARY_ITAIM, type LocationTerm } from "../src/entregas/consent/term";
import {
  AcknowledgementStore,
  type AckStorage,
} from "../src/entregas/consent/acknowledgement";
import { PILOT_UNIT_ID, loadUnitConfig, type UnitConfig } from "../src/entregas/gps/unit-config";
import { buildOperationalTrack, buildRawTrack } from "../src/entregas/gps/track-projection";
import {
  buildTripTimeline,
  summarizeArrival,
  timelineIsClean,
} from "../src/entregas/pilot/trip-timeline";
import { freshnessOf } from "../src/entregas/pilot/dispatch-projection";
import { consultarIdentidadeDoAparelho } from "../src/entregas/pilot/device-identity-client";
import { authorizeDelegatedPilotHttp, authorizeDelegatedTermHttp } from "../src/entregas/pilot/delegated-http-authorization";
import { handleAuthenticatedNativeTermAck } from "../src/entregas/pilot/native-term-ack";
import { WithdrawalStore } from "../src/entregas/consent/location-withdrawal";
import { issueWebConsentRead } from "../src/entregas/foundation/web-consent-read";
import { readLocationAuthority } from "../src/entregas/pilot/location-authority-client";
import { confirmPlatformWithdrawal } from "../src/entregas/pilot/platform-withdrawal-client";
import { fetchCanonicalTripGps } from "../src/entregas/pilot/platform-location-client";
import {
  decidirControleDeCaptura,
  decidirPrerequisitosDeCaptura,
} from "../src/entregas/pilot/capture-control";
import { DEFAULT_GPS_POLICY, type GPSPoint } from "../src/entregas/gps/types";
import { classifyQuality } from "../src/entregas/gps/validate";
import { criarLeitorStatusTata } from "../src/entregas/pilot/tata-source-status";
import { createOperatorPilotRuntime } from "../src/platform/auth/operator-pilot-runtime";
import { createAccessThrottle, loadSharedOrigins, MUITAS_TENTATIVAS } from "../src/entregas/pilot/access-throttle";
import { createHomeOperatorGateway, loadHomeGatewayConfig } from "../src/platform/auth/home-operator-gateway";
import { emitTripCaptureGrant, isUsableTripGrantSecret } from "../src/entregas/foundation/trip-capture-grant";


const tataSourceStatus = criarLeitorStatusTata(process.env);
const operatorRuntime = createOperatorPilotRuntime(process.env);

const configPath = process.env.ENTREGAS_PILOT_CONFIG;
const cfg = loadPilotConfig(configPath);

// Contrato inalterável do aplicativo implantável: esta instância é somente ITAIM.
// Validar antes de criar diretório, gravar dados ou abrir conexão/porta.
if (cfg.unit_id !== PILOT_UNIT_ID) {
  throw new Error("ITAIM_ONLY_UNIT_MISMATCH: unidade do piloto inválida");
}
const declaredUnit = process.env.ENTREGAS_UNIT_ID;
if (declaredUnit !== undefined && declaredUnit !== PILOT_UNIT_ID) {
  throw new Error("ITAIM_ONLY_ENV_MISMATCH: ENTREGAS_UNIT_ID deve ser ITAIM");
}

// Configuração de geofence ausente é permitida (recurso indisponível);
// arquivo explícito ausente, JSON inválido ou outra unidade são fatais.
const configuredUnitPath = process.env.ENTREGAS_UNIT_CONFIG || "config/entregas-unit-itaim.json";
const unitConfigPath = isAbsolute(configuredUnitPath)
  ? configuredUnitPath : join(process.cwd(), configuredUnitPath);
let bootUnitRaw: Partial<UnitConfig> | null = null;
if (!existsSync(unitConfigPath) && process.env.ENTREGAS_UNIT_CONFIG !== undefined) {
  throw new Error("ITAIM_ONLY_UNIT_CONFIG_MISSING: arquivo de unidade declarado não existe");
}
if (existsSync(unitConfigPath)) {
  try {
    bootUnitRaw = JSON.parse(readFileSync(unitConfigPath, "utf8")) as Partial<UnitConfig>;
  } catch {
    throw new Error("ITAIM_ONLY_UNIT_CONFIG_INVALID: JSON inválido ou ilegível");
  }
  if (bootUnitRaw?.unit_id !== PILOT_UNIT_ID) {
    throw new Error("ITAIM_ONLY_UNIT_CONFIG_MISMATCH: GPS configurado para unidade diferente");
  }
}
// Termo de localização não pode trocar o alvo do aplicativo.
// Ausência do arquivo de termo é permitida (texto-base NÃO publicável).
const configuredTermPath = process.env.ENTREGAS_TERM_CONFIG || "config/entregas-term.json";
const termConfigPath = isAbsolute(configuredTermPath)
  ? configuredTermPath : join(process.cwd(), configuredTermPath);
let bootTermOverride: Partial<LocationTerm> | null = null;
if (existsSync(termConfigPath)) {
  try {
    const candidate: unknown = JSON.parse(readFileSync(termConfigPath, "utf8"));
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      throw new Error("termo não é objeto");
    }
    bootTermOverride = candidate as Partial<LocationTerm>;
  } catch {
    throw new Error("ITAIM_ONLY_TERM_CONFIG_INVALID: termo não é JSON objeto válido");
  }
  if (bootTermOverride.unit_id !== undefined && bootTermOverride.unit_id !== PILOT_UNIT_ID) {
    throw new Error("ITAIM_ONLY_TERM_UNIT_MISMATCH: termo de unidade não autorizada");
  }
}
/* Diretório de dados: o ambiente manda, e em modo remoto é obrigatório.
   Caminho absoluto é usado como está — é assim que o volume é montado. */
const rawDataDir = process.env.ENTREGAS_DATA_DIR?.trim() || cfg.data_dir;
const dataDir = isAbsolute(rawDataDir) ? rawDataDir : join(process.cwd(), rawDataDir);
mkdirSync(dataDir, { recursive: true });
const log = createPilotLogger(dataDir);
const dispatchRouting = new DispatchRouting(dataDir);
const appDispatchMarker = join(dataDir,"app-auto-dispatch.json");
let appDispatchSince: number | null = null;
if (existsSync(appDispatchMarker)) {
  try {
    const marker = JSON.parse(readFileSync(appDispatchMarker,"utf8"));
    if (marker.unit === "ITAIM" && typeof marker.activated_at === "string") {
      const since = Date.parse(marker.activated_at);
      if (Number.isSafeInteger(since)) appDispatchSince = since;
    }
  } catch { /* An invalid marker leaves the automatic App feed disabled. */ }
}
/*
 * A facade resolve o próprio caminho a partir de `cfg.data_dir`. Se ela
 * receber a config crua enquanto o servidor usa `dataDir`, os dois gravam em
 * lugares DIFERENTES: `store.json` (viagens, event log, outbox) vai para o
 * diretório do arquivo de config, e backups/aceites/auditoria vão para o
 * volume. Num container isso é perda total de dado de viagem no restart — o
 * volume ficaria com os backups e sem a viagem.
 *
 * Por isso a config entregue à facade carrega o diretório JÁ RESOLVIDO.
 */
const cfgResolved = { ...cfg, data_dir: dataDir };
let persistenceBackend: PilotPersistenceBackend | null = null;
let facade: PilotApplicationFacade;
const backupDir = join(dataDir, cfg.backup.dir || "backups");
/*
 * Contrato de ambiente. Em modo remoto ele EXIGE credencial por variável,
 * origem declarada e volume de dados; qualquer ausência derruba o boot aqui,
 * antes de a porta abrir. Num servidor remoto ninguém está lendo o terminal
 * para ver um aviso — ou o processo recusa subir, ou fica no ar errado.
 */
const cloudResult = loadCloudConfig(process.env);
if (!cloudResult.ok) {
  console.error("[piloto] configuração de ambiente inválida — servidor NÃO subiu:");
  for (const issue of cloudResult.issues) {
    console.error(`  - ${issue.variable}: ${issue.message}`);
  }
  process.exit(1);
}
const cloud = cloudResult.config;

// Códigos curtos são decisão do César; o limite de tentativas é o que os protege.
// Atrás do proxy e do portão de campo todos chegam do mesmo endereço: essas origens,
// e só se DECLARADAS, ganham orçamento próprio (access-throttle.ts).
let sharedOrigins: ReadonlySet<string>;
try {
  sharedOrigins = loadSharedOrigins(process.env.ENTREGAS_SHARED_ORIGINS, cloud.remote);
} catch (e) {
  console.error(`[piloto] ${e instanceof Error ? e.message : String(e)} — servidor NÃO subiu`);
  process.exit(78);
}
const accessThrottle = createAccessThrottle({ sharedOrigins });
if (sharedOrigins.size) console.log(`[piloto] origens compartilhadas declaradas: ${sharedOrigins.size}`);

const PORT = Number(process.env.ENTREGAS_UI_PORT || cfg.port || 5193);
/**
 * Plataforma que atesta o Bearer nativo. Vazio não derruba o piloto: somente
 * a rota de controle de captura responde UNKNOWN/503 até ser configurada.
 */
const PLATFORM_URL = (process.env.ENTREGAS_PLATFORM_URL || "").trim().replace(/\/$/, "");
const PLATFORM_READ_SECRET = (process.env.ENTREGAS_PLATFORM_READ_SECRET || "").trim();
/*
 * X1 — concessao de captura por viagem. O piloto e o dono da atribuicao
 * viagem -> motoboy; a plataforma so grava GPS de viagem com concessao. Sem o
 * segredo, a resposta de captura sai sem concessao e a plataforma nao grava
 * ponto nenhum: falha fechada, nunca aberta.
 */
const TRIP_GRANT_SECRET = (process.env.ENTREGAS_TRIP_GRANT_SECRET || "").trim();
if (TRIP_GRANT_SECRET && !isUsableTripGrantSecret(TRIP_GRANT_SECRET)) {
  console.error("ENTREGAS_TRIP_GRANT_SECRET curto ou placeholder: o piloto nao sobe.");
  process.exit(78);
}
const concessaoDeCaptura = (
  identity: { unit_id: string; actor_id: string | null; device_id: string },
  trip: { trip_id: string; unit_id: string; courier_actor_id: string; started_at?: string | null; closed_at?: string | null; capture_until?: string | null } | null,
): string | null => {
  // So para a viagem DESTE motoboy, decidida pelo dominio; nunca a partir do pedido.
  if (!TRIP_GRANT_SECRET || !trip || !identity.actor_id || trip.courier_actor_id !== identity.actor_id ||
      trip.unit_id !== identity.unit_id || withdrawals.blocked(identity.unit_id,identity.actor_id)) return null;
  const inicio = trip.started_at ? new Date(trip.started_at) : null;
  const encerrada = trip.closed_at ? new Date(trip.closed_at) : null, limite = Date.parse(trip.capture_until ?? "");
  // Esquecida aberta, a janela fecha quando ela deixou de estar em andamento, mesmo que alguém a encerre no dia seguinte.
  const fim = limite < (encerrada?.getTime() ?? Date.now()) ? new Date(limite) : encerrada;
  if ((inicio && !Number.isFinite(inicio.getTime())) || (fim && !Number.isFinite(fim.getTime()))) return null;
  try {
    return emitTripCaptureGrant({ unit_id: identity.unit_id, actor_id: identity.actor_id, device_id: identity.device_id,
      trip_id: trip.trip_id, started_at: inicio, closed_at: fim, now: new Date(), secret: TRIP_GRANT_SECRET });
  } catch { return null; }
};
// An explicitly scoped public verification key, never the platform device secret.
const pilotDelegationKeyB64 = process.env.ENTREGAS_PILOT_DELEGATION_PUBLIC_KEY_B64 ?? "";
const pilotDelegationKid = process.env.ENTREGAS_PILOT_DELEGATION_KEY_ID ?? "";
let pilotDelegationPublicKey: KeyObject | null = null;
if (pilotDelegationKeyB64 || pilotDelegationKid) {
  try {
    if (!pilotDelegationKeyB64 || !/^[A-Za-z0-9_-]{1,128}$/.test(pilotDelegationKid)) {
      throw new Error("missing_pilot_delegation_key");
    }
    const bytes = Buffer.from(pilotDelegationKeyB64, "base64");
    if (bytes.length > 4096 || bytes.toString("base64") !== pilotDelegationKeyB64) {
      throw new Error("malformed_pilot_public_key");
    }
    const key = createPublicKey(bytes);
    if (key.asymmetricKeyType !== "ed25519") throw new Error("invalid_key_algorithm");
    pilotDelegationPublicKey = key;
  } catch {
    console.error("[piloto] public key delegacao invalida: boot recusado");
    process.exit(78);
  }
}
/*
 * Atestação do produtor do feed público. Opt-in por ambiente: ausente, a
 * outbox sai como sempre saiu; configurada pela metade ou inválida, o boot é
 * recusado aqui, antes de abrir porta ou storage. A chave nunca vai para log.
 */
let assinanteDeProdutor: ReturnType<typeof carregarAssinanteDeProdutor> = null;
try {
  assinanteDeProdutor = carregarAssinanteDeProdutor(process.env);
} catch {
  console.error("[piloto] chave de produtor do feed invalida: boot recusado");
  process.exit(78);
}
// Plataforma configurada = GPS canônico ativo. Nesse modo nunca caímos de
// volta silenciosamente para a memória do piloto.
const CANONICAL_GPS_ACTIVE = PLATFORM_URL.length > 0;
const phones=new PhoneEnrollment(join(dataDir,"celulares.json"));
const webConsentAuthority=async(actor:{actor_id:string;role:string},device:string)=>{
  if(withdrawals.blocked(cfg.unit_id,actor.actor_id))return "withdrawn" as const;
  if(!CANONICAL_GPS_ACTIVE)return LEGACY_GPS_LAB ? "not_withdrawn" as const : "unknown" as const;
  try{
    const token=issueWebConsentRead({unit_id:cfg.unit_id,actor_id:actor.actor_id,device_id:device,role:actor.role,secret:PLATFORM_READ_SECRET,now:new Date()});
    return await readLocationAuthority({platformBaseUrl:PLATFORM_URL,authorization:"Bearer "+token,identity:{unit_id:cfg.unit_id,actor_id:actor.actor_id,device_id:device},purpose:"web_consent"});
  }catch{return "unknown" as const}
};

/*
 * TLS e bind. Falha fechada: pedir HTTPS e não ter certificado derruba o
 * boot em vez de cair para HTTP em silêncio — cair calado faria o GPS falhar
 * no celular sem ninguém entender por quê.
 */
const httpsResolution = resolveHttps(process.env, { existsSync });
if (httpsResolution.fatal) {
  console.error(`[piloto] ${httpsResolution.reason}`);
  process.exit(1);
}
const bindResolution = resolveBind(process.env, httpsResolution.enabled);
if (bindResolution.fatal) {
  console.error(`[piloto] ${bindResolution.reason}`);
  process.exit(1);
}
const BIND = bindResolution.host;
// Legacy state is permitted solely in an explicitly declared isolated local lab.
const LEGACY_GPS_LAB = process.env.ENTREGAS_LABORATORIO === "1" && cloud.env === "local" && !cloud.remote && !cloud.publicUrl && !bindResolution.exposedToLan && !CANONICAL_GPS_ACTIVE;

/* Configuração externa da unidade e do termo — ambas fora do Git.
   Caminho absoluto é usado como está, igual ao diretório de dados: `join`
   com o cwd transformava `/etc/x.json` em `<cwd>/etc/x.json`, e o arquivo
   apontado pelo ambiente era ignorado em silêncio (Q-018, reproduzido). */
function readJsonIfPresent<T>(file: string): T | null {
  const p = isAbsolute(file) ? file : join(process.cwd(), file);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
}

const unitConfig = loadUnitConfig(bootUnitRaw);

const termOverride = bootTermOverride;
/* Sem o arquivo do responsável, o termo continua o modelo — não publicável. */
const activeTerm: LocationTerm = { ...TERM_ITAIM_V1, ...(termOverride ?? {}) };

/*
 * Termo SINTÉTICO de laboratório (autorização do César, 2026-09-26): a fixture
 * da bancada (`tools/bancada_termo_sintetico.json`) é marcada com esta frase e
 * só pode tornar o termo publicável num laboratório DECLARADO e local. Fora
 * disso o piloto não sobe — servir um texto sem valor legal como se fosse o
 * termo da operação colheria "aceites" que não valem nada.
 */
const MARCA_TERMO_SINTETICO = "SEM VALOR LEGAL — APENAS TESTE SIMULADO";
const termoSintetico = JSON.stringify(activeTerm).includes(MARCA_TERMO_SINTETICO);
if (termoSintetico && (process.env.ENTREGAS_LABORATORIO !== "1" || cloud.remote)) {
  console.error(
    `[piloto] o termo carregado é SINTÉTICO ("${MARCA_TERMO_SINTETICO}") — servidor NÃO subiu. ` +
      "Ele só vale em laboratório declarado (ENTREGAS_LABORATORIO=1) e local, nunca em modo remoto.",
  );
  process.exit(1);
}

// Mesmo padrão do termo e da unidade: o caminho pode vir do ambiente (teste e
// laboratório), e o padrão continua o arquivo fora do Git.
const gpsFlags = loadFlags(
  readJsonIfPresent(process.env.ENTREGAS_GPS_FLAGS_CONFIG || "config/entregas-gps-flags.json") ?? undefined,
);

/* Aceites do termo: arquivo append-only, ao lado dos dados do piloto. */
const ackFile = join(dataDir, "term-acks.jsonl");
const ackStorage: AckStorage = {
  appendLine: (line) => appendFileSync(ackFile, line + "\n", "utf8"),
  readLines: () => (existsSync(ackFile) ? readFileSync(ackFile, "utf8").split("\n") : []),
};
const withdrawalFile = join(dataDir, "location-withdrawals.jsonl");
const withdrawals = new WithdrawalStore({
  appendLine: (line) => appendFileSync(withdrawalFile, line + "\n", {encoding:"utf8",flush:true}),
  readLines: () => existsSync(withdrawalFile) ? readFileSync(withdrawalFile,"utf8").split("\n") : [],
});
const ackStore = new AcknowledgementStore(ackStorage,(unit,rider)=>withdrawals.blocked(unit,rider));

/**
 * Autenticacao POR REQUISICAO para a API do aparelho.
 *
 * Nao usa `facade.getActor()`: a facade guarda o ultimo ator que fez login e
 * responderia por uma requisicao sem token nenhum. Para o console isso e
 * comportamento antigo; para um aparelho que fala pela rede, seria um furo.
 * Aqui o token e resolvido a cada chamada, ou nao ha ator.
 */
const NO_SESSION =
  "Acesso nao autorizado. Use o token fornecido pelo responsavel pelo piloto.";

/*
 * Usuários do AMBIENTE têm precedência sobre o arquivo.
 *
 * O arquivo continua valendo para o uso local (nada regride). Em nuvem,
 * `ENTREGAS_USERS` manda — assim o segredo não precisa ser assado na imagem
 * nem montado como arquivo extra.
 */
function requestActor(tok: string): ActorContext | null {
  if (!tok) return null;
  if (cloud.users.length) {
    const u = cloud.users.find((x) => x.token === tok);
    return u ? { actor_id: u.actor_id, role: u.role as ActorContext["role"] } : null;
  }
  const user = findUserByToken(cfg, tok);
  return user ? { actor_id: user.actor_id, role: user.role } : null;
}

/*
 * Motoboys da casa: quem tem papel `motoboy_interno` na MESMA fonte de
 * identidade que autentica (ambiente em nuvem, senão arquivo). Só `actor_id`
 * e rótulo saem daqui — nunca token.
 */
function internalRiderRoster(): Array<{ rider_id: string; label: string }> {
  const source: Array<{ actor_id: string; role: string; label?: string }> =
    cloud.users.length ? cloud.users : cfg.users;
  const seen = new Set<string>();
  const roster: Array<{ rider_id: string; label: string }> = [];
  for (const u of source) {
    if (u.role !== "motoboy_interno" || seen.has(u.actor_id)) continue;
    seen.add(u.actor_id);
    roster.push({ rider_id: u.actor_id, label: (u.label || u.actor_id).trim() || u.actor_id });
  }
  return roster;
}

function riderSelfDispatch(): boolean {
  return cfg.source_mode === "real" && cfg.unit_id === "ITAIM" &&
    persistenceBackend?.kind === "postgres" && persistenceBackend.database_role === "deliveryos_itaim_dispatch";
}

function riderDispatchCommandBlocked(type: unknown, actor: ActorContext): boolean {
  return riderSelfDispatch() && (type === "CreateTrip" ||
    (type === "ConfirmTripDeparture" && actor.role !== "motoboy_interno"));
}

/** Espera e tempo na porta de cada pedido, só do que a fonte informou. */
function stopFacts(refs: readonly string[], queue: ReadonlyArray<{ order_ref: string; opened_at?: string }>,
  neemo: ReadonlyMap<string, { payment?: string | null; pagamento_online?: boolean | null }>): StopFacts {
  const opened = new Map(queue.map(o => [o.order_ref, o.opened_at]));
  return new Map(refs.map(ref => {
    const at = Date.parse(opened.get(ref) ?? "");
    return [ref, { handling_seconds: handlingFor(neemo.get(ref)),
      ...(Number.isFinite(at) ? { waited_seconds: Math.max(0, Math.round((Date.now() - at) / 1000)) } : {}) }] as const;
  }));
}

/** Endereço fora do mapa não pode deixar o atrasado para trás: sem trajeto, vale o tempo de espera. */
function suggestedByWait(hasRoute: boolean, stops: Array<{ order_ref: string; ui: string }>, facts: StopFacts) {
  if (hasRoute || !stops.some(s => facts.get(s.order_ref)?.waited_seconds !== undefined)) return {};
  return { order_by_wait: orderByWait(stops.map(s => ({ ...s, ...facts.get(s.order_ref) }))).map(s => s.ui) };
}

/**
 * O motoboy muda a própria viagem. Recebe a lista INTEIRA das paradas que faltam, na ordem desejada; o
 * servidor calcula o que sai, o que entra e a ordem. Repetir o mesmo pedido leva ao mesmo resultado, então
 * resposta perdida não duplica nada. Incluir pedido, só antes da saída (regra add_after_start).
 */
async function editRiderTrip(actor: ActorContext, body: { trip_id?: unknown; order_refs: string[]; base_refs?: unknown; request_id?: unknown }):
  Promise<{ status: number; body: Record<string, unknown> }> {
  const no = (status: number, error: string) => ({ status, body: { ok: false, error } });
  const { request_id: request, order_refs: wanted, base_refs: base } = body;
  if (typeof request !== "string" || !/^ct-[A-Za-z0-9-]{32,36}$/.test(request) || !Array.isArray(base)) return no(400, "Abra a edição da viagem novamente.");
  const read = async () => (await facade.snapshot()).trips.find(t => t.trip_id === body.trip_id && t.courier_actor_id === actor.actor_id);
  let trip = await read();
  if (!trip || !["preparando_saida", "em_rota"].includes(trip.state)) return no(409, "Esta viagem não pode mais ser alterada.");
  const tripId = trip.trip_id;
  const isOpen = (d: { active: boolean; state: string }) => d.active && (d.state === "entrega_sem_confirmacao" || !(DELIVERY_RESOLVED_STATES as string[]).includes(d.state));
  const left = () => trip!.deliveries.filter(isOpen);
  const now = left().map(d => d.order_ref);
  // Vale a viagem que ele estava vendo; ou a que já ficou como ele pediu / no meio do caminho (reenvio).
  const expected = new Set([...base, ...wanted]);
  if (now.some(ref => !expected.has(ref)) || base.some(ref => typeof ref !== "string" || (!now.includes(ref) && wanted.includes(ref)))) {
    return no(409, "As paradas desta viagem mudaram. Confira a lista e tente de novo.");
  }
  const removed = left().filter(d => !wanted.includes(d.order_ref)), added = wanted.filter(ref => !now.includes(ref));
  const here = left().find(d => ["chegada_detectada", "entrega_sem_confirmacao"].includes(d.state));
  if (here && wanted[0] !== here.order_ref) return no(409, "Conclua a parada em que você está antes de mudar a ordem dela.");
  if (added.length) {
    if (trip.state !== "preparando_saida") return no(409, "Depois da saída não dá para incluir pedido. Ele entra na próxima viagem.");
    const ready = new Set((await facade.riderReadyOrders()).map(o => o.order_ref));
    if (added.some(ref => !ready.has(ref))) return no(409, "Um pedido saiu da lista. Atualize os pedidos.");
  }
  if (trip.deliveries.filter(d => d.active).length - removed.length + added.length > cfg.max_stops) return no(409, `No máximo ${cfg.max_stops} paradas por viagem.`);
  const id = (...parts: string[]) => createHash("sha256").update(JSON.stringify([tripId, request, ...parts])).digest("hex").slice(0, 32);
  const run = async (kind: string, ref: string, command: Record<string, unknown>) => {
    const r = await facade.executeAs(actor, { ...command, command_id: `edit-${kind}-${id(kind, ref)}`, trip_id: tripId, occurred_at: new Date().toISOString() });
    return r.ok || r.code === "DUPLICATE_COMMAND" ? null : r.error ?? "Não foi possível alterar a viagem.";
  };
  for (const d of removed) {
    const failed = await run("rm", d.order_ref, { type: "RemoveDeliveryFromTrip", delivery_id: d.delivery_id, reason: "Retirado da viagem pelo próprio motoboy" });
    if (failed) return no(409, failed);
  }
  for (const [i, ref] of added.entries()) {
    const failed = await run("add", ref, { type: "AddDeliveryToTrip", delivery_id: "DL-" + id("delivery", ref), order_ref: ref, planned_stop_order: trip.deliveries.length + i + 1 });
    if (failed) return no(409, failed);
  }
  trip = await read();
  if (!trip) return no(409, "Esta viagem não pode mais ser alterada.");
  const active = trip.deliveries.filter(d => d.active).map(d => d.order_ref);
  if (added.length || removed.length) {
    try { dispatchRouting.syncDestinations(tripId, active, loadNeemoDeliveryBrief(wanted)); }
    catch { log.warn("command_failed", "Ficha temporária da entrega indisponível."); }
  }
  // Rota nova, previsão nova: o previsto que fica no registro é o do caminho que ele vai mesmo fazer.
  const known = new Map(dispatchRouting.destinationsFor(tripId).map(d => [d.order_ref, d]));
  const route_plan = dispatchRouting.planInOrder([...active.filter(ref => !wanted.includes(ref)), ...wanted].map(order_ref => ({ ...known.get(order_ref), order_ref })),
    new Map([...known].map(([ref, d]) => [ref, { handling_seconds: handlingFor(d.neemo) }])));
  const byRef = new Map(left().map(d => [d.order_ref, d.delivery_id]));
  const failed = await run("order", wanted.join("|"), { type: "ReorderStops", delivery_ids: wanted.map(ref => byRef.get(ref) ?? ""), ...(route_plan ? { route_plan } : {}) });
  if (failed) return no(409, failed);
  return { status: 200, body: { ok: true, trip_id: tripId } };
}

/* central-mapa D120 */
let centralMapa: ReturnType<typeof createCentralMapa> | null = null;
const central = () => centralMapa ??= createCentralMapa({
  dataDir,
  gpsActive: (CANONICAL_GPS_ACTIVE || LEGACY_GPS_LAB) && gpsFlags.gps_capture_enabled === true,
  snapshot: (a) => snapshotFor(a as ActorContext) as never,
  listTripEvents: (id) => facade.listTripEvents(id) as never,
  routeSummary: (ev, refs) => tripRouteSummary(ev as never, refs) as never,
  destinationsFor: (id) => dispatchRouting.destinationsFor(id),
  phoneState: (riderId) => phones.current(riderId)?.state ?? null,
  openMap: () => dispatchRouting.openMap(),
  canSeeRoute: (role) => authorizeRouteAccess(role as never).allowed,
  freshnessOf: (last, n, now) => freshnessOf(last as never, n, now) as never,
  readGps: async (a, tripId) => {
    if (!CANONICAL_GPS_ACTIVE) return { ok: true, points: (pointsByTrip.get(tripId) ?? []) as never };
    const c = await fetchCanonicalTripGps({ platformBaseUrl: PLATFORM_URL, unitId: cfg.unit_id, actor: a as ActorContext, tripId, secret: PLATFORM_READ_SECRET, scope: "route" });
    return c.ok ? { ok: true, points: canonicalRoutePoints(c.body.points, tripId) as never } : { ok: false, status: c.status, human: c.human };
  },
  audit: (a, tripId, n) => appendFileSync(routeAuditFile, JSON.stringify(buildRouteAudit({ actor_id: a.actor_id, role: a.role as never, trip_id: tripId, granted: true, point_count: n, now: new Date() })) + "\n", "utf8"),
  // Só o termo que avisa os km por nome libera a distância de quem o aceitou antes de sair.
  distanceByName: (riderId, startedAt) => activeTerm.trip_distance_by_name === true && (ackStore.findAccepted(riderId, activeTerm)?.accepted_at ?? "9") <= startedAt,
});

/** Snapshot da requisição: quem expede recebe a lista de motoboys da casa. */
async function snapshotFor(actor: ActorContext | null): Promise<Record<string, unknown>> {
  const snap = { ...await facade.snapshot(), rider_self_dispatch: riderSelfDispatch() };
  if (!actor || actor.role === "motoboy_interno") return snap;
  const names = new Map(internalRiderRoster().map(r => [r.rider_id, r.label]));
  return { ...snap, internal_riders: internalRiderRoster(),
    ...(["gerente", "lider_delivery"].includes(actor.role) ? { phones: phones.list().map(p => ({ ...p, label: names.get(p.rider_id) ?? "Motoboy", sends_gps: sendsTripGrant(p.app_version) })) } : {}) };
}

/** Viagens encerradas: guarda quantos km o caminho de cada uma tem pelas ruas e apaga o destino. Se a conta falhar, o destino some do mesmo jeito. */
async function finishTrips(ids: readonly string[]): Promise<void> {
  try {
    const trips = (await Promise.all(ids.map(id => facade.wholeTrip(id)))).flatMap(t => t ? [{ id: t.trip.trip_id, made: stopsMade(t) }] : []);
    let app: ReturnType<typeof loadNeemoDeliveryBrief> | null = null;
    for (const t of trips) dispatchRouting.finishTrip(t.id, t.made, ref => (app ??= loadNeemoDeliveryBrief(trips.flatMap(x => x.made))).get(ref));
  } catch {
    for (const id of ids) dispatchRouting.clearDestination(id);
    log.warn("command_failed", "Km pelas ruas de viagem encerrada não puderam ser calculados agora.");
  }
}
/** O programa do app guarda o pedido por mais um dia: a viagem que encerrou sem km ainda pode ser calculada. */
async function finishRecentTrips(): Promise<void> {
  const today = serviceDay(Date.now()), { trips } = await facade.tripsOf(shiftDay(today, -1), today), done = dispatchRouting.roadDistances();
  await finishTrips(trips.filter(t => t.trip.state === "encerrada" && !done.has(t.trip.trip_id)).map(t => t.trip.trip_id));
}

/** O termo diz por quantos dias o registro da operação guarda o nome. Folha que começa antes disso sai sem nome. */
const ridersSince = (day: string): Map<string, string> =>
  new Map(withinDays(day, Date.now(), activeTerm.retention.operational_event_days) ? internalRiderRoster().map(r => [r.rider_id, r.label] as const) : []);

/** Quem levou o quê no dia. Os pedidos vêm do leitor do caixa; fora do Itaim real não há de onde ler. */
const dayOrders = new DayOrders();
async function dayReport(actor: ActorContext, day: string) {
  const readable = riderSelfDispatch();
  const [{ trips, held, ended }, orders] = await Promise.all([facade.tripsOf(day, day),
    readable ? dayOrders.ofDay(day) : { available: false, unreadable: 0, orders: [] }]);
  // Km medidos pelo celular: lidos enquanto os pontos existem. Plataforma lenta não segura a folha; o número entra na próxima leitura.
  const settled = central().settle(actor, ended).catch(() => log.warn("command_failed", "Km das viagens encerradas não puderam ser guardados agora."));
  await Promise.race([settled, new Promise(done => setTimeout(done, 1_500))]);
  const refs = trips.flatMap(t => t.deliveries.map(d => d.order_ref));
  return buildDayReport({ day, now: Date.now(), trips, held, orders, known: readable ? await dayOrders.describe(refs) : new Map(),
    measured: central().distances(), roads: dispatchRouting.roadDistances(), riders: ridersSince(day) });
}

/** O mês das entregas, até o último dia fechado. A primeira abertura lê o mês inteiro; depois, só o dia que fechou. */
async function monthReport(month: string) {
  const { from, to } = monthSpan(month, Date.now()), before = monthSpan(shiftMonth(month, -1), Date.now());
  const { trips, held, since } = await facade.tripsOf(from, to), { trips: past } = await facade.tripsOf(before.from, before.to);
  const readable = riderSelfDispatch() && since !== null, orders: Map<string, OwnOrdersRead> = readable ? await dayOrders.ofDays(since > from ? since : from, to) : new Map();
  const known = new Map([...orders.values()].flatMap(x => x.orders.map(k => [k.order_ref, k] as const)));
  const refs = [...trips, ...past].flatMap(t => t.deliveries.map(d => d.order_ref)).filter(ref => !known.has(ref));
  if (readable) for (const [ref, k] of await dayOrders.describe(refs)) known.set(ref, k);
  return buildMonthReport({ month, now: Date.now(), trips, past, since, held, orders, known, measured: central().distances(), roads: dispatchRouting.roadDistances(),
    riders: ridersSince(from) });
}

/** O termo so e apresentavel depois que o responsavel preenche os campos. */
function termPublishable(): boolean {
  const body = buildPolicies({ flags: gpsFlags, term: activeTerm, unit: unitConfig }).body;
  return (body.term as { publishable: boolean }).publishable;
}

/* Memória legada: só existe quando a plataforma NÃO está configurada.
   Com ENTREGAS_PLATFORM_URL, leitura e ingestão antigas não são fallback. */
const pointsByTrip = new Map<string, GPSPoint[]>();
const knownPointIds = new Set<string>();

function canonicalObservationAsPoint(
  tripId: string,
  raw: Record<string, unknown> | null,
): GPSPoint | undefined {
  if (!raw) return undefined;
  const occurredAt = typeof raw.occurred_at === "string" ? raw.occurred_at : "";
  const recordedAt = typeof raw.recorded_at === "string" ? raw.recorded_at : occurredAt;
  const accuracy = typeof raw.accuracy_m === "number" ? raw.accuracy_m : NaN;
  if (!occurredAt || !Number.isFinite(accuracy) || accuracy < 0) return undefined;
  const latitude = typeof raw.latitude === "number" ? raw.latitude : 0;
  const longitude = typeof raw.longitude === "number" ? raw.longitude : 0;
  return {
    point_id: `canonical:last:${tripId}`,
    idempotency_key: `canonical:last:${tripId}`,
    trip_id: tripId,
    device_id: "canonical-read",
    latitude,
    longitude,
    accuracy_m: accuracy,
    occurred_at: occurredAt,
    recorded_at: recordedAt,
    source: "device",
    quality: classifyQuality(accuracy, DEFAULT_GPS_POLICY),
    captured_offline: false,
    clock_trust: "unknown",
    schema_version: "gps@1.0.0",
  };
}

function canonicalRoutePoints(raw: unknown, tripId: string): GPSPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): GPSPoint[] => {
    if (!item || typeof item !== "object") return [];
    const p = item as Record<string, unknown>;
    const accuracy = typeof p.accuracy_m === "number" ? p.accuracy_m : NaN;
    if (
      p.trip_id !== tripId ||
      typeof p.device_id !== "string" ||
      typeof p.latitude !== "number" ||
      typeof p.longitude !== "number" ||
      typeof p.occurred_at !== "string" ||
      !Number.isFinite(accuracy)
    ) return [];
    return [{
      point_id: String(p.point_id ?? p.idempotency_key ?? ""),
      idempotency_key: String(p.idempotency_key ?? p.point_id ?? ""),
      trip_id: p.trip_id,
      device_id: p.device_id,
      latitude: p.latitude,
      longitude: p.longitude,
      accuracy_m: accuracy,
      speed_mps: typeof p.speed_mps === "number" ? p.speed_mps : undefined,
      heading_deg: typeof p.heading_deg === "number" ? p.heading_deg : undefined,
      altitude_m: typeof p.altitude_m === "number" ? p.altitude_m : undefined,
      occurred_at: p.occurred_at,
      recorded_at: typeof p.recorded_at === "string" ? p.recorded_at : p.occurred_at,
      source: "device",
      quality: classifyQuality(accuracy, DEFAULT_GPS_POLICY),
      captured_offline: p.captured_offline === true,
      clock_trust: String(p.clock_trust ?? "unknown") as GPSPoint["clock_trust"],
      schema_version: "gps@1.0.0",
    }];
  });
}

const routeAuditFile = join(dataDir, "route-access.jsonl");
/** Inicio deste processo: identifica a origem de uma observacao entre reinicios. */
const PROCESS_STARTED_AT = new Date().toISOString();
const ROOT = join(process.cwd(), "src", "entregas", "ui");
const banner = resolveBanner(cfg);

// sessions: token -> ok (token revalidated each request from config)
function extractToken(req: http.IncomingMessage, url: URL): string {
  const h = req.headers["authorization"] || "";
  if (typeof h === "string" && h.toLowerCase().startsWith("bearer ")) {
    return h.slice(7).trim();
  }
  return (url.searchParams.get("token") || "").trim();
}

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

/*
 * CORS por origem. `*` só em modo local; exposto, a origem precisa estar na
 * lista, e quando não está o cabeçalho é OMITIDO — o navegador barra sozinho.
 * Curinga com Authorization liberado deixaria qualquer página da internet
 * conversar com a API a partir do navegador de quem estivesse logado.
 */
function corsHeaders(origin: string | undefined): Record<string, string> {
  const allowed = resolveCorsOrigin(origin, cloud);
  if (!allowed) return {};
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    ...(allowed === "*" ? {} : { Vary: "Origin" }),
  };
}

function json(
  res: http.ServerResponse,
  code: number,
  body: unknown,
  origin?: string,
) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...corsHeaders(origin),
  });
  res.end(JSON.stringify(body));
}

/*
 * Teto de corpo. Atrás de um proxy público, um corpo sem limite é memória do
 * caixa à disposição de quem quiser. O maior uso legítimo é um lote de 100
 * eventos do aparelho; 1 MiB cobre com folga. Acima disso a conexão é
 * recusada e o handler não recebe nada (o JSON.parse seguinte falha e vira 4xx/5xx).
 */
export const PILOT_MAX_BODY_BYTES = 1024 * 1024;
async function readBody(req: http.IncomingMessage): Promise<string> {
  const declared = Number(req.headers["content-length"] ?? "0");
  if (Number.isFinite(declared) && declared > PILOT_MAX_BODY_BYTES) {
    req.destroy();
    throw new Error("PILOT_BODY_TOO_LARGE");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > PILOT_MAX_BODY_BYTES) {
      req.destroy();
      throw new Error("PILOT_BODY_TOO_LARGE");
    }
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Injeta banner de piloto e esconde demo dock via snippet no HTML */
/** Only the rider DOCUMENT gets its dedicated hardened headers/boot. */
function isRiderIndexPath(pathname: string): boolean {
  return pathname === "/rider-mobile" ||
    pathname === "/rider-mobile/" ||
    pathname === "/rider-mobile/index.html";
}

function transformHtml(html: string, pathname: string): string {
  let out = html.replace(
    /AMBIENTE DE DEMONSTRAÇÃO[^<]*/g,
    banner,
  );
  if (pathname === "/console/" || pathname === "/console/index.html") { /* central-mapa D120 */
      out = out.replace('<a href="#focus-title">Ver viagem em foco</a></nav>', '<a href="#focus-title">Ver viagem em foco</a><a href="/central/">Central no mapa</a></nav>')
          .replace("O mapa da rota ainda não está ligado.", 'O mapa ao vivo está na <a href="/central/">central de acompanhamento</a>.');
  }
  if (tataSourceStatus.enabled && (pathname === "/console/" || pathname === "/console/index.html")) {
    out = out.replace("· Demo · sem shell · sem Copiloto · sem GPS de produção",
      '· Ensaio · <a href="/copiloto/">Copiloto: fonte de pedidos</a> · GPS desligado');
  }
  if (operatorRuntime.enabled && (pathname === "/console/" || pathname === "/console/index.html")) {
    out = out.replace('</body>', '<p><a href="/copiloto/pedidos/">Leitura de comandas · acesso individual</a></p></body>');
  }
  // esconder dock de demo na expedição iFood (id ou class; operação: ausente no HTML)
  if (pathname.includes("ifood-handoff") && !cfg.features?.demo_controls) {
    out = out.replace(
      /<aside\b[^>]*(?:id=["']demoDock["']|class=["'][^"']*demo-dock[^"']*["'])[^>]*>[\s\S]*?<\/aside>/i,
      "<!-- demo dock desabilitado no piloto -->",
    );
  }
  // esconder link mapa experimental
  if (!cfg.features.map_poc) {
    out = out.replace(/·\s*<a href="\/map-poc\/">[^<]*<\/a>/g, "");
  }
  // snippet de login se não houver sessão (UI legada ainda usa role select — piloto usa token via localStorage)
  //
  // Script CLÁSSICO no começo do <head>, de propósito. Ele ia como módulo antes
  // de </body>: módulos rodam na ordem do documento, então o módulo da página
  // (rider.js, console.js) fazia o primeiro fetch ANTES de o fetch ganhar o
  // Authorization — e a primeira leitura voltava 401, deixando a tela presa em
  // "Carregando…". Clássico e no <head>, ele roda durante o parse, antes de
  // qualquer módulo (test:entregas:rider-bridge, cenário A, prova com Chromium).
  if (isRiderIndexPath(pathname)) {
    // The CSP lives in the original rider HTML and must be parsed BEFORE
    // this synchronous, same-origin classic bootstrap. Fail closed rather
    // than silently reintroducing an inline script or unauthenticated UI.
    if (!out.includes('http-equiv="Content-Security-Policy"')) {
      throw new Error("RIDER_CSP_REQUIRED_BEFORE_BOOT");
    }
    const marker = "<title>ENTREGAS · Motoboy</title>";
    if (!out.includes(marker)) throw new Error("RIDER_BOOT_MARKER_MISSING");
    out = out.replace(marker,
      '<script src="/rider-mobile/pilot-session-boot.js"></script>\n  ' + marker);
  } else if (!out.includes("pilot-session-boot")) {
    const boot = `<script>
/* pilot-session-boot */
const TOKEN_KEY = "entregas_pilot_token";
const origFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const t = localStorage.getItem(TOKEN_KEY);
  const headers = new Headers(init.headers || {});
  if (t && !headers.has("Authorization")) headers.set("Authorization", "Bearer " + t);
  return origFetch(input, { ...init, headers });
};
window.entregasPilotLogin = async (token) => {
  const r = await origFetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  const data = await r.json();
  if (data.ok) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  return data;
};
// banner já substituído no HTML
</script>`;
    out = out.replace("<head>", "<head>\n" + boot);
  }
  return out;
}

/*
 * Home (Copiloto) para outros aparelhos, por hostname proprio nesta mesma porta.
 * Desligada sem ENTREGAS_HOME_PUBLIC_URL + ENTREGAS_HOME_UPSTREAM; configuracao
 * parcial ou insegura derruba o boot. A credencial e a do piloto: o mesmo codigo,
 * o mesmo limite de tentativas, conferido de novo a cada requisicao.
 */
const homeGateway = createHomeOperatorGateway(loadHomeGatewayConfig(process.env, cloud.publicUrl), {
  login(code, remote) {
    if (accessThrottle.blocked(remote, code)) return { status: "throttled" };
    const found = requestActor(code);
    if (found) accessThrottle.success(remote, code);
    else accessThrottle.failure(remote);
    return found ? { status: "ok", actor: found } : { status: "denied" };
  },
  actorOf: (code) => requestActor(code),
});

let autoBackupTimer: ReturnType<typeof setInterval> | null = null;

const handler = async (req: http.IncomingMessage, res: http.ServerResponse) => {
  // Antes de tudo: uma requisicao para o hostname da Home nunca chega as rotas do piloto.
  if (await homeGateway.handle(req, res)) return;
  if (await operatorRuntime.handle(req, res)) return;
  if (req.method === "OPTIONS") {
    const preflight = corsHeaders(req.headers.origin);
    // Sem origem permitida, o preflight não concede nada.
    res.writeHead(Object.keys(preflight).length ? 204 : 403, preflight);
    return res.end();
  }

  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);

  /*
   * Autenticacao POR REQUISICAO — a primeira coisa que acontece.
   *
   * O vinculo e' feito SEMPRE, inclusive com null. Antes, `facade.login()` so'
   * era chamado quando havia token, e a facade guardava o ator anterior: uma
   * requisicao sem token nenhum era respondida com o papel de quem tinha
   * entrado antes. Aqui nao ha caminho que pule esta linha.
   */
  const token = extractToken(req, url);
  const origem = req.socket.remoteAddress || "desconhecida";
  // Só código HUMANO conta: credencial de máquina (delegada pt1. do SyncWorker,
  // token de aparelho nas rotas /api/device/) tem verificação própria e não
  // pode travar o celular por "errar" um código que nem é de pessoa.
  const codigoHumano = Boolean(token) && !/^pt1\./i.test(token) && !url.pathname.startsWith("/api/device/");
  if (codigoHumano && accessThrottle.blocked(origem, token)) {
    res.writeHead(429, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(req.headers.origin) });
    return res.end(JSON.stringify({ ok: false, human: MUITAS_TENTATIVAS }));
  }
  const actor = requestActor(token);
  if (codigoHumano) {
    if (actor) accessThrottle.success(origem, token);
    else accessThrottle.failure(origem);
  }
  /*
   * D101 — pelo portão de campo (a porta pública dos celulares), só motoboy.
   * A marca só RESTRINGE: quem a forjar pela porta interna perde poder, não
   * ganha. Um código de gerente vazado não lê a operação pela internet.
   */
  const doCampo = req.headers["x-deliveryos-field"] === "1";
  if (doCampo && actor && actor.role !== "motoboy_interno") {
    res.writeHead(403, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
      ...corsHeaders(req.headers.origin) });
    return res.end(JSON.stringify({ ok: false, code: "papel_fora_do_campo" }));
  }
  /*
   * Q-028 — o observador local é identidade de MÁQUINA, exclusivamente de
   * leitura: chega a UMA rota, só com GET e sem parâmetro. Recusado aqui, antes
   * de qualquer outra regra, em toda outra rota ou método — inclusive as que
   * entregariam o snapshot a um papel que não fosse motoboy.
   */
  if (actor?.role === "observador_fila" &&
      !(req.method === "GET" && url.pathname === "/api/ready-orders/observation" && !url.search)) {
    res.writeHead(403, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
      ...corsHeaders(req.headers.origin) });
    return res.end(JSON.stringify({ ok: false, code: "observer_read_only" }));
  }
  return facade.withActor(actor, async () => {

  /*
   * Resposta desta requisição, já com a origem dela.
   *
   * Closure por requisição, de propósito: guardar a origem numa variável de
   * módulo repetiria exatamente o defeito de sessão grudenta que já foi
   * corrigido — duas requisições concorrentes se contaminariam.
   */
  const reply = (code: number, body: unknown) =>
    json(res, code, body, req.headers.origin);

  try {
    if (url.pathname === "/api/health") {
      // Operação/piloto: nunca é "ambiente de demonstração"; controles default ausentes
      const demoControls =
        process.env.ENTREGAS_DEMO_CONTROLS === "true" ||
        process.env.ENTREGAS_DEMO_CONTROLS === "1" ||
        !!cfg.features?.demo_controls;
      const envBanner =
        banner && !/demonstra/i.test(banner)
          ? banner
          : "AMBIENTE OPERACIONAL · EXPEDIÇÃO IFOOD";
      return reply(200, {
        ok: true,
        module: "ENTREGAS",
        mode: "operational",
        source_mode: cfg.source_mode ?? null,
        unit: cfg.unit_name,
        banner: envBanner,
        demo: false,
        demo_controls: demoControls,
        features: { ...(cfg.features || {}), demo_controls: demoControls },
        shell: false,
        copiloto: false,
        copiloto_source_status: tataSourceStatus.enabled,
        copiloto_orders_configured: operatorRuntime.enabled,
        gps_production: gpsFlags.gps_capture_enabled,
        multi_instance: persistenceBackend?.multi_instance ?? false,
        storage_backend: persistenceBackend?.kind ?? "booting",
        native_inbound_receipts: persistenceBackend?.native_inbound_receipts ?? { available: false, reason: "booting" },
        api_version: DEVICE_API_VERSION,
        https: httpsResolution.enabled,
        lan: bindResolution.exposedToLan,
        term_publishable: termPublishable(),
        term_synthetic: termoSintetico,
        unit_configured: unitConfig.ok,
        device_session_authority: "platform",
        dispatch_location_source: CANONICAL_GPS_ACTIVE ? "platform_event_log" : LEGACY_GPS_LAB ? "legacy_memory_lab" : "unavailable",
        dispatch_location_read_configured: CANONICAL_GPS_ACTIVE && PLATFORM_READ_SECRET.length >= 32,
      });
    }

    if (url.pathname === "/api/session" && req.method === "POST") {
      const body = JSON.parse(await readBody(req)) as { token?: string };
      const tentativa = body.token || "";
      const origemLogin = req.socket.remoteAddress || "desconhecida";
      if (accessThrottle.blocked(origemLogin, tentativa)) return reply(429, { ok: false, human: MUITAS_TENTATIVAS });
      // D101: no campo, código de outro papel recebe a MESMA recusa do código errado
      // (a tela não confirma códigos) e conta como erro para o limite de tentativas.
      if (doCampo && requestActor(tentativa)?.role !== "motoboy_interno") {
        accessThrottle.failure(origemLogin);
        return reply(401, facade.login(""));
      }
      // login() valida e registra a entrada; o vinculo desta requisicao ja'
      // foi feito no topo do handler e nao depende deste corpo.
      const result = facade.login(tentativa);
      if (result.ok) accessThrottle.success(origemLogin, tentativa);
      else accessThrottle.failure(origemLogin);

      return reply(result.ok ? 200 : 401, result);
    }

    if (url.pathname === "/api/session" && req.method === "GET") {
      return reply(200, {
        actor,
        banner,
        unit_name: cfg.unit_name,
      });
    }

    if (url.pathname === "/api/copiloto/source") {
      if (!actor) return reply(401, { ok: false, code: "session_required" });
      if (!["gerente", "lider_delivery"].includes(actor.role))
        return reply(403, { ok: false, code: "manager_required" });
      if (req.method !== "GET") return reply(405, { ok: false, code: "read_only" });
      return reply(200, tataSourceStatus.read());
    }

    if (url.pathname === "/api/copiloto/lab-storage") {
      if (!actor) return reply(401, { ok: false, code: "session_required" });
      if (!["gerente", "lider_delivery"].includes(actor.role))
        return reply(403, { ok: false, code: "manager_required" });
      if (req.method !== "GET") return reply(405, { ok: false, code: "read_only" });
      if (url.search) return reply(400, { ok: false, code: "no_query_parameters" });
      if (cfg.mode !== "test" || cfg.source_mode !== "simulated")
        return reply(403, { ok: false, code: "simulated_lab_only" });
      // Same application read as Entregas; no second store or inferred native orders.
      const snapshot = await facade.snapshot();
      return reply(200, { schema: "deliveryos.copiloto-lab-storage.v1",
        scope: "LAB_SIMULATED_ONLY", unit_id: cfg.unit_id, source_mode: "simulated",
        observed_at: new Date().toISOString(), storage_backend: persistenceBackend!.kind,
        registered_trips: snapshot.trips.length, ready_queue_records: snapshot.ready_orders.length,
        operational_order_total: null, no_action_executed: true });
    }


    /*
     * Saida minima da fila de prontos para quem observa (gerente e lider): a
     * mesma porta do snapshot, sem rotulo, sem autor, com unidade, origem,
     * instante, disponibilidade e modo declarado no registro. Sem parametro
     * nenhum: a unidade e a do piloto, e token na URL nao e aceito aqui.
     */
    if (url.pathname === "/api/ready-orders/observation") {
      if (!actor) return reply(401, { ok: false, code: "session_required" });
      if (!["gerente", "lider_delivery", "observador_fila"].includes(actor.role))
        return reply(403, { ok: false, code: "manager_required" });
      if (req.method !== "GET") return reply(405, { ok: false, code: "read_only" });
      if (url.search) return reply(400, { ok: false, code: "no_query_parameters" });
      const r = await facade.observeReadyQueue({
        storage_backend: persistenceBackend!.kind,
        process_started_at: PROCESS_STARTED_AT,
      });
      if (!r.ok) return reply(r.code === "session_required" ? 401 : 403, { ok: false, code: r.code });
      // O modo vem da configuração da instância, inclusive para uma fila vazia.
      // Um consumidor antigo continua a receber o mesmo contrato JSON.
      if (cfg.source_mode) res.setHeader("X-DeliveryOS-Source-Mode", cfg.source_mode);
      return reply(200, r.observation);
    }

    /* ---------------- API do aparelho Android ---------------- */

    if (url.pathname === "/api/device/session" && req.method === "POST") {
      // Tombstone de migração: a sessão de aparelho pertence exclusivamente à
      // plataforma. Responder 5xx é intencional para que APK antigo preserve
      // fila local e trate como retentável, em vez de marcar dados como
      // rejeitados por um 4xx permanente.
      log.warn(
        "route_access",
        "Sessão de aparelho no piloto foi retirada; use a plataforma.",
        "device_session_moved_to_platform",
      );
      return reply(503, {
        ok: false,
        code: "device_session_moved_to_platform",
        human: "Atualize o aplicativo. A autenticação do aparelho agora pertence à plataforma.",
        retryable: true,
      });
    }

    if (url.pathname === "/api/device/capture-state" && req.method === "GET") {
      const tripId = (url.searchParams.get("trip_id") || "").trim();
      if (!tripId) return reply(400, { ok: false, human: "trip_id obrigatório" });

      const authorization =
        typeof req.headers.authorization === "string" ? req.headers.authorization : undefined;
      const identidade = await consultarIdentidadeDoAparelho({
        platformBaseUrl: PLATFORM_URL,
        authorization,
        timeoutMs: 2_000,
      });

      if (!identidade.ok) {
        if (identidade.kind === "renew") {
          return reply(401, {
            ok: false,
            unknown: true,
            instrucao: "renovar_e_repetir",
            human: identidade.human,
          });
        }
        if (identidade.kind === "terminal") {
          // 410 diferencia revogação terminal atestada pela plataforma de um
          // 403 que possa ter sido produzido por proxy/WAF antes de chegar aqui.
          return reply(410, {
            ok: false,
            terminal: true,
            instrucao: "parar_e_avisar",
            human: identidade.human,
          });
        }
        return reply(503, {
          ok: false,
          unknown: true,
          human: "Não foi possível confirmar a viagem agora.",
        });
      }

      if (identidade.identity.unit_id !== PILOT_UNIT_ID) {
        return reply(200, {
          ok: true,
          capture: false,
          trip_id: tripId,
          reason: "device_unit_not_allowed",
          checked_at: new Date().toISOString(),
        });
      }

      const trip = await facade.readTripCaptureState(tripId);
      const remoteAuthority = await readLocationAuthority({platformBaseUrl:PLATFORM_URL,authorization,identity:identidade.identity,purpose:"device"});
      const locallyWithdrawn = !!identidade.identity.actor_id && withdrawals.blocked(identidade.identity.unit_id,identidade.identity.actor_id);
      if(locallyWithdrawn || remoteAuthority==="withdrawn") return reply(200,{ok:true,capture:false,trip_id:tripId,reason:"consent_withdrawn",checked_at:new Date().toISOString(),trip_grant:null});
      if(remoteAuthority!=="not_withdrawn") return reply(503,{ok:false,unknown:true,reason:"location_authority_unknown"});
      const decisaoTrip = decidirControleDeCaptura(identidade.identity, tripId, trip);
      if (decisaoTrip.decision === "unknown") {
        return reply(503, { ok: false, unknown: true, reason: decisaoTrip.reason });
      }
      if (decisaoTrip.decision === "stop") {
        // Viagem encerrada continua sendo DELE: a concessao fecha a janela no
        // encerramento, e os pontos captados offline durante a viagem ainda sobem.
        return reply(200, {
          ok: true,
          capture: false,
          trip_id: tripId,
          reason: decisaoTrip.reason,
          checked_at: new Date().toISOString(),
          trip_grant: ["trip_not_active", "trip_left_open"].includes(decisaoTrip.reason) ? concessaoDeCaptura(identidade.identity, trip) : null,
        });
      }

      const actorId = identidade.identity.actor_id;
      if (!actorId) {
        // Mantém a semântica histórica: identidade incompleta é UNKNOWN, não
        // prova de término nem de revogação.
        return reply(503, { ok: false, unknown: true, reason: "device_without_actor" });
      }
      const termoPublicavelAgora = termPublishable();
      const termAccepted = termoPublicavelAgora
        ? ackStore.findAcceptedForDevice(
            actorId,
            identidade.identity.device_id,
            activeTerm,
          ) !== undefined
        : false;
      const decisaoPrivacidade = decidirPrerequisitosDeCaptura(tripId, {
        capture_enabled: gpsFlags.gps_capture_enabled,
        term_publishable: termoPublicavelAgora,
        term_accepted_for_device: termAccepted,
      });
      const capturaLiberada = decisaoPrivacidade.decision === "continue" && !withdrawals.blocked(identidade.identity.unit_id,actorId);
      return reply(200, {
        ok: true,
        capture: capturaLiberada,
        trip_id: tripId,
        reason: decisaoPrivacidade.reason,
        checked_at: new Date().toISOString(),
        // Sem captura liberada (flag, termo, aceite), nenhuma concessao: a plataforma
        // nao pode aceitar ponto que o piloto nao permitiria captar.
        trip_grant: capturaLiberada ? concessaoDeCaptura(identidade.identity, trip) : null,
      });
    }

    if (url.pathname === "/api/policies" && req.method === "GET") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      // A fila do aparelho só é anunciada quando o lote de eventos pode ser
      // aceito: recibos duráveis (modo arquivo; PostgreSQL ainda sem recibo
      // por unidade) e chave para verificar a credencial delegada do aparelho.
      const r = buildPolicies({
        flags: gpsFlags, term: activeTerm, unit: unitConfig,
        device_events_accepted:
          Boolean(persistenceBackend?.native_inbound_receipts.available) && pilotDelegationPublicKey !== null,
      });
      return reply(r.status, r.body);
    }

    /* O texto do termo, para a tela de consentimento da rider-mobile (Q-018).
       Não publicável = sem texto: nada de apresentar modelo com [[PENDENTE]]. */
    if (url.pathname === "/api/term" && req.method === "GET") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      const device=(url.searchParams.get("device_id")||"").trim();
      const seenPhone={proof:url.searchParams.get("device_proof"),app_version:url.searchParams.get("app_version")};
      if(actor.role==="motoboy_interno"&&device){
        const authority=await webConsentAuthority(actor,device);
        if(authority==="device_not_authorized"){
          phones.note(actor.actor_id,device,"waiting",seenPhone);
          return reply(503,{ok:false,code:"device_not_authorized",human:"Este celular ainda não foi autorizado. Peça à gerência para liberar; depois disso o GPS liga sozinho na saída.",capture:false});
        }
        if(authority==="withdrawn")return reply(409,{ok:false,code:"withdrawn_requires_new_authorization",human:"A autorização de localização foi retirada.",capture:false});
        if(authority!=="not_withdrawn")return reply(503,{ok:false,code:"location_authority_unknown",human:"Não foi possível confirmar a autorização deste aparelho.",capture:false});
      }
      const r = buildTermPresentation({
        term: activeTerm,
        summary: TERM_SUMMARY_ITAIM,
        store: ackStore,
        // Só o próprio motoboy consulta o próprio registro.
        rider_id: actor.role === "motoboy_interno" ? actor.actor_id : null,
        device_id: url.searchParams.get("device_id"),
      });
      if (actor.role === "motoboy_interno" && device && r.body.publishable === true) {
        const ack = r.body.acknowledgement as { status?: string } | null;
        phones.note(actor.actor_id, device, ack?.status === "accepted" ? "accepted" : ack ? "declined" : "authorized", seenPhone);
      }
      return reply(r.status, r.body);
    }

    if (url.pathname === "/api/term/withdraw-native" && req.method === "POST") {
      if (url.search) return reply(400,{ok:false,code:"no_query_parameters"});
      const delegated=typeof req.headers.authorization==="string"?/^Bearer\s+(pt1\.[^\s]+)$/i.exec(req.headers.authorization)?.[1]:undefined;
      if(!delegated)return reply(401,{ok:false,code:"term_delegation_required"});
      const auth=await authorizeDelegatedTermHttp({bearer:delegated,unit_id:cfg.unit_id,public_key:pilotDelegationPublicKey,key_id:pilotDelegationKid,platform_base_url:PLATFORM_URL,now_s:Math.floor(Date.now()/1000)});
      if(!auth.ok)return reply(auth.status,{ok:false,code:auth.reason});
      let input:unknown;try{input=JSON.parse(await readBody(req));}catch{return reply(400,{ok:false,code:"invalid_json"});}
      const result=await confirmPlatformWithdrawal({input,identity:auth.claims,store:withdrawals,now:new Date(),bearer:delegated,platformBaseUrl:PLATFORM_URL});
      return reply(result.status,result.body);
    }

    if (url.pathname === "/api/term/acknowledge-native" && req.method === "POST") {
      if (url.search) return reply(400, {ok:false,code:"no_query_parameters"});
      const delegated = typeof req.headers.authorization === "string" ? /^Bearer\s+(pt1\.[^\s]+)$/i.exec(req.headers.authorization)?.[1] : undefined;
      if (!delegated) return reply(401,{ok:false,code:"term_delegation_required"});
      const auth = await authorizeDelegatedTermHttp({bearer:delegated,unit_id:cfg.unit_id,public_key:pilotDelegationPublicKey,key_id:pilotDelegationKid,platform_base_url:PLATFORM_URL,now_s:Math.floor(Date.now()/1000)});
      if (!auth.ok) return reply(auth.status,{ok:false,code:auth.reason,retryable:auth.status===503});
      let input:Record<string,unknown>;
      try { input=JSON.parse(await readBody(req)); } catch { return reply(400,{ok:false,code:"invalid_json"}); }
      if(withdrawals.blocked(auth.claims.unit_id,auth.claims.actor_id))return reply(409,{ok:false,code:"withdrawn_requires_new_authorization"});
      const authority=await readLocationAuthority({platformBaseUrl:PLATFORM_URL,authorization:"Bearer "+delegated,identity:auth.claims,purpose:"term"});
      if(authority==="withdrawn")return reply(409,{ok:false,code:"withdrawn_requires_new_authorization"});
      if(authority!=="not_withdrawn")return reply(503,{ok:false,code:"location_authority_unknown",retryable:true});
      const result=handleAuthenticatedNativeTermAck({input,identity:auth.claims,term:activeTerm,store:ackStore,now:new Date()});
      return reply(result.status,result.body);
    }

    if (url.pathname === "/api/term/acknowledge" && req.method === "POST") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      if(withdrawals.blocked(cfg.unit_id,actor.actor_id))return reply(409,{ok:false,code:"withdrawn_requires_new_authorization"});
      if(actor.role!=="motoboy_interno")return reply(403,{ok:false,code:"not_rider"});
      const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
      if(!body||typeof body!=="object"||Array.isArray(body)||!(body.status==="accepted"||body.status==="declined"))return reply(400,{ok:false,code:"incomplete_ack"});
      const device=typeof body.device_id==="string"?body.device_id.trim():"";
      if(!device)return reply(400,{ok:false,code:"incomplete_ack"});
      if((body.rider_id!==undefined&&body.rider_id!==actor.actor_id)||(body.unit_id!==undefined&&body.unit_id!==cfg.unit_id))return reply(403,{ok:false,code:"authority_identity_mismatch"});
      const authority=await webConsentAuthority(actor,device);
      if(authority==="withdrawn"||withdrawals.blocked(cfg.unit_id,actor.actor_id))return reply(409,{ok:false,code:"withdrawn_requires_new_authorization",human:"A autorização de localização foi retirada."});
      if(authority!=="not_withdrawn")return reply(503,{ok:false,code:"location_authority_unknown",human:"Não foi possível confirmar a autorização deste aparelho."});
      // Sem `acknowledgement_id`: a rider-mobile manda só a decisão, e o
      // registro é montado aqui, com o motoboy da SESSÃO (Q-018). Com ele, o
      // caminho antigo do registro completo segue exatamente como era.
      const fromSession =
        typeof body.acknowledgement_id !== "string" || !body.acknowledgement_id.trim();
      const r = fromSession
        ? handleTermAcknowledgeFromSession({
            input: body,
            actor,
            term: activeTerm,
            store: ackStore,
            now: new Date(),
          })
        : handleTermAcknowledge({
            input: body,
            actor,
            term: activeTerm,
            store: ackStore,
            now: new Date(),
          });
      if (r.status === 200) phones.note(actor.actor_id, device, body.status === "accepted" ? "accepted" : "declined", { app_version: typeof body.app_version === "string" ? body.app_version : null });
      return reply(r.status, r.body);
    }

    if (url.pathname === "/api/gps/batch" && req.method === "POST") {
      if (CANONICAL_GPS_ACTIVE) {
        // Tombstone só quando a plataforma já é a autoridade ativa. APK legado
        // recebe 5xx e preserva a fila local, em vez de gravar segunda verdade.
        return reply(503, {
          ok: false,
          code: "gps_ingest_moved_to_platform",
          human: "Atualize o aplicativo. O GPS agora é recebido pela plataforma.",
          retryable: true,
        });
      }
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      if (!LEGACY_GPS_LAB) return reply(503,{ok:false,code:"location_authority_unknown",retryable:true});
      if (!gpsFlags.gps_capture_enabled) {
        return reply(409, {
          ok: false,
          code: "capture_disabled",
          human: "A captura de localizacao esta desligada na configuracao.",
        });
      }
      const body = JSON.parse(await readBody(req)) as {
        points?: unknown[];
        device_id?: string;
      };
      const snap = (await facade.snapshot()) as { trips?: Array<{ trip_id: string; state: string }> };
      const activeTripIds = new Set<string>(
        (snap.trips ?? [])
          .filter((t) => t.state !== "encerrada" && t.state !== "cancelada")
          .map((t) => t.trip_id),
      );
      const first = (body.points ?? [])[0] as Record<string, unknown> | undefined;
      const deviceId = String(body.device_id ?? first?.device_id ?? "");
      const r = ingestGpsBatch({
        points: body.points ?? [],
        activeTripIds,
        knownPointIds,
        sessionDeviceId: deviceId,
        now: new Date(),
      });
      for (const pt of r.accepted_points) {
        const list = pointsByTrip.get(pt.trip_id) ?? [];
        list.push(pt);
        pointsByTrip.set(pt.trip_id, list);
      }
      // Log sem coordenada: apenas contagens e motivos.
      log.info(
        "gps_batch",
        "Lote de localizacao recebido.",
        JSON.stringify({ aceitos: r.accepted, repetidos: r.duplicated, recusados: r.rejected, motivos: r.reasons }),
      );
      return reply(200, {
        ok: true,
        accepted: r.accepted,
        duplicated: r.duplicated,
        rejected: r.rejected,
        reasons: r.reasons,
      });
    }

    /*
     * X1 — concessões de viagem para a fila de GPS do aparelho, pela credencial
     * DELEGADA ao piloto (pt1), nunca pelo token da plataforma. O SyncWorker usa
     * esta rota quando a concessão guardada não cobre os pontos da fila (ex.:
     * viagem encerrada enquanto o aparelho estava offline). Só concede a viagem
     * que o domínio atribui ao motoboy da delegação, e só depois da saída.
     */
    if (url.pathname === "/api/device/trip-grants" && req.method === "POST") {
      const delegated = typeof req.headers.authorization === "string"
        ? /^Bearer\s+(pt1\.[^\s]+)$/i.exec(req.headers.authorization)?.[1]
        : undefined;
      if (!delegated) return reply(401, { ok: false, code: "pilot_delegation_required" });
      const auth = await authorizeDelegatedPilotHttp({
        bearer: delegated, unit_id: cfg.unit_id,
        public_key: pilotDelegationPublicKey, key_id: pilotDelegationKid,
        platform_base_url: PLATFORM_URL, now_s: Math.floor(Date.now() / 1000),
      });
      if (!auth.ok) return reply(auth.status, { ok: false, code: auth.reason, retryable: auth.status === 503 });
      if (doCampo && auth.claims.role !== "motoboy_interno") return reply(403, { ok: false, code: "papel_fora_do_campo" });
      if (!TRIP_GRANT_SECRET) return reply(503, { ok: false, code: "trip_grant_not_configured", retryable: true });
      let corpo: { trip_ids?: unknown };
      try { corpo = JSON.parse(await readBody(req)) as { trip_ids?: unknown }; }
      catch { return reply(400, { ok: false, code: "INVALID_BODY" }); }
      const ids = Array.isArray(corpo.trip_ids) ? corpo.trip_ids : [];
      if (!ids.length || ids.length > 20 || !ids.every((x) => typeof x === "string" && x.length > 0 && x.length <= 128))
        return reply(400, { ok: false, code: "INVALID_TRIP_IDS" });
      const identidade = { unit_id: auth.claims.unit_id, actor_id: auth.claims.actor_id, device_id: auth.claims.device_id };
      const grants: Record<string, string | null> = {};
      if(withdrawals.blocked(identidade.unit_id,identidade.actor_id)){for(const id of ids as string[])grants[id]=null;return reply(200,{ok:true,grants});}
      const authority=await readLocationAuthority({platformBaseUrl:PLATFORM_URL,authorization:"Bearer "+delegated,identity:identidade,purpose:"event"});
      if(authority==="unknown")return reply(503,{ok:false,code:"location_authority_unknown",retryable:true});
      if(authority==="withdrawn"){for(const id of ids as string[])grants[id]=null;return reply(200,{ok:true,grants});}
      for (const tripId of new Set(ids as string[])) {
        const trip = await facade.readTripCaptureState(tripId);
        // Sem saída registrada não houve captura autorizada: nada a conceder.
        grants[tripId] = trip && trip.started_at ? concessaoDeCaptura(identidade, trip) : null;
      }
      return reply(200, { ok: true, grants });
    }

    if (url.pathname === "/api/events/batch" && req.method === "POST") {
      let eventActor: ActorContext | null = actor;
      let attestedDeviceId: string | null = null;
      // Delegation is accepted only in the Authorization header (never query).
      const delegatedHeader = typeof req.headers.authorization === "string"
        ? /^Bearer\s+(pt1\.[^\s]+)$/i.exec(req.headers.authorization)?.[1]
        : undefined;
      if (!eventActor && delegatedHeader) {
        const auth = await authorizeDelegatedPilotHttp({
          bearer:delegatedHeader,unit_id:cfg.unit_id,
          public_key:pilotDelegationPublicKey,key_id:pilotDelegationKid,
          platform_base_url:PLATFORM_URL,now_s:Math.floor(Date.now()/1000),
        });
        if (!auth.ok) return reply(auth.status, {
          ok:false,code:auth.reason,retryable:auth.status===503,
        });
        eventActor = {actor_id:auth.claims.actor_id,role:auth.claims.role};
        attestedDeviceId = auth.claims.device_id;
      }
      if (doCampo && eventActor && eventActor.role !== "motoboy_interno")
        return reply(403, { ok: false, code: "papel_fora_do_campo" });
      if (!eventActor) return reply(401, { ok: false, human: NO_SESSION });
      if (!persistenceBackend?.native_inbound_receipts.available) {
        return reply(503, { ok: false, code: "DURABLE_RECEIPTS_UNAVAILABLE", retryable: true });
      }
      const body = JSON.parse(await readBody(req)) as {
        events?: Array<{
          event_id: string;
          idempotency_key?: string;
          command: Record<string, unknown>;
        }>;
      };
      if (!Array.isArray(body.events) || body.events.length > 100)
        return reply(400,{ok:false,code:"INVALID_EVENTS_BATCH"});
      const results: Array<{
        event_id:string;ok:boolean;error?:string;code?:string;retryable?:boolean;
      }> = [];
      for (const ev of body.events) {
        if (!ev || typeof ev !== "object" || !ev.command ||
            typeof ev.command !== "object" || Array.isArray(ev.command)) {
          results.push({event_id:typeof ev?.event_id==="string"?ev.event_id:"",
            ok:false,code:"INVALID_EVENT",retryable:false});
          continue;
        }
        // O aparelho propoe; o dominio dispoe. Nenhuma regra e reavaliada aqui.
        const cmd = { ...ev.command } as Record<string, unknown>;
        if (riderDispatchCommandBlocked(cmd.type, eventActor)) {
          results.push({event_id: ev.event_id, ok: false, code: "USE_RIDER_DISPATCH", retryable: false});
          continue;
        }
        delete cmd.route_plan;
        delete cmd.route_preview;
        if (typeof cmd.courier_actor_id === "string") {
          cmd.courier_actor_id = asInternalRiderActorId(cmd.courier_actor_id);
        }
        if (typeof cmd.rider_id === "string") {
          cmd.rider_id = asInternalRiderActorId(cmd.rider_id);
        }
        // Compatibilidade de envelopes legados sem chave explicita:
        // event_id e identidade estavel. Nunca criar UUID a cada tentativa.
        const key = typeof ev.idempotency_key==="string" && ev.idempotency_key.trim()
          ? ev.idempotency_key
          : typeof cmd.idempotency_key==="string" && cmd.idempotency_key.trim()
            ? cmd.idempotency_key : ev.event_id;
        const r = await facade.executeAs(eventActor, cmd as never, {
          event_id:ev.event_id,idempotency_key:key,device_id:attestedDeviceId,
        });
        if (r.ok && r.trip?.trip.state === "encerrada") await finishTrips([r.trip.trip.trip_id]);
        results.push({
          event_id:ev.event_id,ok:r.ok,
          error:r.ok?undefined:r.error,
          code:r.code,retryable:r.retryable ?? false,
        });
      }
      return reply(200, { ok: true, results });
    }

    if (url.pathname === "/api/trip/delivery-brief" && req.method === "GET") {
      if (!actor) return reply(401, {ok:false,human:NO_SESSION});
      if (actor.role !== "motoboy_interno") return reply(403, {ok:false});
      const tripId = (url.searchParams.get("trip_id") || "").trim();
      if (!tripId || tripId.length > 160) return reply(400, {ok:false});
      const trip = (await facade.snapshot()).trips.find(t => t.trip_id === tripId);
      if (!trip) return reply(403, {ok:false});
      if (trip.state === "encerrada") {
        await finishTrips([tripId]);
        return reply(200, {ok:true,trip_id:tripId,stops:[]});
      }
      const refs = trip.deliveries
        .filter(d => d.active && !["entregue_confirmado","cancelado","removido_da_viagem"].includes(d.state))
        .map(d => d.order_ref);
      res.setHeader("Cache-Control","no-store");
      const saved = new Map(dispatchRouting.destinationsFor(tripId).map(s => [s.order_ref,s]));
      const neemo = loadNeemoDeliveryBrief(refs);
      const observed = await loadGestorDeliveryBrief(refs);
      const named = riderSelfDispatch() ? await dayOrders.describe(refs) : new Map<string, OwnOrder>();
      return reply(200, {ok:true,trip_id:tripId,stops:refs.map(ref => {
        const stop=saved.get(ref);
        if(isOperationalRef(ref)) return {order_ref:ref,operational:true,purpose:operationalPurpose(ref),label:stop?.operational?.label??operationalLabel(ref),destino:stop?.destination??null,observacao_entrega:stop?.operational?.note??null,pagamento:"nao_aplicavel"};
        const brief=neemo.get(ref) ?? stop?.neemo;
        const own=named.get(ref);
        return {order_ref:ref, pedido:own?`${own.label} · comanda ${own.comanda}`:null, destino:stop?.neemo?.address || stop?.destination || brief?.address || null,
          cliente:brief?.name ?? observed.get(ref)?.cliente ?? null,
          horario_fonte:observed.get(ref)?.horario_fonte ?? null, pagamento:"nao_confirmado", acao_pagamento:brief?.forma_pagamento?brief.payment??null:null, forma_pagamento:brief?.forma_pagamento??null, pagamento_online:brief?.pagamento_online??null, valor_pedido:brief?.valor_pedido??null, contato:brief?.contato??null, observacao_entrega:brief?.observacao_entrega??null};
      })});
    }

    if (url.pathname === "/api/trip/timeline" && req.method === "GET") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      const tripId = (url.searchParams.get("trip_id") || "").trim();
      if (actor.role === "motoboy_interno") {
        // O snapshot do motoboy só traz as viagens dele: a linha do tempo de
        // outra viagem não é dele para ler.
        const own = (await facade.snapshot()).trips.some((t) => t.trip_id === tripId);
        if (!own) return reply(403, { ok: false, human: "Esta viagem é de outro motoboy." });
      }
      const events = await facade.listTripEvents(tripId);
      const timeline = buildTripTimeline(events);
      // Trava de runtime, nao so' de teste: timeline suja nao vai para a tela.
      if (!timelineIsClean(timeline)) {
        log.warn("route_access", "Timeline bloqueada por conteudo inesperado.", tripId);
        return reply(500, { ok: false, human: "Nao foi possivel montar a linha do tempo." });
      }
      const trip = (await facade.snapshot()).trips.find((t) => t.trip_id === tripId);
      let route_map:unknown=null;
      if(actor.role==="motoboy_interno"&&url.searchParams.get("map")==="plan"&&trip?.courier_actor_id===actor.actor_id){
        try{route_map=await central().ownPlan(actor,tripId);}catch{route_map=null;}
      }
      res.setHeader("Cache-Control","no-store");
      return reply(200, {
        ok: true,
        trip_id: tripId,
        timeline,
        ...(url.searchParams.get("map")==="plan"?{route_map}:{}),
        route_summary: trip ? tripRouteSummary(events, trip.deliveries.filter(d => d.active).map(d => d.order_ref)) : null,
        arrivals: (trip?.deliveries ?? []).map((d) => summarizeArrival(d.delivery_id, timeline)),
      });
    }

    if (url.pathname === "/api/trip/location" && req.method === "GET") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      const tripId = (url.searchParams.get("trip_id") || "").trim();
      const auth = authorizeRouteAccess(actor.role);

      if (CANONICAL_GPS_ACTIVE) {
        const canonical = await fetchCanonicalTripGps({
          platformBaseUrl: PLATFORM_URL,
          unitId: cfg.unit_id,
          actor,
          tripId,
          secret: PLATFORM_READ_SECRET,
          scope: "location",
        });
        if (!canonical.ok) {
          return reply(canonical.status, {
            ok: false,
            code: "canonical_location_unavailable",
            human: canonical.human,
          });
        }
        const count =
          typeof canonical.body.point_count === "number" ? canonical.body.point_count : 0;
        const rawObservation =
          canonical.body.last_observation &&
          typeof canonical.body.last_observation === "object"
            ? (canonical.body.last_observation as Record<string, unknown>)
            : null;
        const last = canonicalObservationAsPoint(tripId, rawObservation);
        return reply(200, {
          ok: true,
          trip_id: tripId,
          source: "platform.event_log",
          ...freshnessOf(last, count, new Date()),
          coordinates_visible: auth.allowed && canonical.body.coordinates_visible === true,
          last_point:
            auth.allowed &&
            rawObservation &&
            typeof rawObservation.latitude === "number" &&
            typeof rawObservation.longitude === "number"
              ? {
                  latitude: rawObservation.latitude,
                  longitude: rawObservation.longitude,
                  accuracy_m: rawObservation.accuracy_m,
                }
              : undefined,
        });
      }

      if (!LEGACY_GPS_LAB) return reply(503,{ok:false,code:"location_authority_unknown",retryable:true});
      const points = pointsByTrip.get(tripId) ?? [];
      const last = points[points.length - 1];
      return reply(200, {
        ok: true,
        trip_id: tripId,
        source: "legacy_memory_lab",
        ...freshnessOf(last, points.length, new Date()),
        coordinates_visible: auth.allowed,
        last_point:
          auth.allowed && last
            ? { latitude: last.latitude, longitude: last.longitude, accuracy_m: last.accuracy_m }
            : undefined,
      });
    }

    if (url.pathname === "/api/trip/route" && req.method === "GET") {
      const tripId = (url.searchParams.get("trip_id") || "").trim();
      const auth = authorizeRouteAccess(actor?.role);

      if (!auth.allowed) {
        const audit = buildRouteAudit({
          actor_id: actor?.actor_id ?? "anonimo",
          role: actor?.role ?? "nenhum",
          trip_id: tripId,
          granted: false,
          point_count: 0,
          now: new Date(),
        });
        appendFileSync(routeAuditFile, JSON.stringify(audit) + "\n", "utf8");
        return actor
          ? reply(403, { ok: false, human: auth.human })
          : reply(401, { ok: false, human: NO_SESSION });
      }

      let points: GPSPoint[];
      let source: "platform.event_log" | "legacy_memory_lab";
      if (CANONICAL_GPS_ACTIVE) {
        const canonical = await fetchCanonicalTripGps({
          platformBaseUrl: PLATFORM_URL,
          unitId: cfg.unit_id,
          actor: actor!,
          tripId,
          secret: PLATFORM_READ_SECRET,
          scope: "route",
        });
        if (!canonical.ok) {
          const audit = buildRouteAudit({
            actor_id: actor!.actor_id,
            role: actor!.role,
            trip_id: tripId,
            granted: true,
            point_count: 0,
            now: new Date(),
          });
          appendFileSync(routeAuditFile, JSON.stringify(audit) + "\n", "utf8");
          return reply(canonical.status, {
            ok: false,
            code: "canonical_route_unavailable",
            human: canonical.human,
          });
        }
        points = canonicalRoutePoints(canonical.body.points, tripId);
        const declaredCount =
          typeof canonical.body.point_count === "number" ? canonical.body.point_count : -1;
        if (declaredCount !== points.length) {
          return reply(503, {
            ok: false,
            code: "canonical_route_invalid",
            human: "A rota canônica retornou dados inconsistentes.",
          });
        }
        source = "platform.event_log";
      } else {
        if (!LEGACY_GPS_LAB) return reply(503,{ok:false,code:"location_authority_unknown",retryable:true});
        points = pointsByTrip.get(tripId) ?? [];
        source = "legacy_memory_lab";
      }

      const audit = buildRouteAudit({
        actor_id: actor!.actor_id,
        role: actor!.role,
        trip_id: tripId,
        granted: true,
        point_count: points.length,
        now: new Date(),
      });
      appendFileSync(routeAuditFile, JSON.stringify(audit) + "\n", "utf8");
      return reply(200, {
        ok: true,
        trip_id: tripId,
        source,
        bruto: buildRawTrack(tripId, points),
        operacional: buildOperationalTrack(tripId, points),
      });
    }

    if (url.pathname.startsWith("/api/central/") && req.method === "GET") { /* central-mapa D120 */
        const r = await central().handle(url, actor ?? null);
        return reply(r.status, r.body);
    }
    if (url.pathname === "/api/snapshot" && req.method === "GET") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      return reply(200, await snapshotFor(actor));
    }

    if (["/api/day-report", "/api/month-report"].includes(url.pathname) && req.method === "GET") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      if (!["operador_expedicao", "lider_delivery", "gerente"].includes(actor.role)) return reply(403, { ok: false, human: "Este relatório é da operação." });
      const today = serviceDay(Date.now());
      res.setHeader("Cache-Control", "no-store");
      if (url.pathname === "/api/month-report") {
        // Sem mês escolhido, o de ontem: no dia 1 ele abre o mês que acabou de fechar.
        const month = url.searchParams.get("month") || shiftDay(today, -1).slice(0, 7);
        if (!validMonth(month) || month > today.slice(0, 7)) return reply(400, { ok: false, human: "Escolha um mês até este." });
        return reply(200, { ok: true, ...await monthReport(month) });
      }
      const day = url.searchParams.get("day") || today;
      if (!validDay(day) || day > today) return reply(400, { ok: false, human: "Escolha um dia até hoje." });
      return reply(200, { ok: true, ...await dayReport(actor, day) });
    }

    if (url.pathname === "/api/rider/ready-orders" && ["GET", "POST"].includes(req.method ?? "")) {
      if (!riderSelfDispatch()) return reply(404, { ok: false });
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      if (actor.role !== "motoboy_interno") return reply(403, { ok: false });
      if (req.method === "GET") return reply(200, { ok: true, ...(await facade.riderQueueView()) });

      let body: { order_refs?: unknown; request_id?: unknown; action?: unknown; manual_stops?: unknown; trip_id?: unknown; base_refs?: unknown };
      try { body = JSON.parse(await readBody(req)); }
      catch { return reply(400, { ok: false, error: "Confira os pedidos selecionados." }); }
      const rawRefs = body?.order_refs;
      if (!Array.isArray(rawRefs) || rawRefs.length < 1 || rawRefs.length > cfg.max_stops ||
          rawRefs.some(ref => typeof ref !== "string" || !/^[A-Za-z0-9:_|.-]{1,128}$/.test(ref)) ||
          new Set(rawRefs).size !== rawRefs.length || !["suggest", "prepare", "edit"].includes(String(body.action))) {
        return reply(400, { ok: false, error: "Selecione os pedidos que vão sair nesta viagem." });
      }
      if (body.action === "edit") {
        const edited = await editRiderTrip(actor, body as never);
        return reply(edited.status, edited.body);
      }
      if (body.action === "suggest" && body.trip_id !== undefined) {
        const trip = (await facade.snapshot()).trips.find(t => t.trip_id === body.trip_id && t.courier_actor_id === actor.actor_id);
        if (trip?.state !== "preparando_saida") return reply(409, { ok: false, error: "A sugestão vale antes da saída." });
        const queue = await facade.riderReadyOrders(), wanted = rawRefs as string[];
        const allowed = [...trip.deliveries.filter(d => d.active).map(d => d.order_ref), ...queue.map(o => o.order_ref)];
        if (wanted.some(ref => !allowed.includes(ref))) return reply(409, { ok: false, error: "As paradas mudaram. Confira a lista." });
        const neemo = new Map([...dispatchRouting.savedBriefs(trip.trip_id), ...loadNeemoDeliveryBrief(wanted)]);
        const facts = stopFacts(wanted, [...queue, ...(appDispatchSince !== null ? loadAppDispatchOrders(appDispatchSince).orders : [])], neemo);
        const stops = wanted.map(order_ref => ({ order_ref, destination: neemo.get(order_ref)?.route }));
        const preview = stops.every(stop => stop.destination)
          ? dispatchRouting.preview({ stops }, actor.actor_id, allowed, cfg.max_stops, new Date(), neemo, false, facts) : null;
        return reply(200, { ok: true, route: preview?.ok ? preview.route : null,
          ...suggestedByWait(preview?.ok === true, wanted.map(ref => ({ order_ref: ref, ui: ref })), facts) });
      }
      let selection:ReturnType<typeof prepareOperationalSelection>;
      try { selection=prepareOperationalSelection({actor,unit:cfg.unit_id,requestId:body.request_id,refs:rawRefs as string[],manual:body.manual_stops,maxStops:cfg.max_stops}); }
      catch (e) {return reply(400,{ok:false,error:e instanceof Error?e.message:"Confira as paradas."});}
      const refs=selection.refs;
      const manualByRef=new Map(selection.stops.map(s=>[s.order_ref,s]));
      const queue = await facade.riderReadyOrders();
      const ready = queue.map(o => o.order_ref);
      const canUseQueue = selection.commercialRefs.every(ref => ready.includes(ref));
      if (body.action === "suggest" && !canUseQueue) {
        return reply(409, { ok: false, error: "Um pedido saiu da fila. Confira os pedidos prontos." });
      }
      const neemo = canUseQueue ? loadNeemoDeliveryBrief(selection.commercialRefs) : new Map();
      const facts = stopFacts(refs, queue, neemo);
      const stops = refs.map(order_ref => ({order_ref, destination: manualByRef.get(order_ref)?.destination ?? neemo.get(order_ref)?.route}));
      const preview = stops.every(stop => stop.destination) ?
        dispatchRouting.preview({stops}, actor.actor_id, [...ready,...manualByRef.keys()], cfg.max_stops, new Date(), neemo, body.action === "prepare", facts) : null;
      if (body.action === "suggest") return reply(200, { ok: true, route: preview?.ok ? {...preview.route,stops:preview.route.stops.map(s=>({...s,order_ref:selection.uiByRef.get(s.order_ref)??s.order_ref}))} : null,
        ...suggestedByWait(preview?.ok === true, refs.map(ref=>({order_ref:ref,ui:selection.uiByRef.get(ref)??ref})), facts) });

      const requestId = body.request_id;
      if (typeof requestId !== "string" || !/^ct-[A-Za-z0-9-]{32,36}$/.test(requestId)) {
        return reply(400, { ok: false, error: "Selecione os pedidos novamente." });
      }
      const id = createHash("sha256").update(JSON.stringify([actor.actor_id, requestId])).digest("hex").slice(0, 32);
      const tripId = "TR-" + id;
      // A resposta pode se perder depois do commit. O mesmo toque sempre identifica a mesma viagem.
      const previous = (await facade.snapshot()).trips.find(t => t.trip_id === tripId);
      if (!previous && !canUseQueue) {
        return reply(409, { ok: false, error: "Um pedido saiu da fila. Confira os pedidos prontos." });
      }
      if(previous && previous.deliveries.map(d=>d.order_ref).join("\n")!==refs.join("\n")) return reply(409,{ok:false,error:"Esta seleção já foi usada para outra viagem."});
      if(selection.stops.length && (!previous || previous.state==="preparando_saida")) {
        try {if(!dispatchRouting.saveOperationalDestinations(tripId,refs,neemo,selection.stops)) return reply(503,{ok:false,error:"Não foi possível guardar os destinos. Tente novamente."});}
        catch {return reply(503,{ok:false,error:"Não foi possível guardar os destinos. Tente novamente."});}
      }
      const result = previous ? null : await facade.executeAs(actor, {
        type: "CreateTrip", command_id: "create-" + id, trip_id: tripId,
        occurred_at: new Date().toISOString(), courier_actor_id: asInternalRiderActorId(actor.actor_id),
        deliveries: refs.map((order_ref, i) => ({delivery_id: "DL-" + id + "-" + (i + 1), order_ref, planned_stop_order: i + 1})),
        ...(preview?.ok ? {route_plan: preview.route} : {}),
      }, undefined, selection.stops.map(s=>s.order_ref));
      const saved = result?.trip ? null : previous ?? (await facade.snapshot()).trips.find(t => t.trip_id === tripId);
      if (!result?.ok && (!saved || saved.deliveries.map(d => d.order_ref).join("\n") !== refs.join("\n"))) {
        return reply(409, { ok: false, error: result?.error ?? "Esta seleção já foi usada para outra viagem." });
      }
      if (!selection.stops.length && (result?.trip?.trip.state ?? saved?.state) === "preparando_saida") {
        try { dispatchRouting.saveReadyDestinations(tripId, refs, canUseQueue ? neemo : loadNeemoDeliveryBrief(refs)); }
        catch { log.warn("command_failed", "Ficha temporária da entrega indisponível."); }
      }
      return reply(200, { ok: true, trip_id: tripId });
    }

    // Operational intake is explicit and uses existing authenticated dispatch sessions.
    if (url.pathname === "/api/dispatch-intake" && ["GET","POST"].includes(req.method || "")) {
      res.setHeader("Cache-Control","no-store");
      if (!actor || !["gerente","lider_delivery","operador_expedicao"].includes(actor.role) || doCampo) return reply(403,{ok:false});
      if (cfg.source_mode !== "real" || cfg.unit_id !== "ITAIM" || persistenceBackend?.kind !== "postgres" || persistenceBackend.database_role !== "deliveryos_itaim_dispatch" || process.env.ENTREGAS_INTAKE_ENABLED !== "1") return reply(200,{ok:false,enabled:false,candidates:[]});
      const current=await loadDispatchIntake(await snapshotFor(actor));
      if (appDispatchSince !== null && riderSelfDispatch()) current.candidates = current.candidates.filter(c => c.source !== "neemo");
      if(req.method==="GET")return reply(200,{ok:true,enabled:true,...current});
      const input=JSON.parse(await readBody(req));
      if(input?.confirmed_ready!==true || typeof input.order_ref!=="string")return reply(400,{ok:false,human:"Confirme a comanda pronta na expedição."});
      const candidate=current.candidates.find(c=>c.order_ref===input.order_ref);
      if(!candidate)return reply(409,{ok:false,human:"Pedido indisponível ou já registrado. Atualize a fila."});
      return reply(200,await facade.registerReadyOrder(candidate.order_ref,candidate.label,"proprio"));
    }

    if (url.pathname === "/api/dispatch-route/preview" && req.method === "POST") {
      if (!actor || !["gerente","lider_delivery","operador_expedicao"].includes(actor.role) || doCampo) {
        return reply(403, { ok: false });
      }
      if (cfg.unit_id !== "ITAIM" || cfg.source_mode !== "real" ||
          persistenceBackend?.database_role !== "deliveryos_itaim_dispatch") return reply(404, { ok: false });
      let input: unknown;
      try { input = JSON.parse(await readBody(req)); }
      catch { return reply(400, { ok: false, human: "Confira os endereços informados." }); }
      const snap = await facade.snapshot();
      const ready = snap.ready_orders.map(o => o.order_ref);
      const preview = dispatchRouting.preview(input, actor.actor_id,
        ready, cfg.max_stops, new Date(), loadNeemoDeliveryBrief(ready));
      return reply(preview.ok ? 200 : preview.status, preview);
    }

    if (url.pathname === "/api/ready-order" && req.method === "POST") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      const body = JSON.parse(await readBody(req)) as {
        order_ref: string;
        label: string;
        channel?: string;
      };
      return reply(200, await facade.registerReadyOrder(body.order_ref, body.label, body.channel));
    }

    if (url.pathname === "/api/command" && req.method === "POST") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
      if (riderDispatchCommandBlocked(body.type, actor)) {
        return reply(403, { ok: false, error: "A viagem é montada e iniciada pelo motoboy no app." });
      }
      const previewToken = body.route_preview;
      const routeTripId = typeof body.trip_id === "string" ? body.trip_id : "";
      delete body.route_preview;
      delete body.route_plan;
      if (previewToken !== undefined) {
        const deliveries = body.deliveries as Array<{ order_ref?: unknown }> | undefined;
        if (body.type !== "CreateTrip" || doCampo || cfg.source_mode !== "real" ||
            persistenceBackend?.database_role !== "deliveryos_itaim_dispatch" ||
            !["gerente","lider_delivery","operador_expedicao"].includes(actor.role) ||
            !Array.isArray(deliveries) ||
            deliveries.some(d => !d || typeof d.order_ref !== "string")) {
          return reply(400, { result: { ok: false, error: "Confira os pedidos da rota." } });
        }
        const refs = deliveries.map(d => String(d.order_ref));
        const verified = dispatchRouting.check(previewToken, actor.actor_id, refs);
        if (!verified) return reply(409, { result: { ok: false, error: "A previsão venceu ou os pedidos mudaram. Calcule a rota novamente." } });
        if (verified.sealed) {
          const existing = (await facade.snapshot()).trips.find(trip => trip.trip_id === routeTripId);
          if (existing?.state === "encerrada") {
            dispatchRouting.clearDestination(routeTripId);
            return reply(409, { result: { ok: false, error: "Esta viagem ja foi encerrada." } });
          }
        }
        if (verified.sealed && !dispatchRouting.storeDestination(routeTripId, verified.sealed)) {
          return reply(409, { result: { ok: false, error: "Os destinos desta viagem mudaram. Calcule a rota novamente." } });
        }
        body.route_plan = verified.plan;
        const byRef = new Map(deliveries.map(d => [d.order_ref, d]));
        body.deliveries = verified.plan.stops.map(stop => byRef.get(stop.order_ref));
      }
      if (typeof body.courier_actor_id === "string") {
        body.courier_actor_id = asInternalRiderActorId(body.courier_actor_id);
      }
      if (typeof body.rider_id === "string") {
        body.rider_id = asInternalRiderActorId(body.rider_id);
      }
      if (typeof body.external_courier_ref === "string") {
        body.external_courier_ref = asExternalCourierRef(body.external_courier_ref);
      }
      const result = await facade.executeAs(actor, body as never);
      if (result.ok && result.trip?.trip.state === "encerrada") await finishTrips([result.trip.trip.trip_id]);
      const snap = await snapshotFor(actor);
      if (previewToken !== undefined && routeTripId && Array.isArray(snap.trips) &&
          snap.trips.some(trip => trip.trip_id === routeTripId && trip.state === "encerrada")) {
        dispatchRouting.clearDestination(routeTripId);
      }
      return reply(200, { result, snapshot: snap });
    }

    if (url.pathname === "/api/backup" && req.method === "POST") {
      if (!actor || !["gerente", "lider_delivery"].includes(actor.role)) {
        return reply(403, {
          ok: false,
          human: "Só o responsável pelo piloto pode gerar backup.",
        });
      }
      if (!facade.supportsFileBackup) {
        return reply(409, {
          ok: false,
          code: "backup_backend_managed",
          human: "O backup deste backend é gerenciado pelo banco de dados.",
        });
      }
      const r = createBackup(facade.dataPath, backupDir, cfg.backup.retain_count, log);
      return reply(r.ok ? 200 : 500, r);
    }

    if (url.pathname === "/api/backups" && req.method === "GET") {
      if (!actor) return reply(401, { ok: false, human: NO_SESSION });
      if (!facade.supportsFileBackup) {
        return reply(409, {
          ok: false,
          code: "backup_backend_managed",
          human: "O histórico de backup deste backend é gerenciado pelo banco de dados.",
        });
      }
      return reply(200, { backups: listBackups(backupDir) });
    }

    if (url.pathname === "/api/restore" && req.method === "POST") {
      if (!actor || actor.role !== "gerente") {
        return reply(403, {
          ok: false,
          human: "Só o administrador do piloto pode restaurar.",
        });
      }
      if (!facade.supportsFileBackup) {
        return reply(409, {
          ok: false,
          code: "restore_backend_managed",
          human: "A restauração deste backend é gerenciada pelo banco de dados.",
        });
      }
      const body = JSON.parse(await readBody(req)) as { file: string };
      const full = join(backupDir, body.file);
      if (!full.startsWith(backupDir)) {
        return reply(400, { ok: false, human: "Arquivo inválido." });
      }
      const r = restoreBackup(full, facade.dataPath, backupDir, log);
      if (r.ok) facade.reloadStore();
      return reply(r.ok ? 200 : 500, r);
    }

    // static UI
    let path = url.pathname === "/" ? "/console/index.html" : url.pathname;
    if ((path === "/copiloto" || path.startsWith("/copiloto/")) && !tataSourceStatus.enabled) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Fonte do copiloto não configurada neste ambiente.");
    }
    if (path === "/map-poc" || path.startsWith("/map-poc/")) {
      if (!cfg.features.map_poc) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("Mapa experimental desabilitado no piloto.");
      }
    }
    let rel = path.replace(/^\//, "");
    let file = join(ROOT, rel);
    if (existsSync(file) && !extname(file)) file = join(file, "index.html");
    else if (path.endsWith("/")) file = join(ROOT, rel, "index.html");
    const rootNorm = ROOT.replace(/\\/g, "/").toLowerCase();
    const fileNorm = file.replace(/\\/g, "/").toLowerCase();
    if (!fileNorm.startsWith(rootNorm) || !existsSync(file)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end(`Not found: ${path}`);
    }
    const ext = extname(file);
    let body: string | Buffer = readFileSync(file);
    if (ext === ".html") {
      body = transformHtml(body.toString("utf8"), path);
    }
    // The meta policy governs scripts/subframes. frame-ancestors is only
    // enforceable via HTTP response headers, never via a meta CSP.
    // Keep all other static routes exactly as before.
    const riderHeaders = ext === ".html" && isRiderIndexPath(path) ? {
      "Content-Security-Policy": "frame-ancestors 'none'",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    } : {};
    res.writeHead(200, { "Content-Type": mime[ext] || "text/plain", ...riderHeaders });
    res.end(body);
  } catch (e) {
    const technical = e instanceof Error ? e.message : String(e);
    if (technical === "PILOT_BODY_TOO_LARGE") {
      if (!res.headersSent && !res.destroyed) reply(413, { ok: false, code: "BODY_TOO_LARGE" });
      return;
    }
    log.error("command_failed", "Erro interno do servidor.", technical);
    reply(500, {
      error: "Algo deu errado. Avise o responsável pelo piloto.",
      // technical only in logs
    });
  }
  });
};

/*
 * HTTPS quando configurado. O certificado e a chave sao lidos de caminhos
 * vindos do ambiente e nunca moram no repositorio.
 */
const server = httpsResolution.enabled
  ? https.createServer(
      {
        cert: readFileSync(httpsResolution.cert_path as string),
        key: readFileSync(httpsResolution.key_path as string),
      },
      handler,
    )
  : http.createServer(handler);

async function startServer(): Promise<void> {
  persistenceBackend = await createPilotPersistenceBackend({
    env: process.env,
    data_dir: dataDir,
    unit_id: cfg.unit_id,
    source_mode: cfg.source_mode,
  });
  facade = new PilotApplicationFacade(
    cfgResolved,
    log,
    assinanteDeProdutor
      ? fonteComAtestacaoDeProdutor(persistenceBackend.storage, assinanteDeProdutor)
      : persistenceBackend.storage,
    persistenceBackend.ready_orders,
    {
        internalRiders: () => new Set(internalRiderRoster().map((r) => r.rider_id)),
        appDispatchOrders: () => riderSelfDispatch() && appDispatchSince !== null ?
          loadAppDispatchOrders(appDispatchSince) : {available:true, orders:[]},
      },
  );
  console.log(
    "[piloto] atestacao do produtor do feed: " +
      (assinanteDeProdutor
        ? "SIM (" + assinanteDeProdutor.producer_id + "/" + assinanteDeProdutor.kid + ")"
        : "NAO — outbox sem atestacao"),
  );

  server.listen(PORT, BIND, () => {
    log.info(
      "server_started",
      `Piloto iniciado na unidade ${cfg.unit_name}.`,
      `http://${BIND}:${PORT}/console/`,
    );
    const scheme = httpsResolution.enabled ? "https" : "http";
    console.log(startupSummary(httpsResolution, bindResolution, PORT));
    // Em nuvem o banner não pode dizer 127.0.0.1: quem lê o log precisa saber
    // o endereço real pelo qual o serviço responde.
    const shown = cloud.publicUrl || `${scheme}://${cloud.remote ? BIND : "127.0.0.1"}:${PORT}`;
    console.log(`ENTREGAS PILOTO ${shown}/console/`);
    console.log(`  mobile: ${shown}/rider-mobile/`);
    console.log(`  ifood:  ${shown}/ifood-handoff/`);
    console.log(`  config: ${JSON.stringify(describeCloudConfig(cloud))}`);
    console.log("  sessão de aparelho: autoridade na plataforma");
    console.log(
      `  unidade configurada: ${unitConfig.ok ? "SIM" : "NAO (retorno automatico desligado)"}`,
    );
    console.log(`  termo publicavel: ${termPublishable() ? "SIM" : "NAO (GPS bloqueado)"}`);
    console.log(`  ${banner}`);
    console.log(`  dados:  ${dataDir}`);
    console.log(
      `  storage: ${persistenceBackend?.kind ?? "UNKNOWN"} · multi-instância: ${persistenceBackend?.multi_instance ? "SIM" : "NAO"} · GPS prod: NÃO · Copiloto: NÃO`,
    );
    if (persistenceBackend?.database_role) {
      console.log(`  papel do banco: ${persistenceBackend.database_role}`);
    }
    console.log(`  Home por operador (outros aparelhos): ${homeGateway.enabled ? "SIM, so leitura, por codigo de gerente/lider" : "NAO"}`);

    const recent = () => void finishRecentTrips().catch(() => log.warn("command_failed", "Km das viagens de hoje e de ontem não puderam ser conferidos agora."));
    // Abrir o mapa segura o servidor por um instante: só depois que quem o iniciou já conferiu a saúde dele.
    setTimeout(recent, 30_000).unref();
    setInterval(recent, 15 * 60_000).unref();

    if (facade.supportsFileBackup) {
      const mins = cfg.backup.auto_interval_minutes || 30;
      autoBackupTimer = setInterval(
        () => {
          createBackup(facade.dataPath, backupDir, cfg.backup.retain_count, log);
        },
        mins * 60 * 1000,
      );
      // backup inicial do backend arquivo.
      createBackup(facade.dataPath, backupDir, cfg.backup.retain_count, log);
    } else {
      console.log("  backup: gerenciado pelo backend externo");
    }
  });
}

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  if (autoBackupTimer) clearInterval(autoBackupTimer);
  if (facade?.supportsFileBackup) {
    createBackup(facade.dataPath, backupDir, cfg.backup.retain_count, log);
  }
  log.info("server_stopped", `Servidor do piloto encerrando por ${signal}.`);
  await new Promise<void>((resolve) => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
  });
  await persistenceBackend?.close().catch((e) => {
    console.error(
      "[piloto] erro ao fechar backend:",
      e instanceof Error ? e.message : String(e),
    );
  });
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

void startServer().catch(async (e) => {
  console.error(
    "[piloto] falha fatal no boot de persistência:",
    e instanceof Error ? e.message : String(e),
  );
  await persistenceBackend?.close().catch(() => undefined);
  process.exit(78);
});
