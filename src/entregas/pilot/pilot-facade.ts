import { CONFERIR_S } from "../foundation/dispatch-priority";
import { isOperationalRef, operationalPurpose } from "./operational-stops";
import { serviceDay } from "./day-orders";
import { BACK_TOO_LONG, isTestTrip, lastWord, momentText, type DayTrip } from "./trip-reading";
import { noticesOf, type RiderNotice } from "./rider-notices";
import type { EndedTrip } from "./central-mapa";
import { latestPlan } from "./dispatch-routing";
/**
 * Facade do piloto: ApplicationService + UnitOfWork injetável + sessão por token.
 * O backend arquivo continua default; a facade não conhece mais o formato do store.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { canonicalInboundFingerprint, type DurableInboundReceipt } from "../persistence/inbound-receipt";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createPilotPolicy } from "../foundation/policy";
import type { UnitOfWork } from "../persistence/ports";
import {
  createFilePilotUnitOfWorkSource,
  type PilotUnitOfWorkSource,
} from "./pilot-storage";
import {
  createFilePilotReadyOrderStore,
  type PilotReadyOrder,
  type PilotReadyOrderStore,
} from "./ready-orders";
import {
  buildReadyQueueObservation,
  FACTS_WATERMARK_TYPES,
  READY_QUEUE_OBSERVER_ROLES,
  type FactsWatermarkRead,
  type ReadyQueueObservation,
  type ReadyQueueRead,
} from "./ready-queue-observation";
import {
  EntregasApplicationService,
  type AppResult,
  type ReadyRegistration,
} from "../operational/application-service";
import type { ActorContext, OperationalRole } from "../operational/auth";
import type { Command } from "../operational/commands";
import type { TripAggregate } from "../foundation/trip-machine";
import type { Delivery, Handoff, Trip } from "../foundation/types";
import { closeView } from "../foundation/close-view";
import type { Occurrence } from "../operational/occurrence";
import type { RiderOperationalState } from "../operational/rider-state";
import type { PilotConfig } from "./pilot-config";
import { resolveBanner, findUserByToken } from "./pilot-config";
import type { PilotLogger } from "./pilot-log";

export interface PilotSnapshot {
  mode: "pilot";
  banner: string;
  demo_banner: string; // reutilizado pela UI existente
  module_name: "ENTREGAS";
  brand_provisional: "TATA";
  unit_id: string;
  unit_name: string;
  timezone: string;
  policy: { max_stops: number; policy_bundle_id: string };
  actor: ActorContext | null;
  session_required: true;
  trips: Array<{
    trip_id: string;
    state: string;
    courier_actor_id: string;
    /** Só em viagem encerrada: como foi encerrada. "manual" é ato administrativo e NÃO confirma entrega. */
    close?: { mode: string; closed_at?: string; reason?: string; actor_id?: string };
    /** Só em viagem aberta: o que o motoboy dela avisou pelo app. */
    notices?: RiderNotice[];
    /** Só em viagem que ficou aberta, sem ninguém na rua por ela: quando foi o último registro do motoboy. "em 23/12, às 19:46" */
    left_open?: string;
    deliveries: Array<{
      delivery_id: string;
      order_ref: string;
      state: string;
      active: boolean;
      planned_stop_order: number;
    }>;
  }>;
  handoffs: Array<{
    handoff_id: string;
    external_order_ref: string;
    state: string;
    confirmed: boolean;
    courier_verified: boolean;
  }>;
  occurrences: Array<{
    occurrence_id: string;
    state: string;
    report: string;
    blocks_availability: boolean;
  }>;
  riders: Array<{
    rider_id: string;
    availability: string;
    occurrence_blocking_availability: boolean;
    active_trip_id?: string;
  }>;
  ready_orders: Array<{ order_ref: string; label: string; channel?: string }>;
  connection: "online" | "offline" | "syncing";
  pending_sync: number;
  last_error: string | null;
  last_human_error: string | null;
  features: PilotConfig["features"];
}

// Narrowing do valor persistido: strings arbitrarias nunca viram Channel.
function canalProprioValidado(v: string | undefined): "proprio" | "app" | undefined {
  return v === "proprio" || v === "app" ? v : undefined;
}

export interface PilotFacadeOptions {
  /**
   * Motoboys da casa cadastrados neste piloto (`actor_id` de quem tem papel
   * `motoboy_interno`). Com a lista, viagem só nasce ou muda de dono para um
   * deles. Sem ela (testes de domínio, demo), o comportamento antigo segue.
   */
  readonly internalRiders?: () => ReadonlySet<string>;
  readonly appDispatchOrders?: () => {available: boolean; unreadable?: number; orders: ReadonlyArray<AppDispatchOrder>};
}

/** Pedido próprio lido da Teknisa: hora de abertura e pagamento quando a fonte informa. */
export interface AppDispatchOrder {
  order_ref: string; label: string; opened_at?: string; source?: "app" | "celular"; payment?: string | null; quick?: boolean;
}

/**
 * A entrega segura o pedido? Retirado da viagem volta para a lista; viagem encerrada SEM ter saído
 * também devolve. Depois da saída, fica: o sistema não sabe provar que não foi entregue.
 */
function holdsOrder(trip: { state: string }, d: { active: boolean; state: string }): boolean {
  return d.active && !(trip.state === "encerrada" && d.state === "aguardando_saida");
}

/** Mais tempo esperando primeiro. Sem hora conhecida depois; muito antigo por último, para conferir. */
function mostLateFirst<T extends AppDispatchOrder>(orders: T[], now = Date.now()): T[] {
  const rank = (o: T) => !o.opened_at ? 1 : now - Date.parse(o.opened_at) > CONFERIR_S * 1000 ? 2 : 0;
  return orders.map((o, i) => ({o, i})).sort((a, b) => rank(a.o) - rank(b.o) ||
    (a.o.opened_at ?? "").localeCompare(b.o.opened_at ?? "") || a.i - b.i).map(x => x.o);
}

