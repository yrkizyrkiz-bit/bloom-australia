import { CONSULT_GROUPS, groupConsultFacts, RECOMMENDED_SERVICE_IDS, selectedServiceIds, type ConsultGroupId, type ConsultMarkerView } from "@/lib/doctor/consult-results";
import { ensurePublishedCareJourney } from "@/lib/portal/care-journey-service";
import { formatServicePrice, serviceById } from "@/lib/portal/service-catalogue";
import { notifyMember } from "@/lib/notifications/member-notify";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { getHealthCheckRecordStatus } from "@/lib/health-check/fulfilment";
import {
  ensureHealthCheckRecordsForDatedResults,
  loadCycleFacts,
  loadWholeHealthHistoryReport,
  presentedHistoryIdForConsult,
  stampConsultPresentation,
} from "@/lib/health-check/cycle-report";
import { loadStored } from "@/lib/whole-health/store";
import { prisma } from "@/lib/prisma";

export type ConsultPurchaseStatus = "purchased" | "pending";

export type ConsultResultsPayload = {
  userId: string;
  displayName: string;
  groups: Array<{
    id: ConsultGroupId;
    label: string;
    summary: string;
    markers: ConsultMarkerView[];
  }>;
  services: Array<{
    id: string;
    name: string;
    priceLabel: string;
    selected: boolean;
    purchaseStatus: ConsultPurchaseStatus;
  }>;
  published: boolean;
  reportStatus: "draft" | "published" | "facts";
  healthCheck: {
    id: string;
    packageName: string;
    resultDateKey: string | null;
    recordHref: string;
    journeyHref: string;
    reportDateKey: string | null;
  } | null;
};

export async function assertCanPresentMember(actor: { userId: string; role: string }, memberId: string) {
  if (actor.role !== "DOCTOR") return;
  const booking = await prisma.consultationBooking.findFirst({
    where: {
      userId: memberId,
      doctorId: actor.userId,
      status: { in: ["BOOKING_CONFIRMED", "BOOKING_COMPLETED"] },
    },
    select: { id: true },
  });
  if (!booking) throw new Error("This member is not assigned to you");
}

export async function loadConsultResults(
  memberId: string,
  options?: { healthCheckId?: string | null; consultId?: string | null }
): Promise<ConsultResultsPayload> {
  const user = await prisma.user.findUnique({
    where: { id: memberId },
    select: { id: true, firstName: true, lastName: true, gender: true },
  });
  if (!user) throw new Error("Member not found");
  await ensureHealthCheckRecordsForDatedResults(memberId);
  const presentedId = await presentedHistoryIdForConsult(memberId, options?.consultId);
  const healthCheck = await getHealthCheckRecordStatus(memberId, options?.healthCheckId);
  const cycle = healthCheck.record;
  const cycleRow = cycle
    ? await prisma.healthCheck.findUnique({
        where: { id: cycle.id },
        select: { doctorReportHistoryId: true },
      })
    : null;
  const historyId = presentedId ?? cycleRow?.doctorReportHistoryId ?? null;
  const storedReport = await loadWholeHealthHistoryReport(memberId, historyId);
  const cache = await loadStored(memberId);
  const cacheReport = cache?.stored?.kind === "report" ? cache.stored : null;
  const report = storedReport ?? cacheReport;
  const facts = report?.facts ?? (await loadCycleFacts(memberId, cycle?.id));
  if (!facts) throw new Error("There are no results on file to present");

  const [selected, live, purchased] = await Promise.all([
    actionPlanIds(memberId, "DRAFT"),
    actionPlanIds(memberId, "LIVE"),
    purchasedRecommendedIds(memberId),
  ]);
  const grouped = groupConsultFacts(facts);
  await stampConsultPresentation({
    userId: memberId,
    consultId: options?.consultId,
    healthCheckId: cycle?.id ?? null,
    historyId: historyId ?? (report ? cycleRow?.doctorReportHistoryId ?? null : null),
  });
  return {
    userId: user.id,
    displayName: `${user.firstName} ${user.lastName}`.trim(),
    groups: CONSULT_GROUPS.map((group) => ({
      id: group.id,
      label: group.label,
      summary: group.summary,
      markers: grouped[group.id],
    })),
    services: RECOMMENDED_SERVICE_IDS.flatMap((id) => {
      const service = serviceById(id);
      if (!service) return [];
      return [{
        id,
        name: service.name,
        priceLabel: formatServicePrice(service.priceAud),
        selected: selected.includes(id),
        purchaseStatus: purchased.has(id) ? "purchased" : "pending",
      }];
    }),
    published: sameIds(selected, live),
    reportStatus: report ? (report.approvalStatus === "approved" ? "published" : "draft") : "facts",
    healthCheck: cycle
      ? {
          id: cycle.id,
          packageName: cycle.packageName,
          resultDateKey: cycle.resultDateKey,
          recordHref: cycle.recordHref,
          journeyHref: healthCheck.journeyHref,
          reportDateKey: report?.reportDateKey ?? cycle.resultDateKey,
        }
      : null,
  };
}

