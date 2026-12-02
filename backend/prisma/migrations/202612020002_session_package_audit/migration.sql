CREATE TABLE "SessionPackageChange" (
  "id" UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "previousPackageId" UUID,
  "newPackageId" UUID,
  "reason" TEXT,
  "changedById" UUID NOT NULL,
  "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SessionPackageChange_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SessionPackageChange_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SessionPackageChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "SessionPackageChange_sessionId_changedAt_idx" ON "SessionPackageChange"("sessionId", "changedAt");
