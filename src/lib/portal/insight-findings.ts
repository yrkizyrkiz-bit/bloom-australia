/**
 * Insights as the Restore page: the member's results grouped into findings,
 * and where the doctor's review stands.
 *
 * Pure logic. Findings are built from the shared biomarker summary, the same
 * numbers Health shows, so the counts always agree. They are there from the
 * day results arrive; the doctor's report adds the explanation once approved.
 */
import type { BloodPanelCategoryKey } from "@/data/bloodPanelConfig";
import type { BiomarkerSummary, SummaryMarker } from "@/lib/biomarkers/status/summary";
import type { CareJourneyStepView } from "@/lib/portal/care-journey";
import { actionPlanName, planHref } from "@/lib/portal/loop-view";
import type { LoopRestoreStatus } from "@/lib/portal/member-loop";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { PLAN_TIER_LABEL, type PlanTier } from "@/lib/portal/plan-level";

/** How many marker names a finding lists before "and N more". */
export const FINDING_NAME_LIMIT = 4;

export type FindingStatus = "out_of_range" | "suboptimal";

export type InsightFinding = {
  /** Body system key, for example "heart". */
  key: BloodPanelCategoryKey;
  system: string;
  status: FindingStatus;
  count: number;
  /** True when a result in this finding is flagged for prompt review. */
  promptReview: boolean;
  /** For example "Heart Health: 3 results out of range". */
  title: string;
  /** For example "LDL cholesterol, ApoB, Triglycerides and 2 more". */
  markers: string;
  /** Opens Health at this body system. */
  href: string;
  /** How this compares with the previous blood test, for example "2 fewer than Thu 3 Sep 2026". Null with no earlier test. */
  change?: string | null;
};

export type InsightFindings = {
  panelDate: string | null;
  tested: number;
  outOfRange: InsightFinding[];
  suboptimal: InsightFinding[];
  outOfRangeCount: number;
  suboptimalCount: number;
  optimalCount: number;
  /** Body systems where every tested result is optimal. */
  optimalSystems: string[];
};

