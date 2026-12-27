import { prisma } from "@/lib/prisma";
import {
  VO2_DEFAULT_DURATION_MINUTES,
  VO2_FULFILMENT_MARKER,
  vo2BookHref,
} from "@/lib/vo2/fulfilment-shared";
import {
  getSydneyDateKey,
  getSydneyYmd,
  sydneyLocalToUtc,
} from "@/lib/sydney-time";
import { sendClinicStageSms } from "@/lib/portal/clinic-stage-sms";

export const VO2_ATTENDANCE_STATUSES = ["COMPLETED", "NO_SHOW", "CANCELLED"] as const;
export type Vo2AttendanceStatus = (typeof VO2_ATTENDANCE_STATUSES)[number];

export const VO2_ATTENDANCE_STAFF_ROLES = [
  "ADMIN",
  "admin",
  "SUPER_ADMIN",
  "CARE_PARTNER",
] as const;

const CARE_TEAM_ROLES = ["CARE_PARTNER", "ADMIN", "admin", "SUPER_ADMIN"] as const;

export type Vo2AttendanceRow = {
  id: string;
  scheduledAt: string;
  durationMinutes: number;
  status: string;
  location: string | null;
  member: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
  };
};

function vo2AppointmentWhere() {
  return {
    OR: [
      { notes: { contains: VO2_FULFILMENT_MARKER } },
      { title: { contains: "VO2", mode: "insensitive" as const } },
      { title: { contains: "Physical Assessment", mode: "insensitive" as const } },
    ],
  };
}

function vo2ReminderWhere(userId: string) {
  return {
    userId,
    isActive: true,
    isCompleted: false,
    OR: [
      { description: { contains: VO2_FULFILMENT_MARKER } },
      { title: { contains: "VO2", mode: "insensitive" as const } },
      { title: { contains: "Physical Assessment", mode: "insensitive" as const } },
    ],
  };
}

