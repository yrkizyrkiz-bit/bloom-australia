/**
 * Links each Health Check cycle to George's Whole health report for that dated test.
 *
 * A cycle can pick up the first DEXA, VO2 or strength result after the blood test.
 * A later repeat of a test already on that report opens a new dated George report
 * and leaves any consult that already presented the earlier report unchanged.
 */
import { prisma } from "@/lib/prisma";
import { testedAtUtcDayKey } from "@/lib/biomarkers/panel-scoped";
import { loadWholeHealthFacts, type WholeHealthLoadOptions } from "@/lib/whole-health/context";
import { factsHaveResults } from "@/lib/whole-health/facts";
import { generateNarrative } from "@/lib/whole-health/narrative";
import {
  loadStored,
  persistWholeHealthReport,
  readStored,
  updateCurrentReport,
} from "@/lib/whole-health/store";
import {
  WHOLE_HEALTH_ANALYSIS_TYPE,
  type WholeHealthFacts,
  type WholeHealthReport,
} from "@/lib/whole-health/types";
import { ensurePublishedCareJourney } from "@/lib/portal/care-journey-service";

export type CycleSourceKind = "dexa" | "vo2" | "vald";

type HealthCheckCycle = {
  id: string;
  userId: string;
  purchasedAt: Date;
  resultDateKey: string | null;
  doctorReportHistoryId: string | null;
  doctorReportApprovedAt: Date | null;
};

const cycleSelect = {
  id: true,
  userId: true,
  purchasedAt: true,
  resultDateKey: true,
  doctorReportHistoryId: true,
  doctorReportApprovedAt: true,
} as const;

function sourceDate(facts: WholeHealthFacts, kind: CycleSourceKind | "blood"): string | null {
  return facts.sources.find((source) => source.kind === kind)?.latestDate ?? null;
}

function reportDateKey(facts: WholeHealthFacts, fallback?: string | null): string | null {
  const dates = facts.sources
    .filter((source) => source.onFile && source.latestDate)
    .map((source) => source.latestDate as string)
    .sort();
  return dates.at(-1) ?? fallback ?? null;
}

async function listCycles(userId: string): Promise<HealthCheckCycle[]> {
  return prisma.healthCheck.findMany({
    where: { userId },
    orderBy: { purchasedAt: "desc" },
    select: cycleSelect,
  });
}

async function bloodDays(userId: string): Promise<Array<{ dateKey: string; testedAt: Date; labReportId: string | null }>> {
  const rows = await prisma.biomarkerResult.findMany({
    where: { userId },
    select: { testedAt: true, labReportId: true },
    orderBy: { testedAt: "asc" },
  });
  const days = new Map<string, { dateKey: string; testedAt: Date; labReportId: string | null }>();
  for (const row of rows) {
    const dateKey = testedAtUtcDayKey(row.testedAt);
    if (!dateKey || days.has(dateKey)) continue;
    days.set(dateKey, { dateKey, testedAt: row.testedAt, labReportId: row.labReportId });
  }
  return [...days.values()];
}

/** Open a Health Check record for every dated blood test already on file. */
export async function ensureHealthCheckRecordsForDatedResults(userId: string): Promise<HealthCheckCycle[]> {
  const days = await bloodDays(userId);
  if (days.length === 0) return listCycles(userId);

  let cycles = await listCycles(userId);
  for (const [index, day] of days.entries()) {
    const existing = cycles.find((cycle) => cycle.resultDateKey === day.dateKey);
    if (existing) continue;

    const open = cycles.find((cycle) => !cycle.resultDateKey);
    if (open) {
      await prisma.healthCheck.update({
        where: { id: open.id },
        data: {
          resultDateKey: day.dateKey,
          testedAt: day.testedAt,
          labReportId: day.labReportId ?? undefined,
        },
      });
    } else {
      try {
        await prisma.healthCheck.create({
          data: {
            userId,
            action: index === 0 && cycles.length === 0 ? "purchase" : "retest",
            packageName: "Sanative Health Check",
            purchasedAt: day.testedAt,
            resultDateKey: day.dateKey,
            testedAt: day.testedAt,
            labReportId: day.labReportId,
          },
        });
      } catch {
        // Another request opened the same dated cycle first.
      }
    }
    cycles = await listCycles(userId);
  }

  if (cycles.length > 0) await ensurePublishedCareJourney(userId);
  return listCycles(userId);
}

