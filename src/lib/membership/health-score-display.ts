import type { EntitlementState } from "@/lib/membership/biomarker-readiness";
import type { HealthScore } from "@/types";

/** Markers behind the score: every category's optimal, suboptimal and out-of-range results. */
export function countHealthScoreBiomarkers(healthScore: HealthScore): number {
  return healthScore.categories.reduce(
    (acc, c) => acc + c.optimal + c.normal + c.outOfRange,
    0
  );
}

/**
 * What the Overview Biological Age card shows instead of an age, or null
 * when the age should be shown. The portal's own state wins (locked,
 * inactive, pending, partial); beyond that, a card with no age or no
 * chronological age to compare against shows "not available", never a blank.
 */
export function biologicalAgeCardState(
  healthScore: { biologicalAge?: number | null; chronologicalAge?: number | null },
  portalState?: EntitlementState | null
): EntitlementState | null {
  if (portalState && portalState !== "ready") return portalState;
  const hasAge =
    typeof healthScore.biologicalAge === "number" &&
    Number.isFinite(healthScore.biologicalAge) &&
    healthScore.biologicalAge > 0;
  const hasChronological =
    typeof healthScore.chronologicalAge === "number" &&
    Number.isFinite(healthScore.chronologicalAge) &&
    healthScore.chronologicalAge > 0;
  return hasAge && hasChronological ? null : "partial";
}

/**
 * What the Overview Health Score card shows instead of a number, or null
 * when the number should be shown.
 *
 * Health Score is included for every member, so it is never shown as locked
 * or inactive: only missing results or thin coverage can hide the number.
 * A zero-score empty panel is never "Needs Attention"; it means results have
 * not been uploaded yet.
 */
export function resolveHealthScoreDisplayState(
  healthScore: HealthScore,
  insightState?: EntitlementState | null
): "pending_results" | "partial" | null {
  if (countHealthScoreBiomarkers(healthScore) === 0) return "pending_results";
  if (insightState === "pending_results" || insightState === "partial") return insightState;
  return null;
}
