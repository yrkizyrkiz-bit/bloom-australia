/**
 * Where a Whole health report is kept, and the job that writes one.
 *
 * It uses the same two tables as George's other reports, under its own analysis type, so no
 * schema change is needed: the cache row holds the member's current report (or a marker that
 * one is being written), and every finished report is also kept as a history row.
 *
 * A finished report always starts as "pending_approval". Nothing here can release one to a
 * member; that takes a practitioner, in approval.ts.
 */
import { prisma } from "@/lib/prisma";
import { loadHomeGoals } from "@/lib/portal/home-goals";
import { serviceById } from "@/lib/portal/service-catalogue";
import { loadWholeHealthFacts } from "./context";
import { factsHaveResults } from "./facts";
import { consolidateNarrativeNextSteps } from "./next-steps";
import { generateNarrative, WHOLE_HEALTH_MODEL, type ModelCaller } from "./narrative";
import {
  APPROVAL_STATUSES,
  WHOLE_HEALTH_ANALYSIS_TYPE,
  WHOLE_HEALTH_VERSION,
  type ApprovalStatus,
  type ReviewFlag,
  type WholeHealthCarePlan,
  type WholeHealthFacts,
  type WholeHealthFailure,
  type WholeHealthMemberView,
  type WholeHealthNarrative,
  type WholeHealthPending,
  type WholeHealthReport,
  type WholeHealthStaffView,
  type WholeHealthStored,
} from "./types";

/** A "being written" marker older than this is a job that died, and can be started again. */
export const WHOLE_HEALTH_PENDING_STALE_MS = Number(process.env.WHOLE_HEALTH_PENDING_STALE_MS || 12 * 60 * 1000);

const cacheKey = (userId: string) => ({
  userId_analysisType: { userId, analysisType: WHOLE_HEALTH_ANALYSIS_TYPE },
});

