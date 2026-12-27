import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import {
  buildEventDescription,
  consultationAttendees,
  createDoctorCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
  removeBookingCalendarEvents,
} from "@/lib/google-calendar";
import { CLINIC_TIMEZONE } from "@/lib/australia-timezone";
import { attachConsultationMeet } from "@/lib/telehealth/meet-service";
import { formatSydneyDate, formatSydneyTime, getSydneyDateKey, getSydneyDayOfWeek } from "@/lib/sydney-time";
import { matchingLegacyConsultAppointmentIds } from "@/lib/admin/booking-reschedule";
import { classifyAdminBookingKind } from "@/lib/admin/booking-calendar";

const FALLBACK_CALENDAR_ID = process.env.GOOGLE_CALENDAR_FALLBACK_ID || "primary";

export type BookingManageAction = "reschedule" | "cancel" | "update_status";

export interface StaffActor {
  userId: string;
  role: string;
}

function parseSlotToDate(slotId?: string, scheduledAt?: string): Date | null {
  if (scheduledAt) {
    const d = new Date(scheduledAt);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (!slotId) return null;

  const unifiedMatch = slotId.match(/^slot_unified_([a-z0-9]+)$/);
  if (unifiedMatch) {
    return new Date(parseInt(unifiedMatch[1], 36));
  }

  const legacyMatch = slotId.match(/^slot_(.+)_([a-z0-9]+)$/);
  if (legacyMatch) {
    return new Date(parseInt(legacyMatch[2], 36));
  }

  return null;
}

export async function isSlotAvailable(
  scheduledAt: Date,
  excludeBookingId?: string
): Promise<{ available: boolean; reason?: string }> {
  const now = new Date();
  if (scheduledAt <= now) {
    return { available: false, reason: "Cannot book a time in the past" };
  }

  const doctorCount = await prisma.user.count({ where: { role: "DOCTOR" } });
  if (doctorCount === 0) {
    return { available: false, reason: "No doctors configured" };
  }

  const [existing, activeAppointments] = await Promise.all([
    prisma.consultationBooking.findMany({
      where: {
        ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
        scheduledAt,
        OR: [
          { status: "BOOKING_CONFIRMED" },
          { status: "SLOT_HELD", holdExpiresAt: { gt: now } },
        ],
      },
      select: { doctorId: true },
    }),
    prisma.appointment.findMany({
      where: {
        scheduledAt,
        status: { in: ["SCHEDULED", "CONFIRMED"] },
      },
      select: { doctorId: true },
    }),
  ]);

  const doctorBooked = new Set([
    ...existing.filter((b) => b.doctorId).map((b) => b.doctorId!),
    ...activeAppointments.filter((a) => a.doctorId).map((a) => a.doctorId!),
  ]);
  const unifiedCount =
    existing.filter((b) => !b.doctorId).length +
    activeAppointments.filter((a) => !a.doctorId).length;
  const available = doctorCount - doctorBooked.size - unifiedCount;

  if (available <= 0) {
    return { available: false, reason: "This time slot is no longer available" };
  }

  return { available: true };
}

function sydneyClockMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Australia/Sydney",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

function rosterClockMinutes(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return (hour || 0) * 60 + (minute || 0);
}

/** Pick a rostered doctor who is free at this consult time. */
export async function pickAvailableConsultDoctor(
  scheduledAt: Date,
  excludeBookingId?: string
): Promise<{ id: string; firstName: string; lastName: string; email: string } | null> {
  const dateKey = getSydneyDateKey(scheduledAt);
  const dayOfWeek = getSydneyDayOfWeek(scheduledAt);
  const slotMinutes = sydneyClockMinutes(scheduledAt);
  const now = new Date();

  const [roster, blocked, bookings, appointments] = await Promise.all([
    prisma.doctorAvailability.findMany({
      where: {
        staffType: "DOCTOR",
        status: { in: ["AVAILABLE", "LIMITED"] },
        OR: [{ isRecurring: true }, { specificDate: { not: null } }],
      },
      select: {
        doctorId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        isRecurring: true,
        specificDate: true,
      },
    }),
    prisma.doctorBlockedDate.findMany({
      select: { doctorId: true, blockedDate: true },
    }),
    prisma.consultationBooking.findMany({
      where: {
        ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
        scheduledAt,
        OR: [
          { status: "BOOKING_CONFIRMED" },
          { status: "BOOKING_RESCHEDULED" },
          { status: "SLOT_HELD", holdExpiresAt: { gt: now } },
        ],
      },
      select: { doctorId: true },
    }),
    prisma.appointment.findMany({
      where: {
        scheduledAt,
        status: { in: ["SCHEDULED", "CONFIRMED"] },
      },
      select: { doctorId: true },
    }),
  ]);

  const blockedDoctorIds = new Set(
    blocked
      .filter((row) => row.blockedDate.toISOString().split("T")[0] === dateKey)
      .map((row) => row.doctorId)
  );
  const rosteredIds = new Set<string>();
  for (const row of roster) {
    if (blockedDoctorIds.has(row.doctorId)) continue;
    if (row.isRecurring) {
      if (row.dayOfWeek !== dayOfWeek) continue;
    } else if (!row.specificDate || getSydneyDateKey(row.specificDate) !== dateKey) {
      continue;
    }
    if (slotMinutes < rosterClockMinutes(row.startTime) || slotMinutes >= rosterClockMinutes(row.endTime)) {
      continue;
    }
    rosteredIds.add(row.doctorId);
  }

  const taken = new Set(
    [...bookings, ...appointments]
      .map((row) => row.doctorId)
      .filter((id): id is string => Boolean(id))
  );
  const unassigned =
    bookings.filter((row) => !row.doctorId).length + appointments.filter((row) => !row.doctorId).length;
  const freeIds = [...rosteredIds].filter((id) => !taken.has(id));
  if (freeIds.length <= unassigned) return null;

  const doctors = await prisma.user.findMany({
    where: { id: { in: freeIds }, role: "DOCTOR" },
    select: { id: true, firstName: true, lastName: true, email: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  return doctors[0] ?? null;
}

function formatConsultationTime(date: Date): string {
  return `${formatSydneyDate(date, {
    weekday: "long",
    day: "numeric",
    month: "long",
  })} at ${formatSydneyTime(date)}`;
}

const SYSTEM_NOTE_TITLES = new Set([
  "Calendar Event Creation Failed",
]);

export function isSystemClinicalNote(title: string): boolean {
  return SYSTEM_NOTE_TITLES.has(title);
}

export async function getScheduleHistoryForBooking(bookingId: string) {
  return prisma.bookingChangeLog.findMany({
    where: {
      bookingId,
      action: { in: ["RESCHEDULED", "DOCTOR_ASSIGNED", "CANCELLED"] },
    },
    orderBy: { createdAt: "desc" },
    include: {
      changedBy: {
        select: { firstName: true, lastName: true, role: true },
      },
    },
  });
}

export function formatScheduleHistoryEntry(log: {
  action: string;
  previousAt: Date | null;
  newAt: Date | null;
  reason: string | null;
  createdAt: Date;
  changedBy: { firstName: string; lastName: string; role: string };
}) {
  const by = `${log.changedBy.firstName} ${log.changedBy.lastName}`.trim();
  if (log.action === "RESCHEDULED" && log.previousAt && log.newAt) {
    return {
      action: "RESCHEDULED",
      summary: `Rescheduled from ${formatConsultationTime(log.previousAt)} → ${formatConsultationTime(log.newAt)}`,
      reason: log.reason,
      changedBy: by,
      changedAt: log.createdAt.toISOString(),
    };
  }
  if (log.action === "DOCTOR_ASSIGNED") {
    return {
      action: "DOCTOR_ASSIGNED",
      summary: log.reason || "Doctor assigned",
      reason: log.reason,
      changedBy: by,
      changedAt: log.createdAt.toISOString(),
    };
  }
  return {
    action: log.action,
    summary: log.reason || log.action,
    reason: log.reason,
    changedBy: by,
    changedAt: log.createdAt.toISOString(),
  };
}

export async function syncConsultationScheduleNoteForBooking(bookingId: string) {
  const booking = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
    select: { userId: true, scheduledAt: true, doctorName: true, doctorId: true },
  });
  if (!booking?.userId) return;
  await syncConsultationScheduleNote(bookingId, booking.userId, booking);
}

async function syncConsultationScheduleNote(
  bookingId: string,
  userId: string,
  booking: {
    scheduledAt: Date;
    doctorName: string | null;
    doctorId: string | null;
  }
) {
  const history = await getScheduleHistoryForBooking(bookingId);
  const historyLines = history.map((log) => {
    const entry = formatScheduleHistoryEntry(log);
    return `• ${entry.summary}${entry.reason ? `, ${entry.reason}` : ""} (${entry.changedBy})`;
  });

  const content = `## Current appointment
${formatConsultationTime(booking.scheduledAt)} (Sydney)
Doctor: ${booking.doctorName || "To be assigned"}
Booking ID: ${bookingId}

${historyLines.length > 0 ? `## Schedule changes\n${historyLines.join("\n")}` : "No schedule changes recorded."}`;

  const existing = await prisma.internalNote.findFirst({
    where: { userId, title: "Consultation Schedule", category: "MEDICAL" },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    await prisma.internalNote.update({
      where: { id: existing.id },
      data: { content, isPinned: true },
    });
  } else {
    await prisma.internalNote.create({
      data: {
        userId,
        memberId: userId,
        authorId: userId,
        authorName: "System",
        createdBy: userId,
        category: "MEDICAL",
        title: "Consultation Schedule",
        content,
        isPinned: true,
      },
    });
  }
}

function resolveCalendarIdForDoctor(): string {
  return FALLBACK_CALENDAR_ID;
}

async function syncCalendarEventForBooking(
  bookingId: string,
  options?: { scheduledAt?: Date }
): Promise<{ success: boolean; error?: string | null }> {
  const booking = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
    include: {
      user: { select: { firstName: true, lastName: true, phone: true } },
    },
  });

  if (!booking) return { success: false, error: "Booking not found" };

  const doctor = booking.doctorId
    ? await prisma.user.findUnique({
        where: { id: booking.doctorId },
        select: { email: true },
      })
    : null;
  const hostEmail = doctor?.email || null;
  const scheduledAt = options?.scheduledAt ?? booking.scheduledAt;
  const calendarId = resolveCalendarIdForDoctor();
  const endTime = new Date(scheduledAt.getTime() + booking.duration * 60 * 1000);
  const patientName = booking.user
    ? `${booking.user.firstName} ${booking.user.lastName}`.trim()
    : "Patient";
  const history = await getScheduleHistoryForBooking(bookingId);
  const scheduleHistory = history.map(formatScheduleHistoryEntry);
  const description = buildEventDescription({
    patientName,
    patientPhone: booking.patientPhone || booking.user?.phone || null,
    selectedPlan: booking.selectedPlan,
    patientBmi: booking.patientBmi,
    riskFlags: booking.riskFlags,
    doctorBriefUrl: booking.doctorBriefUrl,
    paymentStatus: booking.paymentIntentId ? "PAID" : "PENDING",
    intakeId: booking.intakeId,
    appointmentType: booking.appointmentType,
    bookingId: booking.id,
    currentAppointmentTime: formatConsultationTime(scheduledAt),
    scheduleHistory,
  });
  const eventPatch = {
    summary: `Sanative Consultation, ${patientName}`,
    description,
    start: { dateTime: scheduledAt.toISOString(), timeZone: CLINIC_TIMEZONE },
    end: { dateTime: endTime.toISOString(), timeZone: CLINIC_TIMEZONE },
    ...(hostEmail ? { attendees: consultationAttendees([], hostEmail) } : {}),
  };
  const storedEventId = booking.calendarEventId?.startsWith("placeholder_") ? null : booking.calendarEventId;

  if (storedEventId) {
    const moved = await updateCalendarEvent(storedEventId, calendarId, eventPatch);
    if (moved.success) {
      await removeBookingCalendarEvents(booking.id, calendarId, storedEventId);
      return moved;
    }
  }

  await removeBookingCalendarEvents(booking.id, calendarId);
  if (storedEventId) await deleteCalendarEvent(storedEventId, calendarId, "none");

  const created = await createDoctorCalendarEvent({
    doctorId: booking.doctorId,
    doctorEmail: calendarId,
    hostEmail,
    title: `Sanative Consultation, ${patientName}`,
    description,
    startTime: scheduledAt,
    endTime,
    patientName,
    patientPhone: booking.patientPhone || booking.user?.phone || null,
    patientEmail: null,
    selectedPlan: booking.selectedPlan,
    appointmentType: booking.appointmentType,
    doctorBriefUrl: booking.doctorBriefUrl,
    paymentStatus: booking.paymentIntentId ? "PAID" : "PENDING",
    intakeId: booking.intakeId,
    riskFlags: booking.riskFlags,
    patientBmi: booking.patientBmi,
    bookingId: booking.id,
  });
  if (!created.success || !created.eventId || created.eventId.startsWith("placeholder_")) {
    return { success: false, error: created.error };
  }
  await prisma.consultationBooking.update({
    where: { id: booking.id },
    data: {
      calendarEventId: created.eventId,
      ...(created.meetUrl ? { meetUrl: created.meetUrl } : {}),
    },
  });
  return { success: true, error: null };
}

async function syncCalendarOnCancel(
  booking: { calendarEventId: string | null; doctorId: string | null }
): Promise<void> {
  if (!booking.calendarEventId) return;

  await deleteCalendarEvent(booking.calendarEventId, FALLBACK_CALENDAR_ID);
}

async function notifyMember(
  email: string | null | undefined,
  firstName: string,
  subject: string,
  body: string
) {
  if (!email) return;
  await sendEmail({
    to: email,
    subject,
    body,
    process: "bookings",
  }).catch((err) => {
    console.error("[BookingManage] Failed to send member notification:", err);
  });
}

export async function rescheduleConsultationBooking(
  bookingId: string,
  actor: StaffActor,
  options: {
    scheduledAt?: string;
    slotId?: string;
    reason: string;
    notifyMember?: boolean;
  }
) {
  const newScheduledAt = parseSlotToDate(options.slotId, options.scheduledAt);
  if (!newScheduledAt) {
    throw new Error("Valid scheduledAt or slotId is required");
  }

  const booking = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
    include: {
      user: { select: { id: true, email: true, firstName: true, lastName: true } },
    },
  });

  if (!booking) {
    throw new Error("Booking not found");
  }

  if (!["BOOKING_CONFIRMED", "SLOT_HELD", "BOOKING_RESCHEDULED"].includes(booking.status)) {
    throw new Error(`Cannot reschedule booking with status ${booking.status}`);
  }

  const slotCheck = await isSlotAvailable(newScheduledAt, bookingId);
  if (!slotCheck.available) {
    throw new Error(slotCheck.reason || "Slot not available");
  }

  const previousAt = booking.scheduledAt;

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.consultationBooking.update({
      where: { id: bookingId },
      data: {
        scheduledAt: newScheduledAt,
        status: "BOOKING_CONFIRMED",
        appointmentType: "VIDEO_CONSULT",
        holdExpiresAt: null,
      },
    });

    const intakeWhere = [
      { bookingId },
      ...(booking.intakeId ? [{ id: booking.intakeId }] : []),
    ];
    const intakeResult = await tx.weightManagementIntake.updateMany({
      where: { OR: intakeWhere },
      data: { scheduledAt: newScheduledAt, bookingStatus: "CONFIRMED" },
    });
    if (intakeResult.count === 0 && booking.userId) {
      const latestIntake = await tx.weightManagementIntake.findFirst({
        where: { userId: booking.userId },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (latestIntake) {
        await tx.weightManagementIntake.update({
          where: { id: latestIntake.id },
          data: { scheduledAt: newScheduledAt, bookingStatus: "CONFIRMED" },
        });
      }
    }

    if (booking.userId) {
      const openAppointments = await tx.appointment.findMany({
        where: {
          userId: booking.userId,
          status: { in: ["SCHEDULED", "CONFIRMED"] },
        },
        select: {
          id: true,
          type: true,
          title: true,
          notes: true,
          description: true,
          scheduledAt: true,
        },
      });
      const legacyConsultIds = matchingLegacyConsultAppointmentIds(openAppointments, previousAt);
      if (legacyConsultIds.length > 0) {
        await tx.appointment.updateMany({
          where: { id: { in: legacyConsultIds } },
          data: { scheduledAt: newScheduledAt, status: "CONFIRMED" },
        });
      }
    }

    await tx.preTriageTask.updateMany({
      where: { bookingId },
      data: { dueDate: new Date(newScheduledAt.getTime() - 24 * 60 * 60 * 1000) },
    });

    await tx.bookingChangeLog.create({
      data: {
        bookingId,
        action: "RESCHEDULED",
        previousAt,
        newAt: newScheduledAt,
        previousDoctorId: booking.doctorId,
        newDoctorId: booking.doctorId,
        previousStatus: booking.status,
        newStatus: "BOOKING_CONFIRMED",
        reason: options.reason,
        changedByUserId: actor.userId,
        changedByRole: actor.role,
      },
    });

    return result;
  });

  const calendarResult = await syncCalendarEventForBooking(bookingId, {
    scheduledAt: newScheduledAt,
  });
  await attachConsultationMeet(bookingId).catch(() => {
    console.error("[telehealth] The video consultation link was not added");
  });

  await prisma.activityLog.create({
    data: {
      userId: actor.userId,
      action: "BOOKING_RESCHEDULED",
      entity: "consultation_booking",
      entityId: bookingId,
      details: {
        reason: options.reason,
        previousAt: previousAt.toISOString(),
        newAt: newScheduledAt.toISOString(),
        changedByRole: actor.role,
        calendarSync: calendarResult,
      },
    },
  });

  if (options.notifyMember !== false && booking.user?.email) {
    const name = booking.user.firstName || "there";
    const byMember = actor.role === "MEMBER";
    await notifyMember(
      booking.user.email,
      name,
      "Your Sanative consultation has been rescheduled",
      `<p>Hi ${name},</p>
       <p>${byMember ? "You have rescheduled your consultation." : "Your consultation has been rescheduled by our care team."}</p>
       <p><strong>New time:</strong> ${formatConsultationTime(newScheduledAt)} (Sydney time)</p>
       <p><strong>Previous time:</strong> ${formatConsultationTime(previousAt)}</p>
       ${!byMember && options.reason ? `<p><strong>Note:</strong> ${options.reason}</p>` : ""}
       <p>This is a video consultation. Open Meet your doctor in your Sanative account and use Join consultation. Meet will ask you to enter your name. If you have questions, reply to this email or contact your care partner.</p>`
    );
  }

  if (booking.userId) {
    const refreshed = await prisma.consultationBooking.findUnique({
      where: { id: bookingId },
      select: { scheduledAt: true, doctorName: true, doctorId: true },
    });
    if (refreshed) {
      await syncConsultationScheduleNote(bookingId, booking.userId, refreshed);
    }
  }

  return updated;
}

