-- Health Check records created at purchase. Each cycle can link to one dated blood test.
CREATE TABLE IF NOT EXISTS "HealthCheck" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purchasedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "packageName" TEXT NOT NULL DEFAULT 'Sanative Health Check',
    "resultDateKey" TEXT,
    "testedAt" TIMESTAMP(3),
    "labReportId" TEXT,
    "doctorReportHistoryId" TEXT,
    "doctorReportApprovedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthCheck_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HealthCheck_userId_idx" ON "HealthCheck"("userId");
CREATE INDEX IF NOT EXISTS "HealthCheck_userId_purchasedAt_idx" ON "HealthCheck"("userId", "purchasedAt");
CREATE INDEX IF NOT EXISTS "HealthCheck_userId_resultDateKey_idx" ON "HealthCheck"("userId", "resultDateKey");

ALTER TABLE "HealthCheck" DROP CONSTRAINT IF EXISTS "HealthCheck_userId_fkey";
ALTER TABLE "HealthCheck" ADD CONSTRAINT "HealthCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
