-- VALD test reports on a member's file. Adds one table and changes no existing table.
CREATE TABLE IF NOT EXISTS "ValdReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reportDate" TIMESTAMP(3) NOT NULL,
    "report" JSONB NOT NULL,
    "files" JSONB,
    "importedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ValdReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ValdReport_userId_reportDate_key" ON "ValdReport"("userId", "reportDate");
CREATE INDEX IF NOT EXISTS "ValdReport_userId_idx" ON "ValdReport"("userId");

ALTER TABLE "ValdReport" DROP CONSTRAINT IF EXISTS "ValdReport_userId_fkey";
ALTER TABLE "ValdReport" ADD CONSTRAINT "ValdReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