/** Entrega que ainda leva o pedido a um cliente: nao pode ganhar gemea. */
const ENTREGA_EM_ANDAMENTO: ReadonlySet<string> = new Set([
  "aguardando_saida",
  "em_rota",
  "chegada_detectada",
]);

export class PilotApplicationFacade {
  private uow: UnitOfWork;
  private readonly storage: PilotUnitOfWorkSource;
  private svc: EntregasApplicationService;
  /** Legacy non-HTTP access, never authority for concurrent requests. */
  private actor: ActorContext | null = null;
  private readonly actorScope = new AsyncLocalStorage<{ readonly actor: ActorContext | null }>();
  private get activeActor(): ActorContext | null {
    const scope = this.actorScope.getStore();
    return scope === undefined ? this.actor : scope.actor;
  }
  /** Snapshot one identity for the entire asynchronous HTTP request. */
  withActor<T>(actor: ActorContext | null, work: () => Promise<T>): Promise<T> {
    const snapshot = actor ? Object.freeze({ ...actor }) : null;
    return this.actorScope.run({ actor: snapshot }, work);
  }
  private last_error: string | null = null;
  private last_human_error: string | null = null;
  /**
   * Último erro POR ATOR. O snapshot devolvia o último erro da casa a todo
   * terminal: o tablet mostrava, como se fosse dele, o DUPLICATE_COMMAND do
   * caixa — e o motoboy via erro técnico de quem expede.
   */
  private readonly lastErrorByActor = new Map<string, { error: string | null; human: string | null }>();
  private tripCache = new Map<string, TripAggregate>();
  private handoffCache = new Map<string, Handoff>();
  private occCache = new Map<string, Occurrence>();
  private riderCache = new Map<string, RiderOperationalState>();
  private commandIds = new Set<string>();
  private readonly closedFacts = new Map<string, Omit<DayTrip, "trip" | "deliveries">>();
  /** Serializacao intra-processo: FileUoW nao e seguro em escritas paralelas. */
  private commandTail: Promise<void> = Promise.resolve();
  private readonly readyOrders: PilotReadyOrderStore;

  constructor(
    private readonly cfg: PilotConfig,
    private readonly log: PilotLogger,
    storage?: PilotUnitOfWorkSource,
    readyOrders?: PilotReadyOrderStore,
    private readonly options: PilotFacadeOptions = {},
  ) {
    mkdirSync(cfg.data_dir, { recursive: true });
    const defaultDataFile = join(cfg.data_dir, "store.json");
    this.storage =
      storage ?? createFilePilotUnitOfWorkSource(defaultDataFile);
    this.readyOrders =
      readyOrders ??
      createFilePilotReadyOrderStore(join(cfg.data_dir, "ready_orders.json"));
    const policy = createPilotPolicy({ max_stops: cfg.max_stops });
    this.uow = this.storage.open();
    this.svc = new EntregasApplicationService(this.uow, policy, cfg.source_mode);
  }

  /** Reabre o backend configurado (arquivo após restore; backend externo após reconnect). */
  reloadStore(): void {
    this.uow = this.storage.open();
    this.svc = new EntregasApplicationService(
      this.uow,
      createPilotPolicy({ max_stops: this.cfg.max_stops }),
      this.cfg.source_mode,
    );
    this.tripCache.clear();
    this.handoffCache.clear();
    this.occCache.clear();
    this.riderCache.clear();
  }

  get dataPath(): string {
    if (!this.storage.dataPath) {
      throw new Error(
        "backup/restore de arquivo indisponível para este backend de persistência",
      );
    }
    return this.storage.dataPath;
  }

  get supportsFileBackup(): boolean {
    return Boolean(this.storage.dataPath);
  }

  login(token: string): { ok: boolean; human: string; actor?: ActorContext } {
    const user = findUserByToken(this.cfg, token);
    if (!user) {
      this.log.warn("session_rejected", "Token inválido. Peça um acesso ao responsável pelo piloto.");
      return {
        ok: false,
        human: "Acesso não autorizado. Use o token fornecido pelo responsável pelo piloto.",
      };
    }
    const loginActor = { actor_id: user.actor_id, role: user.role };
    if (this.actorScope.getStore() === undefined) this.actor = loginActor;
    this.log.info("session_login", `${user.label} entrou no piloto.`, undefined, {
      actor_id: user.actor_id,
    });
    return { ok: true, human: `Olá, ${user.label}.`, actor: loginActor };
  }

  logout(): void {
    this.actor = null;
  }

  /**
   * Vincula o ator DESTA requisição — inclusive `null`.
   *
   * `login()` só sabe entrar; não sabe sair. Num servidor, isso significa que
   * uma requisição sem token herdaria o ator da requisição anterior, porque
   * `this.actor` continuava preenchido. Era o furo de sessão grudenta.
   *
   * `bindActor` é o oposto: ela é chamada em TODA requisição, e passar `null`
   * é um caso de uso normal, não um erro. Sem ator vinculado, a facade não
   * responde por ninguém.
   *
   * Não escreve log: acontece uma vez por requisição, e logar aqui encheria o
   * arquivo do piloto de ruído sem informação.
   */
  bindActor(actor: ActorContext | null): void {
    this.actor = actor;
  }

  getActor(): ActorContext | null {
    return this.activeActor;
  }

