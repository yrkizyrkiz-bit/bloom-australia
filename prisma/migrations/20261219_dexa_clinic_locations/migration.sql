-- DEXA clinic sites on clinician availability, plus member gym defaults.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "virginActiveMember" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "gymLocation" TEXT;

ALTER TABLE "DoctorAvailability" ADD COLUMN IF NOT EXISTS "clinicLocation" TEXT;

UPDATE "DoctorAvailability"
SET "clinicLocation" = 'SYD_BONDI_JUNCTION'
WHERE "staffType" = 'DEXA_CLINICIAN' AND "clinicLocation" IS NULL;

CREATE INDEX IF NOT EXISTS "DoctorAvailability_clinicLocation_idx" ON "DoctorAvailability"("clinicLocation");