export async function cycleLoadOptions(
  userId: string,
  healthCheckId?: string | null,
  pinned?: Partial<Record<CycleSourceKind, string | null>>
): Promise<WholeHealthLoadOptions | undefined> {
  const cycles = await listCycles(userId);
  const cycle =
    (healthCheckId ? cycles.find((row) => row.id === healthCheckId) : null) ??
    cycles.find((row) => row.resultDateKey) ??
    cycles[0] ??
    null;
  if (!cycle) return undefined;

  const ordered = [...cycles].sort((a, b) => a.purchasedAt.getTime() - b.purchasedAt.getTime());
  const index = ordered.findIndex((row) => row.id === cycle.id);
  const next = index >= 0 ? ordered[index + 1] : undefined;
  const fromDate = cycle.resultDateKey ?? testedAtUtcDayKey(cycle.purchasedAt) ?? null;
  const untilDate = next?.resultDateKey ?? (next ? testedAtUtcDayKey(next.purchasedAt) : null);

  return {
    bloodPanelDate: cycle.resultDateKey,
    fromDate,
    untilDate,
    dexaDate: pinned?.dexa ?? null,
    vo2Date: pinned?.vo2 ?? null,
    valdDate: pinned?.vald ?? null,
  };
}

export async function loadCycleFacts(
  userId: string,
  healthCheckId?: string | null,
  pinned?: Partial<Record<CycleSourceKind, string | null>>
): Promise<WholeHealthFacts | null> {
  const options = await cycleLoadOptions(userId, healthCheckId, pinned);
  return loadWholeHealthFacts(userId, new Date(), options);
}

export async function loadWholeHealthHistoryReport(
  userId: string,
  historyId: string | null | undefined
): Promise<WholeHealthReport | null> {
  if (!historyId) return null;
  const row = await prisma.aIAnalysisHistory.findFirst({
    where: { id: historyId, userId, analysisType: WHOLE_HEALTH_ANALYSIS_TYPE },
    select: { analysisData: true },
  });
  const stored = row ? readStored(row.analysisData) : null;
  return stored?.kind === "report" ? stored : null;
}

async function latestHistoryId(userId: string, generatedAt: string): Promise<string | null> {
  const rows = await prisma.aIAnalysisHistory.findMany({
    where: { userId, analysisType: WHOLE_HEALTH_ANALYSIS_TYPE },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: { id: true, analysisData: true },
  });
  const match = rows.find((row) => {
    const stored = readStored(row.analysisData);
    return stored?.kind === "report" && stored.generatedAt === generatedAt;
  });
  return match?.id ?? rows[0]?.id ?? null;
}

async function presentedHistoryIds(userId: string): Promise<Set<string>> {
  const rows = await prisma.consultationBooking.findMany({
    where: { userId, wholeHealthHistoryId: { not: null } },
    select: { wholeHealthHistoryId: true },
  });
  return new Set(rows.flatMap((row) => (row.wholeHealthHistoryId ? [row.wholeHealthHistoryId] : [])));
}

