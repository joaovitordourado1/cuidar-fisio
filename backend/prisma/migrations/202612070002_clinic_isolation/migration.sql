-- Isolamento independente por clínica (cada conta USER é uma clínica raiz).
-- Profissionais parceiros, pacientes e lançamentos financeiros pertencem a uma clínica (clinicId).

ALTER TABLE "Professional" ADD COLUMN "clinicId" UUID;
ALTER TABLE "Patient" ADD COLUMN "clinicId" UUID;
ALTER TABLE "FinancialEntry" ADD COLUMN "clinicId" UUID;

-- Cada responsável pela clínica (USER) aponta para si mesma como clínica raiz.
UPDATE "Professional"
SET "clinicId" = "id"
WHERE "role" = 'USER';

-- Backfill seguro dos registros existentes para a clínica principal já cadastrada.
DO $$
DECLARE
  primary_clinic_id UUID;
BEGIN
  SELECT "id" INTO primary_clinic_id
  FROM "Professional"
  WHERE "role" = 'USER'
  ORDER BY "id" ASC
  LIMIT 1;

  IF primary_clinic_id IS NOT NULL THEN
    UPDATE "Professional"
    SET "clinicId" = primary_clinic_id
    WHERE "role" = 'PARTNER' AND "clinicId" IS NULL;

    UPDATE "Patient"
    SET "clinicId" = primary_clinic_id
    WHERE "clinicId" IS NULL;

    UPDATE "FinancialEntry" fe
    SET "clinicId" = COALESCE(
      (SELECT p."clinicId" FROM "Professional" p WHERE p."id" = fe."createdById" AND p."clinicId" IS NOT NULL),
      (SELECT pt."clinicId" FROM "Patient" pt WHERE pt."id" = fe."patientId" AND pt."clinicId" IS NOT NULL),
      primary_clinic_id
    )
    WHERE fe."clinicId" IS NULL;

    UPDATE "Session" s
    SET "professionalId" = primary_clinic_id
    FROM "Professional" p
    WHERE s."professionalId" = p."id"
      AND p."role" = 'ADMIN'
      AND NOT EXISTS (
        SELECT 1
        FROM "Session" s2
        WHERE s2."professionalId" = primary_clinic_id
          AND s2."status" <> 'CANCELLED'
          AND tstzrange(s2."startsAt", s2."endsAt", '[)') && tstzrange(s."startsAt", s."endsAt", '[)')
      );

    UPDATE "SessionSeries" ss
    SET "professionalId" = primary_clinic_id
    FROM "Professional" p
    WHERE ss."professionalId" = p."id" AND p."role" = 'ADMIN';
  END IF;
END $$;

ALTER TABLE "Patient" ALTER COLUMN "clinicId" SET NOT NULL;
ALTER TABLE "FinancialEntry" ALTER COLUMN "clinicId" SET NOT NULL;

-- Unicidade de CPF e idempotencyKey passa a ser por clínica (evita colisão e vazamento entre clínicas).
DROP INDEX IF EXISTS "Patient_cpf_key";
CREATE UNIQUE INDEX "Patient_clinicId_cpf_key" ON "Patient"("clinicId", "cpf");

DROP INDEX IF EXISTS "FinancialEntry_idempotencyKey_key";
CREATE UNIQUE INDEX "FinancialEntry_clinicId_idempotencyKey_key" ON "FinancialEntry"("clinicId", "idempotencyKey");

CREATE INDEX "Professional_clinicId_role_idx" ON "Professional"("clinicId", "role");
CREATE INDEX "Patient_clinicId_name_idx" ON "Patient"("clinicId", "name");
CREATE INDEX "FinancialEntry_clinicId_competenceMonth_direction_idx" ON "FinancialEntry"("clinicId", "competenceMonth", "direction");
CREATE INDEX "FinancialEntry_clinicId_dueDate_idx" ON "FinancialEntry"("clinicId", "dueDate");

ALTER TABLE "Professional"
  ADD CONSTRAINT "Professional_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Professional"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE
  DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE "Patient"
  ADD CONSTRAINT "Patient_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Professional"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FinancialEntry"
  ADD CONSTRAINT "FinancialEntry_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Professional"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Professional"
  ADD CONSTRAINT "Professional_clinic_role_check"
  CHECK (
    ("role" = 'ADMIN' AND "clinicId" IS NULL)
    OR ("role" = 'USER' AND "clinicId" = "id")
    OR ("role" = 'PARTNER' AND "clinicId" IS NOT NULL AND "clinicId" <> "id")
  );
