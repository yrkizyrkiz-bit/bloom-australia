/**
 * Australian patient timezone resolution and display helpers.
 * Clinic roster / doctor availability remains on Australia/Sydney (see sydney-time.ts).
 */

export const CLINIC_TIMEZONE = "Australia/Sydney";

const STATE_TIMEZONE: Record<string, string> = {
  NSW: CLINIC_TIMEZONE,
  ACT: CLINIC_TIMEZONE,
  VIC: CLINIC_TIMEZONE,
  TAS: CLINIC_TIMEZONE,
  QLD: "Australia/Brisbane",
  SA: "Australia/Adelaide",
  NT: "Australia/Darwin",
  WA: "Australia/Perth",
};

const STATE_ALIASES: Record<string, string> = {
  "NEW SOUTH WALES": "NSW",
  "AUSTRALIAN CAPITAL TERRITORY": "ACT",
  VICTORIA: "VIC",
  TASMANIA: "TAS",
  QUEENSLAND: "QLD",
  "SOUTH AUSTRALIA": "SA",
  "NORTHERN TERRITORY": "NT",
  "WESTERN AUSTRALIA": "WA",
};

/** Normalise state input to abbreviation (NSW, QLD, …) */
export function normalizeAustralianState(state?: string | null): string | null {
  if (!state?.trim()) return null;
  const upper = state.trim().toUpperCase();
  if (STATE_TIMEZONE[upper]) return upper;
  return STATE_ALIASES[upper] ?? null;
}

/**
 * Resolve IANA timezone from Australian state + postcode.
 * Broken Hill (NSW 288x) uses Adelaide time, handled via postcode override.
 */
export function resolveAustralianTimezone(
  state?: string | null,
  postcode?: string | null
): string {
  const normalized = normalizeAustralianState(state);
  const pc = postcode?.trim() ?? "";

  if (normalized === "NSW" && /^288[0-9]/.test(pc)) {
    return "Australia/Adelaide";
  }

  if (normalized && STATE_TIMEZONE[normalized]) {
    return STATE_TIMEZONE[normalized];
  }

  return CLINIC_TIMEZONE;
}

export function isValidTimeZone(timeZone: string | null | undefined): timeZone is string {
  const candidate = timeZone?.trim();
  if (!candidate) return false;
  try {
    new Intl.DateTimeFormat("en-AU", { timeZone: candidate });
    return true;
  } catch {
    return false;
  }
}

/** Device timezone first, then the stored member timezone, then clinic Sydney. */
export function resolveMemberTimeZone(
  deviceTimeZone?: string | null,
  storedTimeZone?: string | null
): string {
  if (isValidTimeZone(deviceTimeZone)) return deviceTimeZone.trim();
  if (isValidTimeZone(storedTimeZone)) return storedTimeZone.trim();
  return CLINIC_TIMEZONE;
}

export function getDateKeyInTimezone(date: Date | string, timeZone: string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-CA", { timeZone });
}

export function addCalendarDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Wall-clock time in `timeZone` → UTC Date.
 * month is 0-indexed (JS convention).
 */
export function zonedLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  let utc = new Date(Date.UTC(year, month, day, hour, minute, 0, 0));

  const formatter = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  for (let attempt = 0; attempt < 6; attempt++) {
    const parts = formatter.formatToParts(utc);
    const read = (type: Intl.DateTimeFormatPartTypes) =>
      parseInt(parts.find((p) => p.type === type)?.value || "0", 10);

    const y = read("year");
    const m = read("month") - 1;
    const d = read("day");
    const h = read("hour") % 24;
    const min = read("minute");

    if (y === year && m === month && d === day && h === hour && min === minute) {
      return utc;
    }

    const desired = Date.UTC(year, month, day, hour, minute);
    const actual = Date.UTC(y, m, d, h, min);
    utc = new Date(utc.getTime() + (desired - actual));
  }

  return utc;
}

export function zonedDayBounds(dateKey: string, timeZone: string): { start: Date; end: Date } {
  const [year, month, day] = dateKey.split("-").map(Number);
  const start = zonedLocalToUtc(year, month - 1, day, 0, 0, timeZone);
  const nextKey = addCalendarDays(dateKey, 1);
  const [nextYear, nextMonth, nextDay] = nextKey.split("-").map(Number);
  const end = new Date(zonedLocalToUtc(nextYear, nextMonth - 1, nextDay, 0, 0, timeZone).getTime() - 1);
  return { start, end };
}

export function weekdayShortInTimeZone(dateKey: string, timeZone: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const noon = zonedLocalToUtc(year, month - 1, day, 12, 0, timeZone);
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(noon);
}

/** Monday 00:00 in `timeZone` of the week containing `anchor`. */
export function startOfZonedWeekMonday(anchor: Date | string, timeZone: string): Date {
  const date = typeof anchor === "string" ? new Date(anchor) : anchor;
  const todayKey = getDateKeyInTimezone(date, timeZone);
  const [year, month, day] = todayKey.split("-").map(Number);
  const noon = zonedLocalToUtc(year, month - 1, day, 12, 0, timeZone);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(noon);
  const mondayOffset: Record<string, number> = {
    Mon: 0,
    Tue: -1,
    Wed: -2,
    Thu: -3,
    Fri: -4,
    Sat: -5,
    Sun: -6,
  };
  const mondayKey = addCalendarDays(todayKey, mondayOffset[weekday] ?? 0);
  const [mondayYear, mondayMonth, mondayDay] = mondayKey.split("-").map(Number);
  return zonedLocalToUtc(mondayYear, mondayMonth - 1, mondayDay, 0, 0, timeZone);
}

export function getHourInTimezone(isoString: string, timeZone: string): number {
  const hour = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    hour: "2-digit",
    hour12: false,
  }).format(new Date(isoString));
  return parseInt(hour, 10) % 24;
}

export function formatInTimezone(
  date: Date | string,
  timeZone: string,
  options?: Intl.DateTimeFormatOptions
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString("en-AU", { timeZone, ...options });
}

export function formatTimeInTimezone(
  date: Date | string,
  timeZone: string,
  options?: Intl.DateTimeFormatOptions
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleTimeString("en-AU", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
    ...options,
  });
}

export function formatDateInTimezone(
  date: Date | string,
  timeZone: string,
  options?: Intl.DateTimeFormatOptions
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-AU", { timeZone, ...options });
}

/** Human label e.g. "Australian Eastern Daylight Time" */
export function getTimezoneDisplayName(timeZone: string, date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    timeZoneName: "long",
  }).formatToParts(date);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}

/** Short label e.g. "AEDT" */
export function getTimezoneAbbreviation(timeZone: string, date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    timeZoneName: "short",
  }).formatToParts(date);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
}

/** City-style label for UI, e.g. "Brisbane" from Australia/Brisbane */
export function getTimezoneCityLabel(timeZone: string): string {
  const city = timeZone.split("/")[1]?.replace(/_/g, " ");
  if (!city) return "local";
  if (city === "Sydney") return "Sydney (clinic)";
  return city;
}

export function isSameTimezone(a: string, b: string): boolean {
  return a === b;
}
