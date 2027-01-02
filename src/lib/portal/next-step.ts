/**
 * The one thing a member should do next, and what else is waiting.
 *
 * Pure logic. It does not create tasks: it takes the tasks Home already
 * builds (care journey steps, clinic bookings, the renewal reminder) and puts
 * them in order of priority. Nothing is added. One row is folded away: the
 * paid "Book your Doctor Consult" row, while the care plan is already asking
 * the member to book a doctor consultation on the same page.
 */
import type { PlanTask } from "@/lib/portal/care-journey";
import type { LoopStageId } from "@/lib/portal/plan-level";

/**
 * join: a consultation that can be joined now.
 * doctor: book or attend a doctor consultation.
 * journey: any other step of the health-check plan.
 * renew: the membership is close to its end.
 * results: results are ready to view.
 * visit: a booked clinic visit is coming up.
 * book: a clinic visit or consult still to book or arrange.
 * review: a report is with the care team; nothing for the member to do.
 */
export const NEXT_STEP_KINDS = [
  "join",
  "doctor",
  "journey",
  "renew",
  "results",
  "visit",
  "book",
  "review",
] as const;
export type NextStepKind = (typeof NEXT_STEP_KINDS)[number];

export type NextStep = PlanTask & { kind: NextStepKind };

export type NextStepSource = "journey" | "clinic" | "renew";

const DOCTOR_STEP_TYPES = new Set(["MEET_DOCTOR", "DOCTOR_CONSULT"]);
const CLINIC_KIND: Record<string, NextStepKind> = {
  "doctor-consult-book": "doctor",
  "dexa-results": "results",
  "vo2-results": "results",
  "dexa-appointment": "visit",
  "vo2-appointment": "visit",
  "dexa-review": "review",
  "vo2-review": "review",
};

export function classifyNextStep(
  task: PlanTask,
  source: NextStepSource,
  stepType?: string | null
): NextStepKind {
  if (task.bookingId && task.video === "ready") return "join";
  if (source === "renew") return "renew";
  if (source === "journey") return stepType && DOCTOR_STEP_TYPES.has(stepType) ? "doctor" : "journey";
  return CLINIC_KIND[task.id] ?? "book";
}

/**
 * A doctor follow-up outranks everything but a consultation in progress once
 * a result needs prompt review, or while Restore is the member's stage.
 */
export function doctorComesFirst(currentStage: LoopStageId | null, promptReviewCount: number): boolean {
  return promptReviewCount > 0 || currentStage === "restore";
}

const DOCTOR_FIRST: readonly NextStepKind[] = [
  "join",
  "doctor",
  "journey",
  "renew",
  "results",
  "visit",
  "book",
  "review",
];
const JOURNEY_FIRST: readonly NextStepKind[] = [
  "join",
  "journey",
  "doctor",
  "renew",
  "results",
  "visit",
  "book",
  "review",
];

export type NextStepInput = {
  /** Tasks from planTasks(), in its order. */
  journeyTasks: readonly PlanTask[];
  /** Care journey step id to step type, so a journey task can be recognised as a doctor step. */
  journeyStepTypes: Readonly<Record<string, string>>;
  /** Tasks from clinicComingUpTasks(), in its order. */
  clinicTasks: readonly PlanTask[];
  renewTask: PlanTask | null;
  currentStage: LoopStageId | null;
  promptReviewCount: number;
};

export type NextSteps = {
  lead: NextStep | null;
  others: NextStep[];
};

/** The paid Clinic consult row. It opens the same booking page as the care plan's consult step. */
export const CLINIC_DOCTOR_BOOK_ID = "doctor-consult-book";

/** True when a care plan task is already asking the member to book a doctor consultation at this address. */
function journeyAsksToBookDoctorAt(input: NextStepInput, href: string | null | undefined): boolean {
  if (!href) return false;
  return input.journeyTasks.some((task) => {
    const stepType = input.journeyStepTypes[task.id];
    return Boolean(stepType && DOCTOR_STEP_TYPES.has(stepType)) && !task.bookingId && task.href === href;
  });
}

export function orderNextSteps(input: NextStepInput): NextSteps {
  const seen = new Set<string>();
  const all: NextStep[] = [];
  const add = (task: PlanTask, source: NextStepSource) => {
    if (seen.has(task.id)) return;
    seen.add(task.id);
    const stepType = source === "journey" ? (input.journeyStepTypes[task.id] ?? null) : null;
    all.push({ ...task, kind: classifyNextStep(task, source, stepType) });
  };
  for (const task of input.journeyTasks) add(task, "journey");
  for (const task of input.clinicTasks) {
    // One ask, one row: both would send the member to the same booking page.
    if (task.id === CLINIC_DOCTOR_BOOK_ID && journeyAsksToBookDoctorAt(input, task.href)) continue;
    add(task, "clinic");
  }
  if (input.renewTask) add(input.renewTask, "renew");

  const order = doctorComesFirst(input.currentStage, input.promptReviewCount) ? DOCTOR_FIRST : JOURNEY_FIRST;
  // Array.prototype.sort is stable, so tasks of one kind keep the order they arrived in.
  const sorted = [...all].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));

  // A report in review is never the lead: there is nothing for the member to do.
  const lead = sorted.find((task) => task.kind !== "review") ?? null;
  return { lead, others: sorted.filter((task) => task !== lead) };
}
