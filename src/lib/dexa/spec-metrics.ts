import { formatDexaNumber } from "./display";
import { appendicularLeanKg } from "./reference";
import type { DexaReportData } from "./report";
import { scanMonthLabel, DEXA_SPEC_METRIC_BY_KEY } from "./spec-catalogue";
import { pickRange, statusFromSegments, type DexaRangeRow } from "./spec-ranges";
import type { DexaSpecMetric, DexaSpecSex } from "./spec-types";

const MISMATCH = 0.02;

export interface DerivedDexaValues {
  ffmi: number | null;
  fmi: number | null;
  rsmi: number | null;
  bmi: number | null;
  androidGynoid: number | null;
  fatFreeKg: number | null;
  leanG: number | null;
  fatG: number | null;
  heightCm: number | null;
  weightKg: number | null;
  bodyFatPct: number | null;
  vatMassG: number | null;
}

function totalRow(report: DexaReportData) {
  return report.composition.find((row) => row.region === "total") ?? null;
}

function gramsToKg(value: number | null): number | null {
  return value === null ? null : value / 1000;
}

function regionLeanKg(report: DexaReportData, region: "left_arm" | "right_arm" | "left_leg" | "right_leg"): number | null {
  return gramsToKg(report.composition.find((row) => row.region === region)?.leanG ?? null);
}

function regionFat(report: DexaReportData, region: "android" | "gynoid"): number | null {
  return report.composition.find((row) => row.region === region)?.percentFat ?? null;
}

function hipSide(report: DexaReportData): "left" | "right" {
  const diagnostic = diagnosticBone(report);
  if (diagnostic.hipLeftT !== null || diagnostic.hipLeftZ !== null) return "left";
  if (diagnostic.hipRightT !== null || diagnostic.hipRightZ !== null) return "right";
  return "left";
}