export async function saveConsultServices(memberId: string, actorId: string, serviceIds: readonly string[]) {
  const ids = selectedServiceIds(serviceIds);
  await writeActionPlanIds(memberId, ids, "DRAFT");
  await upsertConsultActionPlanNote(memberId, actorId, ids);
  const live = await actionPlanIds(memberId, "LIVE");
  return { serviceIds: ids, published: sameIds(ids, live) };
}

export async function publishConsultActionPlan(memberId: string, actorId: string, serviceIds?: readonly string[]) {
  const ids = serviceIds ? selectedServiceIds(serviceIds) : await actionPlanIds(memberId, "DRAFT");
  if (serviceIds) await writeActionPlanIds(memberId, ids, "DRAFT");
  const previousLive = await actionPlanIds(memberId, "LIVE");
  await writeActionPlanIds(memberId, ids, "LIVE");
  await prisma.careJourney.updateMany({
    where: { userId: memberId },
    data: { publishedAt: new Date(), lastPublishedBy: actorId, lastDraftBy: actorId },
  });
  await upsertConsultActionPlanNote(memberId, actorId, ids);
  await notifyActionPlanPublished(memberId, previousLive, ids);
  return { serviceIds: ids, published: true };
}

export async function notifyActionPlanPublished(
  memberId: string,
  previousIds: readonly string[],
  nextIds: readonly string[]
) {
  if (nextIds.length === 0 || sameIds(previousIds, nextIds)) return;
  try {
    await notifyMember({
      userId: memberId,
      intent: "PROGRAM_STEP",
      title: "Your action plan is ready",
      message: "Your doctor added services to your action plan. Open it to review them.",
      actionUrl: MEMBER_ROUTES.journey,
      type: "SUCCESS",
      category: "SYSTEM",
      dedupeDays: 0,
    });
  } catch (error) {
    console.warn("[consult-results] action plan notification failed", error);
  }
}

export async function liveActionPlanIds(memberId: string): Promise<string[]> {
  return actionPlanIds(memberId, "LIVE");
}

