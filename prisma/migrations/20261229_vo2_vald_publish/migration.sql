-- VO2 and VALD publish state. Existing rows stay published so current member results remain visible.
ALTER TABLE "Vo2Test" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'published';
ALTER TABLE "Vo2Test" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
ALTER TABLE "Vo2Test" ADD COLUMN IF NOT EXISTS "reviewerId" TEXT;

UPDATE "Vo2Test" SET "publishedAt" = "createdAt" WHERE "publishedAt" IS NULL AND "state" = 'published';

CREATE INDEX IF NOT EXISTS "Vo2Test_userId_state_idx" ON "Vo2Test"("userId", "state");

ALTER TABLE "ValdReport" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'published';
ALTER TABLE "ValdReport" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
ALTER TABLE "ValdReport" ADD COLUMN IF NOT EXISTS "reviewerId" TEXT;

UPDATE "ValdReport" SET "publishedAt" = "createdAt" WHERE "publishedAt" IS NULL AND "state" = 'published';

CREATE INDEX IF NOT EXISTS "ValdReport_userId_state_idx" ON "ValdReport"("userId", "state");
