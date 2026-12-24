import type { DexaSpecSegment, DexaSpecSex, DexaSpecStatus } from "./spec-types";

export interface DexaRangeRow {
  metricKey: string;
  sex: DexaSpecSex | "any";
  ageMin: number;
  ageMax: number;
  segments: DexaSpecSegment[];
}

/**
 * Starting bands so status, bars and the spec fixture can run before the clinical
 * lead signs off body-composition cut-offs. Bone bands follow WHO / ISCD.
 * Shared boundaries belong to the later segment.
 */
export const DEXA_SPEC_SEED_RANGES: readonly DexaRangeRow[] = [
  row("ffmi", "male", [
    { status: "out_of_range", max: 17 },
    { status: "suboptimal", min: 17, max: 20 },
    { status: "optimal", min: 20 },
  ]),
  row("ffmi", "female", [
    { status: "out_of_range", max: 14 },
    { status: "suboptimal", min: 14, max: 16.5 },
    { status: "optimal", min: 16.5 },
  ]),
  row("rsmi", "male", [
    { status: "out_of_range", max: 7 },
    { status: "suboptimal", min: 7, max: 9 },
    { status: "optimal", min: 9 },
  ]),
  row("rsmi", "female", [
    { status: "out_of_range", max: 5.5 },
    { status: "suboptimal", min: 5.5, max: 7 },
    { status: "optimal", min: 7 },
  ]),
  row("body_fat_pct", "male", [
    { status: "suboptimal", max: 8 },
    { status: "optimal", min: 8, max: 20 },
    { status: "suboptimal", min: 20, max: 25 },
    { status: "out_of_range", min: 25 },
  ]),
  row("body_fat_pct", "female", [
    { status: "suboptimal", max: 21 },
    { status: "optimal", min: 21, max: 31 },
    { status: "suboptimal", min: 31, max: 35 },
    { status: "out_of_range", min: 35 },
  ]),
  row("bmi", "any", [
    { status: "suboptimal", max: 18.5 },
    { status: "optimal", min: 18.5, max: 25 },
    { status: "suboptimal", min: 25, max: 30 },
    { status: "out_of_range", min: 30 },
  ]),
  row("vat_mass", "any", [
    { status: "optimal", max: 500 },
    { status: "suboptimal", min: 500, max: 1000 },
    { status: "out_of_range", min: 1000 },
  ]),
  row("fmi", "male", [
    { status: "out_of_range", max: 2 },
    { status: "suboptimal", min: 2, max: 3 },
    { status: "optimal", min: 3, max: 6 },
    { status: "suboptimal", min: 6, max: 9 },
    { status: "out_of_range", min: 9 },
  ]),
  row("fmi", "female", [
    { status: "out_of_range", max: 3.5 },
    { status: "suboptimal", min: 3.5, max: 5 },
    { status: "optimal", min: 5, max: 9 },
    { status: "suboptimal", min: 9, max: 13 },
    { status: "out_of_range", min: 13 },
  ]),
  row("android_gynoid", "male", [
    { status: "optimal", max: 1 },
    { status: "suboptimal", min: 1 },
  ]),
  row("android_gynoid", "female", [
    { status: "optimal", max: 0.8 },
    { status: "suboptimal", min: 0.8 },
  ]),
  ...(["spine_z", "hip_z_left", "hip_z_right"] as const).map((metricKey) =>
    row(metricKey, "any", [
      { status: "out_of_range", max: -2 },
      { status: "optimal", min: -2 },
    ])
  ),
  ...(["spine_t", "hip_t_left", "hip_t_right"] as const).map((metricKey) =>
    row(metricKey, "any", [
      { status: "out_of_range", max: -2.5 },
      { status: "suboptimal", min: -2.5, max: -1 },
      { status: "optimal", min: -1 },
    ])
  ),
];

function row(metricKey: string, sex: DexaSpecSex | "any", segments: DexaSpecSegment[]): DexaRangeRow {
  return { metricKey, sex, ageMin: 18, ageMax: 120, segments };
}

export function pickRange(
  rows: readonly DexaRangeRow[],
  metricKey: string,
  sex: DexaSpecSex | null,
  ageYears: number | null
): DexaRangeRow | null {
  const age = ageYears ?? 40;
  const matches = rows.filter(
    (entry) =>
      entry.metricKey === metricKey &&
      age >= entry.ageMin &&
      age <= entry.ageMax &&
      (entry.sex === "any" || entry.sex === sex)
  );
  return matches.find((entry) => entry.sex === sex) ?? matches.find((entry) => entry.sex === "any") ?? null;
}