export async function cancelConsultationBooking(
  bookingId: string,
  actor: StaffActor,
  options: { reason: string; notifyMember?: boolean }
) {
  const booking = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
    include: {
      user: { select: { id: true, email: true, firstName: true, lastName: true } },
    },
  });

  if (!booking) {
    throw new Error("Booking not found");
  }

  if (["BOOKING_CANCELLED", "BOOKING_COMPLETED"].includes(booking.status)) {
    throw new Error(`Cannot cancel booking with status ${booking.status}`);
  }

  await syncCalendarOnCancel(booking);

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.consultationBooking.update({
      where: { id: bookingId },
      data: {
        status: "BOOKING_CANCELLED",
        cancelledAt: new Date(),
      },
    });

    if (booking.intakeId) {
      await tx.weightManagementIntake.updateMany({
        where: { bookingId },
        data: { bookingStatus: "CANCELLED" },
      });
    }

    await tx.bookingChangeLog.create({
      data: {
        bookingId,
        action: "CANCELLED",
        previousAt: booking.scheduledAt,
        previousStatus: booking.status,
        newStatus: "BOOKING_CANCELLED",
        reason: options.reason,
        changedByUserId: actor.userId,
        changedByRole: actor.role,
      },
    });

    return result;
  });

  await prisma.activityLog.create({
    data: {
      userId: actor.userId,
      action: "BOOKING_CANCELLED",
      entity: "consultation_booking",
      entityId: bookingId,
      details: {
        reason: options.reason,
        previousAt: booking.scheduledAt.toISOString(),
        changedByRole: actor.role,
      },
    },
  });

  if (options.notifyMember !== false && booking.user?.email) {
    const name = booking.user.firstName || "there";
    await notifyMember(
      booking.user.email,
      name,
      "Your Sanative consultation has been cancelled",
      `<p>Hi ${name},</p>
       <p>Your consultation scheduled for ${formatConsultationTime(booking.scheduledAt)} has been cancelled by our care team.</p>
       ${options.reason ? `<p><strong>Reason:</strong> ${options.reason}</p>` : ""}
       <p>Please contact us if you'd like to book a new time.</p>`
    );
  }

  return updated;
}

