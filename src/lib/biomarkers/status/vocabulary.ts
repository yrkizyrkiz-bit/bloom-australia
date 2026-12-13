/**
 * The one status vocabulary shown to members.
 *
 * Four statuses, and nothing else. "Not tested" is a coverage state and
 * urgency is a separate clinical flag; neither is a status.
 */

export const MEMBER_STATUSES = [
  "optimal",
  "suboptimal",
  "out_of_range",
  "unclassified",
] as const;

export type MemberStatus = (typeof MEMBER_STATUSES)[number];

/** Statuses a range segment can carry. A value with no segments is unclassified. */
export type SegmentStatus = Exclude<MemberStatus, "unclassified">;

/**
 * Clinical urgency, kept apart from status so that words like "Critical"
 * never appear as a status badge.
 */
export type Urgency = "none" | "prompt_review";

export const STATUS_LABEL: Record<MemberStatus, string> = {
  optimal: "Optimal",
  suboptimal: "Suboptimal",
  out_of_range: "Out of range",
  unclassified: "Unclassified",
};

export const STATUS_MEANING: Record<MemberStatus, string> = {
  optimal: "Your result sits in the optimal range.",
  suboptimal: "Your result is acceptable, but not ideal.",
  out_of_range: "Your result is outside the reference range.",
  unclassified: "We have a result, but no range is defined for this marker yet.",
};

export const NOT_TESTED_LABEL = "Not tested";
export const URGENCY_LABEL = "Needs prompt review";

/** Display order, most important first. */
export const STATUS_PRIORITY: Record<MemberStatus, number> = {
  out_of_range: 0,
  suboptimal: 1,
  optimal: 2,
  unclassified: 3,
};

const LEGACY_STATUS_MAP: Record<string, MemberStatus> = {
  // optimal
  optimal: "optimal",
  "looking good": "optimal",
  "still optimal": "optimal",
  // suboptimal
  suboptimal: "suboptimal",
  normal: "suboptimal",
  "in range": "suboptimal",
  "still normal": "suboptimal",
  "look out": "suboptimal",
  borderline: "suboptimal",
  // out of range
  "out of range": "out_of_range",
  attention: "out_of_range",
  "needs attention": "out_of_range",
  flagged: "out_of_range",
  critical: "out_of_range",
  immediate: "out_of_range",
  low: "out_of_range",
  high: "out_of_range",
  "critical low": "out_of_range",
  "critical high": "out_of_range",
  // unclassified
  unclassified: "unclassified",
};

/**
 * Map any status word the portal has ever used onto the four-status enum.
 * Unknown or missing input is unclassified, never silently "fine".
 */
export function toMemberStatus(legacy: string | null | undefined): MemberStatus {
  if (typeof legacy !== "string") return "unclassified";
  const key = legacy.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  return LEGACY_STATUS_MAP[key] ?? "unclassified";
}

export function isMemberStatus(value: unknown): value is MemberStatus {
  return typeof value === "string" && (MEMBER_STATUSES as readonly string[]).includes(value);
}

export function getStatusLabel(status: MemberStatus): string {
  return STATUS_LABEL[status];
}

export type Sex = "male" | "female";

/**
 * The portal has always treated anything other than female as male when
 * choosing a range table. Kept here so every surface makes the same choice.
 */
export function normaliseSex(input: string | null | undefined): Sex {
  if (typeof input !== "string") return "male";
  const value = input.trim().toLowerCase();
  return value === "female" || value === "f" ? "female" : "male";
}
