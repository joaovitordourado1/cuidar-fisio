-- Preserve existing appointments while preventing new overlapping intervals.
CREATE FUNCTION prevent_patient_schedule_overlap() RETURNS trigger AS $$
BEGIN
  IF NEW.status = 'CANCELLED'::"SessionStatus" THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status <> 'CANCELLED'::"SessionStatus"
    AND OLD."patientId" = NEW."patientId"
    AND OLD."startsAt" = NEW."startsAt" AND OLD."endsAt" = NEW."endsAt" THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(NEW."patientId"::text, 4317));
  IF EXISTS (
    SELECT 1 FROM "Session" s
    WHERE s."patientId" = NEW."patientId"
      AND s.id <> NEW.id
      AND s.status <> 'CANCELLED'::"SessionStatus"
      AND s."startsAt" < NEW."endsAt"
      AND s."endsAt" > NEW."startsAt"
  ) THEN
    RAISE EXCEPTION 'Session_patientId_interval_excl' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Session_patient_overlap_guard"
BEFORE INSERT OR UPDATE OF "patientId", "startsAt", "endsAt", status ON "Session"
FOR EACH ROW EXECUTE FUNCTION prevent_patient_schedule_overlap();