const STATUS_MAP: Record<string, string> = {
  CONFIRMED: "BOOKING_CONFIRMED",
  BOOKING_CONFIRMED: "BOOKING_CONFIRMED",
  CANCELLED: "BOOKING_CANCELLED",
  BOOKING_CANCELLED: "BOOKING_CANCELLED",
  COMPLETED: "BOOKING_COMPLETED",
  BOOKING_COMPLETED: "BOOKING_COMPLETED",
  NO_SHOW: "BOOKING_NO_SHOW",
  BOOKING_NO_SHOW: "BOOKING_NO_SHOW",
  SLOT_HELD: "SLOT_HELD",
  SCHEDULED: "BOOKING_CONFIRMED",
};

export async function updateConsultationBookingStatus(
  bookingId: string,
  actor: StaffActor,
  options: { status: string; reason?: string }
) {
  const mappedStatus = STATUS_MAP[options.status] || options.status;

  const booking = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
  });

  if (!booking) {
    throw new Error("Booking not found");
  }

  const updateData: Record<string, unknown> = { status: mappedStatus };
  if (mappedStatus === "BOOKING_CANCELLED") updateData.cancelledAt = new Date();
  if (mappedStatus === "BOOKING_COMPLETED") updateData.completedAt = new Date();
  if (mappedStatus === "BOOKING_CONFIRMED") updateData.confirmedAt = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.consultationBooking.update({
      where: { id: bookingId },
      data: updateData,
    });

    await tx.bookingChangeLog.create({
      data: {
        bookingId,
        action: "STATUS_CHANGED",
        previousStatus: booking.status,
        newStatus: mappedStatus,
        reason: options.reason,
        changedByUserId: actor.userId,
        changedByRole: actor.role,
      },
    });

    return result;
  });

  await prisma.activityLog.create({
    data: {
      userId: actor.userId,
      action: "BOOKING_STATUS_CHANGED",
      entity: "consultation_booking",
      entityId: bookingId,
      details: {
        previousStatus: booking.status,
        newStatus: mappedStatus,
        reason: options.reason,
        changedByRole: actor.role,
      },
    },
  });

  return updated;
}

