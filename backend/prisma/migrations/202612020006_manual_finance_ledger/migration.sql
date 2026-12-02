-- CreateEnum
CREATE TYPE "FinancialEntryDirection" AS ENUM ('RECEIVABLE', 'PAYABLE');

-- CreateEnum
CREATE TYPE "FinancialEntryCategory" AS ENUM ('PATIENT_BILLING', 'CLINIC_TRANSFER', 'PARTNER_PAYMENT', 'OPERATIONAL_EXPENSE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('PIX', 'CASH', 'CARD', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "CollectionLocation" AS ENUM ('CLINIC', 'HOME');

-- CreateEnum
CREATE TYPE "SettlementKind" AS ENUM ('SETTLEMENT', 'REVERSAL');

-- CreateTable
CREATE TABLE "FinancialEntry" (
    "id" UUID NOT NULL,
    "direction" "FinancialEntryDirection" NOT NULL,
    "category" "FinancialEntryCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "counterparty" TEXT NOT NULL,
    "competenceMonth" VARCHAR(7) NOT NULL,
    "dueDate" DATE NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "serviceLocation" "ServiceLocation",
    "patientId" UUID,
    "professionalId" UUID,
    "packageId" UUID,
    "sessionId" UUID,
    "idempotencyKey" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialSettlement" (
    "id" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "kind" "SettlementKind" NOT NULL DEFAULT 'SETTLEMENT',
    "amountCents" INTEGER NOT NULL,
    "settlementDate" DATE NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "collectionLocation" "CollectionLocation",
    "reversedSettlementId" UUID,
    "reason" TEXT,
    "notes" TEXT,
    "idempotencyKey" TEXT,
    "recordedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinancialEntry_idempotencyKey_key" ON "FinancialEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinancialEntry_competenceMonth_direction_idx" ON "FinancialEntry"("competenceMonth", "direction");

-- CreateIndex
CREATE INDEX "FinancialEntry_dueDate_idx" ON "FinancialEntry"("dueDate");

-- CreateIndex
CREATE INDEX "FinancialEntry_patientId_idx" ON "FinancialEntry"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialSettlement_idempotencyKey_key" ON "FinancialSettlement"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinancialSettlement_entryId_createdAt_idx" ON "FinancialSettlement"("entryId", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialSettlement_settlementDate_idx" ON "FinancialSettlement"("settlementDate");

-- CreateIndex
CREATE INDEX "FinancialSettlement_reversedSettlementId_idx" ON "FinancialSettlement"("reversedSettlementId");

-- AddForeignKey
ALTER TABLE "FinancialEntry" ADD CONSTRAINT "FinancialEntry_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialEntry" ADD CONSTRAINT "FinancialEntry_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialEntry" ADD CONSTRAINT "FinancialEntry_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialEntry" ADD CONSTRAINT "FinancialEntry_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialEntry" ADD CONSTRAINT "FinancialEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialSettlement" ADD CONSTRAINT "FinancialSettlement_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "FinancialEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialSettlement" ADD CONSTRAINT "FinancialSettlement_reversedSettlementId_fkey" FOREIGN KEY ("reversedSettlementId") REFERENCES "FinancialSettlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialSettlement" ADD CONSTRAINT "FinancialSettlement_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
