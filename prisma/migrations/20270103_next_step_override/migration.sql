-- A doctor's choice of what a member should do first, overriding the usual order.
-- History is kept: replacing or clearing sets "clearedAt" instead of deleting. Safe to run twice.
CREATE TABLE IF NOT EXISTS "NextStepOverride" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "leadKey" TEXT NOT NULL,
    "note" TEXT,
    "setByUserId" TEXT NOT NULL,
    "setByRole" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clearedAt" TIMESTAMP(3),
    "clearedByUserId" TEXT,

    CONSTRAINT "NextStepOverride_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "NextStepOverride_userId_idx" ON "NextStepOverride"("userId");
CREATE INDEX IF NOT EXISTS "NextStepOverride_userId_clearedAt_idx" ON "NextStepOverride"("userId", "clearedAt");

ALTER TABLE "NextStepOverride" DROP CONSTRAINT IF EXISTS "NextStepOverride_userId_fkey";
ALTER TABLE "NextStepOverride" ADD CONSTRAINT "NextStepOverride_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
