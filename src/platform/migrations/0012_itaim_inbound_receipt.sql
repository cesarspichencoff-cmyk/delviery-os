-- Recibos de entrada da instância dedicada ITAIM.
CREATE TABLE entregas.inbound_receipt (
 unit_id text NOT NULL REFERENCES identity.unit(unit_id) CONSTRAINT inbound_receipt_itaim_only CHECK(unit_id='ITAIM'),
 event_id text NOT NULL CHECK(length(event_id) BETWEEN 1 AND 200),
 idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 300),
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[0-9a-f]{64}$'),
 actor_id text NOT NULL CHECK(length(actor_id)>0),
 actor_role text NOT NULL CHECK(length(actor_role)>0),
 device_id text,
 command_id text NOT NULL CHECK(length(command_id) BETWEEN 1 AND 200),
 command_type text NOT NULL CHECK(length(command_type)>0),
 outcome text NOT NULL CHECK(outcome IN ('applied','rejected')),
 code text,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY(unit_id,event_id),
 UNIQUE(unit_id,idempotency_key),
 UNIQUE(unit_id,command_id)
);
REVOKE ALL ON entregas.inbound_receipt FROM PUBLIC;
CREATE TRIGGER inbound_receipt_sem_update
 BEFORE UPDATE OR DELETE ON entregas.inbound_receipt
 FOR EACH ROW EXECUTE FUNCTION entregas.impedir_mutacao_domain_event();
