import { prisma } from "@/lib/prisma";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  CLINIC_INCOMPLETE_ATTENDANCE_MESSAGE,
  INCOMPLETE_REBOOK_MESSAGE,
  isAppointmentIncomplete,
  isBookingIncomplete,
  sameUtcMinute,
} from "@/lib/appointments/visit-window";
import { isDexaAppointmentTitle } from "@/lib/dexa/fulfilment-shared";
import { isVo2AppointmentTitle } from "@/lib/vo2/fulfilment-shared";

export type IncompleteAppointmentReminder = {
  id: string;
  userId: string;
  type: "APPOINTMENT";
  title: string;
  description: string;
  dueDate: string;
  frequency: "ONCE";
  isCompleted: false;
  isActive: true;
  derived: true;
  href: string;
  hrefLabel: string;
  source: "appointment" | "consultation";
  sourceId: string;
};

function reminderId(source: "appointment" | "consultation", sourceId: string): string {
  return `inc_${source === "consultation" ? "bk" : "ap"}_${sourceId}`.slice(0, 64);
}

function appointmentTitle(title: string | null | undefined, type: string | null | undefined): string {
  const custom = title?.replace(/\s+/g, " ").trim();
  if (custom) return custom;
  if (type === "CONSULTATION" || type === "FOLLOW_UP") return "Doctor consultation";
  if (type === "BLOOD_TEST") return "Blood test";
  return "Appointment";
}

/** Incomplete visits computed on read. Nothing is written, and no cron is used. */
export async function loadIncompleteAppointmentReminders(
  userId: string,
  now = new Date()
): Promise<IncompleteAppointmentReminder[]> {
  const [appointments, bookings] = await Promise.all([
    prisma.appointment.findMany({
      where: { userId, status: { in: ["SCHEDULED", "CONFIRMED"] } },
      select: {
        id: true,
        type: true,
        title: true,
        scheduledAt: true,
        duration: true,
        status: true,
      },
    }),
    prisma.consultationBooking.findMany({
      where: { userId },
      select: {
        id: true,
        scheduledAt: true,
        duration: true,
        status: true,
      },
    }),
  ]);

  const reminders: IncompleteAppointmentReminder[] = [];

  for (const booking of bookings) {
    if (!isBookingIncomplete(booking.status, booking.scheduledAt, booking.duration, now)) continue;
    reminders.push({
      id: reminderId("consultation", booking.id),
      userId,
      type: "APPOINTMENT",
      title: "Doctor consultation",
      description: INCOMPLETE_REBOOK_MESSAGE,
      dueDate: booking.scheduledAt.toISOString(),
      frequency: "ONCE",
      isCompleted: false,
      isActive: true,
      derived: true,
      href: MEMBER_ROUTES.careTeam,
      hrefLabel: "Message care team",
      source: "consultation",
      sourceId: booking.id,
    });
  }

  for (const appointment of appointments) {
    const covered = bookings.some((booking) => sameUtcMinute(appointment.scheduledAt, booking.scheduledAt));
    if (covered) continue;
    if (!isAppointmentIncomplete(appointment.status, appointment.scheduledAt, appointment.duration, now)) {
      continue;
    }
    const clinicBook =
      isDexaAppointmentTitle(appointment.title) || isVo2AppointmentTitle(appointment.title);
    reminders.push({
      id: reminderId("appointment", appointment.id),
      userId,
      type: "APPOINTMENT",
      title: appointmentTitle(appointment.title, appointment.type),
      description: clinicBook ? CLINIC_INCOMPLETE_ATTENDANCE_MESSAGE : INCOMPLETE_REBOOK_MESSAGE,
      dueDate: appointment.scheduledAt.toISOString(),
      frequency: "ONCE",
      isCompleted: false,
      isActive: true,
      derived: true,
      href: MEMBER_ROUTES.careTeam,
      hrefLabel: "Message care team",
      source: "appointment",
      sourceId: appointment.id,
    });
  }

  return reminders.sort((left, right) => left.dueDate.localeCompare(right.dueDate));
}

export { isDerivedIncompleteReminderId } from "@/lib/appointments/visit-window";
