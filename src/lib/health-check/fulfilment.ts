import { prisma } from "@/lib/prisma";
import { testedAtUtcDayKey } from "@/lib/biomarkers/panel-scoped";
import { DEFAULT_HEALTH_CHECK_STEPS } from "@/lib/portal/care-journey";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  ensurePublishedCareJourney,
  loadMemberCareJourney,
  resetCareJourneyForHealthCheckCycle,
} from "@/lib/portal/care-journey-service";
import type { HealthCheckMembershipAction } from "@/lib/portal/health-check-membership-shared";
import {
  healthCheckDoctorReportHref,
  healthCheckIdForResult,
  healthCheckRecordHref,
  healthCheckResultsHref,
  serviceIdsIncludeHealthCheck,
  type HealthCheckRecordStatus,
  type HealthCheckRecordStep,
  type HealthCheckRecordSummary,
} from "@/lib/health-check/fulfilment-shared";

export * from "@/lib/health-check/fulfilment-shared";

const healthCheckSelect = {
  id: true,
  purchasedAt: true,
  action: true,
  packageName: true,
  resultDateKey: true,
  testedAt: true,
  labReportId: true,
  doctorReportHistoryId: true,
  doctorReportApprovedAt: true,
} as const;

type HealthCheckRow = {
  id: string;
  purchasedAt: Date;
  action: string;
  packageName: string;
  resultDateKey: string | null;
  testedAt: Date | null;
  labReportId: string | null;
  doctorReportHistoryId: string | null;
  doctorReportApprovedAt: Date | null;
};

function toSummary(row: HealthCheckRow, currentId: string | null): HealthCheckRecordSummary {
  const resultsHref = healthCheckResultsHref(row.resultDateKey);
  const doctorReportReady = Boolean(row.doctorReportApprovedAt && row.resultDateKey);
  return {
    id: row.id,
    purchasedAt: row.purchasedAt.toISOString(),
    action: row.action,
    packageName: row.packageName,
    resultDateKey: row.resultDateKey,
    testedAt: row.testedAt?.toISOString() ?? null,
    resultsHref,
    doctorReportHref: doctorReportReady ? healthCheckDoctorReportHref(row.id, row.resultDateKey) : null,
    doctorReportReady,
    current: row.id === currentId,
    recordHref: healthCheckRecordHref(row.id),
  };
}

function pastRecordSteps(record: HealthCheckRecordSummary): HealthCheckRecordStep[] {
  const resultsReady = Boolean(record.resultsHref);
  const reportReady = record.doctorReportReady;
  return DEFAULT_HEALTH_CHECK_STEPS.map((step, index) => {
    const done =
      step.stepType === "ONBOARDING" ||
      step.stepType === "MEET_DOCTOR" ||
      step.stepType === "BLOOD_DRAW" ||
      (step.stepType === "BIOMARKER_INSIGHTS" && resultsReady) ||
      (step.stepType === "DOCTOR_CONSULT" && reportReady) ||
      (step.stepType === "ACTION_PLAN" && reportReady);
    return {
      id: `${record.id}-${step.stepType}`,
      stepType: step.stepType,
      title: step.title,
      state: done ? "DONE" : index === 0 ? "CURRENT" : "UPCOMING",
      note: null,
      actionLabel:
        step.stepType === "BIOMARKER_INSIGHTS" && record.resultsHref
          ? "View results"
          : step.stepType === "DOCTOR_CONSULT" && record.doctorReportHref
            ? "View doctor report"
            : "Open health plan",
      href:
        step.stepType === "BIOMARKER_INSIGHTS"
          ? record.resultsHref
          : step.stepType === "DOCTOR_CONSULT"
            ? record.doctorReportHref
            : MEMBER_ROUTES.journey,
    };
  });
}

function stepsFromJourney(
  steps: Array<{
    id: string;
    stepType: string;
    title: string;
    state: string;
    note: string | null;
    action: { href: string | null; label: string };
  }>,
  record: HealthCheckRecordSummary | null
): HealthCheckRecordStep[] {
  return steps.map((step) => {
    let href = step.action.href;
    let actionLabel = step.action.label;
    if (step.stepType === "BIOMARKER_INSIGHTS" && record?.resultsHref) {
      href = record.resultsHref;
      actionLabel = "View results";
    }
    if (step.stepType === "DOCTOR_CONSULT" && record?.doctorReportHref && step.state === "DONE") {
      href = record.doctorReportHref;
      actionLabel = "View doctor report";
    }
    return {
      id: step.id,
      stepType: step.stepType,
      title: step.title,
      state: step.state,
      note: step.note,
      actionLabel,
      href,
    };
  });
}

async function listHealthChecks(userId: string): Promise<HealthCheckRow[]> {
  return prisma.healthCheck.findMany({
    where: { userId },
    orderBy: { purchasedAt: "desc" },
    select: healthCheckSelect,
  });
}

