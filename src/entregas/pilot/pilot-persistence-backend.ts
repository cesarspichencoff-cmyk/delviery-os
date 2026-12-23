import { join } from "node:path";

import { createPgClient, dispensadoDeTls, isLocalUrl } from "../../platform/persistence/sql-client";
import { PgEntregasUnitOfWork } from "../persistence/pg-uow";
import {
  createFilePilotUnitOfWorkSource,
  type PilotUnitOfWorkSource,
} from "./pilot-storage";
import {
  createFilePilotReadyOrderStore,
  PgPilotReadyOrderStore,
  type PilotReadyOrderStore,
} from "./ready-orders";

export type PilotStorageBackendKind = "file" | "postgres";

export interface PilotPersistenceBackend {
  readonly kind: PilotStorageBackendKind;
  readonly multi_instance: boolean;
  readonly storage: PilotUnitOfWorkSource;
  readonly ready_orders: PilotReadyOrderStore;
  readonly database_role?: string;
  readonly native_inbound_receipts: { available: boolean; reason: string | null };
  close(): Promise<void>;
}

export class PilotPersistenceConfigError extends Error {
  constructor(
    message: string,
    readonly variable: string,
  ) {
    super(message);
    this.name = "PilotPersistenceConfigError";
  }
}

function parseBackend(env: NodeJS.ProcessEnv): PilotStorageBackendKind {
  const raw = (env.ENTREGAS_STORAGE_BACKEND || "file").trim().toLowerCase();
  if (raw === "file" || raw === "postgres") return raw;
  throw new PilotPersistenceConfigError(
    `ENTREGAS_STORAGE_BACKEND inválido: ${raw} (esperado: file ou postgres)`,
    "ENTREGAS_STORAGE_BACKEND",
  );
}

function parseSsl(env: NodeJS.ProcessEnv, url: string): boolean | undefined {
  const raw = env.DELIVERYOS_DATABASE_SSL?.trim().toLowerCase();
  if (!raw) return undefined;
  if (["1", "true", "sim", "yes"].includes(raw)) return true;
  if (["0", "false", "nao", "não", "no"].includes(raw)) {
    const hostPrivado = (env.DELIVERYOS_DATABASE_PRIVATE_HOST || "").trim();
    if (!dispensadoDeTls(url, hostPrivado)) {
      throw new PilotPersistenceConfigError(
        "PostgreSQL remoto sem TLS recusado para o piloto",
        "DELIVERYOS_DATABASE_SSL",
      );
    }
    return false;
  }
  throw new PilotPersistenceConfigError(
    `DELIVERYOS_DATABASE_SSL inválido: ${raw}`,
    "DELIVERYOS_DATABASE_SSL",
  );
}