function listNames(names: readonly string[]): string {
  const shown = names.slice(0, FINDING_NAME_LIMIT);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

function findingTitle(system: string, status: FindingStatus, count: number): string {
  const noun = count === 1 ? "result" : "results";
  return status === "out_of_range"
    ? `${system}: ${count} ${noun} out of range`
    : `${system}: ${count} suboptimal ${noun}`;
}

/**
 * Group the latest panel into findings by body system.
 *
 * A marker listed under two systems is counted once, under the first, so the
 * findings add up to the totals on Health. Within a status, findings flagged
 * for prompt review come first, then the largest.
 */
export function buildInsightFindings(summary: BiomarkerSummary | null | undefined): InsightFindings | null {
  if (!summary || summary.counts.tested === 0) return null;

  const order = summary.categories.map((category) => category.key);
  const nameOf = new Map(summary.categories.map((category) => [category.key, category.name] as const));
  const groups = new Map<string, SummaryMarker[]>();
  const optimalOnly = new Map<BloodPanelCategoryKey, boolean>();

  const markers = Object.values(summary.markers).sort((a, b) => a.name.localeCompare(b.name));
  for (const marker of markers) {
    const key = marker.categories.find((category) => nameOf.has(category));
    if (!key) continue;
    if (marker.status !== "optimal") optimalOnly.set(key, false);
    else if (!optimalOnly.has(key)) optimalOnly.set(key, true);
    if (marker.status !== "out_of_range" && marker.status !== "suboptimal") continue;
    const groupKey = `${marker.status}|${key}`;
    groups.set(groupKey, [...(groups.get(groupKey) ?? []), marker]);
  }

  const build = (status: FindingStatus): InsightFinding[] =>
    order
      .map((key): InsightFinding | null => {
        const members = groups.get(`${status}|${key}`);
        if (!members?.length) return null;
        const system = nameOf.get(key) ?? key;
        // Prompt-review results are named first, so they are never hidden behind "and N more".
        const named = [...members].sort(
          (a, b) => Number(b.urgency === "prompt_review") - Number(a.urgency === "prompt_review")
        );
        return {
          key,
          system,
          status,
          count: members.length,
          promptReview: members.some((marker) => marker.urgency === "prompt_review"),
          title: findingTitle(system, status, members.length),
          markers: listNames(named.map((marker) => marker.name)),
          href: `${MEMBER_ROUTES.biomarkers}?category=${key}`,
        };
      })
      .filter((finding): finding is InsightFinding => finding !== null)
      // Array.prototype.sort is stable, so equal findings keep body-system order.
      .sort((a, b) => Number(b.promptReview) - Number(a.promptReview) || b.count - a.count);

  return {
    panelDate: summary.panelDate,
    tested: summary.counts.tested,
    outOfRange: build("out_of_range"),
    suboptimal: build("suboptimal"),
    outOfRangeCount: summary.counts.outOfRange,
    suboptimalCount: summary.counts.suboptimal,
    optimalCount: summary.counts.optimal,
    optimalSystems: order.filter((key) => optimalOnly.get(key) === true).map((key) => nameOf.get(key) ?? key),
  };
}

export type FindingPlanLink = { label: string; href: string };

const CONSULT_STEP_TYPES = new Set(["DOCTOR_CONSULT", "MEET_DOCTOR"]);

/**
 * Where a finding is dealt with in the member's plan.
 * Out of range: the doctor consult, while one is still open. Otherwise, and
 * for suboptimal results, the member's action plan.
 */
export function findingPlanLink(input: {
  status: FindingStatus;
  steps: readonly Pick<CareJourneyStepView, "stepType" | "state" | "action">[];
  planTier: PlanTier | null | undefined;
}): FindingPlanLink {
  if (input.status === "out_of_range") {
    const consult = input.steps.find(
      (step) => CONSULT_STEP_TYPES.has(step.stepType) && (step.state === "CURRENT" || step.state === "UPCOMING")
    );
    if (consult) {
      return { label: "In your plan: doctor consult", href: consult.action.href ?? MEMBER_ROUTES.consultBook };
    }
  }
  return { label: `In your ${actionPlanName(input.planTier)}`, href: `${MEMBER_ROUTES.journey}#action-plan` };
}

/** One line for Health Check members under the suboptimal findings. Null on every other package. */
export function suboptimalUpgradeLine(planTier: PlanTier | null | undefined, suboptimalCount: number): FindingPlanLink | null {
  if (planTier !== "HEALTH_CHECK" || suboptimalCount < 1) return null;
  return {
    label: `${PLAN_TIER_LABEL.SANATIVE_360} retests these and builds on your action plan.`,
    href: planHref("SANATIVE_360"),
  };
}

export type ReviewStage = "awaiting_results" | "in_review" | "reviewed" | "discussed";

/** Where the doctor's review stands, and the one sentence that says so. */
export function reviewStatus(restore: LoopRestoreStatus | null | undefined): { stage: ReviewStage; line: string } | null {
  if (!restore) return null;
  if (!restore.bloodOnFile) {
    return { stage: "awaiting_results", line: "Your results are not in yet. Your findings appear here as soon as they are." };
  }
  if (!restore.doctorReportApproved) {
    return {
      stage: "in_review",
      line: "Your doctor is reviewing these results. Their report appears below once it is approved.",
    };
  }
  if (!restore.resultsConsultDone) {
    return {
      stage: "reviewed",
      line: "Your doctor has reviewed these results. Your consult is where you go through them together.",
    };
  }
  return { stage: "discussed", line: "Reviewed with your doctor." };
}

/**
 * The day of the panel a summary describes, as the portal's day key
 * (YYYY-MM-DD, the UTC day of the newest result). Taken from the results
 * themselves, so two summaries of one panel always agree on the day.
 */
export function panelDayKey(summary: BiomarkerSummary | null | undefined): string | null {
  if (!summary) return null;
  let latest = "";
  for (const marker of Object.values(summary.markers)) {
    const day = typeof marker.testedAt === "string" ? marker.testedAt.slice(0, 10) : "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day > latest) latest = day;
  }
  return latest || summary.panelDate;
}

function changeText(now: number, before: number, previousLabel: string): string {
  const difference = now - before;
  if (difference === 0) return `Same as ${previousLabel}`;
  const size = Math.abs(difference);
  return `${size} ${difference < 0 ? "fewer" : "more"} than ${previousLabel}`;
}

/**
 * Add, to each finding, how its count compares with the previous blood test.
 * A body system that had no finding of that status last time is compared with zero.
 * Returns the findings unchanged when there is no earlier test.
 */
export function withFindingChanges(
  current: InsightFindings,
  previous: InsightFindings | null | undefined,
  previousLabel: string
): InsightFindings {
  if (!previous || !previousLabel) return current;
  const before = new Map<string, number>();
  for (const finding of [...previous.outOfRange, ...previous.suboptimal]) {
    before.set(`${finding.status}|${finding.key}`, finding.count);
  }
  const compare = (finding: InsightFinding): InsightFinding => ({
    ...finding,
    change: changeText(finding.count, before.get(`${finding.status}|${finding.key}`) ?? 0, previousLabel),
  });
  return { ...current, outOfRange: current.outOfRange.map(compare), suboptimal: current.suboptimal.map(compare) };
}

/** Where the doctor's report for one blood test stands. */
export type DateReview = {
  /** none: no report yet. in_review: written, not approved. reviewed: approved by a doctor. */
  state: "none" | "in_review" | "reviewed";
  reviewedByName: string | null;
  /** Day the report was approved, YYYY-MM-DD. */
  reviewedOn: string | null;
};

/**
 * The sentence under the Restore heading for the blood test being shown.
 * For the newest test it follows the loop: results, review, consult.
 * For an earlier test it only says whether a doctor reviewed it.
 */
export function dateReviewLine(input: {
  review: DateReview | null | undefined;
  isNewest: boolean;
  consultDone: boolean;
  reviewedOnLabel: string | null;
}): string | null {
  const review = input.review;
  if (!review) return null;
  if (review.state === "reviewed") {
    if (input.isNewest && !input.consultDone) {
      return "Your doctor has reviewed these results. Your consult is where you go through them together.";
    }
    const who = review.reviewedByName ? ` by ${review.reviewedByName}` : " by your doctor";
    return `Reviewed${who}${input.reviewedOnLabel ? ` on ${input.reviewedOnLabel}` : ""}.`;
  }
  if (input.isNewest) {
    return "Your doctor is reviewing these results. Their report appears below once it is approved.";
  }
  return review.state === "in_review"
    ? "The doctor's report for this test was not approved."
    : "There is no doctor's report for this test.";
}

/** One blood test the member can open on Insights. */
export type InsightsDate = {
  /** The portal's day key, YYYY-MM-DD. */
  dateKey: string;
  review: DateReview;
};

/** Which test to show: the one asked for when it exists, otherwise the newest. */
export function pickInsightsDate(dates: readonly InsightsDate[], requested: string | null | undefined): InsightsDate | null {
  if (dates.length === 0) return null;
  return dates.find((item) => item.dateKey === requested) ?? dates[0];
}

/** The test before the one shown, for "what changed". Dates are newest first. */
export function previousInsightsDate(dates: readonly InsightsDate[], dateKey: string): InsightsDate | null {
  const index = dates.findIndex((item) => item.dateKey === dateKey);
  return index >= 0 ? (dates[index + 1] ?? null) : null;
}
