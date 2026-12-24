-- DEXA analysis report: publish state, stored draft, editable ranges.
ALTER TABLE "DexaScan" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'published';
ALTER TABLE "DexaScan" ADD COLUMN IF NOT EXISTS "analysis" JSONB;
ALTER TABLE "DexaScan" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
ALTER TABLE "DexaScan" ADD COLUMN IF NOT EXISTS "reviewerId" TEXT;

UPDATE "DexaScan" SET "publishedAt" = "createdAt" WHERE "publishedAt" IS NULL AND "state" = 'published';

CREATE INDEX IF NOT EXISTS "DexaScan_userId_state_idx" ON "DexaScan"("userId", "state");

CREATE TABLE IF NOT EXISTS "DexaReferenceRange" (
    "id" TEXT NOT NULL,
    "metricKey" TEXT NOT NULL,
    "sex" TEXT NOT NULL,
    "ageMin" INTEGER NOT NULL,
    "ageMax" INTEGER NOT NULL,
    "segments" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "DexaReferenceRange_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DexaReferenceRange_metricKey_sex_ageMin_ageMax_key"
  ON "DexaReferenceRange"("metricKey", "sex", "ageMin", "ageMax");
CREATE INDEX IF NOT EXISTS "DexaReferenceRange_metricKey_idx" ON "DexaReferenceRange"("metricKey");

CREATE TABLE IF NOT EXISTS "DexaClinicalConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "proteinGPerKg" DOUBLE PRECISION NOT NULL DEFAULT 1.6,
    "cardioMinPerWeek" INTEGER NOT NULL DEFAULT 150,
    "calciumMgPerDay" INTEGER NOT NULL DEFAULT 1000,
    "vitaminDIuPerDay" INTEGER NOT NULL DEFAULT 1000,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "DexaClinicalConfig_pkey" PRIMARY KEY ("id")
);
