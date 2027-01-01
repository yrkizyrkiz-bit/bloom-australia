-- Link each consult to the Health Check cycle and the George report it presented.
ALTER TABLE "ConsultationBooking" ADD COLUMN IF NOT EXISTS "healthCheckId" TEXT;
ALTER TABLE "ConsultationBooking" ADD COLUMN IF NOT EXISTS "wholeHealthHistoryId" TEXT;

CREATE INDEX IF NOT EXISTS "ConsultationBooking_healthCheckId_idx" ON "ConsultationBooking"("healthCheckId");
CREATE INDEX IF NOT EXISTS "ConsultationBooking_wholeHealthHistoryId_idx" ON "ConsultationBooking"("wholeHealthHistoryId");

CREATE UNIQUE INDEX IF NOT EXISTS "HealthCheck_userId_resultDateKey_key"
  ON "HealthCheck"("userId", "resultDateKey")
  WHERE "resultDateKey" IS NOT NULL;