/** Attach the current George report to the Health Check for its blood day. */
export async function attachWholeHealthReportToHealthCheck(input: {
  userId: string;
  historyId?: string | null;
  approved?: boolean;
  healthCheckId?: string | null;
  panelDate?: string | null;
}): Promise<string | null> {
  await ensureHealthCheckRecordsForDatedResults(input.userId);
  await attachExistingWholeHealthReport(input.userId);
  const cache = await loadStored(input.userId);
  const report = cache?.stored?.kind === "report" ? cache.stored : null;
  const panelDate =
    input.panelDate ??
    report?.facts.sources.find((source) => source.kind === "blood")?.latestDate ??
    report?.reportDateKey ??
    null;

  const cycles = await listCycles(input.userId);
  const target =
    (input.healthCheckId ? cycles.find((cycle) => cycle.id === input.healthCheckId) : null) ??
    (panelDate ? cycles.find((cycle) => cycle.resultDateKey === panelDate) : null) ??
    cycles[0] ??
    null;
  if (!target) return null;

  const historyId =
    input.historyId ??
    (report ? await latestHistoryId(input.userId, report.generatedAt) : null) ??
    target.doctorReportHistoryId;
  if (!historyId) return target.id;

  await prisma.healthCheck.update({
    where: { id: target.id },
    data: {
      doctorReportHistoryId: historyId,
      doctorReportApprovedAt: input.approved ? new Date() : target.doctorReportApprovedAt,
    },
  });
  return target.id;
}

async function attachExistingWholeHealthReport(userId: string): Promise<void> {
  const cache = await loadStored(userId);
  const report = cache?.stored?.kind === "report" ? cache.stored : null;
  if (!report) {
    const history = await prisma.aIAnalysisHistory.findFirst({
      where: { userId, analysisType: WHOLE_HEALTH_ANALYSIS_TYPE },
      orderBy: { createdAt: "desc" },
      select: { id: true, analysisData: true },
    });
    const stored = history ? readStored(history.analysisData) : null;
    if (!history || stored?.kind !== "report") return;
    const panelDate = stored.facts.sources.find((source) => source.kind === "blood")?.latestDate ?? null;
    const cycles = await listCycles(userId);
    const target = (panelDate ? cycles.find((cycle) => cycle.resultDateKey === panelDate) : null) ?? cycles[0];
    if (!target || target.doctorReportHistoryId) return;
    await prisma.healthCheck.update({
      where: { id: target.id },
      data: {
        doctorReportHistoryId: history.id,
        doctorReportApprovedAt: stored.approvalStatus === "approved" ? new Date(stored.reviewedAt ?? stored.generatedAt) : null,
      },
    });
    return;
  }

  const panelDate = report.facts.sources.find((source) => source.kind === "blood")?.latestDate ?? null;
  const cycles = await listCycles(userId);
  const target = (panelDate ? cycles.find((cycle) => cycle.resultDateKey === panelDate) : null) ?? cycles[0];
  if (!target || target.doctorReportHistoryId) return;
  const historyId = await latestHistoryId(userId, report.generatedAt);
  if (!historyId) return;
  await prisma.healthCheck.update({
    where: { id: target.id },
    data: {
      doctorReportHistoryId: historyId,
      doctorReportApprovedAt: report.approvalStatus === "approved" ? new Date(report.reviewedAt ?? report.generatedAt) : null,
    },
  });
}

async function writeUpdatedFacts(userId: string, report: WholeHealthReport, facts: WholeHealthFacts, historyId: string | null) {
  const next: WholeHealthReport = {
    ...report,
    facts,
    healthCheckId: report.healthCheckId ?? null,
    reportDateKey: report.reportDateKey ?? reportDateKey(facts, sourceDate(facts, "blood")),
  };
  const cache = await loadStored(userId);
  if (cache?.stored?.kind === "report" && cache.stored.generatedAt === report.generatedAt) {
    await updateCurrentReport(userId, next);
  } else if (historyId) {
    await prisma.aIAnalysisHistory.update({
      where: { id: historyId },
      data: { analysisData: JSON.parse(JSON.stringify(next)) },
    });
  }
}

