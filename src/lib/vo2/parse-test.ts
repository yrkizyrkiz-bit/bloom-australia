/**
 * Turn the analyser's two export files into one VO2 report for staff to check.
 * The details file gives the headline numbers. The readings sheet gives the averaged readings
 * behind the charts. The two are checked against each other before anything can be saved.
 */
import { parseVo2Details } from "@/lib/vo2/parse-details";
import {
  MAX_VO2_SAMPLES,
  vo2ReadingProblems,
  type Vo2ReportData,
  type Vo2Sample,
} from "@/lib/vo2/report";

export interface Vo2ParseResult {
  report: Vo2ReportData;
  /** YYYY-MM-DD from the details file, for one comparison with the member's. Never stored. */
  birthDate: string | null;
  /** Things staff should look at before saving. */
  warnings: string[];
  /** Reasons the files cannot be imported. */
  problems: string[];
}

/** Sheet headings, lower case with spaces removed, and where each one goes. */
const COLUMNS: Record<string, keyof Vo2Sample | "vo2Abs"> = {
  "time[s]": "t",
  "vo2[ml/kg/min]": "vo2",
  "vo2[ml/min]": "vo2Abs",
  "hr[bpm]": "hr",
  "rf[bpm]": "rf",
  "tv[l]": "tv",
  "ve[l/min]": "ve",
  eqo2: "eqO2",
  "feo2[%]": "feO2",
  "targetpwr[w]": "power",
  "calories[kcal/hr]": "calories",
};

interface SheetRead {
  samples: Vo2Sample[];
  /** Oxygen use in mL/min beside each reading, to check against body weight. */
  absolute: Array<number | null>;
  missing: string[];
}

function cell(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Read the readings sheet. Null when the first row is not the analyser's headings. */
export function readVo2Samples(rows: readonly string[][]): SheetRead | null {
  const header = rows[0];
  if (!header) return null;
  const at = new Map<keyof Vo2Sample | "vo2Abs", number>();
  header.forEach((name, index) => {
    const key = COLUMNS[name.toLowerCase().replace(/\s+/g, "")];
    if (key && !at.has(key)) at.set(key, index);
  });
  if (!at.has("t") || !at.has("vo2") || !at.has("hr")) return null;

  const read = (row: readonly string[], key: keyof Vo2Sample | "vo2Abs") => {
    const index = at.get(key);
    return index === undefined ? null : cell(row[index]);
  };

  const samples: Vo2Sample[] = [];
  const absolute: Array<number | null> = [];
  for (const row of rows.slice(1, MAX_VO2_SAMPLES + 1)) {
    const t = read(row, "t");
    if (t === null) continue;
    // The breath and heart numbers are never truly zero, so a zero is a reading that was not taken.
    const live = (key: keyof Vo2Sample | "vo2Abs") => {
      const value = read(row, key);
      return value === 0 ? null : value;
    };
    samples.push({
      t,
      vo2: live("vo2"),
      hr: live("hr"),
      rf: live("rf"),
      tv: live("tv"),
      ve: live("ve"),
      eqO2: live("eqO2"),
      feO2: live("feO2"),
      power: read(row, "power"),
      calories: live("calories"),
    });
    absolute.push(live("vo2Abs"));
  }

  // The sheet is padded with empty rows after the test ends.
  while (samples.length > 0) {
    const last = samples[samples.length - 1];
    if (last.vo2 !== null || last.hr !== null || last.ve !== null) break;
    samples.pop();
    absolute.pop();
  }

  const missing = (["rf", "tv", "ve", "eqO2", "feO2", "power", "calories"] as const)
    .filter((key) => !at.has(key))
    .map((key) => key);
  return { samples, absolute, missing };
}

const MISSING_LABEL: Record<string, string> = {
  rf: "breathing rate",
  tv: "tidal volume",
  ve: "ventilation",
  eqO2: "EqO2",
  feO2: "FeO2",
  power: "target power",
  calories: "calories",
};

/**
 * Read a test from its details text and its readings sheet.
 * Null when either file is not from the analyser.
 */
export function parseVo2Test(
  detailsText: string,
  sheet: { rows: readonly string[][]; createdAt: string | null }
): Vo2ParseResult | null {
  const details = parseVo2Details(detailsText, sheet.createdAt);
  const read = readVo2Samples(sheet.rows);
  if (!details || !read) return null;

  const report: Vo2ReportData = { ...details.report, samples: read.samples };
  const warnings: string[] = [];
  const problems: string[] = [];

  if (report.maximal.vo2 === null) problems.push("The details file has no VO2 max");
  if (read.samples.length < 4) problems.push("The readings file has too few readings");
  problems.push(...vo2ReadingProblems(report));

  // Oxygen use per kilogram should be oxygen use divided by the weight in the details file.
  if (report.weightKg !== null) {
    let compared = 0;
    let apart = 0;
    read.samples.forEach((entry, index) => {
      const whole = read.absolute[index];
      if (entry.vo2 === null || whole === null || whole === undefined) return;
      compared += 1;
      if (Math.abs(whole / report.weightKg! - entry.vo2) > Math.max(0.3, entry.vo2 * 0.02)) apart += 1;
    });
    if (compared >= 4 && apart > compared / 4) {
      problems.push("The readings do not match the body weight in the details file");
    }
  }

  if (!report.testDate) warnings.push("The test date could not be read. Enter it from the report.");
  if (details.ambiguousDate) {
    warnings.push(
      `The file writes the test date as ${details.ambiguousDate.text}. Check the date below against the report.`
    );
  }
  if (details.intensityUnit && details.intensityUnit.toUpperCase() !== "W") {
    warnings.push(
      `This test was stepped in ${details.intensityUnit}, not watts. The power numbers may not be watts.`
    );
  }
  if (read.missing.length > 0) {
    warnings.push(
      `The readings file has no column for ${read.missing.map((key) => MISSING_LABEL[key]).join(", ")}.`
    );
  }
  if (report.zones.heartRate.length === 0) warnings.push("The details file has no training zones.");
  if (report.thresholds.vt1.heartRate === null && report.thresholds.vt2.heartRate === null) {
    warnings.push("No ventilatory threshold was found in this test.");
  }

  return { report, birthDate: details.birthDate, warnings, problems };
}