async function writeActionPlanIds(memberId: string, ids: readonly string[], lane: "DRAFT" | "LIVE") {
  await ensurePublishedCareJourney(memberId);
  const journey = await prisma.careJourney.findUnique({
    where: { userId: memberId },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  if (!journey) throw new Error("This member has no action plan yet");
  const steps = journey.steps.filter((step) => step.lane === lane).sort((a, b) => a.position - b.position);
  const hasPlan = steps.some((step) => step.stepType === "ACTION_PLAN");
  const next = steps.map((step) => ({
    stepType: step.stepType,
    title: step.title,
    note: step.note,
    state: step.state,
    serviceIds: step.stepType === "ACTION_PLAN" ? [...ids] : step.serviceIds,
  }));
  if (!hasPlan) {
    next.push({
      stepType: "ACTION_PLAN",
      title: "Action plan",
      note: null,
      state: "UPCOMING",
      serviceIds: [...ids],
    });
  }
  await prisma.$transaction(async (tx) => {
    await tx.careJourneyStep.deleteMany({ where: { journeyId: journey.id, lane } });
    await tx.careJourneyStep.createMany({
      data: next.map((step, position) => ({
        journeyId: journey.id,
        lane,
        position,
        ...step,
      })),
    });
  });
}

async function upsertConsultActionPlanNote(memberId: string, actorId: string, ids: readonly string[]) {
  const [actor, booking, purchased] = await Promise.all([
    prisma.user.findUnique({
      where: { id: actorId },
      select: { firstName: true, lastName: true, email: true, role: true },
    }),
    currentConsultBooking(memberId, actorId),
    purchasedRecommendedIds(memberId),
  ]);
  const doctorName = staffDisplayName(actor);
  const consultKey = booking ? `consult:${booking.id}` : `consult:none:${memberId}`;
  const names = ids.flatMap((id) => {
    const service = serviceById(id);
    return service ? [service.name] : [];
  });
  const purchaseLines = ids.flatMap((id) => {
    const service = serviceById(id);
    if (!service) return [];
    return [`${service.name}: ${purchased.has(id) ? "purchased by member" : "member pending purchase"}.`];
  });
  const content = [
    names.length
      ? `The doctor recommended: ${names.join(", ")}.`
      : "The doctor cleared the recommended services on the action plan.",
    ...purchaseLines,
  ].join("\n");
  const existing = await prisma.internalNote.findFirst({
    where: { userId: memberId, title: "Action plan", createdBy: consultKey },
    select: { id: true },
  });
  if (existing) {
    await prisma.internalNote.update({
      where: { id: existing.id },
      data: { content, authorId: actorId, authorName: doctorName, category: "MEDICAL" },
    });
    return;
  }
  await prisma.internalNote.create({
    data: {
      userId: memberId,
      authorId: actorId,
      authorName: doctorName,
      createdBy: consultKey,
      title: "Action plan",
      content,
      category: "MEDICAL",
      isPinned: false,
    },
  });
}

async function currentConsultBooking(memberId: string, actorId: string) {
  return prisma.consultationBooking.findFirst({
    where: {
      userId: memberId,
      status: { in: ["BOOKING_CONFIRMED", "BOOKING_COMPLETED"] },
      OR: [{ doctorId: actorId }, { doctorId: null }],
    },
    orderBy: { scheduledAt: "desc" },
    select: { id: true },
  });
}

async function purchasedRecommendedIds(memberId: string): Promise<Set<string>> {
  const [invoices, dexa, vo2] = await Promise.all([
    prisma.invoice.findMany({
      where: { userId: memberId, status: "PAID" },
      select: { description: true },
    }),
    prisma.appointment.findFirst({
      where: { userId: memberId, title: { contains: "DEXA", mode: "insensitive" } },
      select: { id: true },
    }),
    prisma.appointment.findFirst({
      where: {
        userId: memberId,
        OR: [
          { title: { contains: "VO2", mode: "insensitive" } },
          { title: { contains: "Physical Assessment", mode: "insensitive" } },
        ],
      },
      select: { id: true },
    }),
  ]);
  const descriptions = invoices.map((row) => (row.description || "").toLowerCase());
  const purchased = new Set<string>();
  for (const id of RECOMMENDED_SERVICE_IDS) {
    const service = serviceById(id);
    if (!service) continue;
    const name = service.name.toLowerCase();
    if (descriptions.some((description) => description.includes(name) || description.includes(id))) {
      purchased.add(id);
    }
  }
  if (dexa) purchased.add("dexa-scan");
  if (vo2) purchased.add("vo2-max");
  return purchased;
}

async function actionPlanIds(memberId: string, lane: "DRAFT" | "LIVE"): Promise<string[]> {
  const steps = await prisma.careJourneyStep.findMany({
    where: { journey: { userId: memberId }, lane, stepType: "ACTION_PLAN" },
    select: { serviceIds: true },
  });
  return selectedServiceIds(steps.flatMap((step) => step.serviceIds));
}

function sameIds(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function staffDisplayName(user: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  role?: string | null;
} | null): string {
  const name = `${user?.firstName || ""} ${user?.lastName || ""}`.trim();
  if (name && user?.role === "DOCTOR" && !/^dr\b/i.test(name)) return `Dr ${name}`;
  if (name) return name;
  return user?.email || "Staff";
}
