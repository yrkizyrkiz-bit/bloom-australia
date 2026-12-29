import type { PlanTask } from "@/lib/portal/care-journey";
import { dateKeyInZone, formatDateKey, formatTimeInZone } from "@/lib/portal/timeline";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";
import type { ConsultFulfilmentStatus } from "@/lib/portal/consult-fulfilment-shared";
import { isVisitStillCurrent } from "@/lib/appointments/visit-window";

const CLINIC_ZONE = "Australia/Sydney";

type ClinicComingUpTask = PlanTask & {
  sortAt: number | null;
};

function openBooked(status: string | undefined): boolean {
  return status === "SCHEDULED" || status === "CONFIRMED";
}

/** Clinic visit time as members read it on Overview. */
export function formatClinicComingUpWhen(scheduledAt: string): string {
  const at = new Date(scheduledAt);
  if (Number.isNaN(at.getTime())) return "";
  const day = formatDateKey(dateKeyInZone(at, CLINIC_ZONE));
  const time = formatTimeInZone(at, CLINIC_ZONE);
  return time ? `${day}, ${time}` : day;
}

/**
 * Keep a coming-up reminder while the visit is still ahead.
 * Due two days before when that mark is still in the future; otherwise due at the visit.
 */
export function clinicComingUpReminderDueAt(appointmentAt: Date, now = new Date()): Date | null {
  if (Number.isNaN(appointmentAt.getTime()) || appointmentAt.getTime() <= now.getTime()) {
    return null;
  }
  const reminderAt = new Date(appointmentAt.getTime());
  reminderAt.setDate(reminderAt.getDate() - 2);
  return reminderAt.getTime() > now.getTime() ? reminderAt : appointmentAt;
}

function dexaTask(
  dexa: DexaFulfilmentStatus,
  resultsViewed: boolean,
  now: Date
): ClinicComingUpTask | null {
  if (!dexa.purchased) return null;
  if (dexa.reportReady) {
    if (resultsViewed) return null;
    return {
      id: "dexa-results",
      title: "DEXA scan results are ready to view",
      detail: "Open your DEXA report.",
      href: dexa.reportHref,
      actionLabel: "View",
      sortAt: null,
    };
  }
  if (dexa.scanCompleted) {
    return {
      id: "dexa-review",
      title: "Your DEXA report is in review",
      detail: "Your scan is done. Results will appear once the report is ready.",
      href: dexa.bookHref,
      actionLabel: "View",
      sortAt: null,
    };
  }
  if (
    dexa.appointment &&
    openBooked(dexa.appointment.status) &&
    !isVisitStillCurrent(dexa.appointment.scheduledAt, dexa.appointment.durationMinutes, now)
  ) {
    return null;
  }
  const booked =
    Boolean(dexa.appointment) &&
    openBooked(dexa.appointment?.status) &&
    isVisitStillCurrent(dexa.appointment!.scheduledAt, dexa.appointment!.durationMinutes, now);
  if (booked && dexa.appointment) {
    const when = formatClinicComingUpWhen(dexa.appointment.scheduledAt);
    return {
      id: "dexa-appointment",
      title: "Your DEXA appointment",
      detail: when || "Open the details, referral letter and prep checklist.",
      href: dexa.bookHref,
      actionLabel: "View",
      sortAt: new Date(dexa.appointment.scheduledAt).getTime(),
    };
  }
  return {
    id: "dexa-book",
    title: "Book your DEXA scan",
    detail: "Your referral is ready — book at a partner clinic.",
    href: dexa.bookHref,
    actionLabel: "Book",
    sortAt: null,
  };
}

function vo2Task(
  vo2: Vo2FulfilmentStatus,
  resultsViewed: boolean,
  now: Date
): ClinicComingUpTask | null {
  if (!vo2.purchased) return null;
  if (vo2.reportReady) {
    if (resultsViewed) return null;
    return {
      id: "vo2-results",
      title: "VO2 Max results are ready to view",
      detail: "Open your VO2 report.",
      href: vo2.reportHref,
      actionLabel: "View",
      sortAt: null,
    };
  }
  if (vo2.assessmentCompleted) {
    return {
      id: "vo2-review",
      title: "Your VO2 report is in review",
      detail: "Your assessment is done. Results will appear once the report is ready.",
      href: vo2.bookHref,
      actionLabel: "View",
      sortAt: null,
    };
  }
  if (
    vo2.appointment &&
    openBooked(vo2.appointment.status) &&
    !isVisitStillCurrent(vo2.appointment.scheduledAt, vo2.appointment.durationMinutes, now)
  ) {
    return null;
  }
  const booked =
    Boolean(vo2.appointment) &&
    openBooked(vo2.appointment?.status) &&
    isVisitStillCurrent(vo2.appointment!.scheduledAt, vo2.appointment!.durationMinutes, now);
  if (booked && vo2.appointment) {
    const when = formatClinicComingUpWhen(vo2.appointment.scheduledAt);
    return {
      id: "vo2-appointment",
      title: "Your VO2 Max & Physical Assessment",
      detail: when || "Open the details and prep checklist.",
      href: vo2.bookHref,
      actionLabel: "View",
      sortAt: new Date(vo2.appointment.scheduledAt).getTime(),
    };
  }
  return {
    id: "vo2-book",
    title: "Book your VO2 Max & Physical Assessment",
    detail: "Choose a clinic time for your 90-minute assessment.",
    href: vo2.bookHref,
    actionLabel: "Book",
    sortAt: null,
  };
}

