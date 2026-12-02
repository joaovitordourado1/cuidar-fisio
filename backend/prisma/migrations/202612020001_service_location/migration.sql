CREATE TYPE "ServiceLocation" AS ENUM ('CLINIC', 'HOME');
ALTER TABLE "Session" ADD COLUMN "serviceLocation" "ServiceLocation";
ALTER TABLE "SessionSeries" ADD COLUMN "serviceLocation" "ServiceLocation";
