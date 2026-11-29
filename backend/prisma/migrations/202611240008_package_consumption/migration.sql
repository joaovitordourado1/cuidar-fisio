-- CreateEnum
CREATE TYPE "PackageCoverageType" AS ENUM ('PRIVATE', 'HEALTH_PLAN');

-- CreateEnum
CREATE TYPE "PackageConsumptionReason" AS ENUM ('COMPLETED_ATTENDANCE', 'UNNOTIFIED_HEALTH_PLAN_ABSENCE');

-- AlterTable
ALTER TABLE "Package"
ADD COLUMN "coverageType" "PackageCoverageType" NOT NULL DEFAULT 'PRIVATE',
ADD COLUMN "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD CONSTRAINT "Package_totalSessions_check" CHECK ("totalSessions" > 0);

-- CreateTable
CREATE TABLE "PackageConsumption" (
    "id" UUID NOT NULL,
    "packageId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "reason" "PackageConsumptionReason" NOT NULL,
    "recordedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PackageConsumption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PackageConsumption_sessionId_key" ON "PackageConsumption"("sessionId");

-- CreateIndex
CREATE INDEX "PackageConsumption_packageId_createdAt_idx" ON "PackageConsumption"("packageId", "createdAt");

-- AddForeignKey
ALTER TABLE "PackageConsumption" ADD CONSTRAINT "PackageConsumption_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageConsumption" ADD CONSTRAINT "PackageConsumption_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageConsumption" ADD CONSTRAINT "PackageConsumption_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
