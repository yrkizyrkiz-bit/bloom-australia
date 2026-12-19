-- Shared gym / DEXA clinic locations for member records and clinician availability.
CREATE TABLE IF NOT EXISTS "GymLocation" (
  "id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GymLocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GymLocation_label_key" ON "GymLocation"("label");

INSERT INTO "GymLocation" ("id", "label", "sortOrder", "active", "createdAt", "updatedAt")
VALUES
  ('SYD_BONDI_JUNCTION', 'Syd - Bondi Junction', 1, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('SYD_WYNYARD', 'Syd - Wynyard', 2, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO UPDATE
SET "label" = EXCLUDED."label",
    "sortOrder" = EXCLUDED."sortOrder",
    "active" = true,
    "updatedAt" = CURRENT_TIMESTAMP;
