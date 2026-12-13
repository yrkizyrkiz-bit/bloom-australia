-- Member-uploaded records live in Cloudflare R2. These tables only store the index.
-- Conversation and inbox tables are ready for George. Cited-result chat stays off
-- until a clinician reviews the guardrails.

DO $$ BEGIN
  CREATE TYPE "MedicalRecordType" AS ENUM ('PATHOLOGY', 'IMAGING', 'IMMUNISATION', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "MemberUploadStatus" AS ENUM ('RECEIVED', 'EXTRACTING', 'PENDING_REVIEW', 'IMPORTED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ConversationMessageRole" AS ENUM ('MEMBER', 'GEORGE', 'CARE_TEAM');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ConversationFeedback" AS ENUM ('UP', 'DOWN');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "InboxItemKind" AS ENUM ('MESSAGE', 'REQUEST');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "InboxItemStatus" AS ENUM ('OPEN', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "MedicalRecord" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" "MedicalRecordType" NOT NULL DEFAULT 'OTHER',
  "title" TEXT NOT NULL,
  "provider" TEXT,
  "recordDate" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MedicalRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MedicalReport" (
  "id" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MedicalReport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MemberUpload" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "recordId" TEXT,
  "storageKey" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "recordType" "MedicalRecordType" NOT NULL DEFAULT 'OTHER',
  "provider" TEXT,
  "recordDate" TIMESTAMP(3),
  "status" "MemberUploadStatus" NOT NULL DEFAULT 'RECEIVED',
  "consentVersion" TEXT NOT NULL,
  "consentedAt" TIMESTAMP(3) NOT NULL,
  "failureReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MemberUpload_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Conversation" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "contextKind" TEXT,
  "contextRef" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ConversationMessage" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "role" "ConversationMessageRole" NOT NULL,
  "body" TEXT NOT NULL,
  "feedback" "ConversationFeedback",
  "suggestions" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConversationMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InboxItem" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" "InboxItemKind" NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT,
  "status" "InboxItemStatus" NOT NULL DEFAULT 'OPEN',
  "conversationId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InboxItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "MedicalRecord_userId_idx" ON "MedicalRecord"("userId");
CREATE INDEX IF NOT EXISTS "MedicalRecord_userId_type_idx" ON "MedicalRecord"("userId", "type");
CREATE UNIQUE INDEX IF NOT EXISTS "MedicalReport_storageKey_key" ON "MedicalReport"("storageKey");
CREATE INDEX IF NOT EXISTS "MedicalReport_recordId_idx" ON "MedicalReport"("recordId");
CREATE UNIQUE INDEX IF NOT EXISTS "MemberUpload_storageKey_key" ON "MemberUpload"("storageKey");
CREATE INDEX IF NOT EXISTS "MemberUpload_userId_idx" ON "MemberUpload"("userId");
CREATE INDEX IF NOT EXISTS "MemberUpload_status_idx" ON "MemberUpload"("status");
CREATE INDEX IF NOT EXISTS "Conversation_userId_lastMessageAt_idx" ON "Conversation"("userId", "lastMessageAt");
CREATE INDEX IF NOT EXISTS "ConversationMessage_conversationId_createdAt_idx" ON "ConversationMessage"("conversationId", "createdAt");
CREATE INDEX IF NOT EXISTS "InboxItem_userId_status_idx" ON "InboxItem"("userId", "status");
CREATE INDEX IF NOT EXISTS "InboxItem_kind_idx" ON "InboxItem"("kind");

DO $$ BEGIN
  ALTER TABLE "MedicalRecord" ADD CONSTRAINT "MedicalRecord_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MedicalReport" ADD CONSTRAINT "MedicalReport_recordId_fkey"
    FOREIGN KEY ("recordId") REFERENCES "MedicalRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MemberUpload" ADD CONSTRAINT "MemberUpload_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MemberUpload" ADD CONSTRAINT "MemberUpload_recordId_fkey"
    FOREIGN KEY ("recordId") REFERENCES "MedicalRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "InboxItem" ADD CONSTRAINT "InboxItem_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "InboxItem" ADD CONSTRAINT "InboxItem_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
