import type { PlanTask } from "@/lib/portal/care-journey";
import { dateKeyInZone, formatDateKey, formatTimeInZone } from "@/lib/portal/timeline";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";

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

function dexaTask(dexa: DexaFulfilmentStatus): ClinicComingUpTask | null {
  if (!dexa.purchased || dexa.reportReady) return null;
  const booked = Boolean(dexa.appointment) && openBooked(dexa.appointment?.status);
  if (dexa.scanCompleted) {
    return {
      id: "dexa-completed",
      title: "Your DEXA scan is complete",
      detail: "Results will appear once your care team uploads the report.",
      href: dexa.bookHref,
      actionLabel: "View",
      sortAt: null,
    };
  }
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

function vo2Task(vo2: Vo2FulfilmentStatus): ClinicComingUpTask | null {
  if (!vo2.purchased || vo2.reportReady) return null;
  const booked = Boolean(vo2.appointment) && openBooked(vo2.appointment?.status);
  if (vo2.assessmentCompleted) {
    return {
      id: "vo2-completed",
      title: "Your assessment is complete",
      detail: "Results will appear once your care team uploads the report.",
      href: vo2.bookHref,
      actionLabel: "View",
      sortAt: null,
    };
  }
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

/** DEXA and VO2 Coming up rows, soonest booked visit first. */
export function clinicComingUpTasks(
  dexa: DexaFulfilmentStatus | null | undefined,
  vo2: Vo2FulfilmentStatus | null | undefined
): PlanTask[] {
  const tasks = [dexa ? dexaTask(dexa) : null, vo2 ? vo2Task(vo2) : null].filter(
    (task): task is ClinicComingUpTask => task != null
  );
  tasks.sort(byComingUpOrder);
  return tasks.map(({ sortAt: _sortAt, ...task }) => task);
}

export function clinicComingUpAdvice(
  firstName: string,
  lead: PlanTask,
  dexa: DexaFulfilmentStatus | null | undefined,
  vo2: Vo2FulfilmentStatus | null | undefined
): string {
  if (lead.id.startsWith("vo2")) {
    if (vo2?.assessmentCompleted) {
      return `${firstName}, your assessment is complete — I’ll let you know when the report is ready.`;
    }
    if (vo2?.appointment) {
      return `${firstName}, your assessment is booked — I’ve kept the details handy.`;
    }
    return `${firstName}, book your VO2 Max & Physical Assessment next so we can keep your plan moving.`;
  }
  if (dexa?.scanCompleted) {
    return `${firstName}, your DEXA scan is complete — I’ll let you know when the report is ready.`;
  }
  if (dexa?.appointment) {
    return `${firstName}, your DEXA scan is booked — I’ve kept the details handy.`;
  }
  return `${firstName}, book your DEXA scan next so we can keep your plan moving.`;
}
