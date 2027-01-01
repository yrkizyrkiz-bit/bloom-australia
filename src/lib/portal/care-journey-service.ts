import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatServicePrice, quoteServices, serviceById } from "@/lib/portal/service-catalogue";
import {
  CareJourneyError,
  advanceCompletedOnboarding,
  attachVisits,
  inferHealthCheckSteps,
  isHealthCheckEnrolment,
  parseCareJourneyDraft,
  plansMatch,
  stepAction,
  toStepView,
  type CareJourneyStepDraft,
  type CareJourneyStepView,
  type JourneySignals,
  type VisitSource,
  type MemberCareJourney,
  type StaffCareJourney,
} from "@/lib/portal/care-journey";
import { isVisitStillCurrent, sameUtcMinute } from "@/lib/appointments/visit-window";
import { notifyMember } from "@/lib/notifications/member-notify";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  syncPaidActionPlanServicesFromInvoices,
  unpaidActionPlanServiceIds,
} from "@/lib/portal/action-plan-paid";
import { ensurePaidServiceFulfilment } from "@/lib/portal/consult-fulfilment";

/**
 * Stores the health-check plan. Reads appointments, onboarding and whether
 * results exist. It does not write biomarker results or clinical advice.
 */

type JourneyWithSteps = Prisma.CareJourneyGetPayload<{ include: { steps: true } }>;

const OPEN_APPOINTMENT = new Set(["SCHEDULED", "CONFIRMED"]);

export async function ensurePublishedCareJourney(userId: string): Promise<boolean> {
  const journey = await ensureJourney(userId);
  return Boolean(journey);
}

export async function loadMemberCareJourney(userId: string): Promise<MemberCareJourney | null> {
  const existing = await findJourney(userId);
  const found = existing ?? ((await memberIsEnrolled(userId)) ? await ensureJourney(userId) : null);
  const journey = found ? await syncCompletedOnboarding(found) : null;
  if (!journey?.publishedAt) return null;
  const live = laneSteps(journey, "LIVE");
  if (live.length === 0) return null;
  const cycle = await currentHealthCheckCycle(userId);
  const [resultsReady, visits, closedConsults] = await Promise.all([
    cycle ? Promise.resolve(Boolean(cycle.resultDateKey)) : hasBiomarkerResults(userId),
    loadVisits(userId),
    countClosedConsults(userId, cycle),
  ]);
  const planServiceIds = live.filter((step) => step.stepType === "ACTION_PLAN").flatMap((step) => step.serviceIds);
  const paidServiceIds = await syncPaidActionPlanServicesFromInvoices(userId, planServiceIds);
  await ensurePaidServiceFulfilment(userId, paidServiceIds);
  const steps = attachVisits(
    presentMemberJourneySteps(
      live.map((step) => toStepView(step, resultsReady)),
      closedConsults
    ),
    visits
  );
  return {
    publishedAt: journey.publishedAt.toISOString(),
    resultsReady,
    steps,
    actionPlan: actionPlanFor(steps, paidServiceIds),
  };
}

export async function loadStaffCareJourney(userId: string): Promise<StaffCareJourney> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new CareJourneyError("Member not found", 404);
  const found = (await findJourney(userId)) ?? (await ensureJourney(userId));
  if (!found) throw new CareJourneyError("Member not found", 404);
  const journey = await syncCompletedOnboarding(found);
  const cycle = await currentHealthCheckCycle(userId);
  const [resultsReady, visits] = await Promise.all([
    cycle ? Promise.resolve(Boolean(cycle.resultDateKey)) : hasBiomarkerResults(userId),
    loadVisits(userId),
  ]);
  const draft = laneSteps(journey, "DRAFT");
  const live = laneSteps(journey, "LIVE");
  return {
    publishedAt: journey.publishedAt ? journey.publishedAt.toISOString() : null,
    dirty: !plansMatch(draft, live),
    resultsReady,
    draft: attachVisits(
      draft.map((step) => toStepView(step, resultsReady)),
      visits
    ),
    live: attachVisits(
      live.map((step) => toStepView(step, resultsReady)),
      visits
    ),
  };
}

