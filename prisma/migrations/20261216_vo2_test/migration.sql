-- VO2 max tests on a member's file. Adds one table and changes no existing table.
CREATE TABLE IF NOT EXISTS "Vo2Test" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "testedAt" TIMESTAMP(3) NOT NULL,
    "report" JSONB NOT NULL,
    "files" JSONB,
    "importedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vo2Test_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Vo2Test_userId_testedAt_key" ON "Vo2Test"("userId", "testedAt");
CREATE INDEX IF NOT EXISTS "Vo2Test_userId_idx" ON "Vo2Test"("userId");

ALTER TABLE "Vo2Test" DROP CONSTRAINT IF EXISTS "Vo2Test_userId_fkey";
ALTER TABLE "Vo2Test" ADD CONSTRAINT "Vo2Test_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