export async function getBookingChangeHistory(bookingId: string) {
  return prisma.bookingChangeLog.findMany({
    where: { bookingId },
    orderBy: { createdAt: "desc" },
    include: {
      changedBy: {
        select: { id: true, firstName: true, lastName: true, role: true },
      },
    },
  });
}

export async function assignDoctorToConsultationBooking(
  bookingId: string,
  doctorId: string,
  actor?: StaffActor
) {
  const doctor = await prisma.user.findUnique({
    where: { id: doctorId, role: "DOCTOR" },
    select: { id: true, firstName: true, lastName: true, email: true },
  });

  if (!doctor) {
    throw new Error("Doctor not found");
  }

  const booking = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      userId: true,
      scheduledAt: true,
      doctorId: true,
      doctorName: true,
      status: true,
    },
  });

  if (!booking) {
    throw new Error("Booking not found");
  }

  if (!["SLOT_HELD", "BOOKING_CONFIRMED"].includes(booking.status)) {
    throw new Error(`Cannot assign doctor to booking with status ${booking.status}`);
  }

  const existingDoctorBooking = await prisma.consultationBooking.findFirst({
    where: {
      scheduledAt: booking.scheduledAt,
      doctorId,
      status: { in: ["SLOT_HELD", "BOOKING_CONFIRMED"] },
      id: { not: bookingId },
    },
  });

  if (existingDoctorBooking) {
    throw new Error(
      `Dr. ${doctor.firstName} ${doctor.lastName} is already booked at this time`
    );
  }

  const doctorName = `Dr. ${doctor.firstName} ${doctor.lastName}`;
  const updated = await prisma.consultationBooking.update({
    where: { id: bookingId },
    data: { doctorId, doctorName },
  });

  if (actor) {
    await prisma.bookingChangeLog.create({
      data: {
        bookingId,
        action: "DOCTOR_ASSIGNED",
        previousDoctorId: booking.doctorId,
        newDoctorId: doctorId,
        reason: `Assigned ${doctorName}`,
        changedByUserId: actor.userId,
        changedByRole: actor.role,
      },
    });

    await prisma.activityLog.create({
      data: {
        userId: actor.userId,
        action: "BOOKING_DOCTOR_ASSIGNED",
        entity: "consultation_booking",
        entityId: bookingId,
        details: {
          previousDoctorId: booking.doctorId,
          newDoctorId: doctorId,
          doctorName,
          changedByRole: actor.role,
        },
      },
    });
  }

  if (booking.userId) {
    await syncConsultationScheduleNoteForBooking(bookingId);
  }

  await syncCalendarEventForBooking(bookingId);

  return updated;
}