async function createDatedReport(userId: string, healthCheckId: string, facts: WholeHealthFacts): Promise<string | null> {
  if (!factsHaveResults(facts)) return null;
  const { narrative, flags } = await generateNarrative(facts);
  const report = await persistWholeHealthReport({
    userId,
    facts,
    narrative,
    flags,
    healthCheckId,
    reportDateKey: reportDateKey(facts),
    keepPresented: true,
  });
  const historyId = await latestHistoryId(userId, report.generatedAt);
  await attachWholeHealthReportToHealthCheck({
    userId,
    historyId,
    healthCheckId,
    approved: false,
  });
  if (historyId) {
    await prisma.consultationBooking.updateMany({
      where: {
        userId,
        wholeHealthHistoryId: null,
        status: "BOOKING_CONFIRMED",
      },
      data: { healthCheckId, wholeHealthHistoryId: historyId },
    });
  }
  return historyId;
}

/**
 * After a published DEXA, VO2 or strength result:
 * fill a missing source on the cycle report, or open a new dated report when that test already exists.
 */
export async function syncWholeHealthAfterPublishedSource(input: {
  userId: string;
  kind: CycleSourceKind;
  dateKey: string;
}): Promise<void> {
  const cycles = await ensureHealthCheckRecordsForDatedResults(input.userId);
  const cycle = cycles.find((row) => row.resultDateKey) ?? cycles[0];
  if (!cycle) return;

  const historyId = cycle.doctorReportHistoryId;
  const cache = await loadStored(input.userId);
  const stored =
    (await loadWholeHealthHistoryReport(input.userId, historyId)) ??
    (cache?.stored?.kind === "report" ? cache.stored : null);

  const liveFacts = await loadCycleFacts(input.userId, cycle.id, { [input.kind]: input.dateKey });
  if (!liveFacts) return;

  if (!stored) return;

  const hadSource = Boolean(sourceDate(stored.facts, input.kind));
  const previousDate = sourceDate(stored.facts, input.kind);

  if (!hadSource) {
    const filled = await loadCycleFacts(input.userId, cycle.id);
    if (!filled) return;
    await writeUpdatedFacts(input.userId, stored, filled, historyId);
    return;
  }

  if (previousDate === input.dateKey) {
    const refreshed = await loadCycleFacts(input.userId, cycle.id, {
      dexa: sourceDate(stored.facts, "dexa"),
      vo2: sourceDate(stored.facts, "vo2"),
      vald: sourceDate(stored.facts, "vald"),
    });
    if (refreshed) await writeUpdatedFacts(input.userId, stored, refreshed, historyId);
    return;
  }

  if (historyId) {
    await prisma.consultationBooking.updateMany({
      where: {
        userId: input.userId,
        wholeHealthHistoryId: null,
        status: "BOOKING_COMPLETED",
      },
      data: { healthCheckId: cycle.id, wholeHealthHistoryId: historyId },
    });
  }
  await createDatedReport(input.userId, cycle.id, liveFacts);
}

export async function stampConsultPresentation(input: {
  userId: string;
  consultId?: string | null;
  healthCheckId?: string | null;
  historyId?: string | null;
}): Promise<void> {
  const consultId = input.consultId?.trim();
  if (!consultId) return;
  const booking = await prisma.consultationBooking.findFirst({
    where: { id: consultId, userId: input.userId },
    select: { id: true, wholeHealthHistoryId: true },
  });
  if (!booking || booking.wholeHealthHistoryId) return;
  await prisma.consultationBooking.update({
    where: { id: booking.id },
    data: {
      healthCheckId: input.healthCheckId ?? null,
      wholeHealthHistoryId: input.historyId ?? null,
    },
  });
}

export async function presentedHistoryIdForConsult(userId: string, consultId?: string | null): Promise<string | null> {
  if (!consultId) return null;
  const booking = await prisma.consultationBooking.findFirst({
    where: { id: consultId, userId },
    select: { wholeHealthHistoryId: true, healthCheckId: true },
  });
  return booking?.wholeHealthHistoryId ?? null;
}

export { presentedHistoryIds };
