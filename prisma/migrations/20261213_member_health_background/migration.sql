-- One current health background and declaration per member.
-- Quiz and intake tables are left unchanged.
CREATE TABLE IF NOT EXISTS "MemberHealthBackground" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ethnicity" TEXT,
    "countryOfBirth" TEXT,
    "occupation" TEXT,
    "healthGoals" TEXT,
    "healthConcerns" TEXT,
    "allergies" BOOLEAN,
    "allergiesDetails" TEXT,
    "conditions" BOOLEAN,
    "conditionsDetails" TEXT,
    "medications" BOOLEAN,
    "medicationsDetails" TEXT,
    "specialistCare" BOOLEAN,
    "specialistCareDetails" TEXT,
    "familyHistory" BOOLEAN,
    "familyHistoryDetails" TEXT,
    "otherNames" BOOLEAN,
    "otherNamesDetails" TEXT,
    "emergencyName" TEXT,
    "emergencyPhone" TEXT,
    "emergencyRelation" TEXT,
    "prefilledAt" TIMESTAMP(3),
    "prefilledFrom" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberHealthBackground_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MemberHealthBackground_userId_key" ON "MemberHealthBackground"("userId");
CREATE INDEX IF NOT EXISTS "MemberHealthBackground_userId_idx" ON "MemberHealthBackground"("userId");

ALTER TABLE "MemberHealthBackground" DROP CONSTRAINT IF EXISTS "MemberHealthBackground_userId_fkey";
ALTER TABLE "MemberHealthBackground" ADD CONSTRAINT "MemberHealthBackground_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
