-- AlterTable
ALTER TABLE "Session"
ADD COLUMN "statusUpdatedAt" TIMESTAMPTZ(3),
ADD COLUMN "statusUpdatedById" UUID;

-- CreateTable
CREATE TABLE "SessionStatusChange" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "previousStatus" "SessionStatus",
    "newStatus" "SessionStatus" NOT NULL,
    "changedById" UUID NOT NULL,
    "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SessionStatusChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SessionStatusChange_sessionId_changedAt_idx" ON "SessionStatusChange"("sessionId", "changedAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_statusUpdatedById_fkey" FOREIGN KEY ("statusUpdatedById") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionStatusChange" ADD CONSTRAINT "SessionStatusChange_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionStatusChange" ADD CONSTRAINT "SessionStatusChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
