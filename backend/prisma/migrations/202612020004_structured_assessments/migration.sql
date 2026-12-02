-- AlterTable
ALTER TABLE "Assessment" ADD COLUMN "templateVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Assessment" ADD COLUMN "findings" TEXT;
ALTER TABLE "Assessment" ADD COLUMN "limitations" TEXT;
ALTER TABLE "Assessment" ADD COLUMN "treatmentPlan" TEXT;
ALTER TABLE "Assessment" ADD COLUMN "measurements" JSONB;

-- AlterTable
ALTER TABLE "AssessmentRevision" ADD COLUMN "templateVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "AssessmentRevision" ADD COLUMN "findings" TEXT;
ALTER TABLE "AssessmentRevision" ADD COLUMN "limitations" TEXT;
ALTER TABLE "AssessmentRevision" ADD COLUMN "treatmentPlan" TEXT;
ALTER TABLE "AssessmentRevision" ADD COLUMN "measurements" JSONB;
