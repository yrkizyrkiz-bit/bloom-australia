-- A doctor's decision to file one result under a different check-up, or as an extra.
-- Filing is otherwise worked out from the results on file, so this table holds exceptions only.
-- History is kept: replacing or clearing sets "clearedAt" instead of deleting. Safe to run twice.
CREATE TABLE IF NOT EXISTS "CheckupOverride" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resultKind" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "note" TEXT,
    "setByUserId" TEXT NOT NULL,
    "setByRole" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clearedAt" TIMESTAMP(3),
    "clearedByUserId" TEXT,

    CONSTRAINT "CheckupOverride_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "CheckupOverride_userId_idx" ON "CheckupOverride"("userId");
CREATE INDEX IF NOT EXISTS "CheckupOverride_userId_clearedAt_idx" ON "CheckupOverride"("userId", "clearedAt");

ALTER TABLE "CheckupOverride" DROP CONSTRAINT IF EXISTS "CheckupOverride_userId_fkey";
ALTER TABLE "CheckupOverride" ADD CONSTRAINT "CheckupOverride_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
