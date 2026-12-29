import { serviceById } from "@/lib/portal/service-catalogue";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { dateKeyInZone, formatDateKey, formatTimeInZone } from "@/lib/portal/timeline";
import { memberMeetState } from "@/lib/telehealth/access";
import { isVisitStillCurrent } from "@/lib/appointments/visit-window";

/**
 * The health-check plan shown on Timeline.
 * Program journeys (weight, hair, sexual health) keep their own steps.
 * Staff edit a draft. The member sees the live copy after publish.
 */

export const CARE_JOURNEY_STEP_TYPES = [
  "ONBOARDING",
  "MEET_DOCTOR",
  "BLOOD_DRAW",
  "BIOMARKER_INSIGHTS",
  "DOCTOR_CONSULT",
  "ACTION_PLAN",
  "CUSTOM",
] as const;

export const CARE_JOURNEY_STEP_STATES = ["UPCOMING", "CURRENT", "DONE", "SKIPPED"] as const;

export type CareJourneyStepType = (typeof CARE_JOURNEY_STEP_TYPES)[number];
export type CareJourneyStepState = (typeof CARE_JOURNEY_STEP_STATES)[number];

export type CareJourneyStepDraft = {
  stepType: CareJourneyStepType;
  title: string;
  note: string | null;
  state: CareJourneyStepState;
  serviceIds: string[];
};

export type CareJourneyStepAction = {
  href: string | null;
  label: string;
};

export type StepVisit = {
  bookingId: string | null;
  scheduledAt: string;
  when: string;
  detail: string;
  /** ready: the member can open the consultation from this step. */
  video: "waiting" | "ready" | null;
};

export type VisitSource = {
  bookingId: string | null;
  scheduledAt: Date;
  duration: number;
  appointmentType: string | null;
  meetUrl?: string | null;
  doctorStartedAt?: Date | null;
};

export type CareJourneyStepView = CareJourneyStepDraft & {
  id: string;
  position: number;
  action: CareJourneyStepAction;
  visit: StepVisit | null;
};

export type MemberCareJourney = {
  publishedAt: string | null;
  resultsReady: boolean;
  steps: CareJourneyStepView[];
  actionPlan: {
    serviceIds: string[];
    services: { id: string; name: string; priceLabel: string; paid: boolean }[];
    totalLabel: string | null;
  };
};

export type StaffCareJourney = {
  publishedAt: string | null;
  dirty: boolean;
  resultsReady: boolean;
  draft: CareJourneyStepView[];
  live: CareJourneyStepView[];
};

export const STEP_TYPE_LABEL: Record<CareJourneyStepType, string> = {
  ONBOARDING: "Onboarding",
  MEET_DOCTOR: "Meet your doctor",
  BLOOD_DRAW: "Complete blood draw",
  BIOMARKER_INSIGHTS: "Biomarker insights",
  DOCTOR_CONSULT: "Doctor consultation",
  ACTION_PLAN: "Action plan",
  CUSTOM: "Custom step",
};

export const DEFAULT_HEALTH_CHECK_STEPS: readonly CareJourneyStepDraft[] = [
  { stepType: "ONBOARDING", title: "Onboarding", note: null, state: "CURRENT", serviceIds: [] },
  { stepType: "MEET_DOCTOR", title: "Meet your doctor", note: null, state: "UPCOMING", serviceIds: [] },
  { stepType: "BLOOD_DRAW", title: "Complete blood draw", note: null, state: "UPCOMING", serviceIds: [] },
  { stepType: "BIOMARKER_INSIGHTS", title: "Biomarker insights", note: null, state: "UPCOMING", serviceIds: [] },
  { stepType: "DOCTOR_CONSULT", title: "Doctor consultation", note: null, state: "UPCOMING", serviceIds: [] },
  { stepType: "ACTION_PLAN", title: "Action plan", note: null, state: "UPCOMING", serviceIds: [] },
];

export type JourneySignals = {
  onboardingComplete: boolean;
  completedConsultations: number;
  openConsultations: number;
  completedBloodDraws: number;
  openBloodDraws: number;
  hasBiomarkerResults: boolean;
};

export class CareJourneyError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "CareJourneyError";
    this.status = status;
  }
}

const STEP_TYPES = new Set<string>(CARE_JOURNEY_STEP_TYPES);
const STEP_STATES = new Set<string>(CARE_JOURNEY_STEP_STATES);

