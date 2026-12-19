import { prisma } from "@/lib/prisma";
import {
  SYDNEY_TZ,
  addSydneyDays,
  getSydneyDateKey,
  getSydneyDayOfWeek,
  getSydneyYmd,
  sydneyLocalToUtc,
  sydneyYmdToKey,
  toSydneyISO,
} from "@/lib/sydney-time";
import { DEXA_FULFILMENT_MARKER } from "@/lib/dexa/fulfilment-shared";
import {
  DEXA_DEFAULT_CLINIC_LOCATION,
  DEXA_ROSTER_STAFF_TYPE,
  parseDexaClinicLocation,
} from "@/lib/dexa/roster";
import type { DexaAvailabilityResult, DexaSlot } from "@/lib/dexa/availability-types";

export type { DexaAvailabilityResult, DexaSlot } from "@/lib/dexa/availability-types";

function parseTime(timeStr: string): { hours: number; minutes: number } {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return { hours: hours || 0, minutes: minutes || 0 };
}

function slotIdFor(startTime: Date): string {
  return `dexa_${startTime.getTime().toString(36)}`;
}

/** Available DEXA scan times from the DEXA clinician calendar roster. */
export async function getDexaClinicianAvailability(input?: {
  daysAhead?: number;
  /** When rescheduling, keep the member’s current slot selectable. */
  excludeAppointmentId?: string | null;
  location?: string | null;
}): Promise<DexaAvailabilityResult> {
  const daysAhead = Math.min(90, Math.max(7, input?.daysAhead ?? 60));
  const excludeAppointmentId = input?.excludeAppointmentId?.trim() || null;
  const location = input?.location ?? DEXA_DEFAULT_CLINIC_LOCATION;
  const now = new Date();
  const blockedUntil = new Date(now.getTime() + daysAhead * 86_400_000);

  const [allAvailability, blockedDates, bookedAppointments] = await Promise.all([
    prisma.doctorAvailability.findMany({
      where: {
        staffType: DEXA_ROSTER_STAFF_TYPE,
        status: { in: ["AVAILABLE", "LIMITED"] },
        OR: [{ isRecurring: true }, { specificDate: { gte: now } }],
      },
    }),
    prisma.doctorBlockedDate.findMany({
      where: { blockedDate: { gte: now, lte: blockedUntil } },
    }),
    prisma.appointment.findMany({
      where: {
        scheduledAt: { gte: now, lte: blockedUntil },
        status: { in: ["SCHEDULED", "CONFIRMED"] },
        OR: [
          { notes: { contains: DEXA_FULFILMENT_MARKER } },
          { title: { contains: "DEXA", mode: "insensitive" } },
        ],
        ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
      },
      select: { scheduledAt: true, doctorId: true, location: true },
    }),
  ]);

  const availability = allAvailability.filter((row) => {
    const rowLocation =
      row.clinicLocation?.trim() ||
      parseDexaClinicLocation(row.clinicLocation) ||
      DEXA_DEFAULT_CLINIC_LOCATION;
    return rowLocation === location;
  });

  if (allAvailability.length === 0) {
    return {
      slots: [],
      timezone: SYDNEY_TZ,
      generatedAt: now.toISOString(),
      hasRoster: false,
      daysAhead,
      location,
      warning:
        "No DEXA clinician calendar is set up yet. Ask your care team, or configure it in Roster Management.",
    };
  }

  if (availability.length === 0) {
    return {
      slots: [],
      timezone: SYDNEY_TZ,
      generatedAt: now.toISOString(),
      hasRoster: true,
      daysAhead,
      location,
      warning: "No DEXA times are set up at this clinic yet. Choose another location.",
    };
  }

  const blockedByDoctor = new Map<string, Set<string>>();
  for (const blocked of blockedDates) {
    if (!blockedByDoctor.has(blocked.doctorId)) blockedByDoctor.set(blocked.doctorId, new Set());
    blockedByDoctor.get(blocked.doctorId)!.add(blocked.blockedDate.toISOString().split("T")[0]);
  }

  const bookedByDoctor = new Map<string, Set<number>>();
  const unifiedBooked = new Set<number>();
  for (const appt of bookedAppointments) {
    const apptLocation = parseDexaClinicLocation(appt.location) ?? DEXA_DEFAULT_CLINIC_LOCATION;
    if (apptLocation !== location) continue;
    const ts = appt.scheduledAt.getTime();
    if (appt.doctorId) {
      if (!bookedByDoctor.has(appt.doctorId)) bookedByDoctor.set(appt.doctorId, new Set());
      bookedByDoctor.get(appt.doctorId)!.add(ts);
    } else {
      unifiedBooked.add(ts);
    }
  }

  type Cell = { start: Date; duration: number; doctorIds: string[] };
  const cells = new Map<number, Cell>();

  for (let dayOffset = 1; dayOffset <= daysAhead; dayOffset++) {
    const ymd = addSydneyDays(getSydneyYmd(now), dayOffset);
    const dateKey = sydneyYmdToKey(ymd);
    const noon = sydneyLocalToUtc(ymd.year, ymd.month, ymd.day, 12, 0);
    const dayOfWeek = getSydneyDayOfWeek(noon);

    for (const avail of availability) {
      if (avail.isRecurring) {
        if (avail.dayOfWeek !== dayOfWeek) continue;
      } else if (avail.specificDate) {
        if (getSydneyDateKey(avail.specificDate) !== dateKey) continue;
      } else {
        continue;
      }

      if (blockedByDoctor.get(avail.doctorId)?.has(dateKey)) continue;

      const start = parseTime(avail.startTime);
      const end = parseTime(avail.endTime);
      const duration = avail.slotDuration || 15;
      let hour = start.hours;
      let minute = start.minutes;

      while (hour < end.hours || (hour === end.hours && minute < end.minutes)) {
        const slotTime = sydneyLocalToUtc(ymd.year, ymd.month, ymd.day, hour, minute);
        if (slotTime > now) {
          const ts = slotTime.getTime();
          const doctorBooked = bookedByDoctor.get(avail.doctorId)?.has(ts);
          if (!doctorBooked) {
            const cell = cells.get(ts) ?? { start: slotTime, duration, doctorIds: [] };
            if (!cell.doctorIds.includes(avail.doctorId)) cell.doctorIds.push(avail.doctorId);
            cells.set(ts, cell);
          }
        }
        minute += duration;
        if (minute >= 60) {
          hour += Math.floor(minute / 60);
          minute %= 60;
        }
      }
    }
  }

  const slots: DexaSlot[] = [];
  for (const [ts, cell] of cells) {
    let available = cell.doctorIds.length;
    if (unifiedBooked.has(ts)) available = Math.max(0, available - 1);
    if (available <= 0) continue;
    const end = new Date(cell.start.getTime() + cell.duration * 60_000);
    slots.push({
      slotId: slotIdFor(cell.start),
      startTime: toSydneyISO(cell.start),
      endTime: toSydneyISO(end),
      timezone: SYDNEY_TZ,
      durationMinutes: cell.duration,
      availableClinicians: available,
      doctorIds: cell.doctorIds,
    });
  }

  slots.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  return {
    slots,
    timezone: SYDNEY_TZ,
    generatedAt: now.toISOString(),
    hasRoster: true,
    daysAhead,
    location,
  };
}

/** Resolve a member-selected DEXA slot and pick a clinician id. */
export async function resolveDexaSlot(
  scheduledAtIso: string,
  options?: { excludeAppointmentId?: string | null; location?: string | null }
): Promise<{
  scheduledAt: Date;
  durationMinutes: number;
  doctorId: string | null;
  doctorIds: string[];
} | null> {
  const scheduledAt = new Date(scheduledAtIso);
  if (Number.isNaN(scheduledAt.getTime())) return null;
  const result = await getDexaClinicianAvailability({
    daysAhead: 90,
    excludeAppointmentId: options?.excludeAppointmentId,
    location: options?.location,
  });
  const match = result.slots.find(
    (slot) => Math.abs(new Date(slot.startTime).getTime() - scheduledAt.getTime()) < 1000
  );
  if (!match || match.availableClinicians <= 0) return null;
  return {
    scheduledAt: new Date(match.startTime),
    durationMinutes: match.durationMinutes,
    doctorId: match.doctorIds[0] ?? null,
    doctorIds: match.doctorIds,
  };
}
