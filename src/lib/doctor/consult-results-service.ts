import { bloodPanelConfig, getBiomarkerFromPanel, getEffectiveRange, type BloodPanelCategoryKey } from "@/data/bloodPanelConfig";
import { CONSULT_GROUPS, groupConsultMarkers, RECOMMENDED_SERVICE_IDS, selectedServiceIds, type ConsultGroupId, type ConsultMarkerView } from "@/lib/doctor/consult-results";
import { getLatestCatalogBiomarkerResults } from "@/lib/biomarkers/latest-results";
import { normaliseSex } from "@/lib/biomarkers/status/vocabulary";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { dateKeyInZone } from "@/lib/portal/timeline";
import { ensurePublishedCareJourney } from "@/lib/portal/care-journey-service";
import { formatServicePrice, serviceById } from "@/lib/portal/service-catalogue";
import { notifyMember } from "@/lib/notifications/member-notify";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { getHealthCheckRecordStatus } from "@/lib/health-check/fulfilment";
import { prisma } from "@/lib/prisma";

const ZONE = "Australia/Sydney";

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
  healthCheck: {
    id: string;
    packageName: string;
    resultDateKey: string | null;
    recordHref: string;
    journeyHref: string;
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

export async function loadConsultResults(memberId: string): Promise<ConsultResultsPayload> {
  const user = await prisma.user.findUnique({
    where: { id: memberId },
    select: { id: true, firstName: true, lastName: true, gender: true },
  });
  if (!user) throw new Error("Member not found");
  const [results, selected, live, purchased, healthCheck] = await Promise.all([
    getLatestCatalogBiomarkerResults(memberId),
    actionPlanIds(memberId, "DRAFT"),
    actionPlanIds(memberId, "LIVE"),
    purchasedRecommendedIds(memberId),
    getHealthCheckRecordStatus(memberId),
  ]);
  const sex = normaliseSex(user.gender);
  const byId = new Map(results.map((row) => [row.biomarkerId, row]));
  const markers = [];
  const seen = new Set<string>();
  for (const [panel, config] of Object.entries(bloodPanelConfig) as Array<
    [BloodPanelCategoryKey, (typeof bloodPanelConfig)[BloodPanelCategoryKey]]
  >) {
    for (const biomarker of config.biomarkers) {
      if (seen.has(biomarker.id)) continue;
      seen.add(biomarker.id);
      const row = byId.get(biomarker.id);
      if (!row) continue;
      const found = getBiomarkerFromPanel(biomarker.id);
      const range = found ? getEffectiveRange(found.biomarker, sex) : null;
      markers.push({
        id: biomarker.id,
        name: biomarker.name,
        unit: biomarker.unit,
        panel,
        value: row.value,
        status: row.status,
        testedAt: dayKeyLabel(dateKeyInZone(row.testedAt, ZONE)),
        normalLow: range?.normalLow ?? null,
        normalHigh: range?.normalHigh ?? null,
      });
    }
  }
  const grouped = groupConsultMarkers(markers);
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
    healthCheck: healthCheck.record
      ? {
          id: healthCheck.record.id,
          packageName: healthCheck.record.packageName,
          resultDateKey: healthCheck.record.resultDateKey,
          recordHref: healthCheck.record.recordHref,
          journeyHref: healthCheck.journeyHref,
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