export async function saveCareJourneyDraft(
  userId: string,
  actorId: string,
  input: unknown
): Promise<StaffCareJourney> {
  const steps = parseCareJourneyDraft(input);
  const journey = await requireJourney(userId);
  await prisma.$transaction(async (tx) => {
    await replaceLane(tx, journey.id, "DRAFT", steps);
    await tx.careJourney.update({
      where: { id: journey.id },
      data: { lastDraftBy: actorId },
    });
  });
  return loadStaffCareJourney(userId);
}

export async function publishCareJourney(
  userId: string,
  actorId: string,
  input: unknown
): Promise<StaffCareJourney> {
  const steps = parseCareJourneyDraft(input);
  const journey = await requireJourney(userId);
  const previousLive = laneSteps(journey, "LIVE")
    .filter((step) => step.stepType === "ACTION_PLAN")
    .flatMap((step) => step.serviceIds);
  const nextLive = steps.filter((step) => step.stepType === "ACTION_PLAN").flatMap((step) => step.serviceIds);
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await replaceLane(tx, journey.id, "DRAFT", steps);
    await replaceLane(tx, journey.id, "LIVE", steps);
    await tx.careJourney.update({
      where: { id: journey.id },
      data: { publishedAt: now, lastDraftBy: actorId, lastPublishedBy: actorId },
    });
  });
  if (nextLive.length > 0 && previousLive.join(",") !== nextLive.join(",")) {
    try {
      await notifyMember({
        userId,
        intent: "PROGRAM_STEP",
        title: "Your action plan is ready",
        message: "Your doctor added services to your action plan. Open it to review them.",
        actionUrl: MEMBER_ROUTES.journey,
        type: "SUCCESS",
        category: "SYSTEM",
        dedupeDays: 0,
      });
    } catch (error) {
      console.warn("[care-journey] action plan notification failed", error);
    }
  }
  return loadStaffCareJourney(userId);
}

export async function syncPublishedOnboarding(userId: string): Promise<void> {
  const journey = await findJourney(userId);
  if (journey) await syncCompletedOnboarding(journey);
}

async function syncCompletedOnboarding(journey: JourneyWithSteps): Promise<JourneyWithSteps> {
  const signals = await loadSignals(journey.userId, await currentHealthCheckCycle(journey.userId));
  const lanes = (["DRAFT", "LIVE"] as const).map((lane) => {
    const current = laneSteps(journey, lane);
    return { lane, current, next: advanceCompletedOnboarding(current, signals.onboardingComplete) };
  });
  if (lanes.every((lane) => plansMatch(lane.current, lane.next))) return journey;
  await prisma.$transaction(async (tx) => {
    for (const lane of lanes) {
      if (!plansMatch(lane.current, lane.next)) await replaceLane(tx, journey.id, lane.lane, lane.next);
    }
  });
  return (await findJourney(journey.userId)) ?? journey;
}

async function requireJourney(userId: string): Promise<JourneyWithSteps> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new CareJourneyError("Member not found", 404);
  const journey = (await findJourney(userId)) ?? (await ensureJourney(userId));
  if (!journey) throw new CareJourneyError("Member not found", 404);
  return journey;
}

async function ensureJourney(userId: string): Promise<JourneyWithSteps | null> {
  const existing = await findJourney(userId);
  if (existing) return existing;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) return null;

  const steps = inferHealthCheckSteps(await loadSignals(userId, await currentHealthCheckCycle(userId)));
  try {
    return await prisma.careJourney.create({
      data: {
        userId,
        publishedAt: new Date(),
        steps: {
          create: [...laneRows(steps, "DRAFT"), ...laneRows(steps, "LIVE")],
        },
      },
      include: { steps: { orderBy: { position: "asc" } } },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return findJourney(userId);
    }
    throw error;
  }
}

