import { MEMBER_ROUTES } from "@/lib/portal/navigation";

export const DEXA_SERVICE_ID = "dexa-scan";
export const DEXA_FULFILMENT_MARKER = "[dexa-scan]";
export const DEXA_REMINDER_TITLE = "DEXA Body Composition and Bone Mineral Density";
export const DEXA_APPOINTMENT_TITLE = "DEXA Body Composition and Bone Mineral Density";
export const DEXA_BOOK_HREF = MEMBER_ROUTES.dexaBook;

export function dexaBookHref(appointmentId?: string | null): string {
  const id = appointmentId?.trim();
  if (!id) return DEXA_BOOK_HREF;
  return `${DEXA_BOOK_HREF}?appointmentId=${encodeURIComponent(id)}`;
}

export const DEXA_BOOK_SUBTITLE =
  "Your referral is ready. Book your scan at one of our partner clinics near you.";

export type DexaFulfilmentAppointment = {
  id: string;
  scheduledAt: string;
  durationMinutes: number;
  location: string | null;
  status: string;
  title: string;
};

export type DexaFulfilmentStatus = {
  purchased: boolean;
  needsBooking: boolean;
  /** True once clinic staff marked the DEXA visit completed. */
  scanCompleted: boolean;
  /** True once a DEXA scan report has been uploaded for this visit. */
  reportReady: boolean;
  reminderId: string | null;
  appointment: DexaFulfilmentAppointment | null;
  bookHref: string;
  reportHref: string;
  title: string;
};

export function isDexaServiceId(id: string | null | undefined): boolean {
  return id === DEXA_SERVICE_ID;
}

export function serviceIdsIncludeDexa(serviceIds: readonly string[]): boolean {
  return serviceIds.some(
    (id) => isDexaServiceId(id) || id === "sanative-360" || id === "sanative-360-plus"
  );
}

export function isDexaReminderText(title: string, description?: string | null): boolean {
  if (description?.includes(DEXA_FULFILMENT_MARKER)) return true;
  return /\bDEXA\b/i.test(title);
}

/** True when the reminder is still asking the member to book (not a post-booking nudge). */
export function isDexaNeedsBookingReminder(title: string, description?: string | null): boolean {
  if (!isDexaReminderText(title, description)) return false;
  const blob = `${title}\n${description ?? ""}`;
  if (/coming up/i.test(blob) || /scan reminder/i.test(title)) return false;
  return true;
}

export function isDexaAppointmentTitle(title: string | null | undefined): boolean {
  return /\bDEXA\b/i.test(title ?? "");
}

export type DexaVisitRef = {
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
 * Clinical scanDate can still be earlier than the booking.
 */
export function dexaScanBelongsToAppointment(
  scanCreatedAt: Date | string | null | undefined,
  appointmentScheduledAt: Date | string | null | undefined
): boolean {
  const scan = timeValue(scanCreatedAt);
  const appointment = timeValue(appointmentScheduledAt);
  if (scan == null || appointment == null) return false;
  return scan >= appointment;
}

/** Attach each uploaded report to the latest completed visit that had already taken place. */
export function dexaAppointmentIdForScan(
  scanCreatedAt: Date | string | null | undefined,
  appointments: readonly DexaVisitRef[]
): string | null {
  const scan = timeValue(scanCreatedAt);
  if (scan == null) return null;

  const eligible = appointments
    .filter((appointment) => appointment.status === "COMPLETED")
    .filter((appointment) => dexaScanBelongsToAppointment(scanCreatedAt, appointment.scheduledAt))
    .sort((a, b) => (timeValue(b.scheduledAt) ?? 0) - (timeValue(a.scheduledAt) ?? 0));

  return eligible[0]?.id ?? null;
}

export function dexaAppointmentHasReport(
  appointmentId: string,
  scanCreatedAts: readonly (Date | string | null | undefined)[],
  appointments: readonly DexaVisitRef[]
): boolean {
  return scanCreatedAts.some(
    (scanCreatedAt) => dexaAppointmentIdForScan(scanCreatedAt, appointments) === appointmentId
  );
}