/** Assign doctor to a patient's active consultation booking by userId */
export async function assignDoctorToPatientBooking(
  userId: string,
  doctorId: string,
  actor?: StaffActor
) {
  const booking = await prisma.consultationBooking.findFirst({
    where: {
      userId,
      status: { in: ["SLOT_HELD", "BOOKING_CONFIRMED"] },
    },
    orderBy: { scheduledAt: "desc" },
    select: { id: true },
  });

  if (!booking) {
    throw new Error("No active consultation booking found for this patient");
  }

  return assignDoctorToConsultationBooking(booking.id, doctorId, actor);
}

const STAFF_BOOKING_TYPES = new Set([
  "CONSULTATION",
  "FOLLOW_UP",
  "REVIEW",
  "URGENT",
]);

export async function createStaffConsultationBooking(
  actor: StaffActor,
  options: {
    userId: string;
    scheduledAt?: string;
    slotId?: string;
    bookingType?: string;
    appointmentType?: string;
    duration?: number;
    notes?: string;
    doctorId?: string;
    notifyMember?: boolean;
  }
) {
  const userId = options.userId?.trim();
  if (!userId) {
    throw new Error("Member is required");
  }

  const scheduledAt = parseSlotToDate(options.slotId, options.scheduledAt);
  if (!scheduledAt) {
    throw new Error("Valid scheduledAt or slotId is required");
  }

  const slotCheck = await isSlotAvailable(scheduledAt);
  if (!slotCheck.available) {
    throw new Error(slotCheck.reason || "Slot not available");
  }

  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      role: true,
    },
  });

  if (!member || member.role !== "MEMBER") {
    throw new Error("Member not found");
  }

  let doctorId: string | null = null;
  let doctorName: string | null = null;
  if (options.doctorId) {
    const doctor = await prisma.user.findUnique({
      where: { id: options.doctorId },
      select: { id: true, firstName: true, lastName: true, role: true },
    });
    if (!doctor || doctor.role !== "DOCTOR") {
      throw new Error("Doctor not found");
    }
    doctorId = doctor.id;
    doctorName = `Dr. ${doctor.firstName} ${doctor.lastName}`.trim();
  }

  const bookingType = STAFF_BOOKING_TYPES.has(options.bookingType || "")
    ? options.bookingType!
    : "CONSULTATION";
  const appointmentType = "VIDEO_CONSULT";
  const duration =
    options.duration && options.duration >= 15 && options.duration <= 120
      ? options.duration
      : 30;
  const notes = options.notes?.trim() || null;

  const booking = await prisma.$transaction(async (tx) => {
    const created = await tx.consultationBooking.create({
      data: {
        userId: member.id,
        bookingType,
        scheduledAt,
        duration,
        status: "BOOKING_CONFIRMED",
        confirmedAt: new Date(),
        notes,
        doctorId,
        doctorName,
        appointmentType,
        patientPhone: member.phone,
        holdExpiresAt: null,
      },
    });

    await tx.bookingChangeLog.create({
      data: {
        bookingId: created.id,
        action: "CREATED",
        newAt: scheduledAt,
        newDoctorId: doctorId,
        newStatus: "BOOKING_CONFIRMED",
        reason: "Staff created booking from calendar",
        changedByUserId: actor.userId,
        changedByRole: actor.role,
      },
    });

    return created;
  });

  await prisma.activityLog.create({
    data: {
      userId: actor.userId,
      action: "BOOKING_CREATED",
      entity: "consultation_booking",
      entityId: booking.id,
      details: {
        memberId: member.id,
        scheduledAt: scheduledAt.toISOString(),
        bookingType,
        changedByRole: actor.role,
      },
    },
  });

  await syncConsultationScheduleNote(booking.id, member.id, {
    scheduledAt,
    doctorName,
    doctorId,
  });
  await attachConsultationMeet(booking.id).catch(() => {
    console.error("[telehealth] The video consultation link was not added");
  });

  if (options.notifyMember !== false && member.email) {
    const name = member.firstName || "there";
    await notifyMember(
      member.email,
      name,
      "Your Sanative consultation is booked",
      `<p>Hi ${name},</p>
       <p>Our care team has booked a consultation for you.</p>
       <p><strong>Time:</strong> ${formatConsultationTime(scheduledAt)} (Sydney time)</p>
       ${doctorName ? `<p><strong>Doctor:</strong> ${doctorName}</p>` : ""}
       <p>This is a video consultation. Open Meet your doctor in your Sanative account and use Join consultation. Meet will ask you to enter your name. If you have questions, reply to this email or contact your care partner.</p>`
    );
  }

  return booking;
}

