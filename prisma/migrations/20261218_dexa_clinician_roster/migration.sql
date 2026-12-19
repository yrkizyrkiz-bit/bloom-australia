-- DEXA clinician calendar staff type on doctor roster availability
CREATE TYPE "RosterStaffType" AS ENUM ('DOCTOR', 'DEXA_CLINICIAN');

ALTER TABLE "DoctorAvailability"
ADD COLUMN "staffType" "RosterStaffType" NOT NULL DEFAULT 'DOCTOR';

CREATE INDEX "DoctorAvailability_staffType_idx" ON "DoctorAvailability"("staffType");
