import type { BiomarkerStatus } from "@prisma/client";
import { staffStatusForMarker } from "@/lib/biomarkers/status/annotate";

export interface BiomarkerRangeJson {
  low: number;
  optimal_low: number;
  optimal_high: number;
  high: number;
  unit?: string;
}

export type BiomarkerDefForStatus = {
  maleRanges: unknown;
  femaleRanges: unknown;
};

/**
 * Status for a result, as stored and as staff tools show it.
 *
 * One source of truth: the same ranges and the same function the member
 * portal uses (`evaluateMarker`). The marker's database definition is only
 * consulted for a marker the catalogue does not cover.
 */
export function resolveBiomarkerStatus(
  biomarkerId: string,
  value: number,
  biomarkerDef: BiomarkerDefForStatus | null | undefined,
  gender: string | null | undefined
): BiomarkerStatus {
  const unified = staffStatusForMarker(biomarkerId, value, gender);
  if (unified) return unified;
  return calculateBiomarkerStatus(value, biomarkerDef, String(gender ?? "").toUpperCase());
}

/**
 * Classify a lab value against a marker's database definition.
 *
 * Fallback only. Call `resolveBiomarkerStatus`, which uses the shared range
 * table first.
 */
export function calculateBiomarkerStatus(
  value: number,
  biomarkerDef: BiomarkerDefForStatus | null | undefined,
  gender: string
): BiomarkerStatus {
  if (!biomarkerDef) return "NORMAL";

  const ranges =
    gender === "FEMALE" ? biomarkerDef.femaleRanges : biomarkerDef.maleRanges;
  if (!ranges) return "NORMAL";

  let rangeData: BiomarkerRangeJson;
  try {
    rangeData =
      typeof ranges === "string"
        ? (JSON.parse(ranges) as BiomarkerRangeJson)
        : (ranges as BiomarkerRangeJson);
  } catch {
    return "NORMAL";
  }

  const { low, optimal_low, optimal_high, high } = rangeData;
  if (
    [low, optimal_low, optimal_high, high].some(
      (n) => typeof n !== "number" || Number.isNaN(n)
    )
  ) {
    return "NORMAL";
  }

  if (value >= optimal_low && value <= optimal_high) return "OPTIMAL";
  if (value >= low && value <= high) return "NORMAL";
  if (value < low * 0.8 || value > high * 1.2) return "CRITICAL";
  return "OUT_OF_RANGE";
}

/**
 * Status word for staff tools. The same words the member sees, so staff and
 * member describe a result the same way. A CRITICAL result is "Out of
 * range"; show `BIOMARKER_PROMPT_REVIEW_LABEL` beside it.
 */
export function getBiomarkerStatusLabel(status: string): string {
  switch (status.toUpperCase()) {
    case "OPTIMAL":
      return "Optimal";
    case "NORMAL":
      return "Suboptimal";
    case "OUT_OF_RANGE":
    case "CRITICAL":
      return "Out of range";
    default:
      return status;
  }
}

/** Shown beside a CRITICAL result. Same wording as the member portal. */
export const BIOMARKER_PROMPT_REVIEW_LABEL = "Needs prompt review";

export function biomarkerNeedsPromptReview(status: string): boolean {
  return status.toUpperCase() === "CRITICAL";
}

/** Badge classes from globals.css, same as member biomarker section. */
export function getBiomarkerStatusBadgeClass(status: string): string {
  switch (status.toUpperCase()) {
    case "OPTIMAL":
      return "status-optimal";
    case "NORMAL":
      return "status-normal";
    case "OUT_OF_RANGE":
      return "status-out-of-range";
    case "CRITICAL":
      return "status-critical";
    default:
      return "";
  }
}

export function getBiomarkerStatusDotClass(status: string): string {
  switch (status.toUpperCase()) {
    case "OPTIMAL":
      return "status-dot-optimal";
    case "NORMAL":
      return "status-dot-normal";
    case "OUT_OF_RANGE":
      return "status-dot-out-of-range";
    case "CRITICAL":
      return "status-dot-critical";
    default:
      return "bg-gray-400";
  }
}

export function getBiomarkerStatusRowClass(status: string): string {
  switch (status.toUpperCase()) {
    case "OPTIMAL":
      return "border-green-500/30 bg-green-500/5";
    case "NORMAL":
      return "border-yellow-500/30 bg-yellow-500/5";
    case "OUT_OF_RANGE":
      return "border-orange-500/30 bg-orange-500/5";
    case "CRITICAL":
      return "border-red-500/30 bg-red-500/5";
    default:
      return "border-border bg-card";
  }
}
