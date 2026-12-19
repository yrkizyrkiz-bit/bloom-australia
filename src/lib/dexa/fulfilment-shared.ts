import { MEMBER_ROUTES } from "@/lib/portal/navigation";

export const DEXA_SERVICE_ID = "dexa-scan";
export const DEXA_FULFILMENT_MARKER = "[dexa-scan]";
export const DEXA_REMINDER_TITLE = "DEXA Body Composition and Bone Mineral Density";
export const DEXA_APPOINTMENT_TITLE = "DEXA Body Composition and Bone Mineral Density";
export const DEXA_BOOK_HREF = MEMBER_ROUTES.dexaBook;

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
  /** True once a DEXA scan report is on the member’s file. */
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
  return serviceIds.some((id) => isDexaServiceId(id) || id === "sanative-360");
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

/**
 * A scan belongs to this visit when it was imported on or after the appointment
 * was created. Clinical scanDate can be earlier than the booking.
 */
export function dexaScanBelongsToAppointment(
  scanCreatedAt: Date | string | null | undefined,
  appointmentCreatedAt: Date | string | null | undefined
): boolean {
  if (!scanCreatedAt || !appointmentCreatedAt) return false;
  const scan = new Date(scanCreatedAt).getTime();
  const appointment = new Date(appointmentCreatedAt).getTime();
  if (Number.isNaN(scan) || Number.isNaN(appointment)) return false;
  return scan >= appointment;
}
