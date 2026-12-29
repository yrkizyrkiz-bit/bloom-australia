import { MEMBER_ROUTES } from "@/lib/portal/navigation";

export const VO2_SERVICE_ID = "vo2-max";
export const VO2_FULFILMENT_MARKER = "[vo2-max]";
export const VO2_REMINDER_TITLE = "VO2 Max & Physical Assessment";
export const VO2_APPOINTMENT_TITLE = "VO2 Max & Physical Assessment";
export const VO2_BOOK_HREF = MEMBER_ROUTES.vo2Book;
export const VO2_DEFAULT_DURATION_MINUTES = 90;

export function vo2BookHref(appointmentId?: string | null): string {
  const id = appointmentId?.trim();
  if (!id) return VO2_BOOK_HREF;
  return `${VO2_BOOK_HREF}?appointmentId=${encodeURIComponent(id)}`;
}

export const VO2_BOOK_SUBTITLE =
  "Book your 90-minute assessment at one of our clinic locations near you.";

export type Vo2FulfilmentAppointment = {
  id: string;
  scheduledAt: string;
  durationMinutes: number;
  location: string | null;
  status: string;
  title: string;
};

export type Vo2FulfilmentStatus = {
  purchased: boolean;
  needsBooking: boolean;
  /** True once care staff marked the assessment completed. */
  assessmentCompleted: boolean;
  /** True once a VO2 test report is on the member’s file. */
  reportReady: boolean;
  reminderId: string | null;
  appointment: Vo2FulfilmentAppointment | null;
  bookHref: string;
  reportHref: string;
  title: string;
};

export function isVo2ServiceId(id: string | null | undefined): boolean {
  return id === VO2_SERVICE_ID;
}

export function serviceIdsIncludeVo2(serviceIds: readonly string[]): boolean {
  return serviceIds.some(
    (id) => isVo2ServiceId(id) || id === "sanative-360" || id === "sanative-360-plus"
  );
}

export function isVo2ReminderText(title: string, description?: string | null): boolean {
  if (description?.includes(VO2_FULFILMENT_MARKER)) return true;
  return /\bvo2\b/i.test(title) || /physical assessment/i.test(title);
}

/** True when the reminder is still asking the member to book (not a post-booking nudge). */
export function isVo2NeedsBookingReminder(title: string, description?: string | null): boolean {
  if (!isVo2ReminderText(title, description)) return false;
  const blob = `${title}\n${description ?? ""}`;
  if (/coming up/i.test(blob) || /assessment reminder/i.test(title)) return false;
  return true;
}

export function isVo2AppointmentTitle(title: string | null | undefined): boolean {
  const value = title ?? "";
  return /\bvo2\b/i.test(value) || /physical assessment/i.test(value);
}

export type Vo2VisitRef = {
  id: string;
  scheduledAt: Date | string;
  status?: string | null;
};

function timeValue(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * A report belongs to a visit only when it was uploaded after that visit took place.
 * The analyser test date can still be earlier than the booking.
 */
export function vo2TestBelongsToAppointment(
  testCreatedAt: Date | string | null | undefined,
  appointmentScheduledAt: Date | string | null | undefined
): boolean {
  const test = timeValue(testCreatedAt);
  const appointment = timeValue(appointmentScheduledAt);
  if (test == null || appointment == null) return false;
  return test >= appointment;
}

/** Attach each uploaded report to the latest completed visit that had already taken place. */
export function vo2AppointmentIdForTest(
  testCreatedAt: Date | string | null | undefined,
  appointments: readonly Vo2VisitRef[]
): string | null {
  const test = timeValue(testCreatedAt);
  if (test == null) return null;

  const eligible = appointments
    .filter((appointment) => appointment.status === "COMPLETED")
    .filter((appointment) => vo2TestBelongsToAppointment(testCreatedAt, appointment.scheduledAt))
    .sort((a, b) => (timeValue(b.scheduledAt) ?? 0) - (timeValue(a.scheduledAt) ?? 0));

  return eligible[0]?.id ?? null;
}

export function vo2AppointmentHasReport(
  appointmentId: string,
  testCreatedAts: readonly (Date | string | null | undefined)[],
  appointments: readonly Vo2VisitRef[]
): boolean {
  return testCreatedAts.some(
    (testCreatedAt) => vo2AppointmentIdForTest(testCreatedAt, appointments) === appointmentId
  );
}
