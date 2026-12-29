import { prisma } from "@/lib/prisma";
import { resolveVo2Slot } from "@/lib/vo2/availability";
import {
  VO2_APPOINTMENT_TITLE,
  VO2_BOOK_HREF,
  VO2_BOOK_SUBTITLE,
  VO2_FULFILMENT_MARKER,
  VO2_REMINDER_TITLE,
  isVo2NeedsBookingReminder,
  serviceIdsIncludeVo2,
  vo2AppointmentHasReport,
  vo2BookHref,
  type Vo2FulfilmentStatus,
} from "@/lib/vo2/fulfilment-shared";
import { gymLocationLabel, listGymLocations, resolveGymLocationId } from "@/lib/dexa/gym-locations";
import { parseDexaClinicLocation } from "@/lib/dexa/roster";
import { clinicComingUpReminderDueAt } from "@/lib/portal/clinic-coming-up";
import { sendClinicStageSms } from "@/lib/portal/clinic-stage-sms";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";

export * from "@/lib/vo2/fulfilment-shared";

function reminderDescription(): string {
  return `${VO2_BOOK_SUBTITLE}\n${VO2_FULFILMENT_MARKER}`;
}

function vo2TitleOrMarker() {
  return [
    { notes: { contains: VO2_FULFILMENT_MARKER } },
    { title: { contains: "VO2", mode: "insensitive" as const } },
    { title: { contains: "Physical Assessment", mode: "insensitive" as const } },
    { description: { contains: VO2_FULFILMENT_MARKER } },
  ];
}

/** After a paid vo2-max purchase, open a Timeline / Overview reminder to book. */
export async function ensureVo2FulfilmentAfterPurchase(input: {
  userId: string;
  serviceIds: readonly string[];
}): Promise<{ created: boolean; reminderId: string | null }> {
  if (!serviceIdsIncludeVo2(input.serviceIds)) {
    return { created: false, reminderId: null };
  }

  const existing = await prisma.reminder.findMany({
    where: {
      userId: input.userId,
      isActive: true,
      isCompleted: false,
      OR: [
        { description: { contains: VO2_FULFILMENT_MARKER } },
        { title: { contains: "VO2", mode: "insensitive" } },
        { title: { contains: "Physical Assessment", mode: "insensitive" } },
      ],
    },
    select: { id: true, title: true, description: true },
    orderBy: { createdAt: "desc" },
  });
  const openBookReminder = existing.find((row) => isVo2NeedsBookingReminder(row.title, row.description));
  if (openBookReminder) return { created: false, reminderId: openBookReminder.id };

  const openAppointment = await findOpenVo2Appointment(input.userId);
  if (openAppointment) return { created: false, reminderId: null };

  const dueDate = new Date();
  dueDate.setUTCHours(12, 0, 0, 0);

  const reminder = await prisma.reminder.create({
    data: {
      userId: input.userId,
      type: "TEST",
      title: VO2_REMINDER_TITLE,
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
      title: "Book your VO2 Max & Physical Assessment",
      message: VO2_BOOK_SUBTITLE,
      category: "APPOINTMENT",
      actionUrl: VO2_BOOK_HREF,
    },
  });

  return { created: true, reminderId: reminder.id };
}

const vo2AppointmentSelect = {
  id: true,
  title: true,
  scheduledAt: true,
  duration: true,
  location: true,
  status: true,
  createdAt: true,
  doctorId: true,
  carePartnerId: true,
  userId: true,
} as const;

const OPEN_VO2_STATUSES = ["SCHEDULED", "CONFIRMED"] as const;

function vo2AppointmentWhere(extra: Record<string, unknown> = {}) {
  return {
    status: { in: [...OPEN_VO2_STATUSES] },
    OR: vo2TitleOrMarker(),
    ...extra,
  };
}

