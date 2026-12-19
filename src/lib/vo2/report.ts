/**
 * A VO2 max test as it sits on a member's file.
 * The numbers come from the analyser's two export files: the test details and the averaged readings.
 * No imports, so the server, the import dialog and the tests share one shape and one set of checks.
 * The athlete's name and birth date are never part of it.
 */

/** One averaged reading. A null is a reading the analyser did not have. */
export interface Vo2Sample {
  /** Seconds from the start of the recording, at the end of the averaging window. */
  t: number;
  /** Oxygen use, mL/kg/min. */
  vo2: number | null;
  /** Heart rate, beats a minute. */
  hr: number | null;
  /** Breathing rate, breaths a minute. */
  rf: number | null;
  /** Tidal volume, litres a breath. */
  tv: number | null;
  /** Ventilation, litres a minute. */
  ve: number | null;
  /** Litres of air breathed for each litre of oxygen used. */
  eqO2: number | null;
  /** Oxygen in breathed-out air, percent. */
  feO2: number | null;
  /** Target power, watts. */
  power: number | null;
  /** Energy use, kcal an hour. */
  calories: number | null;
}

export const VO2_SAMPLE_FIELDS = ["vo2", "hr", "rf", "tv", "ve", "eqO2", "feO2", "power", "calories"] as const;
export type Vo2SampleField = (typeof VO2_SAMPLE_FIELDS)[number];

export interface Vo2Threshold {
  heartRate: number | null;
  powerW: number | null;
  caloriesPerHour: number | null;
}

/** The five training zones, lowest effort first, as the analyser names them. */
export const VO2_ZONES = ["Warm up", "Fat burning", "Endurance", "Vigorous", "Maximal"] as const;

/** The edges between neighbouring zones: four numbers, or none when the file had no zones. */
export interface Vo2Zones {
  heartRate: number[];
  caloriesPerHour: number[];
  powerW: number[];
}

export interface Vo2Maximal {
  vo2: number | null;
  powerW: number | null;
  heartRate: number | null;
  ventilation: number | null;
  tidalVolume: number | null;
  breathingRate: number | null;
}

export interface Vo2Protocol {
  warmUpMinutes: number | null;
  warmUpPowerW: number | null;
  stepMinutes: number | null;
  startPowerW: number | null;
  stepPowerW: number | null;
  coolDownMinutes: number | null;
  coolDownPowerW: number | null;
}

export interface Vo2Device {
  name: string;
  measures: string[];
}

export interface Vo2ReportData {
  version: 1;
  analyser: string | null;
  /** YYYY-MM-DD at the place of the test. Empty while staff must enter it. */
  testDate: string;
  /** HH:MM:SS on the clock at the place of the test. */
  startTime: string | null;
  elapsedSeconds: number | null;
  workoutName: string | null;
  activity: string | null;
  protocolName: string | null;
  ageYears: number | null;
  sex: "female" | "male" | null;
  heightCm: number | null;
  weightKg: number | null;
  /** Length of the averaging window of each reading, in seconds. */
  averagingSeconds: number | null;
  /** The headline numbers, read at the moment of VO2 max. */
  maximal: Vo2Maximal;
  thresholds: { vt1: Vo2Threshold; vt2: Vo2Threshold };
  zones: Vo2Zones;
  /** Percentile printed on the analyser's PDF report. The export files do not hold it. */
  percentile: number | null;
  protocol: Vo2Protocol | null;
  devices: Vo2Device[];
  notes: string | null;
  samples: Vo2Sample[];
}

export const MAX_VO2_SAMPLES = 2400;

export function emptyThreshold(): Vo2Threshold {
  return { heartRate: null, powerW: null, caloriesPerHour: null };
}