export function diagnosticBone(report: DexaReportData): {
  spineT: number | null;
  spineZ: number | null;
  hipLeftT: number | null;
  hipLeftZ: number | null;
  hipRightT: number | null;
  hipRightZ: number | null;
} {
  const extra = report as DexaReportData & {
    diagnosticBone?: {
      spineTScore?: number | null;
      spineZScore?: number | null;
      hipLeftTScore?: number | null;
      hipLeftZScore?: number | null;
      hipRightTScore?: number | null;
      hipRightZScore?: number | null;
    };
  };
  const bone = extra.diagnosticBone;
  return {
    spineT: numberOrNull(bone?.spineTScore),
    spineZ: numberOrNull(bone?.spineZScore),
    hipLeftT: numberOrNull(bone?.hipLeftTScore),
    hipLeftZ: numberOrNull(bone?.hipLeftZScore),
    hipRightT: numberOrNull(bone?.hipRightTScore),
    hipRightZ: numberOrNull(bone?.hipRightZScore),
  };
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function deriveDexaValues(report: DexaReportData): DerivedDexaValues {
  const total = totalRow(report);
  const heightCm = report.heightCm;
  const heightM = heightCm && heightCm > 0 ? heightCm / 100 : null;
  const leanG = total?.leanG ?? null;
  const fatG = total?.fatG ?? null;
  const bmcG = total?.bmcG ?? null;
  const fatFreeG = total?.leanPlusBmcG ?? (leanG !== null && bmcG !== null ? leanG + bmcG : null);
  const fatFreeKg = fatFreeG !== null ? fatFreeG / 1000 : null;
  const weightKg = report.weightKg ?? (total?.totalMassG != null ? total.totalMassG / 1000 : total?.totalMassKg ?? report.indices.totalMassKg);
  const android = regionFat(report, "android");
  const gynoid = regionFat(report, "gynoid");
  const calculatedAg = android !== null && gynoid ? android / gynoid : null;
  const limbs = appendicularLeanKg(report);

  return {
    ffmi: fatFreeKg !== null && heightM ? fatFreeKg / (heightM * heightM) : null,
    fmi: fatG !== null && heightM ? fatG / 1000 / (heightM * heightM) : report.indices.fatMassIndex,
    rsmi: limbs !== null && heightM ? limbs / (heightM * heightM) : report.indices.appendicularLeanIndex,
    bmi: weightKg !== null && heightM ? weightKg / (heightM * heightM) : report.indices.bmi,
    androidGynoid: calculatedAg ?? report.indices.androidGynoidRatio,
    fatFreeKg,
    leanG,
    fatG,
    heightCm,
    weightKg: weightKg ?? null,
    bodyFatPct: report.indices.percentFat ?? total?.percentFat ?? null,
    vatMassG: report.indices.vatMassG,
  };
}

function printedFor(report: DexaReportData, key: string): number | null {
  if (key === "fmi") return report.indices.fatMassIndex;
  if (key === "rsmi") return report.indices.appendicularLeanIndex;
  if (key === "bmi") return report.indices.bmi;
  if (key === "android_gynoid") return report.indices.androidGynoidRatio;
  return null;
}

function mismatch(printed: number | null, calculated: number | null): boolean {
  if (printed === null || calculated === null || printed === 0) return false;
  return Math.abs(printed - calculated) / Math.abs(printed) > MISMATCH;
}

function metric(
  key: string,
  value: number | null,
  source: "extracted" | "derived",
  scanDate: string,
  ranges: readonly DexaRangeRow[],
  sex: DexaSpecSex | null,
  ageYears: number | null,
  printed: number | null
): DexaSpecMetric | null {
  if (value === null) return null;
  const def = DEXA_SPEC_METRIC_BY_KEY[key];
  if (!def) return null;
  const range = def.hasRange ? pickRange(ranges, key, sex, ageYears) : null;
  const segments = range?.segments ?? [];
  const status = def.hasRange ? statusFromSegments(value, segments) : null;
  return {
    key,
    label: def.label,
    value,
    display: formatDexaNumber(value, def.decimals, def.decimals).replace(/\u2212/g, "-"),
    unit: def.unit,
    status,
    source,
    extractionConfidence: source === "extracted" ? 1 : null,
    printedValue: printed,
    mismatch: mismatch(printed, source === "derived" ? value : printed),
    segments,
    scanMonth: scanMonthLabel(scanDate),
  };
}

export function buildSpecMetrics(
  report: DexaReportData,
  ranges: readonly DexaRangeRow[],
  demographics?: { sex?: DexaSpecSex | null; ageYears?: number | null }
): { metrics: DexaSpecMetric[]; mismatches: Array<{ key: string; printed: number; calculated: number }>; boneAlert: boolean } {
  const derived = deriveDexaValues(report);
  const sex = report.sex ?? demographics?.sex ?? null;
  const ageYears = report.ageYears ?? demographics?.ageYears ?? null;
  const scanDate = report.scanDate;
  const bone = diagnosticBone(report);
  const side = hipSide(report);

  const rows: Array<DexaSpecMetric | null> = [
    metric("ffmi", derived.ffmi, "derived", scanDate, ranges, sex, ageYears, null),
    metric("total_lean_mass", gramsToKg(derived.leanG), "extracted", scanDate, ranges, sex, ageYears, gramsToKg(derived.leanG)),
    metric("total_fat_mass", gramsToKg(derived.fatG), "extracted", scanDate, ranges, sex, ageYears, gramsToKg(derived.fatG)),
    metric("left_arm_lean", regionLeanKg(report, "left_arm"), "extracted", scanDate, ranges, sex, ageYears, regionLeanKg(report, "left_arm")),
    metric("right_arm_lean", regionLeanKg(report, "right_arm"), "extracted", scanDate, ranges, sex, ageYears, regionLeanKg(report, "right_arm")),
    metric("left_leg_lean", regionLeanKg(report, "left_leg"), "extracted", scanDate, ranges, sex, ageYears, regionLeanKg(report, "left_leg")),
    metric("right_leg_lean", regionLeanKg(report, "right_leg"), "extracted", scanDate, ranges, sex, ageYears, regionLeanKg(report, "right_leg")),
    metric("body_fat_pct", derived.bodyFatPct, "extracted", scanDate, ranges, sex, ageYears, derived.bodyFatPct),
    metric("rsmi", derived.rsmi, "derived", scanDate, ranges, sex, ageYears, printedFor(report, "rsmi")),
    metric("bmi", derived.bmi, "derived", scanDate, ranges, sex, ageYears, printedFor(report, "bmi")),
    metric("height", derived.heightCm, "extracted", scanDate, ranges, sex, ageYears, derived.heightCm),
    metric("weight", derived.weightKg, "extracted", scanDate, ranges, sex, ageYears, derived.weightKg),
    metric("vat_mass", derived.vatMassG, "extracted", scanDate, ranges, sex, ageYears, derived.vatMassG),
    metric("fmi", derived.fmi, "derived", scanDate, ranges, sex, ageYears, printedFor(report, "fmi")),
    metric("android_gynoid", derived.androidGynoid, "derived", scanDate, ranges, sex, ageYears, printedFor(report, "android_gynoid")),
    metric("spine_z", bone.spineZ, "extracted", scanDate, ranges, sex, ageYears, bone.spineZ),
    metric(side === "right" ? "hip_z_right" : "hip_z_left", side === "right" ? bone.hipRightZ : bone.hipLeftZ, "extracted", scanDate, ranges, sex, ageYears, side === "right" ? bone.hipRightZ : bone.hipLeftZ),
    metric("spine_t", bone.spineT, "extracted", scanDate, ranges, sex, ageYears, bone.spineT),
    metric(side === "right" ? "hip_t_right" : "hip_t_left", side === "right" ? bone.hipRightT : bone.hipLeftT, "extracted", scanDate, ranges, sex, ageYears, side === "right" ? bone.hipRightT : bone.hipLeftT),
  ];

  const metrics = rows.filter((row): row is DexaSpecMetric => row !== null);
  const mismatches = metrics.flatMap((entry) =>
    entry.mismatch && entry.printedValue !== null
      ? [{ key: entry.key, printed: entry.printedValue, calculated: entry.value }]
      : []
  );
  const boneAlert = metrics.some(
    (entry) =>
      (entry.key.startsWith("spine_") || entry.key.startsWith("hip_")) &&
      (entry.status === "out_of_range" || ((entry.key.endsWith("_t") || entry.key.includes("_t_")) && entry.value <= -2.5))
  );
  return { metrics, mismatches, boneAlert };
}

export function categoryCounts(metrics: readonly DexaSpecMetric[], keys: readonly string[]) {
  const ranged = metrics.filter((metric) => keys.includes(metric.key) && metric.status);
  return {
    optimal: ranged.filter((metric) => metric.status === "optimal").length,
    suboptimal: ranged.filter((metric) => metric.status === "suboptimal").length,
    outOfRange: ranged.filter((metric) => metric.status === "out_of_range").length,
  };
}