async function memberIsEnrolled(userId: string): Promise<boolean> {
  const [membership, funnel, results] = await Promise.all([
    prisma.entitlement.findFirst({
      where: { userId, status: "ACTIVE", type: "SCOPE", key: "MEMBERSHIP" },
      select: { id: true },
    }),
    prisma.portalQuizSubmission.findFirst({
      where: { userId, programKey: "BIOLOGICAL_CLOCK", source: "membership_funnel" },
      select: { id: true },
    }),
    prisma.biomarkerResult.findFirst({ where: { userId }, select: { id: true } }),
  ]);
  return isHealthCheckEnrolment({
    hasMembership: Boolean(membership),
    hasFunnelQuiz: Boolean(funnel),
    hasBiomarkerResults: Boolean(results),
  });
}

async function loadVisits(userId: string, currentOnly = true): Promise<VisitSource[]> {
  const [appointments, bookings] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        userId,
        status: { in: ["SCHEDULED", "CONFIRMED"] },
        type: { in: ["CONSULTATION", "FOLLOW_UP"] },
      },
      select: { scheduledAt: true, duration: true },
    }),
    prisma.consultationBooking.findMany({
      where: {
        userId,
        status: {
          in: currentOnly
            ? ["BOOKING_CONFIRMED", "BOOKING_RESCHEDULED"]
            : ["BOOKING_CONFIRMED", "BOOKING_RESCHEDULED", "BOOKING_COMPLETED"],
        },
      },
      select: {
        id: true,
        scheduledAt: true,
        duration: true,
        appointmentType: true,
        meetUrl: true,
        doctorStartedAt: true,
      },
    }),
  ]);
  const liveBookings = currentOnly
    ? bookings.filter((row) => isVisitStillCurrent(row.scheduledAt, row.duration))
    : bookings;
  const liveAppointments = appointments.filter(
    (row) =>
      (!currentOnly || isVisitStillCurrent(row.scheduledAt, row.duration)) &&
      !bookings.some((booking) => sameUtcMinute(row.scheduledAt, booking.scheduledAt))
  );
  return [
    ...liveAppointments.map((row) => ({
      bookingId: null,
      scheduledAt: row.scheduledAt,
      duration: row.duration,
      appointmentType: null,
    })),
    ...liveBookings.map((row) => ({
      bookingId: row.id,
      scheduledAt: row.scheduledAt,
      duration: row.duration,
      appointmentType: row.appointmentType,
      meetUrl: row.meetUrl,
      doctorStartedAt: row.doctorStartedAt,
    })),
  ];
}

/** Completed consultations in a blood-test cycle. Read-only; also used by the member loop. */
export async function countClosedConsults(
  userId: string,
  cycle: HealthCheckCycle | null = null
): Promise<number> {
  const [appointments, bookings] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        userId,
        type: { in: ["CONSULTATION", "FOLLOW_UP"] },
        status: "COMPLETED",
      },
      select: { scheduledAt: true },
    }),
    prisma.consultationBooking.findMany({
      where: { userId, status: "BOOKING_COMPLETED" },
      select: { scheduledAt: true },
    }),
  ]);
  return Math.max(
    appointments.filter((row) => inCycle(row.scheduledAt, cycle)).length,
    bookings.filter((row) => inCycle(row.scheduledAt, cycle)).length
  );
}

