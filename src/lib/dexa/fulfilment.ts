import { prisma } from "@/lib/prisma";
import { resolveDexaSlot } from "@/lib/dexa/availability";
import {
  DEXA_APPOINTMENT_TITLE,
  DEXA_BOOK_HREF,
  DEXA_BOOK_SUBTITLE,
  DEXA_FULFILMENT_MARKER,
  DEXA_REMINDER_TITLE,
  dexaAppointmentHasReport,
  dexaBookHref,
  isDexaNeedsBookingReminder,
  serviceIdsIncludeDexa,
  type DexaFulfilmentStatus,
} from "@/lib/dexa/fulfilment-shared";
import { gymLocationLabel, listGymLocations, resolveGymLocationId } from "@/lib/dexa/gym-locations";
import { parseDexaClinicLocation } from "@/lib/dexa/roster";
import { clinicComingUpReminderDueAt } from "@/lib/portal/clinic-coming-up";
import { sendClinicStageSms } from "@/lib/portal/clinic-stage-sms";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";

export * from "@/lib/dexa/fulfilment-shared";

function reminderDescription(): string {
  return `${DEXA_BOOK_SUBTITLE}\n${DEXA_FULFILMENT_MARKER}`;
}

/** After a paid dexa-scan purchase, open a Timeline / Overview reminder to book. */
export async function ensureDexaFulfilmentAfterPurchase(input: {
  userId: string;
  serviceIds: readonly string[];
}): Promise<{ created: boolean; reminderId: string | null }> {
  if (!serviceIdsIncludeDexa(input.serviceIds)) {
    return { created: false, reminderId: null };
  }

  const existing = await prisma.reminder.findMany({
    where: {
      userId: input.userId,
      isActive: true,
      isCompleted: false,
      OR: [
        { description: { contains: DEXA_FULFILMENT_MARKER } },
        { title: { contains: "DEXA", mode: "insensitive" } },
      ],
    },
    select: { id: true, title: true, description: true },
    orderBy: { createdAt: "desc" },
  });
  const openBookReminder = existing.find((row) => isDexaNeedsBookingReminder(row.title, row.description));
  if (openBookReminder) return { created: false, reminderId: openBookReminder.id };

  const openAppointment = await findOpenDexaAppointment(input.userId);
  if (openAppointment) return { created: false, reminderId: null };

  const dueDate = new Date();
  dueDate.setUTCHours(12, 0, 0, 0);

  const reminder = await prisma.reminder.create({
    data: {
      userId: input.userId,
      type: "TEST",
      title: DEXA_REMINDER_TITLE,
      description: reminderDescription(),
      dueDate,
      frequency: "ONCE",
      isCompleted: false,
      isActive: true,
    },
    select: { id: true },
  });

  await prisma.notification.create({
    data: {
      userId: input.userId,
      type: "INFO",
      title: "Book your DEXA scan",
      message: DEXA_BOOK_SUBTITLE,
      category: "APPOINTMENT",
      actionUrl: DEXA_BOOK_HREF,
    },
  });

  return { created: true, reminderId: reminder.id };
}

const dexaAppointmentSelect = {
  id: true,
  title: true,
  scheduledAt: true,
  duration: true,
  location: true,
  status: true,
  createdAt: true,
  doctorId: true,
  userId: true,
} as const;

const OPEN_DEXA_STATUSES = ["SCHEDULED", "CONFIRMED"] as const;

function dexaAppointmentWhere(extra: Record<string, unknown> = {}) {
  return {
    status: { in: [...OPEN_DEXA_STATUSES] },
    OR: [
      { notes: { contains: DEXA_FULFILMENT_MARKER } },
      { title: { contains: "DEXA", mode: "insensitive" as const } },
      { description: { contains: DEXA_FULFILMENT_MARKER } },
    ],
    ...extra,
  };
}

async function findOpenDexaAppointment(userId: string) {
  return prisma.appointment.findFirst({
    where: dexaAppointmentWhere({
      userId,
      scheduledAt: { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) },
    }),
    orderBy: { scheduledAt: "asc" },
    select: dexaAppointmentSelect,
  });
}

async function findOpenDexaAppointmentById(appointmentId: string, userId?: string) {
  return prisma.appointment.findFirst({
    where: dexaAppointmentWhere({
      id: appointmentId,
      ...(userId ? { userId } : {}),
    }),
    select: dexaAppointmentSelect,
  });
}

function dexaAppointmentHistoryWhere(userId: string) {
  return {
    userId,
    OR: [
      { notes: { contains: DEXA_FULFILMENT_MARKER } },
      { title: { contains: "DEXA", mode: "insensitive" as const } },
      { description: { contains: DEXA_FULFILMENT_MARKER } },
    ],
  };
}

