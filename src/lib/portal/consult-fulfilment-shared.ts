import { MEMBER_ROUTES } from "@/lib/portal/navigation";

export const DOCTOR_CONSULT_SERVICE_ID = "doctor-consult";
export const NUTRITION_CONSULT_SERVICE_ID = "nutrition-consult";
export const DOCTOR_CONSULT_FULFILMENT_MARKER = "[doctor-consult]";
export const NUTRITION_CONSULT_FULFILMENT_MARKER = "[nutrition-consult]";
export const DOCTOR_CONSULT_REMINDER_TITLE = "Doctor Consult";
export const NUTRITION_CONSULT_REMINDER_TITLE = "Nutrition Consult";
export const DOCTOR_CONSULT_BOOK_HREF = MEMBER_ROUTES.consultBook;
export const NUTRITION_CONSULT_HREF = MEMBER_ROUTES.careTeam;
export const DOCTOR_CONSULT_BOOK_SUBTITLE = "Book a time with a Sanative doctor.";
export const NUTRITION_CONSULT_SUBTITLE = "Your care team will arrange this consult.";

export type ConsultFulfilmentStatus = {
  purchased: boolean;
  needsBooking: boolean;
  reminderId: string | null;
  bookHref: string;
  title: string;
};

export function serviceIdsIncludeDoctorConsult(serviceIds: readonly string[]): boolean {
  return serviceIds.includes(DOCTOR_CONSULT_SERVICE_ID);
}

export function serviceIdsIncludeNutritionConsult(serviceIds: readonly string[]): boolean {
  return serviceIds.includes(NUTRITION_CONSULT_SERVICE_ID);
}

export function isDoctorConsultReminderText(title: string, description?: string | null): boolean {
  if (description?.includes(DOCTOR_CONSULT_FULFILMENT_MARKER)) return true;
  return /^doctor consult$/i.test(title.trim());
}

export function isNutritionConsultReminderText(title: string, description?: string | null): boolean {
  if (description?.includes(NUTRITION_CONSULT_FULFILMENT_MARKER)) return true;
  return /^nutrition consult$/i.test(title.trim());
}

export function isDoctorConsultNeedsBookingReminder(title: string, description?: string | null): boolean {
  if (!isDoctorConsultReminderText(title, description)) return false;
  const blob = `${title}\n${description ?? ""}`;
  return !/coming up/i.test(blob);
}

const PAID_DOCTOR_CONSULT_BOOKING_STATUSES = new Set([
  "BOOKING_CONFIRMED",
  "BOOKING_RESCHEDULED",
  "BOOKING_COMPLETED",
]);

export function invoicePaysDoctorConsult(description: string | null | undefined): boolean {
  const text = (description || "").toLowerCase();
  return text.includes("doctor consult") || text.includes("doctor-consult");
}

/**
 * A consult fulfils the paid Doctor Consult only when it was booked for that
 * payment. An earlier health-check visit, including a past unmarked one, does not.
 */
export function bookingFulfilsPaidDoctorConsult(
  booking: { createdAt: Date | string; status: string },
  paidAt: Date | string | null | undefined
): boolean {
  if (!paidAt || !PAID_DOCTOR_CONSULT_BOOKING_STATUSES.has(booking.status)) return false;
  const created = new Date(booking.createdAt).getTime();
  const paid = new Date(paidAt).getTime();
  if (Number.isNaN(created) || Number.isNaN(paid)) return false;
  return created >= paid;
}
