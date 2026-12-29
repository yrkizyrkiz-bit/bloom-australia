import { prisma } from "@/lib/prisma";
import { serviceById } from "@/lib/portal/service-catalogue";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import type { CareJourneyStepView, StepVisit } from "@/lib/portal/care-journey";

export const PAID_DOCTOR_CONSULT_STEP_ID = "paid-doctor-consult";
export const PAID_NUTRITION_CONSULT_STEP_ID = "paid-nutrition-consult";

/** Record that these action-plan services are paid, so Journey does not ask again. */
export async function markActionPlanServicesPaid(userId: string, serviceIds: readonly string[]): Promise<string[]> {
  const nextIds = uniqueIds(serviceIds);
  if (nextIds.length === 0) return loadPaidActionPlanServiceIds(userId);

  const journey = await prisma.careJourney.findUnique({
    where: { userId },
    select: { id: true, paidServiceIds: true },
  });
  if (!journey) return nextIds;

  const paidServiceIds = uniqueIds([...journey.paidServiceIds, ...nextIds]);
  if (paidServiceIds.join(",") === journey.paidServiceIds.join(",")) return paidServiceIds;

  await prisma.careJourney.update({
    where: { id: journey.id },
    data: { paidServiceIds },
  });
  return paidServiceIds;
}

export async function loadPaidActionPlanServiceIds(userId: string): Promise<string[]> {
  const journey = await prisma.careJourney.findUnique({
    where: { userId },
    select: { paidServiceIds: true },
  });
  return uniqueIds(journey?.paidServiceIds ?? []);
}

/**
 * If payment already happened before the paid flag existed, copy those paid
 * services onto the journey from the stored invoices.
 */
export async function syncPaidActionPlanServicesFromInvoices(
  userId: string,
  planServiceIds: readonly string[]
): Promise<string[]> {
  const current = await loadPaidActionPlanServiceIds(userId);
  const unpaid = planServiceIds.filter((id) => !current.includes(id));
  if (unpaid.length === 0) return current;

  const invoices = await prisma.invoice.findMany({
    where: { userId, status: "PAID" },
    select: { description: true },
  });
  const descriptions = invoices.map((row) => (row.description || "").toLowerCase());
  const found = unpaid.filter((id) => {
    const service = serviceById(id);
    if (!service) return false;
    const name = service.name.toLowerCase();
    return descriptions.some((description) => description.includes(name) || description.includes(id));
  });
  if (found.length === 0) return current;
  return markActionPlanServicesPaid(userId, found);
}

export function unpaidActionPlanServiceIds(
  planServiceIds: readonly string[],
  paidServiceIds: readonly string[]
): string[] {
  const paid = new Set(paidServiceIds);
  return planServiceIds.filter((id) => !paid.has(id));
}

/** Paid Doctor Consult and Nutrition Consult appear as their own Journey steps. */
export function paidActionPlanJourneySteps(
  paidServiceIds: readonly string[],
  startPosition: number,
  doctorVisit: StepVisit | null
): CareJourneyStepView[] {
  const steps: CareJourneyStepView[] = [];
  if (paidServiceIds.includes("doctor-consult")) {
    const booked = Boolean(doctorVisit);
    const canReschedule = Boolean(doctorVisit?.bookingId);
    steps.push({
      id: PAID_DOCTOR_CONSULT_STEP_ID,
      position: startPosition + steps.length,
      stepType: "CUSTOM",
      title: "Doctor Consult",
      note: booked ? "Booked" : "Paid. Book this consult.",
      state: booked ? "CURRENT" : "UPCOMING",
      serviceIds: [],
      visit: doctorVisit,
      action: canReschedule
        ? { href: null, label: "Reschedule" }
        : booked
          ? { href: MEMBER_ROUTES.consultBook, label: "Booked" }
          : { href: MEMBER_ROUTES.consultBook, label: "Book" },
    });
  }
  if (paidServiceIds.includes("nutrition-consult")) {
    steps.push({
      id: PAID_NUTRITION_CONSULT_STEP_ID,
      position: startPosition + steps.length,
      stepType: "CUSTOM",
      title: "Nutrition Consult",
      note: "Paid. Your care team will arrange this consult.",
      state: "UPCOMING",
      serviceIds: [],
      visit: null,
      action: { href: MEMBER_ROUTES.careTeam, label: "Message care team" },
    });
  }
  return steps;
}

export function insertPaidActionPlanJourneySteps(
  steps: CareJourneyStepView[],
  paidServiceIds: readonly string[],
  doctorVisit: StepVisit | null
): CareJourneyStepView[] {
  const extra = paidActionPlanJourneySteps(paidServiceIds, 0, doctorVisit);
  if (extra.length === 0) return steps;
  const planIndex = steps.findIndex((step) => step.stepType === "ACTION_PLAN");
  const insertAt = planIndex >= 0 ? planIndex + 1 : steps.length;
  const next = [...steps.slice(0, insertAt), ...extra, ...steps.slice(insertAt)];
  return next.map((step, position) => ({ ...step, position }));
}

function uniqueIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    next.push(id);
  }
  return next;
}