export function isHealthCheckEnrolment(input: {
  hasMembership: boolean;
  hasFunnelQuiz: boolean;
  hasBiomarkerResults: boolean;
}): boolean {
  return input.hasMembership || input.hasFunnelQuiz || input.hasBiomarkerResults;
}

/** First plan for someone already on file. Later staff edits replace this only through publish. */
export function inferHealthCheckSteps(signals: JourneySignals): CareJourneyStepDraft[] {
  const meetDone = signals.completedConsultations >= 1;
  const meetBooked = !meetDone && signals.openConsultations >= 1;
  const bloodDone = signals.completedBloodDraws >= 1 || signals.hasBiomarkerResults;
  const bloodBooked = !bloodDone && signals.openBloodDraws >= 1;
  const consultDone = signals.completedConsultations >= 2;
  const consultBooked =
    !consultDone &&
    (signals.completedConsultations >= 1
      ? signals.openConsultations >= 1
      : signals.openConsultations >= 2);

  const progress: Record<string, "done" | "booked" | "open"> = {
    ONBOARDING: signals.onboardingComplete ? "done" : "open",
    MEET_DOCTOR: meetDone ? "done" : meetBooked ? "booked" : "open",
    BLOOD_DRAW: bloodDone ? "done" : bloodBooked ? "booked" : "open",
    BIOMARKER_INSIGHTS: signals.hasBiomarkerResults ? "done" : "open",
    DOCTOR_CONSULT: consultDone ? "done" : consultBooked ? "booked" : "open",
    ACTION_PLAN: "open",
  };

  let assigned = false;
  return DEFAULT_HEALTH_CHECK_STEPS.map((step) => {
    const flag = progress[step.stepType] ?? "open";
    const note = flag === "booked" ? "Booked" : null;
    if (flag === "done") {
      return { ...step, state: "DONE", note: null, serviceIds: [] };
    }
    if (!assigned) {
      assigned = true;
      return { ...step, state: "CURRENT", note, serviceIds: [] };
    }
    return { ...step, state: "UPCOMING", note, serviceIds: [] };
  });
}

/**
 * A finished health background closes onboarding on a plan that was already published.
 * Custom titles and the other steps stay as staff left them.
 */
export function advanceCompletedOnboarding(
  steps: readonly CareJourneyStepDraft[],
  onboardingComplete: boolean
): CareJourneyStepDraft[] {
  const copy = steps.map((step) => ({ ...step, serviceIds: [...step.serviceIds] }));
  if (!onboardingComplete) return copy;
  const index = copy.findIndex((step) => step.stepType === "ONBOARDING");
  const current = index >= 0 ? copy[index] : undefined;
  if (!current || current.state === "DONE" || current.state === "SKIPPED") return copy;
  const wasCurrent = current.state === "CURRENT";
  current.state = "DONE";
  current.note = null;
  if (!wasCurrent) return copy;
  const focus = copy.findIndex((step) => step.state !== "DONE" && step.state !== "SKIPPED");
  if (focus < 0) return copy;
  return copy.map((step, item) => {
    if (step.state === "DONE" || step.state === "SKIPPED") return step;
    if (item === focus) return { ...step, state: "CURRENT" };
    if (step.state === "CURRENT") return { ...step, state: "UPCOMING" };
    return step;
  });
}

export function stepStateLabel(state: CareJourneyStepState): string {
  switch (state) {
    case "CURRENT":
      return "Now";
    case "DONE":
      return "Done";
    case "SKIPPED":
      return "Skipped";
    case "UPCOMING":
      return "Upcoming";
  }
}

/** What a member click does. Insights stay closed until results are on file. */
export function stepAction(
  step: { stepType: CareJourneyStepType; state: CareJourneyStepState },
  resultsReady: boolean
): CareJourneyStepAction {
  if (step.state === "SKIPPED") return { href: null, label: "Skipped" };

  switch (step.stepType) {
    case "ONBOARDING":
      return {
        href: `${MEMBER_ROUTES.settings}?tab=health`,
        label: step.state === "DONE" ? "Review health background" : "Continue onboarding",
      };
    case "BLOOD_DRAW":
      return {
        href: MEMBER_ROUTES.careTeam,
        label: step.state === "DONE" ? "Message care team" : "Book or reschedule",
      };
    case "MEET_DOCTOR":
    case "DOCTOR_CONSULT":
      return {
        href: step.state === "DONE" ? MEMBER_ROUTES.careTeam : MEMBER_ROUTES.consultBook,
        label: step.state === "DONE" ? "Message care team" : "Book",
      };
    case "BIOMARKER_INSIGHTS":
      if (!resultsReady) return { href: null, label: "Waiting for results" };
      return { href: MEMBER_ROUTES.biomarkers, label: "View biomarker insights" };
    case "ACTION_PLAN":
      return { href: MEMBER_ROUTES.journey, label: "Open action plan" };
    default:
      return { href: MEMBER_ROUTES.journey, label: "Open this step" };
  }
}

