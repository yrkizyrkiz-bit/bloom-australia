/**
 * Turn the admin blood-test reader's draft into the fields we keep for review.
 * Patient names are dropped. Nothing here is written to biomarker results.
 */
import {
  BLOOD_TEST_MAX_IMAGE_BYTES,
  BLOOD_TEST_MAX_PDF_BYTES,
} from "@/lib/blood-test/parse-document";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface ReviewBiomarker {
  biomarkerId: string;
  name: string | null;
  value: number;
  unit: string | null;
  confidence: number | null;
  testDate: string | null;
  isHistorical: boolean;
  flag: string | null;
}

export interface ReviewDraft {
  labName: string | null;
  testDates: string[];
  biomarkers: ReviewBiomarker[];
}

/** Same size caps as the admin upload. Larger files are stored and left for a person. */
export function canReadAutomatically(contentType: string, byteSize: number): boolean {
  if (contentType === "application/pdf") return byteSize > 0 && byteSize <= BLOOD_TEST_MAX_PDF_BYTES;
  if (contentType === "image/jpeg" || contentType === "image/png") {
    return byteSize > 0 && byteSize <= BLOOD_TEST_MAX_IMAGE_BYTES;
  }
  return false;
}

export function reviewDraftFromParse(data: unknown): ReviewDraft | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  if (!Array.isArray(record.biomarkers)) return null;

  const biomarkers: ReviewBiomarker[] = [];
  for (const item of record.biomarkers) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.biomarkerId !== "string" || !row.biomarkerId) continue;
    if (typeof row.value !== "number" || !Number.isFinite(row.value)) continue;
    biomarkers.push({
      biomarkerId: row.biomarkerId.slice(0, 80),
      name: typeof row.name === "string" ? row.name.slice(0, 160) : null,
      value: row.value,
      unit: typeof row.unit === "string" ? row.unit.slice(0, 40) : null,
      confidence: typeof row.confidence === "number" && Number.isFinite(row.confidence) ? row.confidence : null,
      testDate: typeof row.testDate === "string" && DAY.test(row.testDate) ? row.testDate : null,
      isHistorical: row.isHistorical === true,
      flag: typeof row.flag === "string" ? row.flag.slice(0, 20) : null,
    });
  }
  if (biomarkers.length === 0) return null;

  const testDates = Array.isArray(record.testDates)
    ? record.testDates.filter((day): day is string => typeof day === "string" && DAY.test(day))
    : [];
  const lab = typeof record.labName === "string" ? record.labName.trim().slice(0, 160) : "";
  return {
    labName: lab || null,
    testDates,
    biomarkers,
  };
}

export function reviewDateFromKey(key: string | undefined): Date | null {
  if (!key || !DAY.test(key)) return null;
  const parsed = new Date(`${key}T12:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