/** Member books their own doctor consultation from the portal calendar. */
export async function createMemberConsultationBooking(
  userId: string,
  options: { slotId?: string; scheduledAt?: string }
) {
  const scheduledAt = parseSlotToDate(options.slotId, options.scheduledAt);
  if (!scheduledAt) {
    throw new Error("Choose a consultation time");
  }

  const open = await prisma.consultationBooking.findFirst({
    where: {
      userId,
      scheduledAt: { gte: new Date() },
      status: { in: ["BOOKING_CONFIRMED", "BOOKING_RESCHEDULED"] },
    },
    select: { id: true },
  });
  if (open) {
    throw new Error("You already have a consultation booked");
  }

  const slotCheck = await isSlotAvailable(scheduledAt);
  if (!slotCheck.available) {
    throw new Error(slotCheck.reason || "That time is no longer available");
  }

  const doctor = await pickAvailableConsultDoctor(scheduledAt);
  if (!doctor) {
    throw new Error("That time is no longer available");
  }
  const doctorName = `Dr. ${doctor.firstName} ${doctor.lastName}`.trim();

  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      phone: true,
      role: true,
    },
  });
  if (!member || member.role !== "MEMBER") {
    throw new Error("Member not found");
  }

  const booking = await prisma.$transaction(async (tx) => {
    const created = await tx.consultationBooking.create({
      data: {
        userId: member.id,
        bookingType: "CONSULTATION",
        scheduledAt,
        duration: 30,
        status: "BOOKING_CONFIRMED",
        confirmedAt: new Date(),
        notes: "Booked by the member from the doctor calendar",
        doctorId: doctor.id,
        doctorName,
        appointmentType: "VIDEO_CONSULT",
        patientPhone: member.phone,
        holdExpiresAt: null,
      },
    });

    await tx.bookingChangeLog.create({
      data: {
        bookingId: created.id,
        action: "CREATED",
        newAt: scheduledAt,
        newDoctorId: doctor.id,
        newStatus: "BOOKING_CONFIRMED",
        reason: "Member booked from the doctor calendar",
        changedByUserId: member.id,
        changedByRole: "MEMBER",
      },
    });

    return created;
  });

  await prisma.activityLog.create({
    data: {
      userId: member.id,
      action: "BOOKING_CREATED",
      entity: "consultation_booking",
      entityId: booking.id,
      details: {
        memberId: member.id,
        scheduledAt: scheduledAt.toISOString(),
        bookingType: "CONSULTATION",
        changedByRole: "MEMBER",
      },
    },
  });

  await syncConsultationScheduleNote(booking.id, member.id, {
    scheduledAt,
    doctorName,
    doctorId: doctor.id,
  });
  await attachConsultationMeet(booking.id).catch(() => {
    console.error("[telehealth] The video consultation link was not added");
  });
  await syncCalendarEventForBooking(booking.id);

  if (member.email) {
    const name = member.firstName || "there";
    await notifyMember(
      member.email,
      name,
      "Your Sanative consultation is booked",
      `<p>Hi ${name},</p>
       <p>Your doctor consultation is booked.</p>
       <p><strong>Time:</strong> ${formatConsultationTime(scheduledAt)} (Sydney time)</p>
       <p>This is a video consultation. Open your Sanative account and use Join consultation when the doctor starts. If you have questions, reply to this email or contact your care partner.</p>`
    );
  }

  return booking;
}

