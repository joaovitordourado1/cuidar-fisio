-- Enable btree_gist for exclusion constraint combining UUID and tstzrange
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- AddCheckConstraint
ALTER TABLE "Session" ADD CONSTRAINT "Session_valid_interval_check" CHECK ("endsAt" > "startsAt");

-- AddExclusionConstraint: block overlapping sessions [startsAt, endsAt) for the same professional when not CANCELLED
ALTER TABLE "Session" ADD CONSTRAINT "Session_professionalId_interval_excl"
EXCLUDE USING gist (
    "professionalId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
) WHERE ("status" <> 'CANCELLED'::"SessionStatus");
