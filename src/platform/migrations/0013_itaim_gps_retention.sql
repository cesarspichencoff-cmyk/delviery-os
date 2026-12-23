-- CANDIDATO: apenas laboratório descartável. Não aplicar ao banco instalado.
CREATE TABLE platform.gps_detail_candidate (
 event_id text PRIMARY KEY REFERENCES platform.event_log(event_id),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
 recorded_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK (expires_at<=recorded_at+interval '24 hours')
);
CREATE INDEX gps_detail_expiry_candidate ON platform.gps_detail_candidate(expires_at);
CREATE VIEW platform.gps_detail_current_candidate AS
 SELECT event_id,payload,recorded_at,expires_at FROM platform.gps_detail_candidate
 WHERE expires_at>clock_timestamp();
-- Fato e detalhe são inseridos no mesmo commit pelo escritor.
-- Uma repetição só pode ser deduplicada: nunca recriar detalhe vencido.
-- Não concede acesso ao público nem altera as triggers append-only.
REVOKE ALL ON platform.gps_detail_candidate,platform.gps_detail_current_candidate FROM PUBLIC;

ALTER TABLE platform.event_log ADD CONSTRAINT gps_payload_separated_candidate CHECK (event_type <> 'gps_batch_received' OR payload = '{}'::jsonb);

CREATE TABLE platform.gps_retention_health_candidate(singleton boolean PRIMARY KEY CHECK(singleton),last_success timestamptz NOT NULL);
REVOKE ALL ON platform.gps_retention_health_candidate FROM PUBLIC;
