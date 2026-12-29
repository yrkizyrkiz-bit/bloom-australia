-- Paid flag for action-plan services. Existing journeys start unpaid until a payment is recorded.
ALTER TABLE "CareJourney" ADD COLUMN IF NOT EXISTS "paidServiceIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