  /**
   * Leitura mínima para o controle nativo de captura.
   * A autoridade é o mesmo TripRepository que os comandos gravam.
   */
  async readTripCaptureState(trip_id: string): Promise<{
    trip_id: string;
    unit_id: string;
    courier_actor_id: string;
    state: string;
    started_at: string | null;
    closed_at: string | null;
    capture_until: string | null;
  } | null> {
    const rec = await this.uow.trips.get(trip_id);
    if (!rec) return null;
    const word = await this.wordOf(rec);
    return {
      trip_id: rec.trip.trip_id,
      unit_id: rec.trip.unit_id,
      courier_actor_id: String(rec.trip.courier_actor_id),
      state: rec.trip.state,
      started_at: rec.trip.started_at ?? null,
      closed_at: rec.trip.closed_at ?? null,
      capture_until: word && new Date(word.until).toISOString(),
    };
  }

  /** O último registro de uma viagem que saiu há mais de uma hora. Antes disso nenhuma ficou esquecida, e o banco nem é consultado. */
  private async wordOf({ trip, deliveries }: Pick<DayTrip, "trip" | "deliveries">, occurrences?: readonly Occurrence[]): Promise<ReturnType<typeof lastWord>> {
    const now = Date.now();
    if (!(now - Date.parse(trip.started_at ?? "") >= BACK_TOO_LONG)) return null;
    return lastWord({ trip, deliveries, notices: noticesOf(trip, occurrences ?? await this.uow.occurrences.list()), ...await this.tripFacts(trip, deliveries) }, now);
  }

  async registerReadyOrder(
    order_ref: string,
    label: string,
    channel?: string,
  ): Promise<{ ok: boolean; human: string }> {
    if (!this.activeActor) {
      return { ok: false, human: "É preciso entrar com seu acesso antes." };
    }
    if (!["operador_expedicao", "lider_delivery", "gerente"].includes(this.activeActor.role)) {
      this.log.warn("auth_failed", "Sem permissão para registrar pedido.", this.activeActor.role, {
        actor_id: this.activeActor.actor_id,
      });
      return { ok: false, human: "Seu perfil não pode registrar pedidos prontos." };
    }
    if (typeof order_ref !== "string" || order_ref.startsWith("OPS-")) return {ok:false,human:"Referência de serviço operacional reservada."};
    const added = await this.readyOrders.add({
      order_ref,
      label,
      channel,
      created_at: new Date().toISOString(),
      // A sessao autenticada e quem registra; nunca o corpo da requisicao.
      registered_by: { actor_id: this.activeActor.actor_id, role: this.activeActor.role },
      // Modo do piloto NESTE registro. Sem modo configurado, fica ausente
      // (nao declarado) — nunca real por omissao.
      ...(this.cfg.source_mode ? { source_mode: this.cfg.source_mode } : {}),
    });
    if (added.duplicate) {
      this.log.warn("duplicate_order", "Pedido já estava na fila de prontos.", order_ref);
      return { ok: false, human: "Este pedido já está na lista de prontos." };
    }
    return { ok: true, human: `Pedido ${order_ref} na fila de prontos.` };
  }

  // Legacy interface captures the actor at invocation, not after awaiting I/O.
  async execute(cmd: Command | Record<string, unknown>): Promise<AppResult> {
    return this.executeAs(this.activeActor, cmd);
  }

  // A identidade ja autenticada e capturada ANTES da espera pela fila.
  // Recibo opcional: somente a rota de eventos verificada deve fornece-lo.
  async executeAs(
    actor: ActorContext | null,
    cmd: Command | Record<string, unknown>,
    inbound?: { event_id: string; idempotency_key: string; device_id: string | null },
    operationalRefs: readonly string[] = [],
  ): Promise<AppResult> {
    const verifiedActor = actor ? Object.freeze({ ...actor }) : null;
    const previous = this.commandTail;
    let unlock!: () => void;
    this.commandTail = new Promise<void>((resolve) => { unlock = resolve; });
    await previous;
    try {
      const result = await this.executeAsSerial(verifiedActor, cmd, inbound, Object.freeze([...operationalRefs]));
      // Execução serializada: o último erro neste ponto é o deste ator.
      if (verifiedActor) {
        this.lastErrorByActor.set(verifiedActor.actor_id, {
          error: this.last_error,
          human: this.last_human_error,
        });
      }
      return result;
    } finally {
      unlock();
    }
  }

