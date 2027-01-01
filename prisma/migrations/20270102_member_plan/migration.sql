-- Which package a member is on for a 12-month access period.
-- History is kept: a later change supersedes the earlier row instead of editing it.
-- Access is still decided by the MEMBERSHIP entitlement. Safe to run twice.
CREATE TABLE IF NOT EXISTS "MemberPlan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tier" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accessEndsAt" TIMESTAMP(3),
    "source" TEXT NOT NULL,
    "upgradedFromTier" TEXT,
    "paymentIntentId" TEXT,
    "supersededAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberPlan_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "MemberPlan_userId_idx" ON "MemberPlan"("userId");
CREATE INDEX IF NOT EXISTS "MemberPlan_userId_supersededAt_idx" ON "MemberPlan"("userId", "supersededAt");
CREATE UNIQUE INDEX IF NOT EXISTS "MemberPlan_paymentIntentId_key" ON "MemberPlan"("paymentIntentId");

ALTER TABLE "MemberPlan" DROP CONSTRAINT IF EXISTS "MemberPlan_userId_fkey";
ALTER TABLE "MemberPlan" ADD CONSTRAINT "MemberPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