export function parseCareJourneyDraft(input: unknown): CareJourneyStepDraft[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > 12) {
    throw new CareJourneyError("A care plan needs between 1 and 12 steps");
  }

  const parsed = input.map((item, index) => {
    const label = `Step ${index + 1}`;
    if (!item || typeof item !== "object") throw new CareJourneyError(`${label} is incomplete`);
    const row = item as Record<string, unknown>;
    if (typeof row.stepType !== "string" || !STEP_TYPES.has(row.stepType)) {
      throw new CareJourneyError(`${label} has an unknown type`);
    }
    const stepType = row.stepType as CareJourneyStepType;
    const title = typeof row.title === "string" ? row.title.trim().replace(/\s+/g, " ") : "";
    if (!title || title.length > 80) {
      throw new CareJourneyError(`${label} needs a title under 80 characters`);
    }
    let note: string | null = null;
    if (typeof row.note === "string" && row.note.trim()) {
      note = row.note.trim();
      if (note.length > 500) throw new CareJourneyError(`${label} note is too long`);
    }
    if (typeof row.state !== "string" || !STEP_STATES.has(row.state)) {
      throw new CareJourneyError(`${label} has an unknown status`);
    }
    const state = row.state as CareJourneyStepState;
    const serviceIds = stepType === "ACTION_PLAN" ? parseServiceIds(row.serviceIds) : [];
    return { stepType, title, note, state, serviceIds };
  });

  return focusCurrent(parsed);
}

export function focusCurrent(steps: CareJourneyStepDraft[], preferredIndex?: number): CareJourneyStepDraft[] {
  const firstCurrent = steps.findIndex((step) => step.state === "CURRENT");
  const firstOpen = steps.findIndex((step) => step.state === "UPCOMING" || step.state === "CURRENT");
  const currentIndex =
    preferredIndex != null && steps[preferredIndex] && steps[preferredIndex].state !== "DONE" && steps[preferredIndex].state !== "SKIPPED"
      ? preferredIndex
      : firstCurrent >= 0
        ? firstCurrent
        : firstOpen;

  return steps.map((step, index) => {
    if (step.state === "DONE" || step.state === "SKIPPED") return step;
    if (index === currentIndex) return { ...step, state: "CURRENT" };
    if (step.state === "CURRENT") return { ...step, state: "UPCOMING" };
    return step;
  });
}

export function plansMatch(left: readonly CareJourneyStepDraft[], right: readonly CareJourneyStepDraft[]): boolean {
  return JSON.stringify(left.map(fingerprint)) === JSON.stringify(right.map(fingerprint));
}

export function toStepView(
  step: CareJourneyStepDraft & { id: string; position: number },
  resultsReady: boolean
): CareJourneyStepView {
  return { ...step, action: stepAction(step, resultsReady), visit: null };
}

const VISIT_ZONE = "Australia/Sydney";

/** The next confirmed doctor visit still ahead of now. */
export function nextCurrentVisit(sources: readonly VisitSource[], now = new Date()): StepVisit | null {
  const next = sources
    .filter((source) => isVisitStillCurrent(source.scheduledAt, source.duration, now))
    .sort((left, right) => left.scheduledAt.getTime() - right.scheduledAt.getTime())[0];
  return next ? describeVisit(next) : null;
}

/**
 * Visit to show on a paid Doctor Consult step: the current booking, or the
 * most recent confirmed visit if that booking has already passed.
 */
export function paidConsultVisit(sources: readonly VisitSource[], now = new Date()): StepVisit | null {
  const current = nextCurrentVisit(sources, now);
  if (current) return current;
  const latest = [...sources].sort((left, right) => right.scheduledAt.getTime() - left.scheduledAt.getTime())[0];
  if (!latest) return null;
  const visit = describeVisit(latest);
  return { ...visit, bookingId: null, video: null };
}