function presentMemberJourneySteps(
  steps: CareJourneyStepView[],
  closedConsults: number
): CareJourneyStepView[] {
  const meetDone = closedConsults >= 1;
  const consultDone = closedConsults >= 2;
  const presented = steps.map((step) => {
    if (step.state === "SKIPPED") return step;
    if (step.stepType === "MEET_DOCTOR" && meetDone) {
      return {
        ...step,
        state: "DONE" as const,
        note: null,
        visit: null,
        action: stepAction({ stepType: step.stepType, state: "DONE" }, true),
      };
    }
    if (step.stepType === "DOCTOR_CONSULT" && consultDone) {
      return {
        ...step,
        state: "DONE" as const,
        note: null,
        visit: null,
        action: stepAction({ stepType: step.stepType, state: "DONE" }, true),
      };
    }
    if (
      (step.stepType === "MEET_DOCTOR" || step.stepType === "DOCTOR_CONSULT") &&
      (step.note ?? "").trim().toLowerCase() === "booked" &&
      !step.visit
    ) {
      return {
        ...step,
        note: null,
        action: stepAction({ stepType: step.stepType, state: step.state }, true),
      };
    }
    return step;
  });

  if (presented.some((step) => step.state === "CURRENT")) return presented;
  const nextOpen = presented.find((step) => step.state === "UPCOMING");
  if (!nextOpen) return presented;
  return presented.map((step) =>
    step.id === nextOpen.id ? { ...step, state: "CURRENT" as const } : step
  );
}

export type HealthCheckCycle = {
  id: string;
  purchasedAt: Date;
  resultDateKey: string | null;
};

async function currentHealthCheckCycle(userId: string): Promise<HealthCheckCycle | null> {
  if (!prisma.healthCheck) return null;
  try {
    return await prisma.healthCheck.findFirst({
      where: { userId },
      orderBy: { purchasedAt: "desc" },
      select: { id: true, purchasedAt: true, resultDateKey: true },
    });
  } catch {
    return null;
  }
}

function inCycle(at: Date, cycle: HealthCheckCycle | null): boolean {
  if (!cycle) return true;
  return at.getTime() >= cycle.purchasedAt.getTime();
}

async function hasBiomarkerResults(userId: string): Promise<boolean> {
  const row = await prisma.biomarkerResult.findFirst({ where: { userId }, select: { id: true } });
  return Boolean(row);
}

async function loadSignals(userId: string, cycle: HealthCheckCycle | null = null): Promise<JourneySignals> {
  const [background, appointments, bookings, results] = await Promise.all([
    prisma.memberHealthBackground.findUnique({
      where: { userId },
      select: { completedAt: true },
    }),
    prisma.appointment.findMany({
      where: { userId },
      select: { type: true, status: true, scheduledAt: true, duration: true },
    }),
    prisma.consultationBooking.findMany({
      where: { userId },
      select: { status: true, scheduledAt: true, duration: true },
    }),
    cycle
      ? Promise.resolve(cycle.resultDateKey ? { id: cycle.id } : null)
      : prisma.biomarkerResult.findFirst({ where: { userId }, select: { id: true } }),
  ]);

  const consults = appointments.filter(
    (row) =>
      (row.type === "CONSULTATION" || row.type === "FOLLOW_UP") && inCycle(row.scheduledAt, cycle)
  );
  const cycleBookings = bookings.filter((row) => inCycle(row.scheduledAt, cycle));
  const blood = appointments.filter((row) => row.type === "BLOOD_TEST" && inCycle(row.scheduledAt, cycle));
  const completedConsultations = Math.max(
    consults.filter((row) => row.status === "COMPLETED").length,
    cycleBookings.filter((row) => row.status === "BOOKING_COMPLETED").length
  );
  const openConsultations =
    consults.filter(
      (row) =>
        OPEN_APPOINTMENT.has(row.status) &&
        isVisitStillCurrent(row.scheduledAt, row.duration) &&
        !cycleBookings.some((booking) => sameUtcMinute(row.scheduledAt, booking.scheduledAt))
    ).length +
    cycleBookings.filter(
      (row) =>
        (row.status === "BOOKING_CONFIRMED" || row.status === "BOOKING_RESCHEDULED") &&
        isVisitStillCurrent(row.scheduledAt, row.duration)
    ).length;
  return {
    onboardingComplete: Boolean(background?.completedAt),
    completedConsultations,
    openConsultations,
    completedBloodDraws: blood.filter((row) => row.status === "COMPLETED").length,
    openBloodDraws: blood.filter((row) => OPEN_APPOINTMENT.has(row.status)).length,
    hasBiomarkerResults: Boolean(results),
  };
}

