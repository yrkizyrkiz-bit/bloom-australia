import { prisma } from "@/lib/prisma";
import { countClosedConsults } from "@/lib/portal/care-journey-service";
import { buildMemberLoop, type MemberLoop } from "@/lib/portal/member-loop";
import type { PlanLevel } from "@/lib/portal/plan-level";
import { loadPlanLevel } from "@/lib/portal/plan-level-service";

/**
 * Gathers what is on file for a member and works out their loop.
 *
 * Read-only. It must not call anything that writes, such as
 * getHealthCheckRecordStatus, ensureHealthCheckRecordsForDatedResults,
 * ensurePublishedCareJourney or loadMemberBiomarkerSummary.
 */

export type MemberPlanAndLoop = { plan: PlanLevel; loop: MemberLoop };

/** Results count from the start of that UTC day, because scan and test dates carry no time. */
function startOfUtcDay(iso: string | null): Date | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
}

export async function loadMemberLoop(userId: string, now: Date = new Date()): Promise<MemberPlanAndLoop> {
  const plan = await loadPlanLevel(userId, now);
  const since = startOfUtcDay(plan.startedAt);

  const [cycle, anyBloodResult, dexaScan, vo2Test, valdReport, consultStep] = await Promise.all([
    prisma.healthCheck.findFirst({
      where: { userId },
      orderBy: { purchasedAt: "desc" },
      select: { id: true, purchasedAt: true, resultDateKey: true, doctorReportApprovedAt: true },
    }),
    prisma.biomarkerResult.findFirst({ where: { userId }, select: { id: true } }),
    prisma.dexaScan.findFirst({
      where: { userId, state: "published", ...(since ? { scanDate: { gte: since } } : {}) },
      select: { id: true },
    }),
    prisma.vo2Test.findFirst({
      where: { userId, state: "published", ...(since ? { testedAt: { gte: since } } : {}) },
      select: { id: true },
    }),
    prisma.valdReport.findFirst({
      where: { userId, state: "published", ...(since ? { reportDate: { gte: since } } : {}) },
      select: { id: true },
    }),
    prisma.careJourneyStep.findFirst({
      where: { journey: { userId }, lane: "LIVE", stepType: "DOCTOR_CONSULT" },
      orderBy: { position: "desc" },
      select: { state: true },
    }),
  ]);

  const closedConsults = await countClosedConsults(
    userId,
    cycle ? { id: cycle.id, purchasedAt: cycle.purchasedAt, resultDateKey: cycle.resultDateKey } : null
  );

  // The same tests the care journey applies when it shows these steps to the member.
  const bloodOnFile = cycle ? Boolean(cycle.resultDateKey) : Boolean(anyBloodResult);
  const doctorReportApproved = Boolean(cycle?.doctorReportApprovedAt && cycle.resultDateKey);
  const resultsConsultDone =
    consultStep?.state === "DONE" || consultStep?.state === "SKIPPED" || closedConsults >= 2;

  const loop = buildMemberLoop({
    planTier: plan.tier,
    bloodOnFile,
    dexaOnFile: Boolean(dexaScan),
    physicalOnFile: Boolean(vo2Test || valdReport),
    doctorReportApproved,
    resultsConsultDone,
  });

  return { plan, loop };
}
