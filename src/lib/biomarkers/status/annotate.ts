import { evaluateMarker } from "./marker-status";
import type { MemberStatus, Sex, Urgency } from "./vocabulary";

export type LegacyStatusEnum = "OPTIMAL" | "NORMAL" | "OUT_OF_RANGE" | "CRITICAL";

/**
 * Express a member status in the stored three-word enum that older pages
 * still read. "CRITICAL" is never produced: urgency is a separate flag.
 * An unclassified result keeps whatever was stored.
 */
export function toLegacyStatusEnum(status: MemberStatus, stored: string): string {
  switch (status) {
    case "optimal":
      return "OPTIMAL";
    case "suboptimal":
      return "NORMAL";
    case "out_of_range":
      return "OUT_OF_RANGE";
    default:
      return stored;
  }
}

export interface ResultAnnotation {
  /** Value exactly as stored, before unit normalisation. */
  rawValue: number;
  unitConverted: boolean;
  memberStatus: MemberStatus;
  urgency: Urgency;
}

/**
 * Stamp one stored result with the single status function's answer, so a
 * page that reads `status` or `value` straight off the row cannot disagree
 * with the summary.
 *
 * Markers outside the catalogue are returned untouched apart from the
 * annotation fields.
 */
export function annotateResultRow<
  T extends { biomarkerId: string; value: number; status: string },
>(row: T, sex: Sex | string | null | undefined): T & ResultAnnotation {
  const evaluation = evaluateMarker(row.biomarkerId, row.value, sex);
  if (!evaluation.inCatalogue) {
    return {
      ...row,
      rawValue: row.value,
      unitConverted: false,
      memberStatus: "unclassified",
      urgency: "none",
    };
  }
  return {
    ...row,
    value: evaluation.value,
    status: toLegacyStatusEnum(evaluation.status, row.status),
    rawValue: evaluation.rawValue,
    unitConverted: evaluation.unitConverted,
    memberStatus: evaluation.status,
    urgency: evaluation.urgency,
  };
}

/**
 * Status for staff tools, in the enum the database stores.
 *
 * Same ranges and same function as the member portal. The only difference
 * is the fourth word: a result that needs prompt review is "CRITICAL", the
 * word clinicians and the stored data already use, where the member sees
 * "Out of range" with a separate "Needs prompt review" line.
 *
 * Returns null when the marker is outside the catalogue or cannot be
 * classified, so the caller can fall back to the marker's own definition.
 */
export function staffStatusForMarker(
  biomarkerId: string,
  value: number,
  sex: Sex | string | null | undefined
): LegacyStatusEnum | null {
  const evaluation = evaluateMarker(biomarkerId, value, sex);
  if (!evaluation.inCatalogue) return null;
  switch (evaluation.status) {
    case "optimal":
      return "OPTIMAL";
    case "suboptimal":
      return "NORMAL";
    case "out_of_range":
      return evaluation.urgency === "prompt_review" ? "CRITICAL" : "OUT_OF_RANGE";
    default:
      return null;
  }
}

/** Lower-case form of `staffStatusForMarker`, as the health score maths reads it. */
export type ScoringStatus = "optimal" | "normal" | "out_of_range" | "critical";

export function scoringStatusForMarker(
  biomarkerId: string,
  value: number,
  sex: Sex | string | null | undefined
): ScoringStatus | null {
  const status = staffStatusForMarker(biomarkerId, value, sex);
  return status ? (status.toLowerCase() as ScoringStatus) : null;
}

/** A stored result as staff tools should show it: unified status, value in the standard unit. */
export interface StaffResultAnnotation {
  /** Value exactly as stored, before unit normalisation. */
  rawValue: number;
  unitConverted: boolean;
  /** The member-facing status for the same result; null outside the catalogue. */
  memberStatus: MemberStatus | null;
  urgency: Urgency;
  /** "low" or "high" when the result sits outside the optimal band. */
  direction: "low" | "high" | null;
}

/**
 * Stamp a stored result for a staff view. `fallbackStatus` is used only for
 * markers the catalogue does not cover.
 */
export function annotateResultRowForStaff<T extends { biomarkerId: string; value: number }>(
  row: T,
  sex: Sex | string | null | undefined,
  fallbackStatus: string
): T & StaffResultAnnotation & { status: string } {
  const evaluation = evaluateMarker(row.biomarkerId, row.value, sex);
  const unified = staffStatusForMarker(row.biomarkerId, row.value, sex);
  if (!evaluation.inCatalogue || !unified) {
    return {
      ...row,
      status: fallbackStatus,
      rawValue: row.value,
      unitConverted: false,
      memberStatus: null,
      urgency: "none",
      direction: null,
    };
  }
  return {
    ...row,
    value: evaluation.value,
    status: unified,
    rawValue: evaluation.rawValue,
    unitConverted: evaluation.unitConverted,
    memberStatus: evaluation.status,
    urgency: evaluation.urgency,
    direction: evaluation.direction,
  };
}

export function annotateResultRows<
  T extends { biomarkerId: string; value: number; status: string },
>(rows: readonly T[], sex: Sex | string | null | undefined): Array<T & ResultAnnotation> {
  return rows.map((row) => annotateResultRow(row, sex));
}
