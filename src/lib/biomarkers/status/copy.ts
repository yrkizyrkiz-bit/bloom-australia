import type { MemberStatus } from "./vocabulary";

/**
 * One-line finding for a result. Derived from the status, so the headline in
 * a marker's detail view can never contradict its badge.
 */
export function memberResultHeadline(
  markerName: string,
  status: MemberStatus,
  direction: "low" | "high" | null
): string {
  const name = markerName.trim() || "result";
  switch (status) {
    case "optimal":
      return `Your ${name} is in the optimal range.`;
    case "suboptimal":
      if (direction === "high") return `Your ${name} is a little high: acceptable, but not ideal.`;
      if (direction === "low") return `Your ${name} is a little low: acceptable, but not ideal.`;
      return `Your ${name} is acceptable, but not ideal.`;
    case "out_of_range":
      if (direction === "high") return `Your ${name} is high and outside the reference range.`;
      if (direction === "low") return `Your ${name} is low and outside the reference range.`;
      return `Your ${name} is outside the reference range.`;
    default:
      return `We have your ${name} result, but no range is defined for it yet.`;
  }
}