async function preflightPostgres(
  client: Awaited<ReturnType<typeof createPgClient>>,
  unitId: string,
  sourceMode?: "real" | "simulated" | "control",
): Promise<{ role: string; receipts: PilotPersistenceBackend["native_inbound_receipts"] }> {
  const roleRows = await client.query<{
    current_user: string;
    rolsuper: boolean;
    rolcreaterole: boolean;
    rolcreatedb: boolean;
    rolbypassrls: boolean;
  }>(
    `SELECT current_user,
            r.rolsuper,
            r.rolcreaterole,
            r.rolcreatedb, r.rolbypassrls
       FROM pg_roles r
      WHERE r.rolname = current_user`,
  );
  if (roleRows.length !== 1) {
    throw new Error("não foi possível identificar o papel PostgreSQL atual");
  }
  const role = roleRows[0];
  const expectedRole = sourceMode === "real" ? "deliveryos_itaim_dispatch" : "deliveryos_entregas_pilot";
  if (role.current_user !== expectedRole) {
    throw new Error(
      `papel PostgreSQL recusado: ${role.current_user}; papel incompatível com o modo da instância`,
    );
  }
  if (role.rolsuper || role.rolcreaterole || role.rolcreatedb || role.rolbypassrls) {
    throw new Error("papel do piloto tem autoridade administrativa indevida");
  }

  if (sourceMode === "real") {
    const target = await client.query<{ db: string }>("SELECT current_database() AS db");
    if (unitId !== "ITAIM" || target.length !== 1 || target[0].db !== "deliveryos_itaim_operacional_stage") {
      throw new Error("REAL_INSTANCE_DATABASE_MISMATCH");
    }
  }

  const migrations = await client.query<{ version: string }>(
    `SELECT version
       FROM platform.schema_migration
      WHERE version = ANY($1::text[])
      ORDER BY version`,
    [[
      "0006_entregas_cluster_persistence",
      "0007_entregas_ready_order",
      "0008_ready_order_consumido_por_delivery",
    ]],
  );
  const have = new Set(migrations.map((x) => String(x.version)));
  for (const required of [
    "0006_entregas_cluster_persistence",
    "0007_entregas_ready_order",
    "0008_ready_order_consumido_por_delivery",
  ]) {
    if (!have.has(required)) {
      throw new Error(`migration obrigatória ausente: ${required}`);
    }
  }

  const units = await client.query<{ unit_id: string; active: boolean }>(
    `SELECT unit_id, active FROM identity.unit WHERE unit_id=$1`,
    [unitId],
  );
  if (units.length !== 1 || !units[0].active) {
    throw new Error(`unidade PostgreSQL ausente ou inativa: ${unitId}`);
  }

  const privileges = await client.query<{
    trip_read: boolean;
    trip_write: boolean;
    delivery_write: boolean;
    ready_write: boolean;
    event_insert: boolean;
    outbox_write: boolean;
    migration_write: boolean;
  }>(
    `SELECT
      has_table_privilege(current_user,'entregas.trip','SELECT') AS trip_read,
      (
        has_table_privilege(current_user,'entregas.trip','INSERT')
        AND has_table_privilege(current_user,'entregas.trip','UPDATE')
      ) AS trip_write,
      (
        has_table_privilege(current_user,'entregas.delivery','INSERT')
        AND has_table_privilege(current_user,'entregas.delivery','DELETE')
      ) AS delivery_write,
      (
        has_table_privilege(current_user,'entregas.ready_order','SELECT')
        AND has_table_privilege(current_user,'entregas.ready_order','INSERT')
        AND has_table_privilege(current_user,'entregas.ready_order','DELETE')
      ) AS ready_write,
      has_table_privilege(current_user,'entregas.domain_event','INSERT') AS event_insert,
      (
        has_table_privilege(current_user,'entregas.public_outbox','SELECT')
        AND has_table_privilege(current_user,'entregas.public_outbox','INSERT')
        AND has_table_privilege(current_user,'entregas.public_outbox','UPDATE')
      ) AS outbox_write,
      (
        has_table_privilege(current_user,'platform.schema_migration','INSERT')
        OR has_table_privilege(current_user,'platform.schema_migration','UPDATE')
        OR has_table_privilege(current_user,'platform.schema_migration','DELETE')
      ) AS migration_write`,
  );
  const p = privileges[0];
  if (
    !p ||
    !p.trip_read ||
    !p.trip_write ||
    !p.delivery_write ||
    !p.ready_write ||
    !p.event_insert ||
    !p.outbox_write
  ) {
    throw new Error("papel PostgreSQL do piloto não possui os privilégios operacionais mínimos");
  }
  if (p.migration_write) {
    throw new Error("papel PostgreSQL do piloto pode alterar schema_migration; autoridade excessiva");
  }

  const [receipt] = await client.query<{ present: boolean }>(
    "SELECT to_regclass('entregas.inbound_receipt') IS NOT NULL AS present",
  );
  // Only the independently provisioned ITAIM database/role is a receipt authority.
  // The shared simulated pilot retains the original disabled policy.
  if (sourceMode === "real" && role.current_user === "deliveryos_itaim_dispatch" && receipt?.present) {
    const verified = await client.query<{ migration_ok: boolean; read_insert: boolean; forbidden: boolean; unit_constraint: boolean; unique_keys: boolean; immutable: boolean }>(
      "SELECT " +
      "EXISTS(SELECT 1 FROM platform.schema_migration WHERE version='0012_itaim_inbound_receipt' AND checksum='477a33d88fda11b2') AS migration_ok, " +
      "(has_table_privilege(current_user,'entregas.inbound_receipt','SELECT') AND has_table_privilege(current_user,'entregas.inbound_receipt','INSERT')) AS read_insert, " +
      "(has_table_privilege(current_user,'entregas.inbound_receipt','UPDATE') OR has_table_privilege(current_user,'entregas.inbound_receipt','DELETE') OR has_table_privilege(current_user,'entregas.inbound_receipt','TRUNCATE')) AS forbidden, " +
      "EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='entregas.inbound_receipt'::regclass AND conname='inbound_receipt_itaim_only' AND contype='c' AND convalidated AND pg_get_constraintdef(oid) = 'CHECK ((unit_id = ''ITAIM''::text))') AS unit_constraint, " +
      "(SELECT count(*)=3 FROM pg_constraint WHERE conrelid='entregas.inbound_receipt'::regclass AND contype IN ('p','u') AND convalidated AND pg_get_constraintdef(oid) IN ('PRIMARY KEY (unit_id, event_id)','UNIQUE (unit_id, idempotency_key)','UNIQUE (unit_id, command_id)')) AS unique_keys, " +
      "EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='entregas.inbound_receipt'::regclass AND tgname='inbound_receipt_sem_update' AND tgenabled IN ('O','A') AND NOT tgisinternal AND tgfoid='entregas.impedir_mutacao_domain_event()'::regprocedure AND tgtype=27) AS immutable"
    );
    const v = verified[0];
    if (v?.migration_ok && v.read_insert && !v.forbidden && v.unit_constraint && v.unique_keys && v.immutable) {
      return { role: role.current_user, receipts: { available: true, reason: null } };
    }
    return { role: role.current_user, receipts: { available: false, reason: "receipt_schema_or_privileges_not_verified" } };
  }
  // This shared role is not a per-unit receipt authority. Do not grant it
  // broad receipt access merely to make native sync appear functional.
  return { role: role.current_user, receipts: { available: false,
    reason: receipt?.present ? "unit_bound_receipt_authority_required" : "receipt_schema_missing" } };
}

