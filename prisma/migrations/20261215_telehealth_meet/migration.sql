ALTER TABLE "ConsultationBooking" ADD COLUMN IF NOT EXISTS "meetUrl" TEXT;
ALTER TABLE "ConsultationBooking" ADD COLUMN IF NOT EXISTS "doctorStartedAt" TIMESTAMP(3);
ALTER TABLE "ConsultationBooking" ADD COLUMN IF NOT EXISTS "memberJoinedAt" TIMESTAMP(3);
ALTER TABLE "ConsultationBooking" ADD COLUMN IF NOT EXISTS "recordingConsentAt" TIMESTAMP(3);
