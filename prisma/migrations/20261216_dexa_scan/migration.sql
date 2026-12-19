-- One DEXA scan per member per scan day, imported by staff from the provider's report.
-- No existing table is changed.
CREATE TABLE IF NOT EXISTS "DexaScan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scanDate" TIMESTAMP(3) NOT NULL,
    "provider" TEXT,
    "device" TEXT,
    "report" JSONB NOT NULL,
    "files" JSONB,
    "importedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DexaScan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DexaScan_userId_scanDate_key" ON "DexaScan"("userId", "scanDate");
CREATE INDEX IF NOT EXISTS "DexaScan_userId_idx" ON "DexaScan"("userId");

ALTER TABLE "DexaScan" DROP CONSTRAINT IF EXISTS "DexaScan_userId_fkey";
ALTER TABLE "DexaScan" ADD CONSTRAINT "DexaScan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