function byComingUpOrder(a: ClinicComingUpTask, b: ClinicComingUpTask): number {
  if (a.sortAt != null && b.sortAt != null) return a.sortAt - b.sortAt;
  if (a.sortAt != null) return -1;
  if (b.sortAt != null) return 1;
  return 0;
}

function doctorConsultTask(doctor: ConsultFulfilmentStatus): ClinicComingUpTask | null {
  if (!doctor.needsBooking) return null;
  return {
    id: "doctor-consult-book",
    title: "Book your Doctor Consult",
    detail: "Choose a time with a Sanative doctor.",
    href: doctor.bookHref,
    actionLabel: "Book",
    sortAt: null,
  };
}

function nutritionConsultTask(nutrition: ConsultFulfilmentStatus): ClinicComingUpTask | null {
  if (!nutrition.needsBooking) return null;
  return {
    id: "nutrition-consult-arrange",
    title: "Nutrition Consult",
    detail: "Your care team will arrange this consult.",
    href: nutrition.bookHref,
    actionLabel: "Message care team",
    sortAt: null,
  };
}

/** DEXA, VO2 and paid consult Coming up rows, soonest booked visit first. */
export function clinicComingUpTasks(
  dexa: DexaFulfilmentStatus | null | undefined,
  vo2: Vo2FulfilmentStatus | null | undefined,
  options?: {
    dexaResultsViewed?: boolean;
    vo2ResultsViewed?: boolean;
    now?: Date;
    doctorConsult?: ConsultFulfilmentStatus | null;
    nutritionConsult?: ConsultFulfilmentStatus | null;
  }
): PlanTask[] {
  const now = options?.now ?? new Date();
  const tasks = [
    dexa ? dexaTask(dexa, Boolean(options?.dexaResultsViewed), now) : null,
    vo2 ? vo2Task(vo2, Boolean(options?.vo2ResultsViewed), now) : null,
    options?.doctorConsult ? doctorConsultTask(options.doctorConsult) : null,
    options?.nutritionConsult ? nutritionConsultTask(options.nutritionConsult) : null,
  ].filter((task): task is ClinicComingUpTask => task != null);
  tasks.sort(byComingUpOrder);
  return tasks.map(({ sortAt: _sortAt, ...task }) => task);
}

export function clinicComingUpAdvice(
  firstName: string,
  lead: PlanTask,
  dexa: DexaFulfilmentStatus | null | undefined,
  vo2: Vo2FulfilmentStatus | null | undefined,
  tasks: readonly PlanTask[] = [lead]
): string {
  // Ready DEXA results stay spoken even when a booked visit is listed first.
  if (tasks.some((task) => task.id === "dexa-results") || lead.id === "dexa-results") {
    return `${firstName}, your DEXA scan results are ready to view.`;
  }
  if (lead.id === "vo2-results") {
    return `${firstName}, your VO2 Max results are ready to view.`;
  }
  if (tasks.some((task) => task.id === "dexa-review") || lead.id === "dexa-review") {
    return `${firstName}, your DEXA scan is done and your report is being prepared.`;
  }
  if (lead.id === "vo2-review") {
    return `${firstName}, your assessment is done and your report is being prepared.`;
  }
  if (lead.id.startsWith("vo2")) {
    if (vo2?.appointment) {
      return "";
    }
    return `${firstName}, book your VO2 Max & Physical Assessment next so we can keep your plan moving.`;
  }
  if (dexa?.appointment) {
    return `${firstName}, your DEXA scan is booked — I’ve kept the details handy.`;
  }
  return `${firstName}, book your DEXA scan next so we can keep your plan moving.`;
}
