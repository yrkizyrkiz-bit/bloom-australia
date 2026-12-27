import { prisma } from "@/lib/prisma";
import { DEXA_FULFILMENT_MARKER, dexaBookHref } from "@/lib/dexa/fulfilment-shared";
import { VO2_FULFILMENT_MARKER, vo2BookHref } from "@/lib/vo2/fulfilment-shared";
import { addSydneyDays, getSydneyDateKey, getSydneyYmd, sydneyYmdToKey } from "@/lib/sydney-time";
import { sendClinicStageSms, type ClinicSmsService } from "@/lib/portal/clinic-stage-sms";
import { notifyMember } from "@/lib/notifications/member-notify";

export const CLINIC_NIGHT_BEFORE_HOUR = 18;
/** Start the hour-ahead send a little early so a 15-minute job still lands near the hour. */
export const CLINIC_HOUR_AHEAD_MINUTES = 75;

export type ClinicVisitReminderKind = "night_before" | "hour_ahead";

type ClinicVisitRow = {
  id: string;
  userId: string;
  title: string | null;
  notes: string | null;
  description: string | null;
  scheduledAt: Date;
  location: string | null;
  status: string;
};

function sydneyHour(now: Date): number {
  const hour = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    hour: "numeric",
    hourCycle: "h23",
  }).format(now);
  return Number(hour);
}

export function clinicVisitService(row: {
  title?: string | null;
  notes?: string | null;
  description?: string | null;
}): ClinicSmsService | null {
  const blob = `${row.title ?? ""}\n${row.notes ?? ""}\n${row.description ?? ""}`;
  if (blob.includes(DEXA_FULFILMENT_MARKER) || /\bDEXA\b/i.test(blob)) return "dexa";
  if (
    blob.includes(VO2_FULFILMENT_MARKER) ||
    /\bVO2\b/i.test(blob) ||
    /Physical Assessment/i.test(blob)
  ) {
    return "vo2";
  }
  return null;
}

/** Night before from 6 pm Sydney, then again in the hour before the visit. */
export function clinicVisitReminderKind(
  scheduledAt: Date,
  now = new Date()
): ClinicVisitReminderKind | null {
  if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= now.getTime()) return null;
  const minutesUntil = (scheduledAt.getTime() - now.getTime()) / 60_000;
  if (minutesUntil <= CLINIC_HOUR_AHEAD_MINUTES) return "hour_ahead";

  const visitDay = getSydneyDateKey(scheduledAt);
  const tomorrow = sydneyYmdToKey(addSydneyDays(getSydneyYmd(now), 1));
  if (visitDay === tomorrow && sydneyHour(now) >= CLINIC_NIGHT_BEFORE_HOUR) {
    return "night_before";
  }
  return null;
}

function reminderCopy(service: ClinicSmsService, kind: ClinicVisitReminderKind, visitDay: string) {
  if (service === "dexa") {
    return kind === "night_before"
      ? {
          title: `DEXA scan tomorrow · ${visitDay}`,
          message: "Your DEXA scan is tomorrow. Review tonight’s prep so the scan stays accurate.",
        }
      : {
          title: `DEXA scan in about an hour · ${visitDay}`,
          message: "Your DEXA scan is in about an hour. Arrive 15 minutes early and follow the prep.",
        };
  }
  return kind === "night_before"
    ? {
        title: `VO2 assessment tomorrow · ${visitDay}`,
        message: "Your VO2 Max & Physical Assessment is tomorrow. Review tonight’s prep before you attend.",
      }
    : {
        title: `VO2 assessment in about an hour · ${visitDay}`,
        message: "Your VO2 Max & Physical Assessment is in about an hour. Arrive 10 minutes early.",
      };
}

async function remindVisit(row: ClinicVisitRow, kind: ClinicVisitReminderKind): Promise<boolean> {
  const service = clinicVisitService(row);
  if (!service) return false;
  const copy = reminderCopy(service, kind, getSydneyDateKey(row.scheduledAt));
  const actionUrl = service === "dexa" ? dexaBookHref(row.id) : vo2BookHref(row.id);

  const sms = await sendClinicStageSms({
    userId: row.userId,
    service,
    kind,
    scheduledAt: row.scheduledAt,
    location: row.location,
    appointmentId: row.id,
  });

  const notice = await notifyMember({
    userId: row.userId,
    intent: "PROGRAM_STEP",
    title: copy.title,
    message: copy.message,
    actionUrl,
    category: "APPOINTMENT",
    email: false,
    dedupeDays: 1,
  }).catch(() => ({ sent: false }));

  return sms.sent || notice.sent;
}

/** SMS and bell reminders for open DEXA and VO2 visits. */
export async function sendClinicVisitReminders(now = new Date()): Promise<{
  checked: number;
  nightBefore: number;
  hourAhead: number;
}> {
  const horizon = new Date(now.getTime() + 36 * 60 * 60 * 1000);
  const rows = await prisma.appointment.findMany({
    where: {
      status: { in: ["SCHEDULED", "CONFIRMED"] },
      scheduledAt: { gt: now, lte: horizon },
      OR: [
        { notes: { contains: DEXA_FULFILMENT_MARKER } },
        { description: { contains: DEXA_FULFILMENT_MARKER } },
        { title: { contains: "DEXA", mode: "insensitive" } },
        { notes: { contains: VO2_FULFILMENT_MARKER } },
        { description: { contains: VO2_FULFILMENT_MARKER } },
        { title: { contains: "VO2", mode: "insensitive" } },
        { title: { contains: "Physical Assessment", mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      userId: true,
      title: true,
      notes: true,
      description: true,
      scheduledAt: true,
      location: true,
      status: true,
    },
  });

  let nightBefore = 0;
  let hourAhead = 0;
  for (const row of rows) {
    const kind = clinicVisitReminderKind(row.scheduledAt, now);
    if (!kind) continue;
    const sent = await remindVisit(row, kind);
    if (!sent) continue;
    if (kind === "night_before") nightBefore += 1;
    else hourAhead += 1;
  }

  return { checked: rows.length, nightBefore, hourAhead };
}
