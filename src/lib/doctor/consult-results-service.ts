import { bloodPanelConfig, getBiomarkerFromPanel, getEffectiveRange, type BloodPanelCategoryKey } from "@/data/bloodPanelConfig";
import { CONSULT_GROUPS, groupConsultMarkers, RECOMMENDED_SERVICE_IDS, selectedServiceIds, type ConsultGroupId, type ConsultMarkerView } from "@/lib/doctor/consult-results";
import { getLatestCatalogBiomarkerResults } from "@/lib/biomarkers/latest-results";
import { normaliseSex } from "@/lib/biomarkers/status/vocabulary";
import { dayKeyLabel } from "@/lib/portal/date-labels";
import { dateKeyInZone } from "@/lib/portal/timeline";
import { ensurePublishedCareJourney } from "@/lib/portal/care-journey-service";
import { formatServicePrice, serviceById } from "@/lib/portal/service-catalogue";
import { prisma } from "@/lib/prisma";

const ZONE = "Australia/Sydney";

export type ConsultResultsPayload = {
  userId: string;
  displayName: string;
  groups: Array<{
    id: ConsultGroupId;
    label: string;
    summary: string;
    markers: ConsultMarkerView[];
  }>;
  services: Array<{ id: string; name: string; priceLabel: string; selected: boolean }>;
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
  const [results, selected] = await Promise.all([
    getLatestCatalogBiomarkerResults(memberId),
    currentActionPlanIds(memberId),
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
      return [{ id, name: service.name, priceLabel: formatServicePrice(service.priceAud), selected: selected.includes(id) }];
    }),
  };
}

export async function saveConsultServices(memberId: string, actorId: string, serviceIds: readonly string[]) {
  const ids = selectedServiceIds(serviceIds);
  await ensurePublishedCareJourney(memberId);
  const journey = await prisma.careJourney.findUnique({
    where: { userId: memberId },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  if (!journey) throw new Error("This member has no action plan yet");
  await prisma.$transaction(async (tx) => {
    for (const lane of ["DRAFT", "LIVE"] as const) {
      const steps = journey.steps.filter((step) => step.lane === lane).sort((a, b) => a.position - b.position);
      const hasPlan = steps.some((step) => step.stepType === "ACTION_PLAN");
      const next = steps.map((step) => ({
        stepType: step.stepType,
        title: step.title,
        note: step.note,
        state: step.state,
        serviceIds: step.stepType === "ACTION_PLAN" ? ids : step.serviceIds,
      }));
      if (!hasPlan) {
        next.push({
          stepType: "ACTION_PLAN",
          title: "Action plan",
          note: null,
          state: "UPCOMING",
          serviceIds: ids,
        });
      }
      await tx.careJourneyStep.deleteMany({ where: { journeyId: journey.id, lane } });
      await tx.careJourneyStep.createMany({
        data: next.map((step, position) => ({
          journeyId: journey.id,
          lane,
          position,
          ...step,
        })),
      });
    }
  });
  const names = ids.flatMap((id) => {
    const service = serviceById(id);
    return service ? [service.name] : [];
  });
  await prisma.internalNote.create({
    data: {
      userId: memberId,
      authorId: actorId,
      title: "Action plan",
      content: names.length
        ? `The doctor recommended: ${names.join(", ")}.`
        : "The doctor cleared the recommended services on the action plan.",
      category: "MEDICAL",
      isPinned: false,
    },
  });
  return ids;
}

async function currentActionPlanIds(memberId: string): Promise<string[]> {
  const steps = await prisma.careJourneyStep.findMany({
    where: { journey: { userId: memberId }, lane: "LIVE", stepType: "ACTION_PLAN" },
    select: { serviceIds: true },
  });
  return selectedServiceIds(steps.flatMap((step) => step.serviceIds));
}
