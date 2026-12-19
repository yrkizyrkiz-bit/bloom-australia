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
import { VO2_DEFAULT_DURATION_MINUTES, VO2_FULFILMENT_MARKER } from "@/lib/vo2/fulfilment-shared";
import {
  CARE_PARTNER_ROSTER_STAFF_TYPE,
  DEXA_DEFAULT_CLINIC_LOCATION,
  parseDexaClinicLocation,
} from "@/lib/dexa/roster";
import type { Vo2AvailabilityResult, Vo2Slot } from "@/lib/vo2/availability-types";

export type { Vo2AvailabilityResult, Vo2Slot } from "@/lib/vo2/availability-types";

function parseTime(timeStr: string): { hours: number; minutes: number } {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return { hours: hours || 0, minutes: minutes || 0 };
}

function slotIdFor(startTime: Date): string {
  return `vo2_${startTime.getTime().toString(36)}`;
}

function vo2AppointmentMatch() {
  return {
    OR: [
      { notes: { contains: VO2_FULFILMENT_MARKER } },
      { title: { contains: "VO2", mode: "insensitive" as const } },
      { title: { contains: "Physical Assessment", mode: "insensitive" as const } },
    ],
  };
}

/** Available VO2 / physical assessment times from the care partner calendar roster. */
export async function getVo2CarePartnerAvailability(input?: {
  daysAhead?: number;
  excludeAppointmentId?: string | null;
  location?: string | null;
}): Promise<Vo2AvailabilityResult> {
  const daysAhead = Math.min(90, Math.max(7, input?.daysAhead ?? 60));
  const excludeAppointmentId = input?.excludeAppointmentId?.trim() || null;
  const location = input?.location ?? DEXA_DEFAULT_CLINIC_LOCATION;
  const now = new Date();
  const blockedUntil = new Date(now.getTime() + daysAhead * 86_400_000);

  const [allAvailability, blockedDates, bookedAppointments] = await Promise.all([
    prisma.doctorAvailability.findMany({
      where: {
        staffType: CARE_PARTNER_ROSTER_STAFF_TYPE,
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
        ...vo2AppointmentMatch(),
        ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
      },
      select: { scheduledAt: true, doctorId: true, carePartnerId: true, location: true },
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
        "No physical assessment calendar is set up yet. Ask your care team, or configure it in Roster Management.",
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
      warning: "No assessment times are set up at this clinic yet. Choose another location.",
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
    const staffId = appt.carePartnerId || appt.doctorId;
    if (staffId) {
      if (!bookedByDoctor.has(staffId)) bookedByDoctor.set(staffId, new Set());
      bookedByDoctor.get(staffId)!.add(ts);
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
      const duration = avail.slotDuration || VO2_DEFAULT_DURATION_MINUTES;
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

  const slots: Vo2Slot[] = [];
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

/** Resolve a member-selected VO2 slot and pick a care partner id. */
export async function resolveVo2Slot(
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
  const result = await getVo2CarePartnerAvailability({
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