  private async executeAsSerial(
    actor: ActorContext | null,
    cmd: Command | Record<string, unknown>,
    inbound?: { event_id: string; idempotency_key: string; device_id: string | null },
    operationalRefs: readonly string[] = [],
  ): Promise<AppResult> {
    if (!actor) {
      this.last_human_error = "É preciso entrar com seu acesso antes de agir.";
      this.last_error = "NO_SESSION";
      this.log.warn("auth_failed", this.last_human_error);
      return { ok: false, error: this.last_human_error, code: "NO_SESSION" };
    }

    const command_id = String((cmd as { command_id?: string }).command_id || "");
    if (!inbound && command_id && this.commandIds.has(command_id)) {
      this.last_human_error = "Esta ação já foi registrada. Não envie de novo.";
      this.last_error = "DUPLICATE_COMMAND";
      this.log.warn("conflict", this.last_human_error, command_id, {
        actor_id: actor.actor_id,
      });
      return { ok: false, error: this.last_human_error, code: "DUPLICATE_COMMAND" };
    }

    const full = {
      ...cmd,
      // Idempotency key vinda do envelope de evento validado pelo HTTP.
      ...(inbound ? { idempotency_key: inbound.idempotency_key } : {}),
      // A sessão é a autoridade. Actor e unidade vindos do corpo são dados
      // não confiáveis e nunca podem elevar papel nem atravessar unidade.
      actor: actor,
      unit_id: this.cfg.unit_id,
    } as Command;

    // Viagem para quem não é motoboy da casa ficava sem dono real: o console
    // montava tudo para `rid-demo`, e o motoboy de verdade nunca tinha GPS.
    const requestedRefs = full.type === "CreateTrip" && Array.isArray(full.deliveries) ? full.deliveries.map(d=>d.order_ref) : full.type === "AddDeliveryToTrip" ? [full.order_ref] : [];
    const reserved = requestedRefs.filter(r=>typeof r==="string" && r.startsWith("OPS-"));
    if (reserved.length || operationalRefs.length) {
      const allowed = new Set(operationalRefs);
      // Montar a própria viagem ou incluir parada nela; de quem é a viagem, no segundo caso, o serviço confere.
      const own = full.type === "CreateTrip" ? String(full.courier_actor_id)===actor.actor_id : full.type === "AddDeliveryToTrip";
      if (!own || actor.role !== "motoboy_interno" || this.cfg.source_mode!=="real" || this.cfg.unit_id!=="ITAIM" || inbound || reserved.length!==allowed.size || reserved.some(r=>!isOperationalRef(r)||!allowed.has(r))) {
        return {ok:false,code:"OPERATIONAL_REF_FORBIDDEN",error:"Parada operacional só pode ser criada na própria viagem, pelo app do motoboy."};
      }
    }
    const riders = this.options.internalRiders?.();
    if (riders && (full.type === "CreateTrip" || full.type === "AssignInternalRider") &&
        !riders.has(String(full.courier_actor_id))) {
      this.last_error = "UNKNOWN_INTERNAL_RIDER";
      this.last_human_error = "Escolha um motoboy da casa cadastrado neste piloto.";
      this.log.warn("command_failed", this.last_human_error, "UNKNOWN_INTERNAL_RIDER", {
        actor_id: actor.actor_id, meta: { type: full.type },
      });
      return { ok: false, error: this.last_human_error, code: "UNKNOWN_INTERNAL_RIDER" };
    }

    try {
      // A informacao de canal guardada na fila de pedidos prontos e mais
      // confiavel que o campo enviado pelo navegador. A interface legada
      // pode omitir channel, portanto o guarda do dominio isolado nao basta.
      let validated = full;
      let ready: ReadyRegistration[] | undefined;
      if (full.type === "CreateTrip" || full.type === "AddDeliveryToTrip") {
        const fila = new Map(
          (await this.readyOrders.list()).map((o) => [o.order_ref, o]),
        );
        const stored = new Map([...fila].map(([ref, o]) => [ref, o.channel]));
        const deliveries =
          full.type === "CreateTrip" ? full.deliveries : [full];
        if (actor.role === "motoboy_interno" && this.cfg.source_mode === "real") {
          const existingTrips = await this.uow.trips.list();
          const appRefs = new Set(this.options.appDispatchOrders?.().orders.map(order => order.order_ref) ?? []);
          if (existingTrips.some(({trip, deliveries: prior}) => prior.some(d => appRefs.has(d.order_ref) && holdsOrder(trip, d) &&
              deliveries.some(x => x.order_ref === d.order_ref)))) {
            return { ok: false, code: "APP_ORDER_ALREADY_ASSIGNED", error: "Este pedido App já entrou em uma viagem." };
          }
          for (const r of operationalRefs) stored.set(r,"proprio");
          for (const d of deliveries) {
            // App is admitted by the reader. Only the physical expedição queue supplies a ready fact.
            if (!stored.has(d.order_ref) && appRefs.has(d.order_ref)) stored.set(d.order_ref,"app");
          }
          if (deliveries.some(d => !canalProprioValidado(stored.get(d.order_ref)))) {
            return { ok: false, code: "ORDER_NOT_READY", error: "Um pedido saiu da lista. Atualize os pedidos." };
          }
          const active = full.type === "CreateTrip" && existingTrips.some(({trip}) =>
            String(trip.courier_actor_id) === actor.actor_id && trip.state !== "encerrada");
          if (active) return { ok: false, code: "RIDER_HAS_TRIP", error: "Você já está com uma viagem ativa." };
        }
        for (const delivery of deliveries) {
          if (!stored.has(delivery.order_ref)) continue;
          const channel = stored.get(delivery.order_ref);
          if (
            channel !== undefined &&
            (channel !== "proprio" && channel !== "app" ||
              (delivery.channel !== undefined && delivery.channel !== channel))
          ) {
            this.last_error = "NON_OWN_ORDER_IN_TRIP";
            this.last_human_error =
              "Origem do pedido nao permite viagem de motoboy proprio. Confira a fila e use Handoff quando for courier externo.";
            return {
              ok: false,
              error: this.last_human_error,
              code: this.last_error,
            };
          }
        }
        // O instante do pronto vem da fila do SERVIDOR, nunca do corpo: o
        // created_at original do registro, sem segundo horario.
        ready = deliveries.flatMap((d) => {
          const o = fila.get(d.order_ref);
          return o === undefined
            ? []
            : [{
                order_ref: o.order_ref,
                registered_at: o.created_at,
                ...(o.channel !== undefined ? { channel: o.channel } : {}),
                ...(o.registered_by?.actor_id
                  ? { registered_by_actor_id: o.registered_by.actor_id }
                  : {}),
              }];
        });
        const bloqueio = await this.bloqueiosDeConsumo(
          deliveries.map((d) => d.order_ref),
          ready,
          new Set(deliveries.map((d) => `${full.trip_id}\u0000${d.delivery_id}`)),
        );
        if (bloqueio.filaVelhaPropria.length) {
          // O proprio comando ja consumiu este registro (reenvio depois de
          // queda): a linha velha sai da fila e o recibo/dominio decide o
          // reenvio — replay confirmado ou viagem ja existente, nunca 2o fato.
          await this.readyOrders.removeByOrderRefs(bloqueio.filaVelhaPropria);
          ready = ready.filter((r) => !bloqueio.filaVelhaPropria.includes(r.order_ref));
        }
        if (bloqueio.filaVelha.length || bloqueio.jaConsumidos.length) {
          // Fila velha: queda entre o commit da viagem e a limpeza, ou outro
          // terminal ja usou este registro. Pedido fora da fila cujo registro
          // ja virou entrega em andamento: outro operador o levou. O fato
          // duravel prova os dois; a linha velha sai da fila e o mesmo
          // registro nao sai numa segunda viagem.
          if (bloqueio.filaVelha.length) {
            await this.readyOrders.removeByOrderRefs(bloqueio.filaVelha);
          }
          this.last_error = "READY_ALREADY_CONSUMED";
          this.last_human_error =
            "Este pedido pronto ja entrou em outra viagem. Se precisar sair de novo, registre-o como pronto outra vez.";
          this.log.warn("command_failed", this.last_human_error, "READY_ALREADY_CONSUMED", {
            actor_id: actor.actor_id,
            meta: { type: full.type },
          });
          return { ok: false, error: this.last_human_error, code: "READY_ALREADY_CONSUMED" };
        }
        if (full.type === "CreateTrip") {
          validated = {
            ...full,
            deliveries: full.deliveries.map((d) => ({
              ...d,
              channel: canalProprioValidado(stored.get(d.order_ref)) ?? d.channel,
            })),
          };
        } else {
          validated = {
            ...full,
            channel: canalProprioValidado(stored.get(full.order_ref)) ?? full.channel,
          };
        }
      }
      let service = this.svc;
      let receipt: DurableInboundReceipt | undefined;
      if (inbound) {
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(inbound.event_id) ||
            !/^[A-Za-z0-9_-]{1,128}$/.test(inbound.idempotency_key) ||
            !command_id || !/^[A-Za-z0-9_-]{1,128}$/.test(command_id)) {
          return { ok:false, code:"INVALID_EVENT_IDENTITY", error:"Identidade do evento invalida" };
        }
        // UoW propria do evento: recibo e dominio fazem commit juntos.
        // Neste piloto o backend file e monoprocesso; PG sem role RLS de
        // recibos nao deve conseguir confirmar evento.
        const transaction = this.storage.open();
        service = new EntregasApplicationService(
          transaction, createPilotPolicy({ max_stops: this.cfg.max_stops }),
          this.cfg.source_mode,
        );
        receipt = {
          unit_id: this.cfg.unit_id, event_id: inbound.event_id,
          idempotency_key: inbound.idempotency_key,
          actor_id: actor.actor_id, actor_role: actor.role,
          device_id: inbound.device_id,
          command_id, command_type: validated.type,
          fingerprint: canonicalInboundFingerprint({
            event_id: inbound.event_id,
            idempotency_key: inbound.idempotency_key,
            command: full as unknown as Record<string, unknown>,
            unit_id: this.cfg.unit_id,
            actor_id: actor.actor_id, actor_role: actor.role,
            device_id: inbound.device_id,
          }),
          outcome: "applied", code: null, recorded_at: new Date().toISOString(),
        };
      }
      // Comando legado continua no servico da fachada, sem recibo artificial.
      // A rota HTTP usa a UoW exclusiva e um recibo atomico por evento.
      const result = inbound
        ? await service.execute(validated, receipt, full, ready)
        : await this.svc.execute(validated, undefined, undefined, ready);
      if (inbound) this.reloadStore();
      if (!result.ok) {
        this.last_error = result.error ?? "rejeitado";
        this.last_human_error = result.error ?? "Ação não concluída.";
        this.log.warn(
          "command_failed",
          this.last_human_error,
          result.code || result.error,
          { actor_id: actor.actor_id, meta: { type: full.type } },
        );
        if (/já|duplic|terminal|repassado/i.test(result.error || "")) {
          if (full.type === "ConfirmHandoff") {
            this.log.warn("duplicate_ifood_release", this.last_human_error);
          }
          if (full.type === "ConfirmDelivery") {
            this.log.warn("duplicate_delivery", this.last_human_error);
          }
        }
        return result;
      }
      if (!inbound && command_id) this.commandIds.add(command_id);
      this.last_error = null;
      this.last_human_error = null;
      if (result.code === "REPLAY_APPLIED") return result;
      if (result.trip) {
        this.tripCache.set(result.trip.trip.trip_id, result.trip);
        const used = new Set(
          [...result.trip.deliveries.values()].filter((d) => d.active).map((d) => d.order_ref),
        );
        await this.readyOrders.removeByOrderRefs([...used]);
      }
      if (result.handoff) this.handoffCache.set(result.handoff.handoff_id, result.handoff);
      if (result.occurrence)
        this.occCache.set(result.occurrence.occurrence_id, result.occurrence);
      if (result.rider) this.riderCache.set(result.rider.rider_id, result.rider);
      this.log.info("command_ok", `Ação ${full.type} concluída.`, undefined, {
        actor_id: actor.actor_id,
        meta: { type: full.type, command_id },
      });
      return result;
    } catch (e) {
      const technical = e instanceof Error ? e.message : String(e);
      this.last_error = technical;
      this.last_human_error = "Não foi possível concluir a ação. Tente de novo ou avise o responsável.";
      this.log.error("command_failed", this.last_human_error, technical, {
        actor_id: actor.actor_id,
      });
      if (/version conflict|Concurrency/i.test(technical)) {
        this.log.warn("conflict", "Conflito de versão nos dados.", technical);
      }
      if (/persist|ENOENT|EPERM|JSON/i.test(technical)) {
        this.log.error("persistence_error", "Problema ao gravar dados.", technical);
      }
      return inbound
        ? {ok:false, error:this.last_human_error, code:"COMMIT_UNCONFIRMED_RETRY", retryable:true}
        : { ok: false, error: this.last_human_error, code: "EXCEPTION" };
    }
  }

  /**
   * Eventos de uma viagem, para a timeline do console.
   * Devolve o log cru; a traducao para linguagem de operacao e a limpeza de
   * dado sensivel acontecem em trip-timeline.ts.
   */
  /**
   * Bloqueios de consumo do pronto, provados pelo fato duravel:
   *  - fila velha: o MESMO registro (pedido + instante original) ja virou fato;
   *  - pedido fora da fila cujo registro ja virou entrega em andamento: outro
   *    operador o levou, e outra entrega seria despacho em dobro.
   * Pedido que nunca passou pela fila segue como antes: sem fato, sem bloqueio.
   */
  private async bloqueiosDeConsumo(
    pedidos: readonly string[],
    ready: readonly ReadyRegistration[],
    /** `viagem\0entrega` do proprio comando: fato dele e reenvio, nao rival. */
    proprias: ReadonlySet<string>,
  ): Promise<{ filaVelha: string[]; filaVelhaPropria: string[]; jaConsumidos: string[] }> {
    const naFila = new Set(ready.map((r) => r.order_ref));
    const chaves = new Set(ready.map((r) => `${r.order_ref}\u0000${r.registered_at}`));
    const foraDaFila = new Set(pedidos.filter((p) => !naFila.has(p)));
    if (!chaves.size && !foraDaFila.size) {
      return { filaVelha: [], filaVelhaPropria: [], jaConsumidos: [] };
    }
    const filaVelha = new Set<string>();
    const filaVelhaPropria = new Set<string>();
    const candidatos: Array<{ ref: string; trip_id: string; delivery_id: string }> = [];
    for (const e of await this.uow.events.listAll()) {
      if (e.event_type !== "delivery_ready") continue;
      const ref = (e.payload as { order_ref?: unknown }).order_ref;
      if (typeof ref !== "string") continue;
      const trip_id = (e.payload as { trip_id?: unknown }).trip_id;
      const propria = typeof trip_id === "string" && proprias.has(`${trip_id}\u0000${e.object_id}`);
      if (chaves.has(`${ref}\u0000${e.occurred_at}`)) (propria ? filaVelhaPropria : filaVelha).add(ref);
      if (foraDaFila.has(ref) && typeof trip_id === "string" && !propria) {
        candidatos.push({ ref, trip_id, delivery_id: e.object_id });
      }
    }
    const jaConsumidos = new Set<string>();
    for (const c of candidatos) {
      if (jaConsumidos.has(c.ref)) continue;
      const rec = await this.uow.trips.get(c.trip_id);
      const entrega = rec?.deliveries.find((d) => d.delivery_id === c.delivery_id);
      if (rec && entrega?.active && rec.trip.state !== "encerrada" &&
          ENTREGA_EM_ANDAMENTO.has(entrega.state)) {
        jaConsumidos.add(c.ref);
      }
    }
    return {
      filaVelha: [...filaVelha],
      filaVelhaPropria: [...filaVelhaPropria].filter((r) => !filaVelha.has(r)),
      jaConsumidos: [...jaConsumidos],
    };
  }

  async listTripEvents(trip_id: string) {
    const all = await this.uow.events.listAll();
    const rec = await this.uow.trips.get(trip_id);
    const deliveryIds = new Set((rec?.deliveries ?? []).map((d) => d.delivery_id));
    return all.filter(
      (e) =>
        (e.object_type === "trip" && e.object_id === trip_id) ||
        (e.object_type === "delivery" && deliveryIds.has(e.object_id)),
    );
  }

  /**
   * Saida minima da fila para quem OBSERVA (gerente e lider). Mesma porta do
   * snapshot, outra projecao: sem rotulo, sem autor, com unidade, origem,
   * instante, disponibilidade e modo declarado por registro.
   *
   * A fila e lida PRIMEIRO e a marca (ultimo fato publicado entre os tipos que
   * o estado atual le) DEPOIS: todo pedido que saiu da fila antes da leitura ja
   * tem o fato ate a marca. Nada aqui le viagens, ocorrencias ou motoboys. Com backend externo
   * a marca exigiria varrer a outbox inteira; ela sai indisponivel, declarada.
   */
  async observeReadyQueue(origin: {
    storage_backend: string;
    process_started_at: string;
  }): Promise<
    | { ok: true; observation: ReadyQueueObservation }
    | { ok: false; code: "session_required" | "manager_required" }
  > {
    const viewer = this.activeActor;
    if (!viewer) return { ok: false, code: "session_required" };
    if (!READY_QUEUE_OBSERVER_ROLES.includes(viewer.role)) {
      return { ok: false, code: "manager_required" };
    }
    // Na MESMA fila dos comandos: a leitura cai entre dois comandos, nunca no
    // meio de um. Sem isso, a marca podia apontar um fato ainda nao commitado.
    const previous = this.commandTail;
    let unlock!: () => void;
    this.commandTail = new Promise<void>((resolve) => { unlock = resolve; });
    await previous;
    let read: ReadyQueueRead;
    let observed_at: string;
    let watermark: FactsWatermarkRead = { ok: false };
    try {
      try {
        const orders: PilotReadyOrder[] = await this.readyOrders.list();
        read = { ok: true, orders };
      } catch {
        // O erro bruto (caminho, trecho do arquivo) nao sai: so o motivo.
        read = { ok: false, reason: "ready_queue_unreadable" };
      }
      observed_at = new Date().toISOString();
      if (this.storage.kind === "file") {
        try {
          const outbox = await this.uow.outbox.all();
          let last: string | null = null;
          for (let i = outbox.length - 1; i >= 0; i -= 1) {
            if (FACTS_WATERMARK_TYPES.includes(outbox[i].event.event_type)) {
              last = outbox[i].event.event_id;
              break;
            }
          }
          watermark = { ok: true, last_event_id: last };
        } catch {
          watermark = { ok: false };
        }
      }
    } finally {
      unlock();
    }
    return {
      ok: true,
      observation: buildReadyQueueObservation({
        unit_id: this.cfg.unit_id,
        storage_backend: origin.storage_backend,
        process_started_at: origin.process_started_at,
        observed_at,
        read,
        watermark,
      }),
    };
  }

  async riderReadyOrders(): Promise<AppDispatchOrder[]> {
    return (await this.riderQueueView()).orders;
  }

  async riderQueueView(): Promise<{app_source_available: boolean; app_unreadable?: number; orders: Array<AppDispatchOrder & {automatic?: true}>}> {
    if (this.activeActor?.role !== "motoboy_interno") return {app_source_available:false, orders:[]};
    const manual = (await this.readyOrders.list())
      .filter(o => o.channel === "proprio" || o.channel === "app")
      .map(o => ({
        order_ref: o.order_ref,
        label: o.label.match(/^Pedido (?:# ?)?[A-Za-z0-9-]{1,24}(?=\s*·|$)/i)?.[0] ??
          "Pedido " + o.order_ref,
      }));
    const automatic = this.options.appDispatchOrders?.();
    if (!automatic?.orders.length) return {app_source_available:automatic?.available ?? true, app_unreadable:automatic?.unreadable ?? 0, orders:manual};
    const taken = new Set((await this.uow.trips.list()).flatMap(t => t.deliveries.filter(d => holdsOrder(t.trip, d)).map(d => d.order_ref)));
    const known = new Map(automatic.orders.map(o => [o.order_ref, o]));
    const manualRefs = new Set(manual.map(o => o.order_ref));
    const eligible = automatic.orders.filter(o => !taken.has(o.order_ref) && !manualRefs.has(o.order_ref));
    const orders = [...manual.map(o => ({...known.get(o.order_ref), ...o})), ...eligible.map(o => ({...o, automatic:true as const}))];
    return {app_source_available:automatic.available, app_unreadable:automatic.unreadable ?? 0, orders:mostLateFirst(orders)};
  }

  /** Uma viagem com o que só os eventos dela sabem. */
  async wholeTrip(trip_id: string): Promise<DayTrip | null> {
    const rec = await this.uow.trips.get(trip_id);
    return rec && { trip: rec.trip, deliveries: rec.deliveries, ...await this.tripFacts(rec.trip, rec.deliveries) };
  }

  /** Viagens montadas entre dois dias de trabalho e tudo o que já está com algum motoboy. Só leitura, para as folhas do dia e do mês. */
  async tripsOf(from: string, to: string): Promise<{ trips: DayTrip[]; held: Set<string>; ended: EndedTrip[]; since: string | null }> {
    const [every, occurrences] = await Promise.all([this.uow.trips.list(), this.uow.occurrences.list()]);
    const all = every.filter(r => !isTestTrip(r.trip)), yesterday = Date.now() - 24 * 3600_000, trips: DayTrip[] = [];
    const wanted = all.filter(r => { const day = serviceDay(Date.parse(r.trip.created_at)); return day >= from && day <= to; });
    // Um mês são centenas de viagens: poucas consultas de cada vez, para não segurar o banco de quem está na rua.
    for (let i = 0; i < wanted.length; i += 8) trips.push(...await Promise.all(wanted.slice(i, i + 8)
      .map(async ({ trip, deliveries }) => ({ trip, deliveries, notices: noticesOf(trip, occurrences), ...await this.tripFacts(trip, deliveries) }))));
    return { trips, held: new Set(all.flatMap(r => r.deliveries.filter(d => holdsOrder(r.trip, d)).map(d => d.order_ref))),
      since: all.filter(r => r.trip.started_at).map(r => serviceDay(Date.parse(r.trip.created_at))).sort()[0] ?? null,
      ended: all.filter(r => r.trip.state === "encerrada" && Date.parse(r.trip.closed_at ?? "") > yesterday)
        .map(({ trip, deliveries }) => ({ trip_id: trip.trip_id, state: trip.state, courier_actor_id: String(trip.courier_actor_id), deliveries })) };
  }

  /** O que só os eventos sabem. Os de viagem encerrada não mudam mais: lidos uma vez, ficam na memória. */
  private async tripFacts(trip: Trip, deliveries: readonly Delivery[]): Promise<Omit<DayTrip, "trip" | "deliveries">> {
    const known = this.closedFacts.get(trip.trip_id);
    if (known) return known;
    const events = await this.uow.events.listByObject("trip", trip.trip_id);
    const made = events.find(e => e.event_type === "trip_created")?.payload.delivery_ids, out = Date.parse(trip.started_at ?? "");
    const late = (d: Delivery) => Array.isArray(made) && !made.includes(d.delivery_id);
    const told = await Promise.all(deliveries.filter(d => d.state === "cliente_nao_encontrado" || late(d)).map(async d => ({ d, events: await this.uow.events.listByObject("delivery", d.delivery_id) })));
    const when = (type: string, wanted = (_at: string) => true) => new Map(told.flatMap(({ d, events }) => {
      const at = events.find(e => e.event_type === type)?.occurred_at;
      return at && wanted(at) ? [[d.delivery_id, at] as const] : [];
    }));
    const rider = String(trip.courier_actor_id), changed = [...events.filter(e => e.event_type === "stop_reordered"), ...told.flatMap(t => t.events).filter(e => e.event_type === "delivery_added")]
      .filter(e => String(e.actor_id) === rider).map(e => e.occurred_at).concat(deliveries.flatMap(d => d.removed_at && d.removed_by === rider ? [d.removed_at] : []));
    const facts = { plan: latestPlan(events), not_found_at: when("customer_not_found"), added_at: when("delivery_added", at => Date.parse(at) > out),
      changed_at: changed.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null,
      return_notice_at: events.find(e => e.event_type === "trip_return_started")?.occurred_at ?? null };
    if (trip.state === "encerrada") {
      if (this.closedFacts.size > 3_000) this.closedFacts.clear();
      this.closedFacts.set(trip.trip_id, facts);
    }
    return facts;
  }

  async snapshot(): Promise<PilotSnapshot> {
    const [
      tripRecords,
      handoffRecords,
      occurrenceRecords,
      riderRecords,
      readyOrders,
    ] = await Promise.all([
      this.uow.trips.list(),
      this.uow.handoffs.list(),
      this.uow.occurrences.list(),
      this.uow.riders.list(),
      this.readyOrders.list(),
    ]);

    const leftOpen = new Map<string, string>(), now = Date.now();
    await Promise.all(tripRecords.filter((rec) => rec.trip.state !== "encerrada").map(async (rec) => {
      const word = await this.wordOf(rec, occurrenceRecords);
      if (word && word.until <= now) leftOpen.set(rec.trip.trip_id, momentText(word.at, now));
    }));
    const trips = tripRecords.map((rec) => ({
      trip_id: rec.trip.trip_id,
      state: rec.trip.state,
      courier_actor_id: String(rec.trip.courier_actor_id),
      ...closeView(rec.trip),
      ...(rec.trip.state === "encerrada" ? {} : leftOpen.has(rec.trip.trip_id) ? { left_open: leftOpen.get(rec.trip.trip_id) }
        : { notices: noticesOf(rec.trip, occurrenceRecords) }),
      deliveries: [...rec.deliveries]
        .sort((a, b) => a.planned_stop_order - b.planned_stop_order)
        .map((d) => ({
          delivery_id: d.delivery_id,
          order_ref: d.order_ref,
          state: d.state,
          active: d.active,
          planned_stop_order: d.planned_stop_order,
          ...(isOperationalRef(d.order_ref) ? {operational:true, purpose:operationalPurpose(d.order_ref)} : {}),
        })),
    }));

    const banner = resolveBanner(this.cfg);

    // O motoboy recebe só o que é dele: a própria viagem e o próprio estado.
    // Fila de prontos, expedições iFood, ocorrências e erros da casa são de
    // outros terminais — e traziam rótulos com endereço de pedidos alheios.
    const viewer = this.activeActor;
    const rider = viewer?.role === "motoboy_interno" ? viewer.actor_id : null;
    if (rider !== null) {
      return {
        ...this.snapshotBody(banner, trips, handoffRecords, occurrenceRecords, riderRecords, readyOrders),
        trips: trips.filter((t) => t.courier_actor_id === rider),
        handoffs: [],
        occurrences: [],
        riders: riderRecords
          .filter((r) => String(r.rider_id) === rider)
          .map((r) => ({
            rider_id: String(r.rider_id),
            availability: r.availability,
            occurrence_blocking_availability: r.occurrence_blocking_availability,
            active_trip_id: r.active_trip_id,
          })),
        ready_orders: [],
      };
    }
    return this.snapshotBody(banner, trips, handoffRecords, occurrenceRecords, riderRecords, readyOrders);
  }

  private lastErrorFor(actor: ActorContext | null): { error: string | null; human: string | null } {
    if (!actor) return { error: null, human: null };
    return this.lastErrorByActor.get(actor.actor_id) ?? { error: null, human: null };
  }

  private snapshotBody(
    banner: string,
    trips: PilotSnapshot["trips"],
    handoffRecords: Awaited<ReturnType<UnitOfWork["handoffs"]["list"]>>,
    occurrenceRecords: Awaited<ReturnType<UnitOfWork["occurrences"]["list"]>>,
    riderRecords: Awaited<ReturnType<UnitOfWork["riders"]["list"]>>,
    readyOrders: Awaited<ReturnType<PilotReadyOrderStore["list"]>>,
  ): PilotSnapshot {
    return {
      mode: "pilot",
      banner,
      demo_banner: banner,
      module_name: "ENTREGAS",
      brand_provisional: "TATA",
      unit_id: this.cfg.unit_id,
      unit_name: this.cfg.unit_name,
      timezone: this.cfg.timezone,
      policy: {
        max_stops: this.cfg.max_stops,
        policy_bundle_id: `pilot-${this.cfg.unit_id}`,
      },
      actor: this.activeActor,
      session_required: true,
      trips,
      handoffs: handoffRecords.map(({ handoff: h }) => ({
        handoff_id: h.handoff_id,
        external_order_ref: h.external_order_ref,
        state: h.state,
        confirmed: h.confirmed,
        courier_verified: h.courier_verified,
      })),
      occurrences: occurrenceRecords.map((o) => ({
        occurrence_id: o.occurrence_id,
        state: o.state,
        report: o.report,
        blocks_availability: o.blocks_availability,
      })),
      riders: riderRecords.map((r) => ({
        rider_id: String(r.rider_id),
        availability: r.availability,
        occurrence_blocking_availability: r.occurrence_blocking_availability,
        active_trip_id: r.active_trip_id,
      })),
      ready_orders: readyOrders.map((o) => ({
        order_ref: o.order_ref,
        label: o.label,
        channel: o.channel,
      })),
      connection: "online",
      pending_sync: 0,
      last_error: this.lastErrorFor(this.activeActor).error,
      last_human_error: this.lastErrorFor(this.activeActor).human,
      features: this.cfg.features,
    };
  }
}