export function isVo2AttendanceStatus(value: unknown): value is Vo2AttendanceStatus {
  return typeof value === "string" && (VO2_ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

export function canManageVo2Attendance(role: string | undefined | null): boolean {
  if (!role) return false;
  return (VO2_ATTENDANCE_STAFF_ROLES as readonly string[]).includes(role);
}

function attendanceRow(row: {
  id: string;
  scheduledAt: Date;
  duration: number;
  status: string;
  location: string | null;
  user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
  };
}): Vo2AttendanceRow {
  return {
    id: row.id,
    scheduledAt: row.scheduledAt.toISOString(),
    durationMinutes: row.duration,
    status: row.status,
    location: row.location,
    member: {
      id: row.user.id,
      firstName: row.user.firstName,
      lastName: row.user.lastName,
      email: row.user.email,
    },
  };
}

/** Staff marks a VO2 assessment completed, no-show, or cancelled. */
export async function markVo2Attendance(input: {
  appointmentId: string;
  status: Vo2AttendanceStatus;
  actorUserId: string;
}): Promise<Vo2AttendanceRow> {
  const existing = await prisma.appointment.findFirst({
    where: {
      id: input.appointmentId,
      ...vo2AppointmentWhere(),
    },
    select: {
      id: true,
      userId: true,
      status: true,
      notes: true,
      scheduledAt: true,
      duration: true,
      location: true,
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  });
  if (!existing) throw new Error("VO2 appointment not found");

  const attendanceNote = `Attendance marked ${input.status} by ${input.actorUserId} at ${new Date().toISOString()}`;
  const priorNotes = existing.notes?.trim() || "";
  const withMarker = priorNotes.includes(VO2_FULFILMENT_MARKER)
    ? priorNotes
    : [priorNotes, VO2_FULFILMENT_MARKER].filter(Boolean).join("\n");
  const nextNotes = [withMarker, attendanceNote].filter(Boolean).join("\n").slice(0, 2000);

  const updated = await prisma.appointment.update({
    where: { id: existing.id },
    data: {
      status: input.status,
      notes: nextNotes,
    },
    select: {
      id: true,
      scheduledAt: true,
      duration: true,
      status: true,
      location: true,
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  });

  await prisma.reminder.updateMany({
    where: vo2ReminderWhere(existing.userId),
    data: {
      isCompleted: true,
      completedAt: new Date(),
    },
  });

  const memberName =
    `${updated.user.firstName || ""} ${updated.user.lastName || ""}`.trim() || "Member";
  const memberMessage =
    input.status === "COMPLETED"
      ? "Your VO2 Max & Physical Assessment is marked complete. Results will appear once your care team uploads the report."
      : input.status === "NO_SHOW"
        ? "Your VO2 Max & Physical Assessment was marked as a no-show. Message your care team to rebook."
        : "Your VO2 Max & Physical Assessment was cancelled. Message your care team if you need a new time.";

  await prisma.notification.create({
    data: {
      userId: existing.userId,
      type: input.status === "COMPLETED" ? "SUCCESS" : "INFO",
      title:
        input.status === "COMPLETED"
          ? "Assessment completed"
          : input.status === "NO_SHOW"
            ? "Assessment missed"
            : "Assessment cancelled",
      message: memberMessage,
      category: "APPOINTMENT",
      actionUrl: vo2BookHref(updated.id),
    },
  });

  await sendClinicStageSms({
    userId: existing.userId,
    service: "vo2",
    kind:
      input.status === "COMPLETED"
        ? "in_review"
        : input.status === "NO_SHOW"
          ? "missed"
          : "cancelled",
    scheduledAt: updated.scheduledAt,
    location: updated.location,
    appointmentId: updated.id,
  });

  if (input.status === "NO_SHOW") {
    const careTeam = await prisma.user.findMany({
      where: { role: { in: [...CARE_TEAM_ROLES] } },
      select: { id: true },
    });
    if (careTeam.length > 0) {
      await prisma.notification.createMany({
        data: careTeam.map((staff) => ({
          userId: staff.id,
          type: "ALERT" as const,
          category: "SYSTEM" as const,
          title: "VO2 no-show",
          message: `${memberName} did not attend their VO2 Max & Physical Assessment.`,
          actionUrl: `/admin/bookings?day=${getSydneyDateKey(updated.scheduledAt)}`,
        })),
      });
    }
  }

  return attendanceRow(updated);
}

/**
 * End-of-day: if VO2 visits from today (Sydney) are still SCHEDULED/CONFIRMED
 * after the slot end, nudge care team to update the booking status.
 */
export async function nudgeUnmarkedVo2Attendance(now = new Date()): Promise<{
  dayKey: string;
  unmarked: number;
  notified: number;
}> {
  const dayKey = getSydneyDateKey(now);
  const ymd = getSydneyYmd(now);
  const dayStart = sydneyLocalToUtc(ymd.year, ymd.month, ymd.day, 0, 0);
  const dayEnd = sydneyLocalToUtc(ymd.year, ymd.month, ymd.day, 23, 59);
  dayEnd.setSeconds(59, 999);

  const open = await prisma.appointment.findMany({
    where: {
      ...vo2AppointmentWhere(),
      status: { in: ["SCHEDULED", "CONFIRMED"] },
      scheduledAt: { gte: dayStart, lte: dayEnd },
    },
    select: {
      id: true,
      userId: true,
      scheduledAt: true,
      duration: true,
      location: true,
      user: { select: { firstName: true, lastName: true } },
    },
  });

  const overdue = open.filter((row) => {
    const end = row.scheduledAt.getTime() + Math.max(VO2_DEFAULT_DURATION_MINUTES, row.duration) * 60_000;
    return end <= now.getTime();
  });

  if (overdue.length === 0) {
    return { dayKey, unmarked: 0, notified: 0 };
  }

  const careTeam = await prisma.user.findMany({
    where: { role: { in: [...CARE_TEAM_ROLES] } },
    select: { id: true },
  });
  if (careTeam.length === 0) {
    return { dayKey, unmarked: overdue.length, notified: 0 };
  }

  const title = "Confirm VO2 booking status";
  const actionUrl = `/admin/bookings?day=${dayKey}`;
  const names = overdue
    .map((row) => `${row.user.firstName || ""} ${row.user.lastName || ""}`.trim() || "Member")
    .slice(0, 5);
  const message =
    overdue.length === 1
      ? `${names[0]}’s VO2 Max & Physical Assessment still needs to be marked completed.`
      : `${overdue.length} VO2 assessments still need to be marked completed (${names.join(", ")}${overdue.length > 5 ? "…" : ""}).`;

  const since = new Date(now.getTime() - 12 * 60 * 60 * 1000);
  const recent = await prisma.notification.findMany({
    where: {
      userId: { in: careTeam.map((s) => s.id) },
      title,
      actionUrl,
      createdAt: { gte: since },
    },
    select: { userId: true },
  });
  const already = new Set(recent.map((row) => row.userId));
  const toNotify = careTeam.filter((staff) => !already.has(staff.id));
  if (toNotify.length === 0) {
    return { dayKey, unmarked: overdue.length, notified: 0 };
  }

  await prisma.notification.createMany({
    data: toNotify.map((staff) => ({
      userId: staff.id,
      type: "ALERT" as const,
      category: "SYSTEM" as const,
      title,
      message,
      actionUrl,
    })),
  });

  return { dayKey, unmarked: overdue.length, notified: toNotify.length };
}