async function listDexaAppointments(userId: string) {
  return prisma.appointment.findMany({
    where: dexaAppointmentHistoryWhere(userId),
    orderBy: { scheduledAt: "desc" },
    select: dexaAppointmentSelect,
  });
}

/** Latest DEXA appointment for member status (includes completed / no-show). */
async function findLatestDexaAppointment(userId: string) {
  return prisma.appointment.findFirst({
    where: dexaAppointmentHistoryWhere(userId),
    orderBy: { scheduledAt: "desc" },
    select: dexaAppointmentSelect,
  });
}

async function findOpenDexaReminders(userId: string) {
  return prisma.reminder.findMany({
    where: {
      userId,
      isActive: true,
      isCompleted: false,
      OR: [
        { description: { contains: DEXA_FULFILMENT_MARKER } },
        { title: { contains: "DEXA", mode: "insensitive" } },
      ],
    },
    select: { id: true, title: true, description: true },
    orderBy: { createdAt: "desc" },
  });
}

async function hasDexaPurchaseSignal(userId: string): Promise<boolean> {
  const [reminder, appointment] = await Promise.all([
    prisma.reminder.findFirst({
      where: {
        userId,
        OR: [
          { description: { contains: DEXA_FULFILMENT_MARKER } },
          { title: { contains: "DEXA", mode: "insensitive" } },
        ],
      },
      select: { id: true },
    }),
    prisma.appointment.findFirst({
      where: {
        userId,
        title: { contains: "DEXA", mode: "insensitive" },
      },
      select: { id: true },
    }),
  ]);
  return Boolean(reminder || appointment);
}

function appointmentView(
  appointment: {
    id: string;
    scheduledAt: Date;
    duration: number;
    location: string | null;
    status: string;
    title: string;
  } | null
) {
  if (!appointment) return null;
  return {
    id: appointment.id,
    scheduledAt: appointment.scheduledAt.toISOString(),
    durationMinutes: appointment.duration,
    location: appointment.location,
    status: appointment.status,
    title: appointment.title,
  };
}

/** Member-facing DEXA booking status for Overview, Timeline detail, and book page. */
export async function getDexaFulfilmentStatus(
  userId: string,
  appointmentId?: string | null
): Promise<DexaFulfilmentStatus> {
  const [openReminders, openAppointment, appointments, purchased, scans] = await Promise.all([
    findOpenDexaReminders(userId),
    findOpenDexaAppointment(userId),
    listDexaAppointments(userId),
    hasDexaPurchaseSignal(userId),
    prisma.dexaScan.findMany({
      where: { userId, state: "published" },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true },
    }),
  ]);

  const bookReminder = openReminders.find((row) => isDexaNeedsBookingReminder(row.title, row.description)) ?? null;
  const reminder = bookReminder ?? openReminders[0] ?? null;
  const requestedId = appointmentId?.trim() || null;
  const requestedAppointment = requestedId
    ? appointments.find((row) => row.id === requestedId) ?? null
    : null;
  const startingNewCycle = Boolean(bookReminder && !openAppointment && !requestedAppointment);

  if (startingNewCycle) {
    return {
      purchased: true,
      needsBooking: true,
      scanCompleted: false,
      reportReady: false,
      reminderId: bookReminder?.id ?? null,
      appointment: null,
      bookHref: DEXA_BOOK_HREF,
      reportHref: MEMBER_ROUTES.dexaReport,
      title: DEXA_APPOINTMENT_TITLE,
    };
  }

  const scanCreatedAts = scans.map((scan) => scan.createdAt);
  const now = Date.now();
  // A visit marked completed before its booked time should not hide a later result
  // for the visit that has already reached its scheduled time.
  const takenPlace = appointments.filter((row) => row.scheduledAt.getTime() <= now);
  const completedAwaiting = takenPlace.find(
    (row) =>
      row.status === "COMPLETED" &&
      !dexaAppointmentHasReport(row.id, scanCreatedAts, appointments)
  );
  const latestCompleted = takenPlace.find((row) => row.status === "COMPLETED");
  const latestAppointment = appointments[0] ?? (await findLatestDexaAppointment(userId));
  const appointment =
    requestedAppointment ??
    openAppointment ??
    completedAwaiting ??
    latestCompleted ??
    takenPlace[0] ??
    latestAppointment;
  const scanCompleted = appointment?.status === "COMPLETED";
  const reportReady = Boolean(
    scanCompleted &&
      appointment &&
      dexaAppointmentHasReport(appointment.id, scanCreatedAts, appointments)
  );

  return {
    purchased,
    needsBooking: purchased && !openAppointment && !scanCompleted,
    scanCompleted,
    reportReady,
    reminderId: reminder?.id ?? null,
    appointment: appointmentView(appointment),
    bookHref: dexaBookHref(appointment?.id),
    reportHref: MEMBER_ROUTES.dexaReport,
    title: DEXA_APPOINTMENT_TITLE,
  };
}