/** Move a single Appointment row. Consult leftovers use doctor slots; other clinic visits keep the chosen time. */
export async function rescheduleAppointmentBooking(
  appointmentId: string,
  actor: StaffActor,
  options: {
    scheduledAt?: string;
    slotId?: string;
    reason: string;
    notifyMember?: boolean;
  }
) {
  const newScheduledAt = parseSlotToDate(options.slotId, options.scheduledAt);
  if (!newScheduledAt) {
    throw new Error("Valid scheduledAt or slotId is required");
  }
  if (newScheduledAt <= new Date()) {
    throw new Error("Cannot book a time in the past");
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      user: { select: { id: true, email: true, firstName: true } },
    },
  });
  if (!appointment) {
    throw new Error("Booking not found");
  }
  if (!["SCHEDULED", "CONFIRMED"].includes(appointment.status)) {
    throw new Error(`Cannot reschedule booking with status ${appointment.status}`);
  }

  const kind = classifyAdminBookingKind({
    source: "appointment",
    type: appointment.type,
    title: appointment.title,
    notes: appointment.notes,
    description: appointment.description,
  });
  if (kind === "DEXA_SCAN") {
    throw new Error("DEXA bookings must be rescheduled on a clinic slot");
  }
  if (kind === "PHYSICAL_TEST") {
    throw new Error("Physical assessment bookings must be rescheduled on a clinic slot");
  }
  if (kind === "DOCTOR_CONSULT") {
    const slotCheck = await isSlotAvailable(newScheduledAt);
    if (!slotCheck.available) {
      throw new Error(slotCheck.reason || "Slot not available");
    }
  }

  const previousAt = appointment.scheduledAt;
  const updated = await prisma.appointment.update({
    where: { id: appointmentId },
    data: { scheduledAt: newScheduledAt },
  });

  await prisma.activityLog.create({
    data: {
      userId: actor.userId,
      action: "BOOKING_RESCHEDULED",
      entity: "appointment",
      entityId: appointmentId,
      details: {
        reason: options.reason,
        previousAt: previousAt.toISOString(),
        newAt: newScheduledAt.toISOString(),
        changedByRole: actor.role,
        kind,
      },
    },
  });

  if (options.notifyMember !== false && appointment.user?.email) {
    const name = appointment.user.firstName || "there";
    await notifyMember(
      appointment.user.email,
      name,
      "Your Sanative appointment has been rescheduled",
      `<p>Hi ${name},</p>
       <p>Your appointment has been rescheduled by our care team.</p>
       <p><strong>New time:</strong> ${formatConsultationTime(newScheduledAt)} (Sydney time)</p>
       <p><strong>Previous time:</strong> ${formatConsultationTime(previousAt)}</p>
       ${options.reason ? `<p><strong>Note:</strong> ${options.reason}</p>` : ""}`
    );
  }

  return updated;
}

export async function findBookingById(bookingId: string) {
  const consultation = await prisma.consultationBooking.findUnique({
    where: { id: bookingId },
    select: { id: true, status: true, scheduledAt: true },
  });
  if (consultation) return { source: "consultation" as const, booking: consultation };

  const appointment = await prisma.appointment.findUnique({
    where: { id: bookingId },
    select: { id: true, status: true, scheduledAt: true },
  });
  if (appointment) return { source: "appointment" as const, booking: appointment };

  return null;
}
