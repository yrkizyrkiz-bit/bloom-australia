/**
 * Practitioner review of a Whole health report.
 *
 * The same rules as George's other reports: staff can read and edit a draft, an admin or care
 * partner assigns a doctor, and only that doctor can hold the draft or release it to the member.
 * Every edit is checked against the facts again, so the flags the reviewer sees are always for
 * the words as they now stand.
 */
import { notifyMember } from "@/lib/notifications/member-notify";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { prisma } from "@/lib/prisma";
import { loadStored, readStored, updateCurrentReport } from "./store";
import { WHOLE_HEALTH_ANALYSIS_TYPE, type ApprovalStatus, type ReviewFlag, type WholeHealthReport } from "./types";
import { narrativeIsUsable, sanitizeNarrative, verifyNarrative } from "./verify";

type Staff = {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  role?: string | null;
};

function staffName(user: Staff): string {
  const name = `${user.firstName || ""} ${user.lastName || ""}`.trim();
  if (name && String(user.role).toUpperCase() === "DOCTOR" && !/^dr\b/i.test(name)) return `Dr ${name}`;
  return name || user.email || "Staff";
}

/**
 * The flags for a report as the check stands today. Citations dropped when the draft was first
 * rebuilt are kept from then; everything else is checked again, so a draft written before the
 * check was improved is read with the improved check.
 */
function currentFlags(report: WholeHealthReport): ReviewFlag[] {
  return [
    ...report.flags.filter((flag) => flag.kind === "unknown_metric"),
    ...verifyNarrative(report.narrative, report.facts),
  ];
}

export interface WholeHealthQueueItem {
  userId: string;
  memberName: string;
  email: string;
  generatedAt: string;
  approvalStatus: ApprovalStatus;
  assignedDoctorId: string | null;
  assignedDoctorName: string | null;
  lastEditedByName: string | null;
  flagCount: number;
  /** Which sources the draft was written from, in words. */
  sources: string[];
}

/** Drafts waiting for a practitioner, newest first. A doctor sees only the ones assigned to them. */
export async function listPendingWholeHealthReports(options?: {
  assignedDoctorId?: string;
}): Promise<WholeHealthQueueItem[]> {
  const rows = await prisma.aIAnalysisCache.findMany({
    where: { analysisType: WHOLE_HEALTH_ANALYSIS_TYPE },
    include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
    orderBy: { updatedAt: "desc" },
  });
  const items: WholeHealthQueueItem[] = [];
  for (const row of rows) {
    const stored = readStored(row.analysisData);
    if (stored?.kind !== "report") continue;
    if (stored.approvalStatus !== "pending_approval" && stored.approvalStatus !== "held") continue;
    if (options?.assignedDoctorId && stored.assignedDoctorId !== options.assignedDoctorId) continue;
    items.push({
      userId: row.userId,
      memberName: `${row.user.firstName} ${row.user.lastName}`.trim() || row.user.email,
      email: row.user.email,
      generatedAt: stored.generatedAt,
      approvalStatus: stored.approvalStatus,
      assignedDoctorId: stored.assignedDoctorId,
      assignedDoctorName: stored.assignedDoctorName,
      lastEditedByName: stored.lastEditedByName,
      flagCount: currentFlags(stored).length,
      sources: stored.facts.sources.filter((source) => source.onFile).map((source) => source.label),
    });
  }
  return items;
}

/** The member's current report with who it belongs to, for the review screen. */
export async function loadWholeHealthDraft(userId: string) {
  const cache = await loadStored(userId);
  if (cache?.stored?.kind !== "report") return null;
  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, firstName: true, lastName: true, email: true },
  });
  if (!member) return null;
  const report: WholeHealthReport = { ...cache.stored, flags: currentFlags(cache.stored) };
  return { member, report, updatedAt: cache.updatedAt.toISOString() };
}

function assertOpen(report: WholeHealthReport) {
  if (report.approvalStatus === "approved" || report.approvalStatus === "superseded") {
    throw new Error("A released report cannot be changed");
  }
}