async function findOpenVo2Appointment(userId: string) {
  return prisma.appointment.findFirst({
    where: vo2AppointmentWhere({
      userId,
      scheduledAt: { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) },
    }),
    orderBy: { scheduledAt: "asc" },
    select: vo2AppointmentSelect,
  });
}

async function findOpenVo2AppointmentById(appointmentId: string, userId?: string) {
  return prisma.appointment.findFirst({
    where: vo2AppointmentWhere({
      id: appointmentId,
      ...(userId ? { userId } : {}),
    }),
    select: vo2AppointmentSelect,
  });
}

function vo2AppointmentHistoryWhere(userId: string) {
  return {
    userId,
    OR: vo2TitleOrMarker(),
  };
}

async function listVo2Appointments(userId: string) {
  return prisma.appointment.findMany({
    where: vo2AppointmentHistoryWhere(userId),
    orderBy: { scheduledAt: "desc" },
    select: vo2AppointmentSelect,
  });
}

async function findLatestVo2Appointment(userId: string) {
  return prisma.appointment.findFirst({
    where: vo2AppointmentHistoryWhere(userId),
    orderBy: { scheduledAt: "desc" },
    select: vo2AppointmentSelect,
  });
}

async function findOpenVo2Reminders(userId: string) {
  return prisma.reminder.findMany({
    where: {
      userId,
      isActive: true,
      isCompleted: false,
      OR: [
        { description: { contains: VO2_FULFILMENT_MARKER } },
        { title: { contains: "VO2", mode: "insensitive" } },
        { title: { contains: "Physical Assessment", mode: "insensitive" } },
      ],
    },
    select: { id: true, title: true, description: true },
    orderBy: { createdAt: "desc" },
  });
}