export type ConfirmDexaBookingInput = {
  userId: string;
  scheduledAt: string;
  durationMinutes?: number;
  location?: string | null;
  doctorId?: string | null;
  /** When staff reschedule a specific Booking Details row, move that appointment. */
  appointmentId?: string | null;
  notifyMember?: boolean;
};

/** Member books or reschedules a DEXA clinician calendar slot. */
export async function confirmDexaBooking(input: ConfirmDexaBookingInput) {
  const appointmentId = input.appointmentId?.trim() || null;
  const existing = appointmentId
    ? await findOpenDexaAppointmentById(appointmentId, input.userId)
    : await findOpenDexaAppointment(input.userId);
  if (appointmentId && !existing) {
    throw new Error("DEXA booking not found");
  }
  const member = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { gymLocation: true },
  });
  const locations = await listGymLocations();
  const clinicLocation = resolveGymLocationId(
    parseDexaClinicLocation(input.location) ??
      parseDexaClinicLocation(existing?.location) ??
      input.location ??
      member?.gymLocation,
    locations
  );
  const resolved = await resolveDexaSlot(input.scheduledAt, {
    excludeAppointmentId: existing?.id,
    location: clinicLocation,
  });
  if (!resolved) throw new Error("That time is no longer available. Choose another slot.");

  const at = resolved.scheduledAt;
  const duration = resolved.durationMinutes;
  const preferredDoctorId = input.doctorId?.trim() || existing?.doctorId || null;
  const doctorId =
    preferredDoctorId && resolved.doctorIds.includes(preferredDoctorId)
      ? preferredDoctorId
      : resolved.doctorId;
  const location = gymLocationLabel(clinicLocation, locations) ?? clinicLocation;

  const appointmentSelect = {
    id: true,
    title: true,
    scheduledAt: true,
    duration: true,
    location: true,
    status: true,
  } as const;

  const appointment = existing
    ? await prisma.appointment.update({
        where: { id: existing.id },
        data: {
          scheduledAt: at,
          duration,
          location,
          doctorId: doctorId || null,
          status: "SCHEDULED",
          description: `DEXA clinician calendar booking.\n${DEXA_FULFILMENT_MARKER}`,
          notes: DEXA_FULFILMENT_MARKER,
        },
        select: appointmentSelect,
      })
    : await prisma.appointment.create({
        data: {
          userId: input.userId,
          type: "GENERAL",
          title: DEXA_APPOINTMENT_TITLE,
          description: `DEXA clinician calendar booking.\n${DEXA_FULFILMENT_MARKER}`,
          scheduledAt: at,
          duration,
          location,
          status: "SCHEDULED",
          notes: DEXA_FULFILMENT_MARKER,
          doctorId: doctorId || null,
          isPaid: true,
        },
        select: appointmentSelect,
      });

  await prisma.reminder.updateMany({
    where: {
      userId: input.userId,
      isActive: true,
      isCompleted: false,
      OR: [
        { description: { contains: DEXA_FULFILMENT_MARKER } },
        { title: { contains: "DEXA", mode: "insensitive" } },
      ],
    },
    data: {
      isCompleted: true,
      completedAt: new Date(),
    },
  });

  const reminderDate = clinicComingUpReminderDueAt(at);
  if (reminderDate) {
    await prisma.reminder.create({
      data: {
        userId: input.userId,
        type: "APPOINTMENT",
        title: `DEXA scan reminder`,
        description: `Your DEXA appointment is coming up.\n${DEXA_FULFILMENT_MARKER}`,
        dueDate: reminderDate,
        frequency: "ONCE",
        isCompleted: false,
        isActive: true,
      },
    });
  }

  if (input.notifyMember !== false) {
    await prisma.notification.create({
      data: {
        userId: input.userId,
        type: "SUCCESS",
        title: existing ? "DEXA scan rescheduled" : "DEXA scan booked",
        message: `Your DEXA appointment is set for ${at.toLocaleString("en-AU")}.`,
        category: "APPOINTMENT",
        actionUrl: dexaBookHref(appointment.id),
      },
    });
    await sendClinicStageSms({
      userId: input.userId,
      service: "dexa",
      kind: existing ? "rescheduled" : "booked",
      scheduledAt: at,
      location,
      appointmentId: appointment.id,
    });
  }

  return appointment;
}
