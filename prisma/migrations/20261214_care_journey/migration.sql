-- Health-check care plan. Draft and live steps live in one table.
-- Program journey status is unchanged.

DO $$ BEGIN
  CREATE TYPE "CareJourneyLane" AS ENUM ('DRAFT', 'LIVE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CareJourneyStepType" AS ENUM (
    'ONBOARDING',
    'MEET_DOCTOR',
    'BLOOD_DRAW',
    'BIOMARKER_INSIGHTS',
    'DOCTOR_CONSULT',
    'ACTION_PLAN',
    'CUSTOM'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CareJourneyStepState" AS ENUM ('UPCOMING', 'CURRENT', 'DONE', 'SKIPPED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "CareJourney" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "publishedAt" TIMESTAMP(3),
  "lastDraftBy" TEXT,
  "lastPublishedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CareJourney_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CareJourney_userId_key" ON "CareJourney"("userId");
CREATE INDEX IF NOT EXISTS "CareJourney_userId_idx" ON "CareJourney"("userId");

ALTER TABLE "CareJourney" DROP CONSTRAINT IF EXISTS "CareJourney_userId_fkey";
ALTER TABLE "CareJourney"
  ADD CONSTRAINT "CareJourney_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "CareJourneyStep" (
  "id" TEXT NOT NULL,
  "journeyId" TEXT NOT NULL,
  "lane" "CareJourneyLane" NOT NULL,
  "position" INTEGER NOT NULL,
  "stepType" "CareJourneyStepType" NOT NULL,
  "title" TEXT NOT NULL,
  "note" TEXT,
  "state" "CareJourneyStepState" NOT NULL DEFAULT 'UPCOMING',
  "serviceIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CareJourneyStep_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "CareJourneyStep_journeyId_lane_idx" ON "CareJourneyStep"("journeyId", "lane");

ALTER TABLE "CareJourneyStep" DROP CONSTRAINT IF EXISTS "CareJourneyStep_journeyId_fkey";
ALTER TABLE "CareJourneyStep"
  ADD CONSTRAINT "CareJourneyStep_journeyId_fkey"
  FOREIGN KEY ("journeyId") REFERENCES "CareJourney"("id") ON DELETE CASCADE ON UPDATE CASCADE;
