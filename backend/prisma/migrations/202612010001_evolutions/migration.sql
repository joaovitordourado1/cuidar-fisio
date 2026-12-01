CREATE UNIQUE INDEX "Session_id_patientId_key" ON "Session"("id", "patientId");

CREATE TABLE "Evolution" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "evolutionDate" DATE NOT NULL,
    "notes" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Evolution_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Evolution_session_patient_fkey" FOREIGN KEY ("sessionId", "patientId") REFERENCES "Session"("id", "patientId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Evolution_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Evolution_patientId_evolutionDate_createdAt_id_idx" ON "Evolution"("patientId", "evolutionDate", "createdAt", "id");
CREATE INDEX "Evolution_sessionId_patientId_idx" ON "Evolution"("sessionId", "patientId");