/** Start a new published plan cycle after a later Health Check purchase. */
export async function resetCareJourneyForHealthCheckCycle(userId: string): Promise<void> {
  const journey = (await findJourney(userId)) ?? (await ensureJourney(userId));
  if (!journey) return;
  const cycle = await currentHealthCheckCycle(userId);
  const inferred = inferHealthCheckSteps(await loadSignals(userId, cycle));
  const live = laneSteps(journey, "LIVE");
  const next = inferred.map((step) => {
    const existing = live.find((candidate) => candidate.stepType === step.stepType);
    return existing ? { ...step, title: existing.title } : step;
  });
  await prisma.$transaction(async (tx) => {
    await replaceLane(tx, journey.id, "DRAFT", next);
    await replaceLane(tx, journey.id, "LIVE", next);
    await tx.careJourney.update({
      where: { id: journey.id },
      data: { publishedAt: journey.publishedAt ?? new Date(), paidServiceIds: [] },
    });
  });
}

async function findJourney(userId: string): Promise<JourneyWithSteps | null> {
  return prisma.careJourney.findUnique({
    where: { userId },
    include: { steps: { orderBy: { position: "asc" } } },
  });
}

function laneSteps(journey: JourneyWithSteps, lane: "DRAFT" | "LIVE"): Array<CareJourneyStepDraft & { id: string; position: number }> {
  return journey.steps
    .filter((step) => step.lane === lane)
    .sort((a, b) => a.position - b.position)
    .map((step) => ({
      id: step.id,
      position: step.position,
      stepType: step.stepType,
      title: step.title,
      note: step.note,
      state: step.state,
      serviceIds: step.serviceIds,
    }));
}

function laneRows(steps: CareJourneyStepDraft[], lane: "DRAFT" | "LIVE") {
  const now = new Date();
  return steps.map((step, position) => ({
    lane,
    position,
    stepType: step.stepType,
    title: step.title,
    note: step.note,
    state: step.state,
    serviceIds: step.serviceIds,
    updatedAt: now,
  }));
}

async function replaceLane(
  tx: Prisma.TransactionClient,
  journeyId: string,
  lane: "DRAFT" | "LIVE",
  steps: CareJourneyStepDraft[]
) {
  await tx.careJourneyStep.deleteMany({ where: { journeyId, lane } });
  const now = new Date();
  await tx.careJourneyStep.createMany({
    data: steps.map((step, position) => ({
      journeyId,
      lane,
      position,
      stepType: step.stepType,
      title: step.title,
      note: step.note,
      state: step.state,
      serviceIds: step.serviceIds,
      updatedAt: now,
    })),
  });
}

function actionPlanFor(
  steps: Array<Pick<CareJourneyStepView, "stepType" | "serviceIds">>,
  paidServiceIds: readonly string[]
): MemberCareJourney["actionPlan"] {
  const serviceIds: string[] = [];
  for (const step of steps) {
    if (step.stepType !== "ACTION_PLAN") continue;
    for (const id of step.serviceIds) {
      if (!serviceIds.includes(id)) serviceIds.push(id);
    }
  }
  const paid = new Set(paidServiceIds);
  const services = serviceIds.flatMap((id) => {
    const service = serviceById(id);
    if (!service) return [];
    return [{
      id: service.id,
      name: service.name,
      priceLabel: formatServicePrice(service.priceAud),
      paid: paid.has(service.id),
    }];
  });
  const unpaidIds = unpaidActionPlanServiceIds(services.map((service) => service.id), paidServiceIds);
  const quote = quoteServices(unpaidIds);
  return {
    serviceIds: services.map((service) => service.id),
    services,
    totalLabel: quote ? formatServicePrice(quote.amountAud) : null,
  };
}