export function emptyVo2Report(): Vo2ReportData {
  return {
    version: 1,
    analyser: null,
    testDate: "",
    startTime: null,
    elapsedSeconds: null,
    workoutName: null,
    activity: null,
    protocolName: null,
    ageYears: null,
    sex: null,
    heightCm: null,
    weightKg: null,
    averagingSeconds: null,
    maximal: {
      vo2: null,
      powerW: null,
      heartRate: null,
      ventilation: null,
      tidalVolume: null,
      breathingRate: null,
    },
    thresholds: { vt1: emptyThreshold(), vt2: emptyThreshold() },
    zones: { heartRate: [], caloriesPerHour: [], powerW: [] },
    percentile: null,
    protocol: null,
    devices: [],
    notes: null,
    samples: [],
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;

export function isVo2DayKey(value: unknown): value is string {
  if (typeof value !== "string" || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** The moment of the test as stored: the clock time at the place of the test, written as UTC. */
export function vo2TestedAt(report: Pick<Vo2ReportData, "testDate" | "startTime">): Date {
  return new Date(`${report.testDate}T${report.startTime ?? "12:00:00"}.000Z`);
}

function finite(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value < min || value > max ? null : value;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, max);
  return clean || null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function threshold(value: unknown): Vo2Threshold {
  const input = record(value);
  return {
    heartRate: finite(input.heartRate, 20, 260),
    powerW: finite(input.powerW, 0, 2500),
    caloriesPerHour: finite(input.caloriesPerHour, 0, 5000),
  };
}

function edges(value: unknown, min: number, max: number): number[] {
  if (!Array.isArray(value) || value.length !== VO2_ZONES.length - 1) return [];
  const numbers = value.map((entry) => finite(entry, min, max));
  return numbers.every((entry): entry is number => entry !== null) ? numbers : [];
}

function sample(value: unknown): Vo2Sample | null {
  const input = record(value);
  const t = finite(input.t, 0, 86_400);
  if (t === null) return null;
  return {
    t,
    vo2: finite(input.vo2, 0, 120),
    hr: finite(input.hr, 20, 260),
    rf: finite(input.rf, 0, 120),
    tv: finite(input.tv, 0, 12),
    ve: finite(input.ve, 0, 400),
    eqO2: finite(input.eqO2, 0, 200),
    feO2: finite(input.feO2, 0, 30),
    power: finite(input.power, 0, 2500),
    calories: finite(input.calories, 0, 5000),
  };
}

function protocol(value: unknown): Vo2Protocol | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const built: Vo2Protocol = {
    warmUpMinutes: finite(input.warmUpMinutes, 0, 600),
    warmUpPowerW: finite(input.warmUpPowerW, 0, 2500),
    stepMinutes: finite(input.stepMinutes, 0, 600),
    startPowerW: finite(input.startPowerW, 0, 2500),
    stepPowerW: finite(input.stepPowerW, 0, 2500),
    coolDownMinutes: finite(input.coolDownMinutes, 0, 600),
    coolDownPowerW: finite(input.coolDownPowerW, 0, 2500),
  };
  return Object.values(built).some((entry) => entry !== null) ? built : null;
}

export type Vo2ReportCheck = { ok: true; report: Vo2ReportData } | { ok: false; error: string };

/**
 * Rebuild a report from something untrusted, keeping only the fields we know.
 * Refuses a report with no date, no VO2 max, or numbers that do not agree with each other.
 */
export function checkVo2Report(input: unknown, today: Date = new Date()): Vo2ReportCheck {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "That test could not be read" };
  }
  const source = input as Record<string, unknown>;
  if (!isVo2DayKey(source.testDate)) return { ok: false, error: "Enter the test date" };
  const tomorrow = new Date(today.getTime() + 86_400_000).toISOString().slice(0, 10);
  if (source.testDate > tomorrow) return { ok: false, error: "The test date cannot be in the future" };

  const maximal = record(source.maximal);
  const thresholds = record(source.thresholds);
  const zones = record(source.zones);
  const samples: Vo2Sample[] = [];
  if (Array.isArray(source.samples)) {
    for (const entry of source.samples.slice(0, MAX_VO2_SAMPLES)) {
      const built = sample(entry);
      if (built) samples.push(built);
    }
  }
  const devices: Vo2Device[] = [];
  if (Array.isArray(source.devices)) {
    for (const entry of source.devices.slice(0, 8)) {
      const device = record(entry);
      const name = text(device.name, 80);
      if (!name) continue;
      const measures = Array.isArray(device.measures)
        ? device.measures.flatMap((measure) => text(measure, 24) ?? []).slice(0, 24)
        : [];
      devices.push({ name, measures });
    }
  }
  const percentile = finite(source.percentile, 0, 100);

  const report: Vo2ReportData = {
    version: 1,
    analyser: text(source.analyser, 60),
    testDate: source.testDate,
    startTime: typeof source.startTime === "string" && CLOCK.test(source.startTime) ? source.startTime : null,
    elapsedSeconds: finite(source.elapsedSeconds, 0, 86_400),
    workoutName: text(source.workoutName, 80),
    activity: text(source.activity, 40),
    protocolName: text(source.protocolName, 60),
    ageYears: finite(source.ageYears, 0, 120),
    sex: source.sex === "female" || source.sex === "male" ? source.sex : null,
    heightCm: finite(source.heightCm, 50, 260),
    weightKg: finite(source.weightKg, 20, 400),
    averagingSeconds: finite(source.averagingSeconds, 1, 600),
    maximal: {
      vo2: finite(maximal.vo2, 1, 120),
      powerW: finite(maximal.powerW, 0, 2500),
      heartRate: finite(maximal.heartRate, 20, 260),
      ventilation: finite(maximal.ventilation, 0, 400),
      tidalVolume: finite(maximal.tidalVolume, 0, 12),
      breathingRate: finite(maximal.breathingRate, 0, 120),
    },
    thresholds: { vt1: threshold(thresholds.vt1), vt2: threshold(thresholds.vt2) },
    zones: {
      heartRate: edges(zones.heartRate, 20, 260),
      caloriesPerHour: edges(zones.caloriesPerHour, 0, 5000),
      powerW: edges(zones.powerW, 0, 2500),
    },
    percentile: percentile === null ? null : Math.round(percentile),
    protocol: protocol(source.protocol),
    devices,
    notes: text(source.notes, 400),
    samples,
  };

  if (report.maximal.vo2 === null) return { ok: false, error: "That test has no VO2 max to save" };
  if (report.samples.length < 4) return { ok: false, error: "That test has no readings to save" };
  if (vo2ReadingProblems(report).length > 0) {
    return { ok: false, error: "Those files did not read cleanly, so the test was not saved" };
  }
  return { ok: true, report };
}

function highest(samples: readonly Vo2Sample[], field: Vo2SampleField): number | null {
  let best: number | null = null;
  for (const entry of samples) {
    const value = entry[field];
    if (value !== null && (best === null || value > best)) best = value;
  }
  return best;
}

/**
 * Ways the details and the readings disagree. Any of these means the two files are not from the
 * same test, or one was mis-read, so the test must not be saved.
 */
export function vo2ReadingProblems(report: Vo2ReportData): string[] {
  const problems: string[] = [];
  const { samples, maximal } = report;

  for (let index = 1; index < samples.length; index++) {
    if (samples[index].t <= samples[index - 1].t) {
      problems.push("The readings are not in time order");
      break;
    }
  }

  const last = samples[samples.length - 1];
  if (last && report.elapsedSeconds !== null) {
    const window = report.averagingSeconds ?? 30;
    if (Math.abs(last.t - report.elapsedSeconds) > window + 5) {
      problems.push("The readings do not cover the same length of time as the test details");
    }
  }

  const peakVo2 = highest(samples, "vo2");
  if (maximal.vo2 !== null && peakVo2 !== null) {
    // VO2 max is a one-minute average, so it sits a little under the highest short reading.
    if (maximal.vo2 > peakVo2 * 1.08 || maximal.vo2 < peakVo2 * 0.8) {
      problems.push("VO2 max in the test details does not agree with the readings");
    }
  }

  const peakHr = highest(samples, "hr");
  if (maximal.heartRate !== null && peakHr !== null && maximal.heartRate > peakHr + 5) {
    problems.push("Heart rate at VO2 max is higher than any reading");
  }

  const peakPower = highest(samples, "power");
  if (maximal.powerW !== null && peakPower !== null && maximal.powerW > peakPower + 5) {
    problems.push("Power at VO2 max is higher than any reading");
  }

  for (const [name, values] of [
    ["heart rate", report.zones.heartRate],
    ["calories", report.zones.caloriesPerHour],
    ["power", report.zones.powerW],
  ] as const) {
    if (values.some((value, index) => index > 0 && value < values[index - 1])) {
      problems.push(`The training zones for ${name} are not in rising order`);
    }
  }

  return problems;
}
