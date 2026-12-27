import { prisma } from "@/lib/prisma";
import {
  DEXA_FULFILMENT_MARKER,
  dexaBookHref,
} from "@/lib/dexa/fulfilment-shared";
import {
  SYDNEY_TZ,
  getSydneyDateKey,
  getSydneyYmd,
  sydneyLocalToUtc,
} from "@/lib/sydney-time";
import { sendClinicStageSms } from "@/lib/portal/clinic-stage-sms";

export const DEXA_ATTENDANCE_STATUSES = ["COMPLETED", "NO_SHOW", "CANCELLED"] as const;
export type DexaAttendanceStatus = (typeof DEXA_ATTENDANCE_STATUSES)[number];

export const DEXA_ATTENDANCE_STAFF_ROLES = [
  "ADMIN",
  "admin",
  "SUPER_ADMIN",
  "CARE_PARTNER",
  "DEXA_CLINICIAN",
] as const;

const CARE_TEAM_ROLES = ["CARE_PARTNER", "ADMIN", "admin", "SUPER_ADMIN"] as const;

export type DexaAttendanceRow = {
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

function dexaAppointmentWhere() {
  return {
    OR: [
      { notes: { contains: DEXA_FULFILMENT_MARKER } },
      { title: { contains: "DEXA", mode: "insensitive" as const } },
    ],
  };
}

function sydneyDayBounds(dayKey: string): { start: Date; end: Date } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  const start = sydneyLocalToUtc(year, month, day, 0, 0);
  const end = sydneyLocalToUtc(year, month, day, 23, 59);
  end.setSeconds(59, 999);
  return { start, end };
}

export function isDexaAttendanceStatus(value: unknown): value is DexaAttendanceStatus {
  return typeof value === "string" && (DEXA_ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

export function canManageDexaAttendance(role: string | undefined | null): boolean {
  if (!role) return false;
  return (DEXA_ATTENDANCE_STAFF_ROLES as readonly string[]).includes(role);
}

/** List DEXA appointments for a Sydney calendar day (default: today). */
export async function listDexaAttendanceForDay(input?: {
  dayKey?: string | null;
}): Promise<{ dayKey: string; timezone: string; appointments: DexaAttendanceRow[] }> {
  const dayKey = input?.dayKey?.trim() || getSydneyDateKey(new Date());
  const bounds = sydneyDayBounds(dayKey);
  if (!bounds) throw new Error("Choose a valid date");

  const rows = await prisma.appointment.findMany({
    where: {
      ...dexaAppointmentWhere(),
      scheduledAt: { gte: bounds.start, lte: bounds.end },
    },
    orderBy: { scheduledAt: "asc" },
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

  return {
    dayKey,
    timezone: SYDNEY_TZ,
    appointments: rows.map((row) => ({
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
    })),
  };
}

/** Staff marks a DEXA visit completed, no-show, or cancelled. */
export async function markDexaAttendance(input: {
  appointmentId: string;
  status: DexaAttendanceStatus;
  actorUserId: string;
}): Promise<DexaAttendanceRow> {
  const existing = await prisma.appointment.findFirst({
    where: {
      id: input.appointmentId,
      ...dexaAppointmentWhere(),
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
  if (!existing) throw new Error("DEXA appointment not found");

  const attendanceNote = `Attendance marked ${input.status} by ${input.actorUserId} at ${new Date().toISOString()}`;
  const priorNotes = existing.notes?.trim() || "";
  const withMarker = priorNotes.includes(DEXA_FULFILMENT_MARKER)
    ? priorNotes
    : [priorNotes, DEXA_FULFILMENT_MARKER].filter(Boolean).join("\n");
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

  // Close any open DEXA reminders once attendance is decided.
  await prisma.reminder.updateMany({
    where: {
      userId: existing.userId,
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

  const memberName =
    `${updated.user.firstName || ""} ${updated.user.lastName || ""}`.trim() || "Member";
  const memberMessage =
    input.status === "COMPLETED"
      ? "Your DEXA scan is marked complete. Results will appear once your care team uploads the report."
      : input.status === "NO_SHOW"
        ? "Your DEXA appointment was marked as a no-show. Message your care team to rebook."
        : "Your DEXA appointment was cancelled. Message your care team if you need a new time.";

  await prisma.notification.create({
    data: {
      userId: existing.userId,
      type: input.status === "COMPLETED" ? "SUCCESS" : "INFO",
      title:
        input.status === "COMPLETED"
          ? "DEXA scan completed"
          : input.status === "NO_SHOW"
            ? "DEXA appointment missed"
            : "DEXA appointment cancelled",
      message: memberMessage,
      category: "APPOINTMENT",
      actionUrl: dexaBookHref(updated.id),
    },
  });

  await sendClinicStageSms({
    userId: existing.userId,
    service: "dexa",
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

  // Care team nudge for no-shows so they can follow up.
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
          title: "DEXA no-show",
          message: `${memberName} did not attend their DEXA scan.`,
          actionUrl: `/admin/bookings?day=${getSydneyDateKey(updated.scheduledAt)}`,
        })),
      });
    }
  }

  return {
    id: updated.id,
    scheduledAt: updated.scheduledAt.toISOString(),
    durationMinutes: updated.duration,
    status: updated.status,
    location: updated.location,
    member: {
      id: updated.user.id,
      firstName: updated.user.firstName,
      lastName: updated.user.lastName,
      email: updated.user.email,
    },
  };
}

/**
 * End-of-day: if DEXA visits from today (Sydney) are still SCHEDULED/CONFIRMED
 * after the slot end, nudge care team to update the booking status.
 */
export async function nudgeUnmarkedDexaAttendance(now = new Date()): Promise<{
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
      ...dexaAppointmentWhere(),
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
    const end = row.scheduledAt.getTime() + Math.max(15, row.duration) * 60_000;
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

  const title = "Confirm DEXA booking status";
  const actionUrl = `/admin/bookings?day=${dayKey}`;
  const names = overdue
    .map((row) => `${row.user.firstName || ""} ${row.user.lastName || ""}`.trim() || "Member")
    .slice(0, 5);
  const message =
    overdue.length === 1
      ? `${names[0]}’s DEXA scan still needs to be marked completed.`
      : `${overdue.length} DEXA scans still need to be marked completed (${names.join(", ")}${overdue.length > 5 ? "…" : ""}).`;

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