/** The next confirmed doctor visit, shown on the first open doctor step. */
export function attachVisits<T extends { stepType: CareJourneyStepType; state: CareJourneyStepState }>(
  steps: readonly T[],
  sources: readonly VisitSource[],
  now = new Date()
): Array<T & { visit: StepVisit | null }> {
  const next = sources
    .filter((source) => isVisitStillCurrent(source.scheduledAt, source.duration, now))
    .sort((left, right) => left.scheduledAt.getTime() - right.scheduledAt.getTime())[0];
  const target = steps.find(
    (step) =>
      (step.stepType === "MEET_DOCTOR" || step.stepType === "DOCTOR_CONSULT") &&
      step.state !== "DONE" &&
      step.state !== "SKIPPED"
  );
  return steps.map((step) => {
    const chosen = Boolean(next && target && step === target);
    const visit = chosen && next ? describeVisit(next) : null;
    if (!visit || !("action" in step)) return { ...step, visit };
    const action = (step as { action?: CareJourneyStepAction }).action;
    if (!action || !visit.bookingId) return { ...step, visit };
    return {
      ...step,
      visit,
      action: { ...action, label: "Reschedule", href: null },
    };
  });
}

function describeVisit(source: VisitSource): StepVisit {
  const day = formatDateKey(dateKeyInZone(source.scheduledAt, VISIT_ZONE));
  const time = formatTimeInZone(source.scheduledAt, VISIT_ZONE);
  const video = memberMeetState({
    doctorStartedAt: source.doctorStartedAt ?? null,
    meetUrl: source.meetUrl ?? null,
  });
  const kind = source.bookingId || video ? "Video consult" : "Doctor visit";
  const length = source.duration > 0 ? `${source.duration} min` : null;
  return {
    bookingId: source.bookingId,
    scheduledAt: source.scheduledAt.toISOString(),
    when: time ? `${day}, ${time}` : day,
    detail: [kind, length].filter(Boolean).join(" · "),
    video,
  };
}

export type PlanTask = {
  id: string;
  title: string;
  detail: string;
  href: string | null;
  actionLabel: string;
  bookingId?: string | null;
  video?: "waiting" | "ready" | null;
};

export type PlanTaskList = {
  advice: string;
  tasks: PlanTask[];
};

const APPOINTMENT_STEP = new Set<CareJourneyStepType>(["MEET_DOCTOR", "BLOOD_DRAW", "DOCTOR_CONSULT"]);

/** Tasks the member can start, taken from the live plan. George’s line is the due step. */
export function planTasks(steps: readonly CareJourneyStepView[]): PlanTaskList {
  if (steps.length === 0) {
    return {
      advice: "Your health check tasks will show here once your plan is published.",
      tasks: [],
    };
  }

  const open = steps.filter((step) => step.state === "CURRENT" || step.state === "UPCOMING");
  if (open.length === 0) {
    return { advice: "Nothing else is due on your health check.", tasks: [] };
  }

  const current = open.find((step) => step.state === "CURRENT") ?? open[0];
  const next = open.find((step) => step.id !== current.id);
  const chosen = (next && APPOINTMENT_STEP.has(next.stepType) ? [current, next] : [current]).slice(0, 2);

  return {
    advice: georgeAdvice(current, chosen.length > 1 ? next ?? null : null),
    tasks: chosen.map(taskFor),
  };
}

function taskFor(step: CareJourneyStepView): PlanTask {
  const booked = stepIsBooked(step);
  const copy = taskCopy(step, booked);
  const bookingId = step.visit?.bookingId ?? null;
  const video = step.visit?.video ?? null;
  const canJoin = Boolean(bookingId && video === "ready");
  return {
    id: step.id,
    title: copy.title,
    detail: copy.detail,
    href:
      step.action.href ??
      (booked && (step.stepType === "MEET_DOCTOR" || step.stepType === "DOCTOR_CONSULT")
        ? MEMBER_ROUTES.consultBook
        : null),
    actionLabel: canJoin
      ? "Join consultation"
      : booked
        ? step.stepType === "DOCTOR_CONSULT" ||
          step.action.label === "Book" ||
          step.action.label === "Book or reschedule" ||
          step.action.label === "Reschedule"
          ? "View"
          : step.action.label
        : step.action.label,
    bookingId,
    video,
  };
}

