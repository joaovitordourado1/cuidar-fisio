-- AlterTable
ALTER TABLE "Assessment" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Evolution" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "AssessmentRevision" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "assessmentDate" DATE NOT NULL,
    "complaint" TEXT NOT NULL,
    "history" TEXT,
    "goals" TEXT,
    "respiratoryPattern" TEXT,
    "respiratoryEffort" TEXT,
    "motorMovement" TEXT,
    "motorBalance" TEXT,
    "reason" TEXT,
    "authorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssessmentRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvolutionRevision" (
    "id" UUID NOT NULL,
    "evolutionId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "evolutionDate" DATE NOT NULL,
    "notes" TEXT NOT NULL,
    "reason" TEXT,
    "authorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvolutionRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentRevision_assessmentId_version_key" ON "AssessmentRevision"("assessmentId", "version");

-- CreateIndex
CREATE INDEX "AssessmentRevision_assessmentId_version_idx" ON "AssessmentRevision"("assessmentId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "EvolutionRevision_evolutionId_version_key" ON "EvolutionRevision"("evolutionId", "version");

-- CreateIndex
CREATE INDEX "EvolutionRevision_evolutionId_version_idx" ON "EvolutionRevision"("evolutionId", "version");

-- AddForeignKey
ALTER TABLE "AssessmentRevision" ADD CONSTRAINT "AssessmentRevision_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentRevision" ADD CONSTRAINT "AssessmentRevision_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvolutionRevision" ADD CONSTRAINT "EvolutionRevision_evolutionId_fkey" FOREIGN KEY ("evolutionId") REFERENCES "Evolution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvolutionRevision" ADD CONSTRAINT "EvolutionRevision_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
