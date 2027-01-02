import { prisma } from "@/lib/prisma";
import { testedAtUtcDayKey } from "@/lib/biomarkers/panel-scoped";
import { loadMemberBiomarkerSummary } from "@/lib/biomarkers/status/load-summary";
import { buildBiomarkerSummary, type BiomarkerSummary } from "@/lib/biomarkers/status/summary";
import { listMemberHolisticReports } from "@/lib/holistic-report-approval";
import type { DateReview, InsightsDate } from "@/lib/portal/insight-findings";
import { loadPlanLevel } from "@/lib/portal/plan-level-service";

/**
 * What Insights needs for one member: the blood tests on file, where the
 * doctor's report for each stands, and the results summary for a chosen test.
 */

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function isDayKey(value: unknown): value is string {
  return typeof value === "string" && DAY_KEY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));
}

const NO_REVIEW: DateReview = { state: "none", reviewedByName: null, reviewedOn: null };

/** The better of two review states for one day: approved beats written, written beats none. */
function better(a: DateReview, b: DateReview): DateReview {
  const rank = { none: 0, in_review: 1, reviewed: 2 } as const;
  return rank[b.state] > rank[a.state] ? b : a;
}

/**
 * Blood tests on file, newest first, each with its doctor's report status.
 *
 * Which report counts depends on the package. On the Health Check (and with
 * no package) it is the Holistic report shown on Insights. On Sanative 360
 * and 360 plus it is the Whole health report, which also covers the scan and
 * the physical tests; its approval is recorded on the blood-test cycle.
 * Read-only.
 */
export async function loadInsightsDates(userId: string, now: Date = new Date()): Promise<InsightsDate[]> {
  const [plan, stamps] = await Promise.all([
    loadPlanLevel(userId, now),
    prisma.biomarkerResult.findMany({ where: { userId }, select: { testedAt: true }, distinct: ["testedAt"] }),
  ]);
  const days = [...new Set(stamps.map((row) => testedAtUtcDayKey(row.testedAt)).filter(isDayKey))].sort().reverse();
  if (days.length === 0) return [];

  const review = new Map<string, DateReview>();
  const usesWholeHealth = plan.active && (plan.tier === "SANATIVE_360" || plan.tier === "SANATIVE_360_PLUS");

  if (usesWholeHealth) {
    const cycles = await prisma.healthCheck.findMany({
      where: { userId, resultDateKey: { in: days } },
      select: { resultDateKey: true, doctorReportApprovedAt: true, doctorReportHistoryId: true },
    });
    for (const cycle of cycles) {
      if (!cycle.resultDateKey) continue;
      const next: DateReview = cycle.doctorReportApprovedAt
        ? { state: "reviewed", reviewedByName: null, reviewedOn: testedAtUtcDayKey(cycle.doctorReportApprovedAt) || null }
        : cycle.doctorReportHistoryId
          ? { state: "in_review", reviewedByName: null, reviewedOn: null }
          : NO_REVIEW;
      review.set(cycle.resultDateKey, better(review.get(cycle.resultDateKey) ?? NO_REVIEW, next));
    }
  } else {
    const reports = await listMemberHolisticReports(userId);
    for (const report of reports) {
      const day = testedAtUtcDayKey(report.panelDate);
      if (!isDayKey(day)) continue;
      const next: DateReview =
        report.approvalStatus === "approved"
          ? {
              state: "reviewed",
              reviewedByName: report.reviewedByName,
              reviewedOn: testedAtUtcDayKey(report.reviewedAt) || null,
            }
          : report.approvalStatus === "superseded"
            ? NO_REVIEW
            : { state: "in_review", reviewedByName: null, reviewedOn: null };
      review.set(day, better(review.get(day) ?? NO_REVIEW, next));
    }
  }

  return days.map((dateKey) => ({ dateKey, review: review.get(dateKey) ?? NO_REVIEW }));
}

/**
 * The results summary for one blood test. Read-only.
 * Uses the same function as the shared summary, so statuses and counts are
 * worked out the same way for every date.
 */
export async function loadBiomarkerSummaryForDate(userId: string, dateKey: string): Promise<BiomarkerSummary | null> {
  if (!isDayKey(dateKey)) return null;
  const member = await prisma.user.findUnique({ where: { id: userId }, select: { gender: true } });
  if (!member) return null;
  const results = await prisma.biomarkerResult.findMany({
    where: {
      userId,
      testedAt: { gte: new Date(`${dateKey}T00:00:00.000Z`), lte: new Date(`${dateKey}T23:59:59.999Z`) },
    },
    orderBy: { testedAt: "desc" },
    select: { id: true, biomarkerId: true, value: true, testedAt: true, labReportId: true },
  });
  if (results.length === 0) return null;
  return buildBiomarkerSummary(results, member.gender, dateKey);
}

/**
 * The summary for the test being shown. The newest test uses the shared
 * summary every other page reads, so Insights and Health cannot disagree.
 */
export async function loadInsightsSummary(
  userId: string,
  dateKey: string,
  isNewest: boolean
): Promise<BiomarkerSummary | null> {
  if (isNewest) {
    const loaded = await loadMemberBiomarkerSummary(userId);
    if (loaded?.summary && loaded.summary.counts.tested > 0) return loaded.summary;
  }
  return loadBiomarkerSummaryForDate(userId, dateKey);
}