function farFuture(): Date {
  const date = new Date();
  date.setFullYear(date.getFullYear() + 100);
  return date;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

export function normalizeApprovalStatus(value: unknown): ApprovalStatus {
  return (APPROVAL_STATUSES as readonly string[]).includes(String(value))
    ? (value as ApprovalStatus)
    : "pending_approval";
}

/** Read a stored row. Anything that is not one of the three known shapes is treated as absent. */
export function readStored(data: unknown): WholeHealthStored | null {
  const input = record(data);
  if (input.kind === "generating" && typeof input.startedAt === "string") {
    return { kind: "generating", startedAt: input.startedAt, hash: text(input.hash) ?? "" };
  }
  if (input.kind === "error") {
    return {
      kind: "error",
      message: text(input.message) ?? "The report could not be written. Please try again.",
      failedAt: text(input.failedAt) ?? "",
      hash: text(input.hash) ?? "",
    };
  }
  if (input.kind !== "report" || input.version !== WHOLE_HEALTH_VERSION) return null;
  const facts = record(input.facts);
  const narrative = record(input.narrative);
  if (!facts.metrics || !Array.isArray(facts.pillars) || typeof narrative.headline !== "string") return null;
  return {
    version: WHOLE_HEALTH_VERSION,
    kind: "report",
    aiModel: text(input.aiModel) ?? "",
    generatedAt: text(input.generatedAt) ?? "",
    facts: input.facts as WholeHealthFacts,
    narrative: consolidateNarrativeNextSteps(input.narrative as WholeHealthNarrative, input.facts as WholeHealthFacts),
    flags: Array.isArray(input.flags) ? (input.flags as ReviewFlag[]) : [],
    approvalStatus: normalizeApprovalStatus(input.approvalStatus),
    assignedDoctorId: text(input.assignedDoctorId),
    assignedDoctorName: text(input.assignedDoctorName),
    reviewedById: text(input.reviewedById),
    reviewedByName: text(input.reviewedByName),
    reviewedAt: text(input.reviewedAt),
    lastEditedByName: text(input.lastEditedByName),
    lastEditedAt: text(input.lastEditedAt),
    healthCheckId: text(input.healthCheckId),
    reportDateKey: text(input.reportDateKey),
  };
}

export function isPendingStale(pending: WholeHealthPending, nowMs: number = Date.now()): boolean {
  const started = Date.parse(pending.startedAt);
  return !Number.isFinite(started) || nowMs - started > WHOLE_HEALTH_PENDING_STALE_MS;
}

export async function loadStored(userId: string) {
  const row = await prisma.aIAnalysisCache.findUnique({ where: cacheKey(userId) });
  return row ? { id: row.id, updatedAt: row.updatedAt, stored: readStored(row.analysisData) } : null;
}

async function writeCache(userId: string, payload: WholeHealthStored, hash: string) {
  const data = JSON.parse(JSON.stringify(payload));
  await prisma.aIAnalysisCache.upsert({
    where: cacheKey(userId),
    update: { analysisData: data, biomarkerHash: hash, expiresAt: farFuture(), updatedAt: new Date() },
    create: {
      userId,
      analysisType: WHOLE_HEALTH_ANALYSIS_TYPE,
      analysisData: data,
      biomarkerHash: hash,
      expiresAt: farFuture(),
    },
  });
}

/**
 * Mark that a report is being written. The marker takes the cache row; a report that was there
 * is still in history, so a released report stays readable while the new one is written.
 */
export async function markWholeHealthPending(userId: string, hash: string) {
  await writeCache(userId, { kind: "generating", startedAt: new Date().toISOString(), hash }, hash);
}

export async function markWholeHealthError(userId: string, hash: string, message: string) {
  const failure: WholeHealthFailure = { kind: "error", message, failedAt: new Date().toISOString(), hash };
  await writeCache(userId, failure, hash);
}

/** Save a finished draft. It waits for a practitioner; older drafts that were never released are retired. */
export async function persistWholeHealthReport(input: {
  userId: string;
  facts: WholeHealthFacts;
  narrative: WholeHealthNarrative;
  flags: ReviewFlag[];
  healthCheckId?: string | null;
  reportDateKey?: string | null;
  keepPresented?: boolean;
}): Promise<WholeHealthReport> {
  const history = await prisma.aIAnalysisHistory.findMany({
    where: { userId: input.userId, analysisType: WHOLE_HEALTH_ANALYSIS_TYPE },
    orderBy: { createdAt: "desc" },
    take: 12,
  });
  const presented = input.keepPresented
    ? new Set(
        (
          await prisma.consultationBooking.findMany({
            where: { userId: input.userId, wholeHealthHistoryId: { not: null } },
            select: { wholeHealthHistoryId: true },
          })
        ).flatMap((row) => (row.wholeHealthHistoryId ? [row.wholeHealthHistoryId] : []))
      )
    : new Set<string>();

  // A doctor who was already assigned to the draft being replaced keeps the new one.
  let assignedDoctorId: string | null = null;
  let assignedDoctorName: string | null = null;
  for (const row of history) {
    const previous = readStored(row.analysisData);
    if (previous?.kind !== "report") continue;
    if (previous.approvalStatus !== "pending_approval" && previous.approvalStatus !== "held") continue;
    if (!assignedDoctorId && previous.assignedDoctorId) {
      assignedDoctorId = previous.assignedDoctorId;
      assignedDoctorName = previous.assignedDoctorName;
    }
    if (presented.has(row.id)) continue;
    await prisma.aIAnalysisHistory.update({
      where: { id: row.id },
      data: { analysisData: JSON.parse(JSON.stringify({ ...previous, approvalStatus: "superseded" })) },
    });
  }

  const report: WholeHealthReport = {
    version: WHOLE_HEALTH_VERSION,
    kind: "report",
    aiModel: WHOLE_HEALTH_MODEL,
    generatedAt: new Date().toISOString(),
    facts: input.facts,
    narrative: input.narrative,
    flags: input.flags,
    approvalStatus: "pending_approval",
    assignedDoctorId,
    assignedDoctorName,
    reviewedById: null,
    reviewedByName: null,
    reviewedAt: null,
    lastEditedByName: null,
    lastEditedAt: null,
    healthCheckId: input.healthCheckId ?? null,
    reportDateKey: input.reportDateKey ?? null,
  };

  await writeCache(input.userId, report, input.facts.hash);
  await prisma.aIAnalysisHistory.create({
    data: {
      userId: input.userId,
      analysisType: WHOLE_HEALTH_ANALYSIS_TYPE,
      analysisData: JSON.parse(JSON.stringify(report)),
      // These columns belong to the scored reports. This report has no score and no risk level.
      overallScore: 0,
      riskLevel: "not_scored",
      biomarkerCount: Object.keys(input.facts.metrics).length,
    },
  });
  return report;
}

/** Update the current draft and its history row together, so the two never disagree. */
export async function updateCurrentReport(userId: string, next: WholeHealthReport) {
  const data = JSON.parse(JSON.stringify(next));
  await prisma.aIAnalysisCache.update({
    where: cacheKey(userId),
    data: { analysisData: data, updatedAt: new Date(), expiresAt: farFuture() },
  });
  const rows = await prisma.aIAnalysisHistory.findMany({
    where: { userId, analysisType: WHOLE_HEALTH_ANALYSIS_TYPE },
    orderBy: { createdAt: "desc" },
    take: 6,
    select: { id: true, analysisData: true },
  });
  const match = rows.find((row) => {
    const stored = readStored(row.analysisData);
    return stored?.kind === "report" && stored.generatedAt === next.generatedAt;
  });
  if (match) await prisma.aIAnalysisHistory.update({ where: { id: match.id }, data: { analysisData: data } });
}

/** The newest report a practitioner has released, wherever it is kept. */
export async function loadLatestReleased(userId: string, current: WholeHealthStored | null) {
  if (current?.kind === "report" && current.approvalStatus === "approved") return current;
  const rows = await prisma.aIAnalysisHistory.findMany({
    where: { userId, analysisType: WHOLE_HEALTH_ANALYSIS_TYPE },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: { analysisData: true },
  });
  for (const row of rows) {
    const stored = readStored(row.analysisData);
    if (stored?.kind === "report" && stored.approvalStatus === "approved") return stored;
  }
  return null;
}

/**
 * Write a report for a member: build the facts, have George write the narrative, check it, save it.
 * A failure is recorded against the member's report so the page can say so and offer another try.
 */
export async function runWholeHealthJob(userId: string, caller?: ModelCaller): Promise<WholeHealthReport> {
  const { ensureHealthCheckRecordsForDatedResults, loadCycleFacts, attachWholeHealthReportToHealthCheck } =
    await import("@/lib/health-check/cycle-report");
  await ensureHealthCheckRecordsForDatedResults(userId);
  const facts = (await loadCycleFacts(userId)) ?? (await loadWholeHealthFacts(userId));
  if (!facts) throw new Error("Member not found");
  if (!factsHaveResults(facts)) throw new Error("There are no results on file to write a report from");

  try {
    const { narrative, flags } = await generateNarrative(facts, caller);
    const cycles = await prisma.healthCheck.findFirst({
      where: { userId },
      orderBy: { purchasedAt: "desc" },
      select: { id: true, resultDateKey: true },
    });
    const report = await persistWholeHealthReport({
      userId,
      facts,
      narrative,
      flags,
      healthCheckId: cycles?.id ?? null,
      reportDateKey: cycles?.resultDateKey ?? facts.sources.find((source) => source.kind === "blood")?.latestDate ?? null,
    });
    await attachWholeHealthReportToHealthCheck({
      userId,
      healthCheckId: cycles?.id ?? null,
      approved: false,
    });
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await markWholeHealthError(userId, facts.hash, message);
    throw error;
  }
}

/** The narrative without the part written for the reviewing practitioner. */
function memberNarrative(narrative: WholeHealthNarrative): Omit<WholeHealthNarrative, "clinicianSummary"> {
  const { clinicianSummary, ...rest } = narrative;
  void clinicianSummary;
  return rest;
}

async function loadCarePlan(userId: string): Promise<WholeHealthCarePlan> {
  const [goals, journey] = await Promise.all([
    loadHomeGoals(userId),
    prisma.careJourney.findUnique({
      where: { userId },
      include: { steps: { where: { lane: "LIVE", stepType: "ACTION_PLAN" } } },
    }),
  ]);
  const serviceIds = journey?.steps[0]?.serviceIds ?? [];
  return {
    goals: goals.map((goal) => ({ id: goal.id, plainEnglish: goal.plainEnglish })),
    actionPlan: serviceIds
      .map((id) => serviceById(id))
      .filter((service): service is NonNullable<typeof service> => Boolean(service))
      .map((service) => ({ id: service.id, name: service.name })),
  };
}

/** What the member's page is given. The narrative is included only for a released report. */
export async function buildMemberView(
  userId: string,
  options?: { healthCheckId?: string | null; dateKey?: string | null }
): Promise<WholeHealthMemberView | null> {
  const {
    ensureHealthCheckRecordsForDatedResults,
    loadCycleFacts,
    loadWholeHealthHistoryReport,
  } = await import("@/lib/health-check/cycle-report");
  await ensureHealthCheckRecordsForDatedResults(userId);

  const healthCheckId = options?.healthCheckId?.trim() || null;
  const dateKey = options?.dateKey?.trim() || null;
  const cycle = healthCheckId || dateKey
    ? await prisma.healthCheck.findFirst({
        where: {
          userId,
          ...(healthCheckId ? { id: healthCheckId } : { resultDateKey: dateKey }),
        },
        select: { id: true, doctorReportHistoryId: true, doctorReportApprovedAt: true },
      })
    : null;

  const facts = (await loadCycleFacts(userId, cycle?.id)) ?? (await loadWholeHealthFacts(userId));
  if (!facts) return null;
  const carePlan = await loadCarePlan(userId);

  const cache = await loadStored(userId);
  let stored = cache?.stored ?? null;
  if (cycle?.doctorReportHistoryId) {
    const cycleReport = await loadWholeHealthHistoryReport(userId, cycle.doctorReportHistoryId);
    if (cycleReport) stored = cycleReport;
  }

  let generating = false;
  let generationError: string | null = null;
  if (stored?.kind === "generating") {
    if (isPendingStale(stored)) {
      const message = "The report took too long and was stopped. Please try again.";
      await markWholeHealthError(userId, stored.hash, message);
      stored = { kind: "error", message, failedAt: new Date().toISOString(), hash: stored.hash };
    } else {
      generating = true;
    }
  }
  if (stored?.kind === "error") generationError = stored.message;

  const released = cycle
    ? stored?.kind === "report" && stored.approvalStatus === "approved"
      ? stored
      : null
    : await loadLatestReleased(userId, stored);
  const draft =
    stored?.kind === "report" && (stored.approvalStatus === "pending_approval" || stored.approvalStatus === "held")
      ? stored
      : null;

  const hasResults = factsHaveResults(facts);
  const releasedIsCurrent = released !== null && released.facts.hash === facts.hash;

  let blockedReason: string | null = null;
  if (!hasResults) {
    blockedReason = "There are no results on your file yet. Once a blood test, scan or fitness test is added, your Sanative team can prepare your report.";
  } else if (generating || draft) {
    blockedReason = "Your report is with your Sanative team for review.";
  } else if (releasedIsCurrent) {
    blockedReason = "Your report is up to date with everything on your file.";
  } else if (released) {
    blockedReason = "Your Sanative team will update this report after they review the new results.";
  } else {
    blockedReason = "Your Sanative team will prepare this report. Every result on your file is set out below by health area.";
  }

  return {
    facts,
    carePlan,
    released: released
      ? {
          facts: released.facts,
          narrative: memberNarrative(released.narrative),
          generatedAt: released.generatedAt,
          reviewedByName: released.reviewedByName,
          reviewedAt: released.reviewedAt,
          outOfDate: !releasedIsCurrent,
        }
      : null,
    inReview:
      generating || draft
        ? { generatedAt: draft?.generatedAt ?? new Date().toISOString(), held: draft?.approvalStatus === "held" }
        : null,
    generating: false,
    generationError: null,
    canGenerate: false,
    blockedReason,
  };
}

/** Staff view for generate, review and publish on the member profile. */
export async function buildStaffView(userId: string): Promise<WholeHealthStaffView | null> {
  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, firstName: true, lastName: true, email: true },
  });
  if (!member) return null;

  const { ensureHealthCheckRecordsForDatedResults, loadCycleFacts } = await import("@/lib/health-check/cycle-report");
  await ensureHealthCheckRecordsForDatedResults(userId);
  const facts = (await loadCycleFacts(userId)) ?? (await loadWholeHealthFacts(userId));
  const cache = await loadStored(userId);
  let stored = cache?.stored ?? null;

  let generating = false;
  let generationError: string | null = null;
  if (stored?.kind === "generating") {
    if (isPendingStale(stored)) {
      const message = "The report took too long and was stopped. Please try again.";
      await markWholeHealthError(userId, stored.hash, message);
      stored = { kind: "error", message, failedAt: new Date().toISOString(), hash: stored.hash };
    } else {
      generating = true;
    }
  }
  if (stored?.kind === "error") generationError = stored.message;

  const report = stored?.kind === "report" ? stored : null;
  const released = report?.approvalStatus === "approved";
  const inReview = report?.approvalStatus === "pending_approval" || report?.approvalStatus === "held";
  const hasResults = facts ? factsHaveResults(facts) : false;
  const factsUpdatedAfterWrite = Boolean(report && report.facts.builtAt > report.generatedAt);
  const releasedIsCurrent = Boolean(
    released && facts && report && report.facts.hash === facts.hash && !factsUpdatedAfterWrite
  );
  const draftIsCurrent = Boolean(
    inReview && facts && report && report.facts.hash === facts.hash && !factsUpdatedAfterWrite
  );

  let blockedReason: string | null = null;
  if (!hasResults) {
    blockedReason = "There are no results on file to write a report from.";
  } else if (generating) {
    blockedReason = "George is writing this report now.";
  } else if (draftIsCurrent) {
    blockedReason = "A draft is waiting for review. Publish it, or wait until the file changes before writing another.";
  } else if (releasedIsCurrent && !generationError) {
    blockedReason = "The published report is up to date with everything on file.";
  }

  return {
    userId: member.id,
    memberName: `${member.firstName} ${member.lastName}`.trim() || member.email,
    email: member.email,
    generating,
    generationError,
    canGenerate: blockedReason === null,
    blockedReason,
    report,
    released,
    inReview,
  };
}
