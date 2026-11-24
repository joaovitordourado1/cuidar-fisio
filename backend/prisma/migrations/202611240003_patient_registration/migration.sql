-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "address" TEXT,
ADD COLUMN     "birthDate" DATE,
ADD COLUMN     "cpf" VARCHAR(11),
ADD COLUMN     "guardian" TEXT,
ADD COLUMN     "phone" VARCHAR(11);

-- CreateIndex
CREATE UNIQUE INDEX "Patient_cpf_key" ON "Patient"("cpf");
