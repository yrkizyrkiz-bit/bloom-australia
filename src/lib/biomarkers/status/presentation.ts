import type { MemberStatus } from "./vocabulary";

/*
 * Class names for each status. The colours themselves live in globals.css
 * (the .mstatus-* rules), so a status never picks up a one-off colour.
 *
 * The names are written out in full on purpose: Tailwind only keeps classes
 * it can find as whole strings in the source.
 */

const BADGE_CLASS: Record<MemberStatus, string> = {
  optimal: "mstatus-optimal",
  suboptimal: "mstatus-suboptimal",
  out_of_range: "mstatus-out-of-range",
  unclassified: "mstatus-unclassified",
};

const FILL_CLASS: Record<MemberStatus, string> = {
  optimal: "mstatus-fill-optimal",
  suboptimal: "mstatus-fill-suboptimal",
  out_of_range: "mstatus-fill-out-of-range",
  unclassified: "mstatus-fill-unclassified",
};

const TEXT_CLASS: Record<MemberStatus, string> = {
  optimal: "mstatus-text-optimal",
  suboptimal: "mstatus-text-suboptimal",
  out_of_range: "mstatus-text-out-of-range",
  unclassified: "mstatus-text-unclassified",
};

/** Tinted badge: border, pale background and dark text. */
export function statusBadgeClass(status: MemberStatus): string {
  return BADGE_CLASS[status];
}

/** Solid fill for dots, bar segments and markers. */
export function statusFillClass(status: MemberStatus): string {
  return FILL_CLASS[status];
}

/** Text colour for values and counts. */
export function statusTextClass(status: MemberStatus): string {
  return TEXT_CLASS[status];
}

export const NOT_TESTED_BADGE_CLASS = "mstatus-not-tested";

/** Hex colours for charts (SVG and canvas cannot use the CSS classes). */
export const STATUS_CHART_COLOR: Record<MemberStatus, string> = {
  optimal: "#10b981",
  suboptimal: "#fbbf24",
  out_of_range: "#ef4444",
  unclassified: "#94a3b8",
};
