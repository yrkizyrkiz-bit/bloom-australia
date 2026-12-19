/**
 * Read the analyser's test details file (Details.txt) into the top of a VO2 report.
 * The file is plain text, one "Label: value" a line, with the maximal numbers, thresholds
 * and training zones in short blocks. The athlete's name is never read. The birth date is
 * returned on its own, to compare with the member's, and is not part of the report.
 */
import {
  emptyThreshold,
  emptyVo2Report,
  VO2_ZONES,
  type Vo2Device,
  type Vo2Protocol,
  type Vo2ReportData,
  type Vo2Threshold,
} from "@/lib/vo2/report";

export interface Vo2DetailsRead {
  report: Vo2ReportData;
  /** YYYY-MM-DD, for one comparison with the member's own. Never stored. */
  birthDate: string | null;
  /** The test date as the file writes it, when it could mean two different days. */
  ambiguousDate: { text: string; dayFirst: string; monthFirst: string } | null;
  /** Unit of the step intensity, such as W. */
  intensityUnit: string | null;
}

const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

function dayKey(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/** A birth date written as "1979 April 22", "22 April 1979" or "1979/04/22". */
export function readLongDate(value: string): string | null {
  const words = value.toLowerCase().match(/[a-z]+|\d+/g) ?? [];
  const monthWord = words.find((word) => MONTHS.some((month) => month.startsWith(word) && word.length >= 3));
  const numbers = words.filter((word) => /^\d+$/.test(word)).map(Number);
  if (monthWord && numbers.length >= 2) {
    const month = MONTHS.findIndex((name) => name.startsWith(monthWord)) + 1;
    const year = numbers.find((number) => number > 31);
    const day = numbers.find((number) => number <= 31);
    return year !== undefined && day !== undefined ? dayKey(year, month, day) : null;
  }
  if (numbers.length >= 3 && numbers[0] > 31) return dayKey(numbers[0], numbers[1], numbers[2]);
  return null;
}

function number(value: string | undefined): number | null {
  if (value === undefined) return null;
  const match = /-?\d+(?:\.\d+)?/.exec(value.replace(/,/g, ""));
  return match ? Number(match[0]) : null;
}

/** "12:13" or "1:02:13" as seconds. */
function clockSeconds(value: string): number | null {
  const parts = value.trim().split(":").map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !Number.isFinite(part))) return null;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

/** "10:30:25 am" as 24-hour HH:MM:SS. */
function clockTime(value: string): string | null {
  const match = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?m?/i.exec(value);
  if (!match) return null;
  let hour = Number(match[1]);
  const half = match[4]?.toLowerCase();
  if (half === "p" && hour < 12) hour += 12;
  if (half === "a" && hour === 12) hour = 0;
  if (hour > 23 || Number(match[2]) > 59 || Number(match[3] ?? 0) > 59) return null;
  return `${String(hour).padStart(2, "0")}:${match[2]}:${match[3] ?? "00"}`;
}

function ageOn(birth: string, day: string): number {
  const [by, bm, bd] = birth.split("-").map(Number);
  const [y, m, d] = day.split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

function clean(text: string): string {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/\u0000/g, "")
    .replace(/[\u00A0\u202F\u2007]/g, " ");
}

/** True when the text is a test details file from the analyser. */
export function isVo2Details(text: string): boolean {
  const body = clean(text);
  return /^Workout Date:/im.test(body) && /Maximal Metrics:/i.test(body);
}

/**
 * Read a details file. `exportedAt` is when the readings file says it was made. A date such as
 * 4/6/2026 can be the 4th of June or the 6th of April, and that time settles which.
 */