function taskCopy(step: CareJourneyStepView, booked: boolean): { title: string; detail: string } {
  switch (step.stepType) {
    case "ONBOARDING":
      return {
        title: "Complete your onboarding",
        detail: "Add your health background so your care team has it before you meet.",
      };
    case "MEET_DOCTOR":
      return booked
        ? {
            title: "Get ready for your doctor appointment",
            detail: step.visit
              ? `${step.visit.when}. ${step.visit.detail}.`
              : "Your visit is booked. Message your care team if the time needs to change.",
          }
        : {
            title: "Book your doctor visit",
            detail: "Choose a time for your first visit with your doctor.",
          };
    case "BLOOD_DRAW":
      return booked
        ? {
            title: "Get ready for your blood draw",
            detail: "Your blood draw is booked. Message your care team if you need to move it.",
          }
        : {
            title: "Book your blood draw",
            detail: "Arrange the blood draw on your health check.",
          };
    case "BIOMARKER_INSIGHTS":
      return step.action.href
        ? {
            title: "Read your biomarker insights",
            detail: "Your results are on file. Read them before your doctor consultation.",
          }
        : {
            title: "Your results are on the way",
            detail: "This step opens once your blood results are on file.",
          };
    case "DOCTOR_CONSULT":
      return booked
        ? {
            title: step.visit
              ? `Your doctor consultation is booked for ${step.visit.when}`
              : "Your doctor consultation is booked",
            detail: step.visit
              ? step.visit.when
              : "Your consultation is booked.",
          }
        : {
            title: "Book your doctor consultation",
            detail: "This is the visit where you go through your results with your doctor.",
          };
    case "ACTION_PLAN":
      return step.serviceIds.length > 0
        ? {
            title: "Review your action plan",
            detail: "Your care team added services to this plan. Open it to see them.",
          }
        : {
            title: "Your action plan is being prepared",
            detail: "Your care team has not added services yet.",
          };
    default:
      return {
        title: step.title,
        detail: step.note && !isBooked(step.note) ? step.note : "Open this step on your health check.",
      };
  }
}

function georgeAdvice(current: CareJourneyStepView, next: CareJourneyStepView | null): string {
  if (current.stepType === "ONBOARDING" && next?.stepType === "MEET_DOCTOR") {
    return stepIsBooked(next) ? "Onboarding, then your doctor appointment." : "Complete your onboarding first.";
  }
  if (current.stepType === "ONBOARDING") return "Complete your onboarding.";
  if (current.stepType === "MEET_DOCTOR") {
    return stepIsBooked(current)
      ? current.visit
        ? `Your doctor visit is booked for ${current.visit.when}.`
        : "Your doctor visit is booked."
      : "Book your doctor visit.";
  }
  if (current.stepType === "BLOOD_DRAW") {
    return isBooked(current.note) ? "Your blood draw is booked." : "Book your blood draw.";
  }
  if (current.stepType === "BIOMARKER_INSIGHTS") {
    return current.action.href ? "Your results are ready to read." : "Your results are not on file yet.";
  }
  if (current.stepType === "DOCTOR_CONSULT") {
    return stepIsBooked(current) ? "Your consultation is booked." : "Book your doctor consultation.";
  }
  if (current.stepType === "ACTION_PLAN") {
    return current.serviceIds.length > 0 ? "Your action plan is ready." : "Your action plan has no services yet.";
  }
  return current.title;
}

function stepIsBooked(step: { note: string | null; visit?: StepVisit | null }): boolean {
  return Boolean(step.visit) || isBooked(step.note);
}

function isBooked(note: string | null): boolean {
  return (note ?? "").trim().toLowerCase() === "booked";
}

function parseServiceIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const id of value) {
    if (typeof id !== "string" || !serviceById(id)) {
      throw new CareJourneyError("Choose a service from the catalogue");
    }
    if (!ids.includes(id)) ids.push(id);
  }
  if (ids.length > 12) throw new CareJourneyError("An action plan can include up to 12 services");
  return ids;
}

function fingerprint(step: CareJourneyStepDraft) {
  return {
    stepType: step.stepType,
    title: step.title,
    note: step.note,
    state: step.state,
    serviceIds: step.serviceIds,
  };
}
