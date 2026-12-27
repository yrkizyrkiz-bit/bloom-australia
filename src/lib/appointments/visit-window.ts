/** Minutes after the appointment ends before an unmarked visit is incomplete. */
export const VISIT_INCOMPLETE_LEEWAY_MINUTES = 10;

export const OPEN_APPOINTMENT_STATUSES = new Set(["SCHEDULED", "CONFIRMED"]);
export const OPEN_BOOKING_STATUSES = new Set(["BOOKING_CONFIRMED", "BOOKING_RESCHEDULED"]);
export const CLOSED_APPOINTMENT_STATUSES = new Set(["COMPLETED", "CANCELLED", "NO_SHOW"]);
export const CLOSED_BOOKING_STATUSES = new Set([
  "BOOKING_COMPLETED",
  "BOOKING_CANCELLED",
  "BOOKING_NO_SHOW",
]);

export const INCOMPLETE_REBOOK_MESSAGE =
  "Send a message to your care team to rebook your appointment";

export const CLINIC_INCOMPLETE_ATTENDANCE_MESSAGE =
  "Your care team will update this visit once attendance is marked. Message them if you need to rebook.";

function toDate(value: Date | string): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function durationMinutes(duration: number | null | undefined): number {
  return typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? duration : 30;
}

export function isDerivedIncompleteReminderId(id: string | null | undefined): boolean {
  return Boolean(id?.startsWith("inc_"));
}

/** Instant the visit is treated as incomplete if nobody has closed it. */
export function visitIncompleteAt(
  scheduledAt: Date | string,
  duration: number | null | undefined
): Date | null {
  const start = toDate(scheduledAt);
  if (!start) return null;
  return new Date(
    start.getTime() + (durationMinutes(duration) + VISIT_INCOMPLETE_LEEWAY_MINUTES) * 60_000
  );
}

export function isAppointmentOpen(status: string | null | undefined): boolean {
  return OPEN_APPOINTMENT_STATUSES.has(status ?? "");
}

export function isBookingOpen(status: string | null | undefined): boolean {
  return OPEN_BOOKING_STATUSES.has(status ?? "");
}

export function isAppointmentClosed(status: string | null | undefined): boolean {
  return CLOSED_APPOINTMENT_STATUSES.has(status ?? "");
}

export function isBookingClosed(status: string | null | undefined): boolean {
  return CLOSED_BOOKING_STATUSES.has(status ?? "");
}

/** Still coming up, including the visit itself and the 10 minute leeway. */
export function isVisitStillCurrent(
  scheduledAt: Date | string,
  duration: number | null | undefined,
  now = new Date()
): boolean {
  const incompleteAt = visitIncompleteAt(scheduledAt, duration);
  return Boolean(incompleteAt && now.getTime() <= incompleteAt.getTime());
}

export function isAppointmentIncomplete(
  status: string | null | undefined,
  scheduledAt: Date | string,
  duration: number | null | undefined,
  now = new Date()
): boolean {
  return isAppointmentOpen(status) && !isVisitStillCurrent(scheduledAt, duration, now);
}

export function isBookingIncomplete(
  status: string | null | undefined,
  scheduledAt: Date | string,
  duration: number | null | undefined,
  now = new Date()
): boolean {
  return isBookingOpen(status) && !isVisitStillCurrent(scheduledAt, duration, now);
}

export function sameUtcMinute(left: Date | string, right: Date | string): boolean {
  const a = toDate(left);
  const b = toDate(right);
  if (!a || !b) return false;
  a.setSeconds(0, 0);
  b.setSeconds(0, 0);
  return a.getTime() === b.getTime();
}
