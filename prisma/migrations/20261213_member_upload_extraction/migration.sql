-- Draft reading on a member upload. Not a biomarker result, and not shown until a person confirms it.
ALTER TABLE "MemberUpload" ADD COLUMN IF NOT EXISTS "extraction" JSONB;
ALTER TABLE "MemberUpload" ADD COLUMN IF NOT EXISTS "extractedAt" TIMESTAMP(3);
