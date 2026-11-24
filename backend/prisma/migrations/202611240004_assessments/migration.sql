-- CreateEnum
CREATE TYPE "AssessmentType" AS ENUM ('RESPIRATORY', 'MOTOR');

-- CreateTable
CREATE TABLE "Assessment" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "type" "AssessmentType" NOT NULL,
    "assessmentDate" DATE NOT NULL,
    "complaint" TEXT NOT NULL,
    "history" TEXT,
    "goals" TEXT,
    "respiratoryPattern" TEXT,
    "respiratoryEffort" TEXT,
    "motorMovement" TEXT,
    "motorBalance" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Assessment_patientId_assessmentDate_createdAt_id_idx" ON "Assessment"("patientId", "assessmentDate", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserva os campos exclusivos de cada modelo, mesmo fora da API.
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_specific_type_check" CHECK (
  ("type" = 'RESPIRATORY' AND "motorMovement" IS NULL AND "motorBalance" IS NULL
    AND ("respiratoryPattern" IS NOT NULL OR "respiratoryEffort" IS NOT NULL))
  OR
  ("type" = 'MOTOR' AND "respiratoryPattern" IS NULL AND "respiratoryEffort" IS NULL
    AND ("motorMovement" IS NOT NULL OR "motorBalance" IS NOT NULL))
);
