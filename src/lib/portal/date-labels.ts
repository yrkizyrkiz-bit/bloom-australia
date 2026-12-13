/**
 * Date wording for the member portal.
 *
 * Month and weekday names are fixed here instead of being asked of the
 * runtime: servers and browsers disagree on Australian abbreviations ("Jun"
 * or "June", "Sep" or "Sept"), and some labels are made on the server and
 * others in the browser. One table means the same day always reads the same.
 *
 * No imports, so any module can use it.
 */

export const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const LONG_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface DayParts {
  year: number;
  /** 1 to 12 */
  month: number;
  day: number;
  /** 0 is Sunday */
  weekday: number;
}

/** The parts of a YYYY-MM-DD day, or null when it is not a real calendar day. */
export function parseDayKey(key: string | null | undefined): DayParts | null {
  if (!key) return null;
  const match = DAY_KEY.exec(key);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, weekday: date.getUTCDay() };
}

export interface DayLabelOptions {
  /** Lead with the weekday: "Tue 14 Nov 2026". */
  weekday?: boolean;
  /** Leave the year off: "14 Nov". */
  year?: boolean;
}

/** "14 Nov 2026" for a YYYY-MM-DD day; empty when the day is not real. */
export function dayKeyLabel(key: string | null | undefined, options: DayLabelOptions = {}): string {
  const parts = parseDayKey(key);
  if (!parts) return "";
  const words = [
    options.weekday ? SHORT_WEEKDAYS[parts.weekday] : null,
    String(parts.day),
    SHORT_MONTHS[parts.month - 1],
    options.year === false ? null : String(parts.year),
  ];
  return words.filter(Boolean).join(" ");
}

/** "November 2026" for a year and a month from 1 to 12; empty when out of range. */
export function monthYearLabel(year: number, month: number): string {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return "";
  return `${LONG_MONTHS[month - 1]} ${year}`;
}

/** "Nov 2026" for a YYYY-MM-DD day; empty when the day is not real. */
export function dayKeyMonthLabel(key: string | null | undefined): string {
  const parts = parseDayKey(key);
  return parts ? `${SHORT_MONTHS[parts.month - 1]} ${parts.year}` : "";
}