/**
 * Lower bounds are inclusive. Upper bounds are exclusive, except the first
 * segment includes its max so closed cut-offs such as t-score ≤ -2.5 stay out of range.
 */
export function statusFromSegments(value: number, segments: readonly DexaSpecSegment[]): DexaSpecStatus | null {
  if (segments.length === 0) return null;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const first = index === 0;
    const last = index === segments.length - 1;
    const aboveMin = segment.min === undefined || value >= segment.min;
    const belowMax =
      segment.max === undefined || value < segment.max || ((first || last) && value <= segment.max);
    if (aboveMin && belowMax) return segment.status;
  }
  return value < (segments[0].min ?? segments[0].max ?? value) ? segments[0].status : segments[segments.length - 1].status;
}

export function displayBounds(segments: readonly DexaSpecSegment[]): { min: number; max: number } {
  const lows = segments.map((segment) => segment.min).filter((value): value is number => value !== undefined);
  const highs = segments.map((segment) => segment.max).filter((value): value is number => value !== undefined);
  const min = lows.length ? Math.min(...lows) : (highs[0] ?? 0) - 2;
  const max = highs.length ? Math.max(...highs) : (lows[lows.length - 1] ?? 0) + 2;
  const pad = Math.max((max - min) * 0.12, 0.4);
  return { min: min - (lows.length ? 0 : pad), max: max + (highs.length ? 0 : pad) };
}

function segmentBounds(
  segment: DexaSpecSegment,
  index: number,
  segments: readonly DexaSpecSegment[]
): { min: number; max: number } {
  const display = displayBounds(segments);
  const min = segment.min ?? (index === 0 ? display.min : segments[index - 1]?.max ?? display.min);
  const max = segment.max ?? (index === segments.length - 1 ? display.max : segments[index + 1]?.min ?? display.max);
  return { min, max: max > min ? max : min + 0.4 };
}

/** Place the marker inside the segment that holds the value, then clamp to the bar ends. */
export function markerPercent(value: number, segments: readonly DexaSpecSegment[]): number {
  if (segments.length === 0) return 0;
  const status = statusFromSegments(value, segments);
  let index = segments.findIndex((segment, position) => {
    const { min, max } = segmentBounds(segment, position, segments);
    return status === segment.status && value >= min - 1e-9 && value <= max + 1e-9;
  });
  if (index < 0) index = status ? segments.findIndex((segment) => segment.status === status) : 0;
  if (index < 0) index = 0;
  const { min, max } = segmentBounds(segments[index], index, segments);
  const t = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return ((index + t) / segments.length) * 100;
}

function formatBound(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

/** Member-facing optimal band, such as "Optimal 9 kg/m² or above". */
export function optimalRangeLabel(
  segments: readonly DexaSpecSegment[],
  unit: string,
  metricKey?: string
): string | null {
  const optimal = segments.find((segment) => segment.status === "optimal");
  if (!optimal) return null;
  const zScore = unit === "z-score" || Boolean(metricKey && (metricKey.endsWith("_z") || metricKey.includes("_z_")));
  const unitless = unit === "ratio" || unit === "t-score" || zScore;
  const prefix = zScore ? "Within expected range for age" : "Optimal";
  const suffix = unit && !unitless ? ` ${unit}` : "";
  if (optimal.min !== undefined && optimal.max !== undefined) {
    return `${prefix} ${formatBound(optimal.min)}–${formatBound(optimal.max)}${suffix}`;
  }
  if (optimal.min !== undefined) {
    return zScore
      ? `Within expected range for age: ${formatBound(optimal.min)} or above`
      : `Optimal ${formatBound(optimal.min)}${suffix} or above`;
  }
  if (optimal.max !== undefined) return `${prefix} ${formatBound(optimal.max)}${suffix} or below`;
  return null;
}

export function statusLabel(status: DexaSpecStatus, metricKey?: string): string {
  if (status === "optimal" && metricKey && (metricKey.endsWith("_z") || metricKey.includes("_z_"))) {
    return "Within expected range";
  }
  if (status === "optimal") return "Optimal";
  if (status === "suboptimal") return "Suboptimal";
  return "Out of range";
}

export function statusWording(status: DexaSpecStatus, value: number, segments: readonly DexaSpecSegment[]): string {
  if (status === "optimal") return "optimal";
  const optimal = segments.find((segment) => segment.status === "optimal");
  const high = optimal?.max !== undefined ? value >= optimal.max : optimal?.min !== undefined ? value > optimal.min : true;
  if (status === "suboptimal") return high ? "slightly high" : "slightly low";
  return high ? "high" : "low";
}
