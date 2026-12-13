/**
 * Turns the aggregator's daily activity and sleep summaries into the three
 * numbers the member sees: steps, resting heart rate and sleep.
 *
 * Pure logic. Anything missing or implausible becomes "no reading" rather
 * than a wrong number on screen.
 */
import { SHORT_WEEKDAYS, dayKeyLabel, parseDayKey } from "@/lib/portal/date-labels";

export const WEARABLE_DAYS = 7;

export interface WearableDay {
  /** YYYY-MM-DD */
  date: string;
  /** "Mon" */
  weekday: string;
  /** "Mon 9 Nov" */
  label: string;
  steps: number | null;
  restingHeartRate: number | null;
  sleepMinutes: number | null;
}

export interface WearableMetric {
  /** The most recent day with a reading. */
  latest: number | null;
  latestDate: string | null;
  /** Average across the days that have a reading. */
  average: number | null;
  daysWithData: number;
}

export interface WearableSummary {
  days: WearableDay[];
  steps: WearableMetric;
  restingHeartRate: WearableMetric;
  sleepMinutes: WearableMetric;
  hasAnyData: boolean;
}

/** The parts of the aggregator's daily activity summary that are read. */
export interface ActivityRecord {
  calendar_date?: unknown;
  steps?: unknown;
  heart_rate?: { resting_bpm?: unknown } | null;
  source?: { provider?: unknown } | null;
}