export function canManageWholeHealth(role: string | undefined | null): boolean {
  const normalized = String(role || "").toUpperCase();
  return normalized === "ADMIN" || normalized === "DOCTOR";
}

/** Replace the narrative with an edited one. It is rebuilt and checked like a fresh draft. */
export async function saveWholeHealthEdits(input: { userId: string; editor: Staff; narrative: unknown }) {
  const draft = await loadWholeHealthDraft(input.userId);
  if (!draft) throw new Error("No report to edit");
  assertOpen(draft.report);

  const { narrative, flags } = sanitizeNarrative(input.narrative, draft.report.facts);
  if (!narrativeIsUsable(narrative)) throw new Error("The report needs a headline, an overview and at least one area summary");
  const next: WholeHealthReport = {
    ...draft.report,
    narrative,
    flags: [...flags, ...verifyNarrative(narrative, draft.report.facts)],
    lastEditedByName: staffName(input.editor),
    lastEditedAt: new Date().toISOString(),
  };
  await updateCurrentReport(input.userId, next);
  return next;
}

export async function assignWholeHealthDoctor(input: { userId: string; doctorId: string }) {
  const draft = await loadWholeHealthDraft(input.userId);
  if (!draft) throw new Error("No report to assign");
  assertOpen(draft.report);
  const doctor = await prisma.user.findFirst({
    where: { id: input.doctorId, role: "DOCTOR" },
    select: { id: true, firstName: true, lastName: true, email: true, role: true },
  });
  if (!doctor) throw new Error("Doctor not found");
  const next: WholeHealthReport = {
    ...draft.report,
    assignedDoctorId: doctor.id,
    assignedDoctorName: staffName(doctor),
  };
  await updateCurrentReport(input.userId, next);
  return next;
}

export async function holdWholeHealthReport(input: { userId: string; doctor: Staff }) {
  const draft = await loadWholeHealthDraft(input.userId);
  if (!draft) throw new Error("No report to hold");
  assertOpen(draft.report);
  if (String(input.doctor.role || "").toUpperCase() !== "DOCTOR") {
    throw new Error("Only a doctor can hold this report");
  }
  const next: WholeHealthReport = {
    ...draft.report,
    approvalStatus: "held",
    lastEditedByName: staffName(input.doctor),
    lastEditedAt: new Date().toISOString(),
  };
  await updateCurrentReport(input.userId, next);
  return next;
}

/** Release the report to the member. An admin or a doctor can publish from the member profile. */
export async function approveWholeHealthReport(input: { userId: string; doctor: Staff }) {
  const draft = await loadWholeHealthDraft(input.userId);
  if (!draft) throw new Error("No report to release");
  assertOpen(draft.report);
  if (!canManageWholeHealth(input.doctor.role)) {
    throw new Error("Only an admin or a doctor can publish this report");
  }
  const reviewedAt = new Date().toISOString();
  const next: WholeHealthReport = {
    ...draft.report,
    approvalStatus: "approved",
    reviewedById: input.doctor.id,
    reviewedByName: staffName(input.doctor),
    reviewedAt,
    lastEditedByName: staffName(input.doctor),
    lastEditedAt: reviewedAt,
  };
  await updateCurrentReport(input.userId, next);
  try {
    const { attachWholeHealthReportToHealthCheck } = await import("@/lib/health-check/cycle-report");
    await attachWholeHealthReportToHealthCheck({
      userId: input.userId,
      healthCheckId: next.healthCheckId,
      panelDate: next.facts.sources.find((source) => source.kind === "blood")?.latestDate ?? next.reportDateKey,
      approved: true,
    });
  } catch (error) {
    console.warn("[whole-health] health check link failed", error);
  }

  try {
    await notifyMember({
      userId: draft.member.id,
      intent: "RESULTS_READY",
      title: "Your Whole health report is ready",
      message: `${staffName(input.doctor)} has reviewed and released your Whole health report.`,
      actionUrl: MEMBER_ROUTES.wholeHealth,
      type: "SUCCESS",
      category: "SYSTEM",
    });
  } catch (error) {
    console.warn("[whole-health] notification failed", error);
  }
  return next;
}
