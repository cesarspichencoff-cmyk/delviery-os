-- Candidate 0011. Laboratory only until verified and migration approved.
-- A rider/unit row is the common serialization point for GPS and withdrawal.
CREATE TABLE IF NOT EXISTS identity.location_capture_authority (
    unit_id TEXT NOT NULL,
    rider_id TEXT NOT NULL,
    withdrawal_id TEXT UNIQUE,
    withdrawn_at TIMESTAMPTZ,
    device_id TEXT,
    PRIMARY KEY(unit_id,rider_id),
    CHECK (length(unit_id) BETWEEN 1 AND 128 AND length(rider_id) BETWEEN 1 AND 128),
    CHECK ((withdrawal_id IS NULL AND withdrawn_at IS NULL AND device_id IS NULL)
       OR (withdrawal_id IS NOT NULL AND withdrawal_id ~ '^[0-9a-f]{64}$' AND withdrawn_at IS NOT NULL AND device_id IS NOT NULL AND length(device_id) BETWEEN 1 AND 128))
);
CREATE OR REPLACE FUNCTION identity.protect_location_authority()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'UPDATE' THEN
        RAISE EXCEPTION 'location authority cannot be deleted or truncated';
    END IF;
    IF OLD.unit_id IS DISTINCT FROM NEW.unit_id OR OLD.rider_id IS DISTINCT FROM NEW.rider_id
       OR (OLD.withdrawn_at IS NOT NULL AND OLD IS DISTINCT FROM NEW) THEN
        RAISE EXCEPTION 'withdrawal is irreversible without a new authorization protocol';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS location_authority_update_guard ON identity.location_capture_authority;
CREATE TRIGGER location_authority_update_guard BEFORE UPDATE OR DELETE ON identity.location_capture_authority
FOR EACH ROW EXECUTE FUNCTION identity.protect_location_authority();
DROP TRIGGER IF EXISTS location_authority_truncate_guard ON identity.location_capture_authority;
CREATE TRIGGER location_authority_truncate_guard BEFORE TRUNCATE ON identity.location_capture_authority
FOR EACH STATEMENT EXECUTE FUNCTION identity.protect_location_authority();

-- Called only after authenticating an explicit term-scoped rider decision.
CREATE OR REPLACE FUNCTION identity.record_location_withdrawal(p_unit text,p_rider text,p_device text,p_id text)
RETURNS TABLE(withdrawal_id text,withdrawn_at timestamptz,device_id text)
LANGUAGE plpgsql AS $$
BEGIN
    IF p_id IS NULL OR p_id !~ '^[0-9a-f]{64}$' OR p_device IS NULL OR length(p_device) NOT BETWEEN 1 AND 128 THEN
      RAISE EXCEPTION 'invalid withdrawal identity';
    END IF;
    INSERT INTO identity.location_capture_authority(unit_id,rider_id)
    VALUES(p_unit,p_rider) ON CONFLICT (unit_id,rider_id) DO NOTHING;
    -- UPDATE locks the same row used by GPS and changes its MVCC version.
    UPDATE identity.location_capture_authority a
      SET withdrawal_id=p_id,withdrawn_at=clock_timestamp(),device_id=p_device
      WHERE a.unit_id=p_unit AND a.rider_id=p_rider AND a.withdrawn_at IS NULL;
    RETURN QUERY SELECT a.withdrawal_id,a.withdrawn_at,a.device_id
      FROM identity.location_capture_authority a WHERE a.unit_id=p_unit AND a.rider_id=p_rider;
END;
$$;
CREATE OR REPLACE FUNCTION platform.guard_gps_after_withdrawal()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE blocked_at timestamptz;
BEGIN
    IF NEW.event_type <> 'gps_batch_received' OR NEW.source_mode IS DISTINCT FROM 'real' THEN RETURN NEW; END IF;
    IF NEW.actor_id IS NULL OR length(NEW.actor_id) NOT BETWEEN 1 AND 128 OR NEW.device_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='gps_identity_required';
    END IF;
    INSERT INTO identity.location_capture_authority(unit_id,rider_id)
    VALUES(NEW.unit_id,NEW.actor_id) ON CONFLICT (unit_id,rider_id) DO NOTHING;
    SELECT a.withdrawn_at INTO STRICT blocked_at FROM identity.location_capture_authority a
      WHERE a.unit_id=NEW.unit_id AND a.rider_id=NEW.actor_id FOR UPDATE;
    IF blocked_at IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='gps_consent_withdrawn';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS gps_consent_guard ON platform.event_log;
CREATE TRIGGER gps_consent_guard BEFORE INSERT ON platform.event_log
FOR EACH ROW EXECUTE FUNCTION platform.guard_gps_after_withdrawal();
