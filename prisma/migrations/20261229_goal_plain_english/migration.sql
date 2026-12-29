-- Plain-English goal sentence for the Home Goals card.
ALTER TABLE "HealthGoal" ADD COLUMN IF NOT EXISTS "plainEnglish" TEXT;