/** After a paid Health Check, 360, or 360 plus purchase, open a dated cycle record. */
export async function ensureHealthCheckRecordAfterPurchase(input: {
  userId: string;
  serviceIds: readonly string[];
  healthCheckAction?: HealthCheckMembershipAction;
  packageName?: string;
}): Promise<{ created: boolean; healthCheckId: string | null }> {
  if (!serviceIdsIncludeHealthCheck(input.serviceIds)) {
    return { created: false, healthCheckId: null };
  }

  const action = input.healthCheckAction ?? "purchase";
  const latest = await prisma.healthCheck.findFirst({
    where: { userId: input.userId },
    orderBy: { purchasedAt: "desc" },
    select: healthCheckSelect,
  });

  if (latest && !latest.resultDateKey) {
    await ensurePublishedCareJourney(input.userId);
    return { created: false, healthCheckId: latest.id };
  }

  const created = await prisma.healthCheck.create({
    data: {
      userId: input.userId,
      action,
      packageName: input.packageName ?? "Sanative Health Check",
    },
    select: { id: true },
  });

  await ensurePublishedCareJourney(input.userId);
  if (latest) {
    await resetCareJourneyForHealthCheckCycle(input.userId);
  }

  return { created: true, healthCheckId: created.id };
}

export async function getHealthCheckRecordStatus(
  userId: string,
  healthCheckId?: string | null
): Promise<HealthCheckRecordStatus> {
  const { ensureHealthCheckRecordsForDatedResults, attachWholeHealthReportToHealthCheck } = await import(
    "@/lib/health-check/cycle-report"
  );
  await ensureHealthCheckRecordsForDatedResults(userId);
  await attachWholeHealthReportToHealthCheck({ userId, approved: false });
  const rows = await listHealthChecks(userId);
  const currentId = rows[0]?.id ?? null;
  const selected =
    (healthCheckId ? rows.find((row) => row.id === healthCheckId) : null) ?? rows[0] ?? null;
  const records = rows.map((row) => toSummary(row, currentId));
  const record = selected ? toSummary(selected, currentId) : null;

  const journey = record?.current ? await loadMemberCareJourney(userId) : null;
  const steps = journey
    ? stepsFromJourney(journey.steps, record)
    : record
      ? pastRecordSteps(record)
      : [];
  const currentStep = steps.find((step) => step.state === "CURRENT") ?? null;

  return {
    purchased: Boolean(record),
    currentId,
    record,
    records,
    steps,
    currentStepTitle: currentStep?.title ?? null,
    resultsReady: Boolean(record?.resultsHref),
    doctorReportReady: Boolean(record?.doctorReportReady),
    resultsHref: record?.resultsHref ?? null,
    doctorReportHref: record?.doctorReportHref ?? null,
    journeyHref: MEMBER_ROUTES.journey,
    recordHref: record?.recordHref ?? healthCheckRecordHref(),
    title: record?.packageName ?? "Sanative Health Check",
  };
}

export async function findHealthCheckForResultDate(
  userId: string,
  resultDateKey: string
): Promise<HealthCheckRecordSummary | null> {
  const key = resultDateKey.trim();
  if (!key) return null;
  const { ensureHealthCheckRecordsForDatedResults } = await import("@/lib/health-check/cycle-report");
  await ensureHealthCheckRecordsForDatedResults(userId);
  const rows = await listHealthChecks(userId);
  const match = rows.find((row) => row.resultDateKey === key);
  if (!match) return null;
  return toSummary(match, rows[0]?.id ?? null);
}

/** Attach newly saved blood results to the Health Check cycle they belong to. */
export async function attachResultsToHealthCheck(input: {
  userId: string;
  testedAt: Date | string;
  labReportId?: string | null;
}): Promise<string | null> {
  const dateKey = testedAtUtcDayKey(input.testedAt);
  if (!dateKey) return null;

  const rows = await listHealthChecks(input.userId);
  if (rows.length === 0) return null;

  const healthCheckId = healthCheckIdForResult(input.testedAt, rows);
  if (!healthCheckId) return null;

  const target = rows.find((row) => row.id === healthCheckId);
  if (!target) return null;
  if (target.resultDateKey && target.resultDateKey !== dateKey) return target.id;

  const testedAt = input.testedAt instanceof Date ? input.testedAt : new Date(input.testedAt);
  await prisma.healthCheck.update({
    where: { id: target.id },
    data: {
      resultDateKey: dateKey,
      testedAt: Number.isNaN(testedAt.getTime()) ? target.testedAt : testedAt,
      labReportId: input.labReportId ?? target.labReportId,
    },
  });

  return target.id;
}

/** Link the approved doctor report to the Health Check for that dated test. */
export async function attachDoctorReportToHealthCheck(input: {
  userId: string;
  panelDate: string | null;
  historyId?: string | null;
}): Promise<string | null> {
  const dateKey = testedAtUtcDayKey(input.panelDate);
  if (!dateKey) return null;

  let target = await prisma.healthCheck.findFirst({
    where: { userId: input.userId, resultDateKey: dateKey },
    orderBy: { purchasedAt: "desc" },
    select: healthCheckSelect,
  });

  if (!target) {
    const attachedId = await attachResultsToHealthCheck({
      userId: input.userId,
      testedAt: `${dateKey}T00:00:00.000Z`,
    });
    if (!attachedId) return null;
    target = await prisma.healthCheck.findUnique({
      where: { id: attachedId },
      select: healthCheckSelect,
    });
  }
  if (!target) return null;

  let historyId = input.historyId ?? null;
  if (!historyId) {
    const latestHistory = await prisma.aIAnalysisHistory.findFirst({
      where: { userId: input.userId, analysisType: "holistic_health_v1" },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    historyId = latestHistory?.id ?? null;
  }

  await prisma.healthCheck.update({
    where: { id: target.id },
    data: {
      resultDateKey: target.resultDateKey ?? dateKey,
      doctorReportHistoryId: historyId,
      doctorReportApprovedAt: new Date(),
    },
  });

  return target.id;
}