export function parseVo2Details(text: string, exportedAt: string | null = null): Vo2DetailsRead | null {
  if (!isVo2Details(text)) return null;
  const lines = clean(text).split(/\r?\n/);
  const report = emptyVo2Report();
  report.analyser = /VO2 Master/i.test(text) ? "VO2 Master" : null;

  const fields = new Map<string, string>();
  for (const line of lines) {
    const match = /^([A-Za-z][A-Za-z0-9 ]*?):\s*(.*)$/.exec(line);
    if (!match) continue;
    const label = match[1].toLowerCase();
    // The athlete's name is skipped here, so it is never held.
    if (label === "athlete name" || fields.has(label)) continue;
    fields.set(label, match[2].trim());
  }
  const field = (name: string) => fields.get(name);

  report.workoutName = field("workout name") || null;
  report.activity = field("workout activity") || null;
  report.protocolName = field("testing protocol") || null;
  report.startTime = clockTime(field("start time") ?? "");
  report.elapsedSeconds = clockSeconds(field("elapsed time") ?? "");
  report.ageYears = number(field("age"));
  report.averagingSeconds = number(field("data average period"));

  const sex = (field("sex") ?? "").toLowerCase();
  report.sex = sex.startsWith("f") ? "female" : sex.startsWith("m") ? "male" : null;

  const height = field("height") ?? "";
  const heightValue = number(height);
  if (heightValue !== null) report.heightCm = /\bin\b|"/i.test(height) ? Math.round(heightValue * 2.54) : heightValue;
  const weight = field("weight") ?? "";
  const weightValue = number(weight);
  if (weightValue !== null) {
    report.weightKg = /\blb/i.test(weight) ? Math.round(weightValue * 0.45359237 * 10) / 10 : weightValue;
  }

  // The note sits on the lines after its label, up to the next gap.
  const notesAt = lines.findIndex((line) => /^Notes:/i.test(line));
  if (notesAt >= 0) {
    const noteLines = [lines[notesAt].replace(/^Notes:/i, "")];
    for (let at = notesAt + 1; at < lines.length && lines[at].trim() !== ""; at++) noteLines.push(lines[at]);
    report.notes = noteLines.map((line) => line.trim()).filter(Boolean).join(" ") || null;
  }

  const birthDate = readLongDate(field("date of birth") ?? "");

  // The test date.
  let ambiguousDate: Vo2DetailsRead["ambiguousDate"] = null;
  const dateText = field("workout date") ?? "";
  const dateParts = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})$/.exec(dateText.trim());
  if (dateParts) {
    const [a, b, c] = [Number(dateParts[1]), Number(dateParts[2]), Number(dateParts[3])];
    if (a > 31) {
      report.testDate = dayKey(a, b, c) ?? "";
    } else {
      const dayFirst = dayKey(c, b, a);
      const monthFirst = dayKey(c, a, b);
      if (dayFirst && monthFirst && dayFirst !== monthFirst) {
        const exported = exportedAt && !Number.isNaN(Date.parse(exportedAt)) ? Date.parse(exportedAt) : null;
        const near = (day: string) =>
          exported !== null && Math.abs(Date.parse(`${day}T12:00:00.000Z`) - exported) <= 36 * 3_600_000;
        const fitsAge = (day: string) =>
          birthDate !== null && report.ageYears !== null && ageOn(birthDate, day) === report.ageYears;
        if (near(dayFirst) !== near(monthFirst)) {
          report.testDate = near(dayFirst) ? dayFirst : monthFirst;
        } else if (fitsAge(dayFirst) !== fitsAge(monthFirst)) {
          report.testDate = fitsAge(dayFirst) ? dayFirst : monthFirst;
        } else {
          report.testDate = dayFirst;
          ambiguousDate = { text: dateText.trim(), dayFirst, monthFirst };
        }
      } else {
        report.testDate = dayFirst ?? monthFirst ?? "";
      }
    }
  } else {
    report.testDate = readLongDate(dateText) ?? "";
  }

  // Maximal numbers: "VO2: 46.3 [mL/kg/min] Power: 260 [W] HR: 172 [bpm]" over one or two lines.
  const maximalAt = lines.findIndex((line) => /^Maximal Metrics:/i.test(line));
  if (maximalAt >= 0) {
    const block: string[] = [lines[maximalAt].replace(/^Maximal Metrics:/i, "")];
    for (let at = maximalAt + 1; at < lines.length && lines[at].trim() !== ""; at++) block.push(lines[at]);
    const values = new Map<string, number>();
    for (const match of block.join(" ").matchAll(/([A-Za-z0-9]+):\s*(-?\d+(?:\.\d+)?)/g)) {
      values.set(match[1].toLowerCase(), Number(match[2]));
    }
    report.maximal = {
      vo2: values.get("vo2") ?? null,
      powerW: values.get("power") ?? null,
      heartRate: values.get("hr") ?? null,
      ventilation: values.get("ve") ?? null,
      tidalVolume: values.get("tv") ?? null,
      breathingRate: values.get("rf") ?? null,
    };
  }

  // Thresholds: "VT1 HR: - Power: -" and "VT2 HR: 149 [bpm] Power: 104.39 [W]".
  const thresholdText = lines.filter((line) => /VT[12]\s+HR:/i.test(line)).join("\n");
  const readThreshold = (name: "VT1" | "VT2"): Vo2Threshold => {
    const match = new RegExp(`${name}\\s+HR:\\s*(\\S+)[^\\n]*?Power:\\s*(\\S+)`, "i").exec(thresholdText);
    const built = emptyThreshold();
    if (match) {
      built.heartRate = number(match[1]);
      built.powerW = number(match[2]);
    }
    return built;
  };
  report.thresholds = { vt1: readThreshold("VT1"), vt2: readThreshold("VT2") };

  // Training zones: the four edges between the five zones, one line a measure.
  const edges = (label: RegExp): number[] => {
    const line = lines.find((entry) => label.test(entry));
    if (!line) return [];
    const numbers = (line.slice(line.indexOf(":") + 1).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    return numbers.length === VO2_ZONES.length - 1 ? numbers : [];
  };
  report.zones = {
    heartRate: edges(/^Heart Rate \[bpm\]:/i),
    caloriesPerHour: edges(/^Calories \[kcal\/hr\]:/i),
    powerW: edges(/^Power \[W\]:/i),
  };

  // The steps of the test, under Warm-Up, Test and Cool-Down.
  const protocol: Vo2Protocol = {
    warmUpMinutes: null,
    warmUpPowerW: null,
    stepMinutes: null,
    startPowerW: null,
    stepPowerW: null,
    coolDownMinutes: null,
    coolDownPowerW: null,
  };
  let intensityUnit: string | null = null;
  let part: "warm" | "test" | "cool" | null = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^Warm-?Up$/i.test(trimmed)) part = "warm";
    else if (/^Test$/i.test(trimmed)) part = "test";
    else if (/^Cool-?Down$/i.test(trimmed)) part = "cool";
    else if (trimmed === "" || /^[A-Z][A-Za-z ]+:/.test(line)) {
      // A blank line or a label at the left edge ends the steps.
      if (!/^\s/.test(line)) part = null;
    }
    if (!part) continue;
    const unit = /Intensity[^:]*:\s*-?\d+(?:\.\d+)?\s*([A-Za-z/%]+)/i.exec(trimmed)?.[1];
    if (unit && !intensityUnit) intensityUnit = unit;
    const value = number(trimmed.slice(trimmed.indexOf(":") + 1));
    if (/^Duration:/i.test(trimmed)) {
      if (part === "warm") protocol.warmUpMinutes = value;
      if (part === "cool") protocol.coolDownMinutes = value;
    } else if (/^Intensity:/i.test(trimmed)) {
      if (part === "warm") protocol.warmUpPowerW = value;
      if (part === "cool") protocol.coolDownPowerW = value;
    } else if (/^Step Duration:/i.test(trimmed)) {
      protocol.stepMinutes = value;
    } else if (/Starting Intensity:/i.test(trimmed)) {
      protocol.startPowerW = value;
    } else if (/Step Intensity Increment:/i.test(trimmed)) {
      protocol.stepPowerW = value;
    }
  }
  report.protocol = Object.values(protocol).some((value) => value !== null) ? protocol : null;

  // Devices: a numbered name, then its ids in brackets, then what it measured.
  const devices: Vo2Device[] = [];
  const devicesAt = lines.findIndex((line) => /^Devices:/i.test(line));
  if (devicesAt >= 0) {
    for (const line of lines.slice(devicesAt + 1)) {
      const trimmed = line.trim();
      const start = /^\d+\.\s+(.+)$/.exec(trimmed);
      if (start) {
        const name = start[1].replace(/\s*\([^)]*\)\s*$/, "").trim();
        if (name) devices.push({ name, measures: [] });
        continue;
      }
      const current = devices[devices.length - 1];
      if (!current || trimmed === "" || trimmed.startsWith("(") || trimmed.startsWith("-")) continue;
      if (trimmed.includes(",")) {
        const measures = trimmed.split(",").map((entry) => entry.trim()).filter(Boolean);
        current.measures = [...new Set(measures)];
      }
    }
  }
  report.devices = devices;

  return { report, birthDate, ambiguousDate, intensityUnit };
}
