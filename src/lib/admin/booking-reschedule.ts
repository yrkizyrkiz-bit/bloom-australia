import { classifyAdminBookingKind } from "@/lib/admin/booking-calendar";

export type LegacyConsultAppointment = {
  id: string;
  type?: string | null;
  title?: string | null;
  notes?: string | null;
  description?: string | null;
  scheduledAt: Date;
};

function sameUtcMinute(left: Date, right: Date): boolean {
  const a = new Date(left);
  const b = new Date(right);
  a.setSeconds(0, 0);
  b.setSeconds(0, 0);
  return a.getTime() === b.getTime();
}

/** True when this open appointment is the legacy consult copy of a ConsultationBooking. */
export function isLegacyConsultAppointmentForReschedule(
  appointment: LegacyConsultAppointment,
  previousConsultAt: Date
): boolean {
  if (!sameUtcMinute(appointment.scheduledAt, previousConsultAt)) return false;
  return (
    classifyAdminBookingKind({
      source: "appointment",
      type: appointment.type,
      title: appointment.title,
      notes: appointment.notes,
      description: appointment.description,
    }) === "DOCTOR_CONSULT"
  );
}

export function matchingLegacyConsultAppointmentIds(
  appointments: LegacyConsultAppointment[],
  previousConsultAt: Date
): string[] {
  return appointments
    .filter((appointment) => isLegacyConsultAppointmentForReschedule(appointment, previousConsultAt))
    .map((appointment) => appointment.id);
}