export async function createPilotPersistenceBackend(args: {
  env?: NodeJS.ProcessEnv;
  data_dir: string;
  unit_id: string;
  source_mode?: "real" | "simulated" | "control";
}): Promise<PilotPersistenceBackend> {
  const env = args.env ?? process.env;
  const kind = parseBackend(env);

  if (args.source_mode === "real" && kind !== "postgres") {
    throw new PilotPersistenceConfigError("A operação real exige a base PostgreSQL separada", "ENTREGAS_STORAGE_BACKEND");
  }

  if (kind === "file") {
    return {
      kind,
      multi_instance: false,
      native_inbound_receipts: { available: true, reason: null },
      storage: createFilePilotUnitOfWorkSource(join(args.data_dir, "store.json")),
      ready_orders: createFilePilotReadyOrderStore(
        join(args.data_dir, "ready_orders.json"),
      ),
      close: async () => undefined,
    };
  }

  const url = (env.DELIVERYOS_DATABASE_URL || "").trim();
  if (!/^postgres(ql)?:\/\//.test(url)) {
    throw new PilotPersistenceConfigError(
      "ENTREGAS_STORAGE_BACKEND=postgres exige DELIVERYOS_DATABASE_URL postgres://",
      "DELIVERYOS_DATABASE_URL",
    );
  }

  const ssl = parseSsl(env, url);
  const hostPrivado = (env.DELIVERYOS_DATABASE_PRIVATE_HOST || "").trim();
  const client = await createPgClient({
    url,
    ssl: ssl ?? !isLocalUrl(url),
    host_privado: hostPrivado,
    max: 10,
    connectionTimeoutMillis: 5_000,
    statementTimeoutMs: 15_000,
  });

  try {
    const preflight = await preflightPostgres(client, args.unit_id, args.source_mode);
    const storage: PilotUnitOfWorkSource = {
      kind: "external",
      open: () => new PgEntregasUnitOfWork(client, args.unit_id),
    };
    return {
      kind,
      multi_instance: true,
      storage,
      ready_orders: new PgPilotReadyOrderStore(client, args.unit_id),
      database_role: preflight.role,
      native_inbound_receipts: preflight.receipts,
      close: () => client.close(),
    };
  } catch (e) {
    await client.close().catch(() => undefined);
    throw e;
  }
}