/** The parts of the aggregator's sleep summary that are read. */
export interface SleepRecord {
  calendar_date?: unknown;
  type?: unknown;
  duration?: unknown;
  total?: unknown;
  awake?: unknown;
  light?: unknown;
  rem?: unknown;
  deep?: unknown;
  hr_resting?: unknown;
  source?: { provider?: unknown } | null;
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function numberIn(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

function dateKey(value: unknown): string | null {
  return typeof value === "string" && DATE_KEY.test(value) ? value : null;
}

/** The `count` days ending on `endDate`, oldest first. */
export function lastDays(endDate: string, count: number = WEARABLE_DAYS): string[] {
  if (!DATE_KEY.test(endDate)) return [];
  const [year, month, day] = endDate.split("-").map(Number);
  const end = Date.UTC(year, month - 1, day, 12);
  if (Number.isNaN(end)) return [];
  const days: string[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    days.push(new Date(end - offset * 86_400_000).toISOString().slice(0, 10));
  }
  return days;
}

function dayLabels(date: string): { weekday: string; label: string } {
  const parts = parseDayKey(date);
  return {
    weekday: parts ? SHORT_WEEKDAYS[parts.weekday] : "",
    label: dayKeyLabel(date, { weekday: true, year: false }),
  };
}

/** Minutes asleep in one sleep record, or null when it cannot be worked out. */
export function sleepMinutesOf(record: SleepRecord): number | null {
  const stages = [record.light, record.rem, record.deep].map((v) => numberIn(v, 0, 86_400));
  const staged = stages.reduce<number>((total, seconds) => total + (seconds ?? 0), 0);
  let seconds: number | null = staged > 0 ? staged : null;
  if (seconds === null) seconds = numberIn(record.total, 1, 86_400);
  if (seconds === null) {
    const duration = numberIn(record.duration, 1, 86_400);
    const awake = numberIn(record.awake, 0, 86_400) ?? 0;
    if (duration !== null && duration > awake) seconds = duration - awake;
  }
  if (seconds === null || seconds <= 0 || seconds > 86_400) return null;
  return Math.round(seconds / 60);
}

const average = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

function metric(days: WearableDay[], pick: (day: WearableDay) => number | null): WearableMetric {
  const readings = days
    .map((day) => ({ date: day.date, value: pick(day) }))
    .filter((entry): entry is { date: string; value: number } => entry.value !== null);
  const last = readings[readings.length - 1] ?? null;
  const mean = average(readings.map((entry) => entry.value));
  return {
    latest: last?.value ?? null,
    latestDate: last?.date ?? null,
    average: mean === null ? null : Math.round(mean),
    daysWithData: readings.length,
  };
}

/**
 * Build the seven-day picture.
 *
 * Two devices can report the same day. Steps and sleep take the larger
 * figure rather than adding them, so wearing a watch and carrying a phone
 * does not double the count. Resting heart rate prefers the overnight reading
 * and averages when there is more than one.
 *
 * `devices` is the list of brands the member has linked right now. When it
 * is given, a reading counts only if it came from one of them: the
 * aggregator keeps what a device sent after it is disconnected, and a member
 * who disconnects a device should stop seeing its readings.
 */
export function buildWearableSummary(input: {
  endDate: string;
  activity?: readonly ActivityRecord[] | null;
  sleep?: readonly SleepRecord[] | null;
  days?: number;
  devices?: readonly string[] | null;
}): WearableSummary {
  const dates = lastDays(input.endDate, input.days ?? WEARABLE_DAYS);
  const wanted = new Set(dates);
  const linked = input.devices ? new Set(input.devices) : null;
  const fromLinkedDevice = (record: { source?: { provider?: unknown } | null }) => {
    if (!linked) return true;
    const provider = record.source?.provider;
    return typeof provider === "string" && linked.has(provider);
  };

  const steps = new Map<string, number>();
  const activityHeart = new Map<string, number[]>();
  for (const record of input.activity ?? []) {
    if (!record || typeof record !== "object") continue;
    if (!fromLinkedDevice(record)) continue;
    const date = dateKey(record.calendar_date);
    if (!date || !wanted.has(date)) continue;
    const count = numberIn(record.steps, 0, 200_000);
    if (count !== null) steps.set(date, Math.max(steps.get(date) ?? 0, Math.round(count)));
    const bpm = numberIn(record.heart_rate?.resting_bpm, 25, 150);
    if (bpm !== null) activityHeart.set(date, [...(activityHeart.get(date) ?? []), bpm]);
  }

  const sleep = new Map<string, number>();
  const sleepHeart = new Map<string, number[]>();
  for (const record of input.sleep ?? []) {
    if (!record || typeof record !== "object") continue;
    if (!fromLinkedDevice(record)) continue;
    const date = dateKey(record.calendar_date);
    if (!date || !wanted.has(date)) continue;
    // Naps are left out so a short doze does not read as a bad night.
    if (record.type === "short_sleep" || record.type === "acknowledged_nap") continue;
    const minutes = sleepMinutesOf(record);
    if (minutes !== null) sleep.set(date, Math.max(sleep.get(date) ?? 0, minutes));
    const bpm = numberIn(record.hr_resting, 25, 150);
    if (bpm !== null) sleepHeart.set(date, [...(sleepHeart.get(date) ?? []), bpm]);
  }

  const days: WearableDay[] = dates.map((date) => {
    const heart = average(sleepHeart.get(date) ?? []) ?? average(activityHeart.get(date) ?? []);
    return {
      date,
      ...dayLabels(date),
      steps: steps.get(date) ?? null,
      restingHeartRate: heart === null ? null : Math.round(heart),
      sleepMinutes: sleep.get(date) ?? null,
    };
  });

  const summary = {
    days,
    steps: metric(days, (day) => day.steps),
    restingHeartRate: metric(days, (day) => day.restingHeartRate),
    sleepMinutes: metric(days, (day) => day.sleepMinutes),
  };
  return {
    ...summary,
    hasAnyData:
      summary.steps.daysWithData + summary.restingHeartRate.daysWithData + summary.sleepMinutes.daysWithData > 0,
  };
}

/**
 * Bar heights for a seven-day chart, as percentages. Days without a reading
 * are null. Steps and sleep are drawn from zero; resting heart rate moves
 * within a narrow band, so it is drawn from just under its lowest reading to
 * keep day-to-day changes visible.
 */
export function chartBarHeights(
  values: ReadonlyArray<number | null>,
  options: { fromZero: boolean }
): Array<number | null> {
  const readings = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (readings.length === 0) return values.map(() => null);
  const max = Math.max(...readings);
  const min = Math.min(...readings);
  const floor = options.fromZero ? 0 : Math.max(0, min - Math.max(5, (max - min) * 0.5));
  const span = max - floor;
  return values.map((value) => {
    if (value === null || !Number.isFinite(value)) return null;
    if (!(span > 0)) return 100;
    // A reading of zero still gets a sliver, so it reads as a day with data.
    return Math.max(4, Math.min(100, Math.round(((value - floor) / span) * 100)));
  });
}

/** "7 h 25 min" */
export function formatSleep(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes) || minutes < 0) return "";
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function formatSteps(steps: number | null): string {
  if (steps === null || !Number.isFinite(steps)) return "";
  return new Intl.NumberFormat("en-AU").format(Math.round(steps));
}

/* ------------------------------------------------------------------ */
/* Connected devices                                                   */
/* ------------------------------------------------------------------ */

export interface ConnectedDevice {
  slug: string;
  name: string;
  /** Data is flowing. False means the member needs to reconnect. */
  connected: boolean;
  /** ISO date the connection was made, when known. */
  connectedOn: string | null;
}

const SLUG = /^[a-z0-9][a-z0-9_]{0,48}$/;

/** A provider slug safe to put in a request path. */
export function parseProviderSlug(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const slug = raw.trim().toLowerCase();
  return SLUG.test(slug) ? slug : null;
}

/** The aggregator's provider list, reduced to what the member needs to see. */
export function parseConnectedDevices(payload: unknown): ConnectedDevice[] {
  const list =
    payload && typeof payload === "object" ? (payload as { providers?: unknown }).providers : null;
  if (!Array.isArray(list)) return [];

  const devices: ConnectedDevice[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    const slug = parseProviderSlug(raw.slug);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 60) : slug;
    const created = typeof raw.created_on === "string" ? new Date(raw.created_on) : null;
    devices.push({
      slug,
      name,
      connected: raw.status === "connected",
      connectedOn: created && !Number.isNaN(created.getTime()) ? created.toISOString() : null,
    });
  }
  return devices.sort((a, b) => a.name.localeCompare(b.name, "en-AU"));
}