async function hasVo2PurchaseSignal(userId: string): Promise<boolean> {
  const [reminder, appointment] = await Promise.all([
    prisma.reminder.findFirst({
      where: {
        userId,
        OR: [
          { description: { contains: VO2_FULFILMENT_MARKER } },
          { title: { contains: "VO2", mode: "insensitive" } },
          { title: { contains: "Physical Assessment", mode: "insensitive" } },
        ],
      },
      select: { id: true },
    }),
    prisma.appointment.findFirst({
      where: {
        userId,
        OR: [
          { notes: { contains: VO2_FULFILMENT_MARKER } },
          { title: { contains: "VO2", mode: "insensitive" } },
          { title: { contains: "Physical Assessment", mode: "insensitive" } },
        ],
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

/** Member-facing VO2 booking status for Overview, Timeline detail, and book page. */
export async function getVo2FulfilmentStatus(
  userId: string,
  appointmentId?: string | null
): Promise<Vo2FulfilmentStatus> {
  const [openReminders, openAppointment, appointments, purchased, tests] = await Promise.all([
    findOpenVo2Reminders(userId),
    findOpenVo2Appointment(userId),
    listVo2Appointments(userId),
    hasVo2PurchaseSignal(userId),
    prisma.vo2Test.findMany({
      where: { userId, state: "published" },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true },
    }),
  ]);

  const bookReminder = openReminders.find((row) => isVo2NeedsBookingReminder(row.title, row.description)) ?? null;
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
      assessmentCompleted: false,
      reportReady: false,
      reminderId: bookReminder?.id ?? null,
      appointment: null,
      bookHref: VO2_BOOK_HREF,
      reportHref: MEMBER_ROUTES.vo2Report,
      title: VO2_APPOINTMENT_TITLE,
    };
  }

  const testCreatedAts = tests.map((test) => test.createdAt);
  const now = Date.now();
  // A visit marked completed before its booked time should not hide a later result
  // for the visit that has already reached its scheduled time.
  const takenPlace = appointments.filter((row) => row.scheduledAt.getTime() <= now);
  const completedAwaiting = takenPlace.find(
    (row) =>
      row.status === "COMPLETED" &&
      !vo2AppointmentHasReport(row.id, testCreatedAts, appointments)
  );
  const latestCompleted = takenPlace.find((row) => row.status === "COMPLETED");
  const latestAppointment = appointments[0] ?? (await findLatestVo2Appointment(userId));
  const appointment =
    requestedAppointment ??
    openAppointment ??
    completedAwaiting ??
    latestCompleted ??
    takenPlace[0] ??
    latestAppointment;
  const assessmentCompleted = appointment?.status === "COMPLETED";
  const reportReady = Boolean(
    assessmentCompleted &&
      appointment &&
      vo2AppointmentHasReport(appointment.id, testCreatedAts, appointments)
  );

  return {
    purchased,
    needsBooking: purchased && !openAppointment && !assessmentCompleted,
    assessmentCompleted,
    reportReady,
    reminderId: reminder?.id ?? null,
    appointment: appointmentView(appointment),
    bookHref: vo2BookHref(appointment?.id),
    reportHref: MEMBER_ROUTES.vo2Report,
    title: VO2_APPOINTMENT_TITLE,
  };
}

export type ConfirmVo2BookingInput = {
  userId: string;
  scheduledAt: string;
  durationMinutes?: number;
  location?: string | null;
  doctorId?: string | null;
  appointmentId?: string | null;
  notifyMember?: boolean;
};

/** Member books or reschedules a care partner calendar slot. */
export async function confirmVo2Booking(input: ConfirmVo2BookingInput) {
  const appointmentId = input.appointmentId?.trim() || null;
  const existing = appointmentId
    ? await findOpenVo2AppointmentById(appointmentId, input.userId)
    : await findOpenVo2Appointment(input.userId);
  if (appointmentId && !existing) {
    throw new Error("VO2 booking not found");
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
  const resolved = await resolveVo2Slot(input.scheduledAt, {
    excludeAppointmentId: existing?.id,
    location: clinicLocation,
  });
  if (!resolved) throw new Error("That time is no longer available. Choose another slot.");

  const at = resolved.scheduledAt;
  const duration = resolved.durationMinutes;
  const preferredStaffId =
    input.doctorId?.trim() || existing?.carePartnerId || existing?.doctorId || null;
  const staffId =
    preferredStaffId && resolved.doctorIds.includes(preferredStaffId)
      ? preferredStaffId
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
          doctorId: staffId || null,
          carePartnerId: staffId || null,
          status: "SCHEDULED",
          description: `Care partner calendar booking.\n${VO2_FULFILMENT_MARKER}`,
          notes: VO2_FULFILMENT_MARKER,
        },
        select: appointmentSelect,
      })
    : await prisma.appointment.create({
        data: {
          userId: input.userId,
          type: "GENERAL",
          title: VO2_APPOINTMENT_TITLE,
          description: `Care partner calendar booking.\n${VO2_FULFILMENT_MARKER}`,
          scheduledAt: at,
          duration,
          location,
          status: "SCHEDULED",
          notes: VO2_FULFILMENT_MARKER,
          doctorId: staffId || null,
          carePartnerId: staffId || null,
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
        { description: { contains: VO2_FULFILMENT_MARKER } },
        { title: { contains: "VO2", mode: "insensitive" } },
        { title: { contains: "Physical Assessment", mode: "insensitive" } },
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
        title: "VO2 assessment reminder",
        description: `Your VO2 Max & Physical Assessment is coming up.\n${VO2_FULFILMENT_MARKER}`,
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
        title: existing ? "Assessment rescheduled" : "Assessment booked",
        message: `Your VO2 Max & Physical Assessment is set for ${at.toLocaleString("en-AU")}.`,
        category: "APPOINTMENT",
        actionUrl: vo2BookHref(appointment.id),
      },
    });
    await sendClinicStageSms({
      userId: input.userId,
      service: "vo2",
      kind: existing ? "rescheduled" : "booked",
      scheduledAt: at,
      location,
      appointmentId: appointment.id,
    });
  }

  return appointment;
}
