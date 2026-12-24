/**
 * One DEXA scan as the scan provider printed it.
 * Every number here comes from the provider's report and is confirmed by staff before it is saved.
 * Nothing in this file grades a result. Bands and risk labels are kept only when the report printed them.
 */

export const DEXA_REGIONS = [
  "left_arm",
  "right_arm",
  "left_ribs",
  "right_ribs",
  "t_spine",
  "l_spine",
  "pelvis",
  "trunk",
  "left_leg",
  "right_leg",
  "subtotal",
  "head",
  "total",
  "android",
  "gynoid",
] as const;

export type DexaRegion = (typeof DEXA_REGIONS)[number];

export const DEXA_REGION_LABEL: Record<DexaRegion, string> = {
  left_arm: "Left arm",
  right_arm: "Right arm",
  left_ribs: "Left ribs",
  right_ribs: "Right ribs",
  t_spine: "Thoracic spine",
  l_spine: "Lumbar spine",
  pelvis: "Pelvis",
  trunk: "Trunk",
  left_leg: "Left leg",
  right_leg: "Right leg",
  subtotal: "Subtotal",
  head: "Head",
  total: "Total",
  android: "Android",
  gynoid: "Gynoid",
};

/** Rows the reports print in bold or set apart from the body regions. */
export const DEXA_SUMMARY_REGIONS: ReadonlySet<DexaRegion> = new Set(["subtotal", "total"]);

export type DexaIndexGroup = "body" | "distribution" | "visceral" | "lean";

export const DEXA_INDEX_GROUP_LABEL: Record<DexaIndexGroup, string> = {
  body: "Body",
  distribution: "Fat distribution",
  visceral: "Visceral and subcutaneous fat",
  lean: "Lean tissue and bone",
};

export const DEXA_INDICES = [
  { key: "totalMassKg", label: "Total body weight", unit: "kg", group: "body" },
  { key: "bmi", label: "Body mass index (BMI)", unit: "kg/m²", group: "body" },
  { key: "metabolicRateKcal", label: "Metabolic rate at rest", unit: "kcal/day", group: "body" },
  { key: "percentFat", label: "Total body fat", unit: "%", group: "body" },
  { key: "fatMassIndex", label: "Fat mass / height² (FMI)", unit: "kg/m²", group: "distribution" },
  { key: "androidGynoidRatio", label: "Android / gynoid fat ratio", unit: "", group: "distribution" },
  { key: "trunkLegsFatRatio", label: "Trunk / legs % fat ratio", unit: "", group: "distribution" },
  { key: "trunkLimbFatMassRatio", label: "Trunk / limb fat mass ratio", unit: "", group: "distribution" },
  { key: "vatAreaCm2", label: "Visceral fat area", unit: "cm²", group: "visceral" },
  { key: "vatMassG", label: "Visceral fat mass", unit: "g", group: "visceral" },
  { key: "vatVolumeCm3", label: "Visceral fat volume", unit: "cm³", group: "visceral" },
  { key: "satAreaCm2", label: "Subcutaneous fat area", unit: "cm²", group: "visceral" },
  { key: "percentLean", label: "Total body lean", unit: "%", group: "lean" },
  { key: "leanMassIndex", label: "Lean mass / height²", unit: "kg/m²", group: "lean" },
  { key: "appendicularLeanIndex", label: "Appendicular lean mass / height²", unit: "kg/m²", group: "lean" },
  { key: "percentBone", label: "Total body bone", unit: "%", group: "lean" },
  { key: "bmcHeightIndex", label: "Bone mineral content / height²", unit: "", group: "lean" },
  { key: "totalBmd", label: "Total body bone mineral density", unit: "g/cm²", group: "lean" },
] as const satisfies ReadonlyArray<{ key: string; label: string; unit: string; group: DexaIndexGroup }>;

export type DexaIndexKey = (typeof DEXA_INDICES)[number]["key"];

export const DEXA_COMPOSITION_COLUMNS = [
  { key: "percentFat", label: "Fat", unit: "%" },
  { key: "tissueG", label: "Tissue", unit: "g" },
  { key: "tissueAreaCm2", label: "Tissue area", unit: "cm²" },
  { key: "fatG", label: "Fat", unit: "g" },
  { key: "leanG", label: "Lean", unit: "g" },
  { key: "bmcG", label: "Bone mineral", unit: "g" },
  { key: "bmcAreaCm2", label: "Bone area", unit: "cm²" },
  { key: "leanPlusBmcG", label: "Lean + bone", unit: "g" },
  { key: "totalMassKg", label: "Total mass", unit: "kg" },
  { key: "totalMassG", label: "Total mass", unit: "g" },
  { key: "percentFatYoungNormal", label: "Fat percentile, young normal", unit: "" },
  { key: "percentFatAgeMatched", label: "Fat percentile, age matched", unit: "" },
] as const;

export type DexaCompositionKey = (typeof DEXA_COMPOSITION_COLUMNS)[number]["key"];

export type DexaCompositionRow = { region: DexaRegion } & Record<DexaCompositionKey, number | null>;

export interface DexaBoneRow {
  region: DexaRegion;
  /** Bone mineral density, g/cm². */
  bmd: number | null;
  /** Bone mineral content, g. */
  bmcG: number | null;
  areaCm2: number | null;
}

/** A line from the trend table a report printed for this or an earlier scan. */
export interface DexaHistoryRow {
  scanDate: string;
  ageYears: number | null;
  totalMassG: number | null;
  /** Lean tissue plus bone mineral. */
  fatFreeG: number | null;
  leanG: number | null;
  fatG: number | null;
  percentFat: number | null;
  bmd: number | null;
  tScore: number | null;
}

export interface DexaPercentile {
  youngNormal: number | null;
  ageMatched: number | null;
}

export interface DexaReportData {
  version: 1;
  format: "medix-dr" | "hologic";
  provider: string | null;
  device: string | null;
  software: string | null;
  /** YYYY-MM-DD. Empty while staff still have to enter it. */
  scanDate: string;
  analysisDate: string | null;
  ageYears: number | null;
  sex: "female" | "male" | null;
  heightCm: number | null;
  weightKg: number | null;
  indices: Record<DexaIndexKey, number | null>;
  /** Percentiles the report printed beside an index. */
  percentiles: Partial<Record<DexaIndexKey, DexaPercentile>>;
  composition: DexaCompositionRow[];
  bone: DexaBoneRow[];
  boneSummary: {
    tScore: number | null;
    tScorePercent: number | null;
    zScore: number | null;
    zScorePercent: number | null;
  };
  /** Diagnostic spine and hip scores when the scan printed them. Whole-body scores stay in boneSummary. */
  diagnosticBone?: {
    spineTScore: number | null;
    spineZScore: number | null;
    hipLeftTScore: number | null;
    hipLeftZScore: number | null;
    hipRightTScore: number | null;
    hipRightZScore: number | null;
  };
  /** The fat mass index scale as the report drew it. */
  fmiScale: { stops: number[]; labels: string[] } | null;
  /** Wording the provider printed. Shown as theirs, never as Sanative's assessment. */
  printed: {
    bodyFatRecommended: string | null;
    vatRisk: string | null;
    comments: string | null;
    macros: {
      proteinG: number | null;
      carbohydrateG: number | null;
      fatG: number | null;
      kcalPerDay: number | null;
    } | null;
  };
  history: DexaHistoryRow[];
  /** Footnotes from the report, such as the reference population. */
  notes: string[];
}

export function emptyIndices(): Record<DexaIndexKey, number | null> {
  const indices = {} as Record<DexaIndexKey, number | null>;
  for (const index of DEXA_INDICES) indices[index.key] = null;
  return indices;
}

export function emptyCompositionRow(region: DexaRegion): DexaCompositionRow {
  const row = { region } as DexaCompositionRow;
  for (const column of DEXA_COMPOSITION_COLUMNS) row[column.key] = null;
  return row;
}

export function emptyHistoryRow(scanDate: string): DexaHistoryRow {
  return {
    scanDate,
    ageYears: null,
    totalMassG: null,
    fatFreeG: null,
    leanG: null,
    fatG: null,
    percentFat: null,
    bmd: null,
    tScore: null,
  };
}

export function emptyDexaReport(format: DexaReportData["format"]): DexaReportData {
  return {
    version: 1,
    format,
    provider: null,
    device: null,
    software: null,
    scanDate: "",
    analysisDate: null,
    ageYears: null,
    sex: null,
    heightCm: null,
    weightKg: null,
    indices: emptyIndices(),
    percentiles: {},
    composition: [],
    bone: [],
    boneSummary: { tScore: null, tScorePercent: null, zScore: null, zScorePercent: null },
    diagnosticBone: {
      spineTScore: null,
      spineZScore: null,
      hipLeftTScore: null,
      hipLeftZScore: null,
      hipRightTScore: null,
      hipRightZScore: null,
    },
    fmiScale: null,
    printed: { bodyFatRecommended: null, vatRisk: null, comments: null, macros: null },
    history: [],
    notes: [],
  };
}

/* ------------------------------------------------------------------ */
/* Checking a report before it is stored                               */
/* ------------------------------------------------------------------ */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function finite(value: unknown, min = -1e7, max = 1e7): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

function short(value: unknown, max = 160): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, max) : null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function list(value: unknown, max: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, max) : [];
}

function region(value: unknown): DexaRegion | null {
  return typeof value === "string" && (DEXA_REGIONS as readonly string[]).includes(value)
    ? (value as DexaRegion)
    : null;
}

export type DexaReportCheck =
  | { ok: true; report: DexaReportData }
  | { ok: false; error: string };

/**
 * Rebuild a report from untrusted input, keeping only known fields.
 * The scan date and at least one table of numbers are required.
 */
export function checkDexaReport(input: unknown): DexaReportCheck {
  const source = record(input);
  if (source.format !== "medix-dr" && source.format !== "hologic") {
    return { ok: false, error: "That report could not be read" };
  }
  if (!isDayKey(source.scanDate)) {
    return { ok: false, error: "Enter the scan date" };
  }
  if (source.scanDate > new Date().toISOString().slice(0, 10)) {
    return { ok: false, error: "The scan date cannot be in the future" };
  }

  const report = emptyDexaReport(source.format);
  report.scanDate = source.scanDate;
  report.provider = short(source.provider, 120);
  report.device = short(source.device, 120);
  report.software = short(source.software, 60);
  report.analysisDate = isDayKey(source.analysisDate) ? source.analysisDate : null;
  report.ageYears = finite(source.ageYears, 0, 130);
  report.sex = source.sex === "female" || source.sex === "male" ? source.sex : null;
  report.heightCm = finite(source.heightCm, 30, 260);
  report.weightKg = finite(source.weightKg, 2, 500);

  const indices = record(source.indices);
  for (const index of DEXA_INDICES) report.indices[index.key] = finite(indices[index.key], 0);

  const percentiles = record(source.percentiles);
  for (const index of DEXA_INDICES) {
    const entry = record(percentiles[index.key]);
    const youngNormal = finite(entry.youngNormal, 0, 100);
    const ageMatched = finite(entry.ageMatched, 0, 100);
    if (youngNormal !== null || ageMatched !== null) {
      report.percentiles[index.key] = { youngNormal, ageMatched };
    }
  }

  const seenComposition = new Set<DexaRegion>();
  for (const item of list(source.composition, DEXA_REGIONS.length)) {
    const entry = record(item);
    const id = region(entry.region);
    if (!id || seenComposition.has(id)) continue;
    seenComposition.add(id);
    const row = emptyCompositionRow(id);
    for (const column of DEXA_COMPOSITION_COLUMNS) row[column.key] = finite(entry[column.key], 0);
    report.composition.push(row);
  }

  const seenBone = new Set<DexaRegion>();
  for (const item of list(source.bone, DEXA_REGIONS.length)) {
    const entry = record(item);
    const id = region(entry.region);
    if (!id || seenBone.has(id)) continue;
    seenBone.add(id);
    report.bone.push({
      region: id,
      bmd: finite(entry.bmd, 0, 10),
      bmcG: finite(entry.bmcG, 0),
      areaCm2: finite(entry.areaCm2, 0),
    });
  }

  const boneSummary = record(source.boneSummary);
  report.boneSummary = {
    tScore: finite(boneSummary.tScore, -15, 15),
    tScorePercent: finite(boneSummary.tScorePercent, 0, 500),
    zScore: finite(boneSummary.zScore, -15, 15),
    zScorePercent: finite(boneSummary.zScorePercent, 0, 500),
  };

  const diagnostic = record(source.diagnosticBone);
  report.diagnosticBone = {
    spineTScore: finite(diagnostic.spineTScore, -15, 15),
    spineZScore: finite(diagnostic.spineZScore, -15, 15),
    hipLeftTScore: finite(diagnostic.hipLeftTScore, -15, 15),
    hipLeftZScore: finite(diagnostic.hipLeftZScore, -15, 15),
    hipRightTScore: finite(diagnostic.hipRightTScore, -15, 15),
    hipRightZScore: finite(diagnostic.hipRightZScore, -15, 15),
  };

  const scale = record(source.fmiScale);
  const stops = list(scale.stops, 12)
    .map((stop) => finite(stop, 0, 200))
    .filter((stop): stop is number => stop !== null);
  const labels = list(scale.labels, 12)
    .map((label) => short(label, 40))
    .filter((label): label is string => label !== null);
  const ascending = stops.every((stop, index) => index === 0 || stop > stops[index - 1]);
  if (stops.length >= 2 && ascending && labels.length === stops.length - 1) {
    report.fmiScale = { stops, labels };
  }

  const printed = record(source.printed);
  const macros = record(printed.macros);
  const macroValues = {
    proteinG: finite(macros.proteinG, 0, 5000),
    carbohydrateG: finite(macros.carbohydrateG, 0, 5000),
    fatG: finite(macros.fatG, 0, 5000),
    kcalPerDay: finite(macros.kcalPerDay, 0, 20000),
  };
  report.printed = {
    bodyFatRecommended: short(printed.bodyFatRecommended, 60),
    vatRisk: short(printed.vatRisk, 60),
    comments: short(printed.comments, 600),
    macros: Object.values(macroValues).some((value) => value !== null) ? macroValues : null,
  };

  const seenHistory = new Set<string>();
  for (const item of list(source.history, 40)) {
    const entry = record(item);
    if (!isDayKey(entry.scanDate) || seenHistory.has(entry.scanDate)) continue;
    seenHistory.add(entry.scanDate);
    report.history.push({
      scanDate: entry.scanDate,
      ageYears: finite(entry.ageYears, 0, 130),
      totalMassG: finite(entry.totalMassG, 0),
      fatFreeG: finite(entry.fatFreeG, 0),
      leanG: finite(entry.leanG, 0),
      fatG: finite(entry.fatG, 0),
      percentFat: finite(entry.percentFat, 0, 100),
      bmd: finite(entry.bmd, 0, 10),
      tScore: finite(entry.tScore, -15, 15),
    });
  }

  report.notes = list(source.notes, 12)
    .map((note) => short(note, 240))
    .filter((note): note is string => note !== null);

  const hasNumbers =
    report.composition.length > 0 ||
    report.bone.length > 0 ||
    report.history.length > 0 ||
    Object.values(report.indices).some((value) => value !== null);
  if (!hasNumbers) return { ok: false, error: "That report has no results to save" };
  if (dexaReadingProblems(report).length > 0) {
    return { ok: false, error: "That report did not read cleanly, so it was not saved" };
  }

  return { ok: true, report };
}

/* ------------------------------------------------------------------ */
/* Did the report read cleanly                                         */
/* ------------------------------------------------------------------ */

function near(a: number, b: number, relative: number, absolute: number): boolean {
  return Math.abs(a - b) <= Math.max(absolute, Math.abs(b) * relative);
}

/**
 * Arithmetic the scanner's own tables always satisfy: parts add up to totals,
 * fat percentage matches fat over mass, and density matches mineral over area.
 * A row that breaks these was read from the wrong place, so the report must not be saved.
 */
export function dexaReadingProblems(report: DexaReportData): string[] {
  const problems: string[] = [];
  const flag = (table: string, region: DexaRegion, what: string) =>
    problems.push(`${table}, ${DEXA_REGION_LABEL[region]}: ${what}.`);

  for (const row of report.composition) {
    const table = "Body composition";
    if (row.percentFat !== null && (row.percentFat <= 0 || row.percentFat >= 100)) {
      flag(table, row.region, "the fat percentage is out of range");
      continue;
    }
    if (row.tissueG !== null && row.fatG !== null && row.leanG !== null) {
      if (!near(row.fatG + row.leanG, row.tissueG, 0.01, 2)) {
        flag(table, row.region, "fat and lean do not add up to the tissue mass");
        continue;
      }
    }
    if (row.leanPlusBmcG !== null && row.fatG !== null && row.totalMassG !== null) {
      if (!near(row.fatG + row.leanPlusBmcG, row.totalMassG, 0.01, 2)) {
        flag(table, row.region, "fat and lean do not add up to the total mass");
        continue;
      }
    }
    if (row.leanG !== null && row.bmcG !== null && row.leanPlusBmcG !== null) {
      if (!near(row.leanG + row.bmcG, row.leanPlusBmcG, 0.01, 2)) {
        flag(table, row.region, "lean and bone do not add up");
        continue;
      }
    }
    if (row.tissueG !== null && row.bmcG !== null && row.totalMassKg !== null) {
      if (!near((row.tissueG + row.bmcG) / 1000, row.totalMassKg, 0.01, 0.06)) {
        flag(table, row.region, "tissue and bone do not add up to the total mass");
        continue;
      }
    }
    const mass = row.tissueG ?? row.totalMassG;
    if (row.percentFat !== null && row.fatG !== null && mass !== null && mass > 0) {
      if (Math.abs((row.fatG / mass) * 100 - row.percentFat) > 0.6) {
        flag(table, row.region, "the fat percentage does not match the fat mass");
      }
    }
  }

  const part = (id: DexaRegion) => report.composition.find((row) => row.region === id)?.fatG ?? null;
  const subtotal = part("subtotal");
  const head = part("head");
  const total = part("total");
  if (subtotal !== null && head !== null && total !== null && !near(subtotal + head, total, 0.01, 2)) {
    problems.push("Body composition: subtotal and head do not add up to the total.");
  }

  for (const row of report.bone) {
    if (row.bmd === null || row.bmcG === null || row.areaCm2 === null || row.areaCm2 <= 0) continue;
    if (!near(row.bmcG / row.areaCm2, row.bmd, 0.02, 0.005)) {
      flag("Bone", row.region, "density does not match mineral content over area");
    }
  }

  return problems;
}

/* ------------------------------------------------------------------ */
/* Totals and change between scans                                     */
/* ------------------------------------------------------------------ */

export const DEXA_TREND_METRICS = [
  { key: "totalMassG", label: "Total mass", unit: "g", decimals: 0 },
  { key: "fatFreeG", label: "Fat free mass", unit: "g", decimals: 0 },
  { key: "leanG", label: "Lean mass", unit: "g", decimals: 0 },
  { key: "fatG", label: "Fat mass", unit: "g", decimals: 0 },
  { key: "percentFat", label: "Total body fat", unit: "%", decimals: 1 },
  { key: "bmd", label: "Total body bone mineral density", unit: "g/cm²", decimals: 3 },
] as const;

export type DexaTrendKey = (typeof DEXA_TREND_METRICS)[number]["key"];

/** The whole-body totals of one scan, in the units the trend tables use. */
export function dexaScanTotals(report: DexaReportData): DexaHistoryRow {
  const total = report.composition.find((row) => row.region === "total") ?? null;
  const boneTotal = report.bone.find((row) => row.region === "total") ?? null;
  const row = emptyHistoryRow(report.scanDate);
  row.ageYears = report.ageYears;
  row.totalMassG =
    report.indices.totalMassKg !== null
      ? Math.round(report.indices.totalMassKg * 1000)
      : (total?.totalMassG ?? null);
  row.fatG = total?.fatG ?? null;
  row.leanG = total?.leanG ?? null;
  row.fatFreeG =
    total?.leanPlusBmcG ??
    (total && total.leanG !== null && total.bmcG !== null ? total.leanG + total.bmcG : null);
  row.percentFat = report.indices.percentFat ?? total?.percentFat ?? null;
  row.bmd = boneTotal?.bmd ?? report.indices.totalBmd;
  row.tScore = report.boneSummary.tScore;
  return row;
}

export interface DexaTrendRow {
  scanDate: string;
  ageYears: number | null;
  value: number;
  /** Change since the scan before this one. Null on the first scan. */
  changePrevious: number | null;
  changePreviousPercent: number | null;
  /** Change since the first scan on file. Null on the first scan. */
  changeFirst: number | null;
  changeFirstPercent: number | null;
}

export interface DexaTrendSeries {
  key: DexaTrendKey;
  label: string;
  unit: string;
  decimals: number;
  /** Newest scan first, as the reports print it. */
  rows: DexaTrendRow[];
}

function percentChange(from: number, to: number): number | null {
  if (from === 0) return null;
  return ((to - from) / from) * 100;
}

/**
 * Change between scans, from the scans on file plus the earlier scans a report printed.
 * A scan on file wins over a printed line for the same day. A measure needs two scans to appear.
 */
export function buildDexaTrends(reports: readonly DexaReportData[]): DexaTrendSeries[] {
  const byDate = new Map<string, DexaHistoryRow>();
  const merge = (incoming: DexaHistoryRow, wins: boolean) => {
    if (!isDayKey(incoming.scanDate)) return;
    const current = byDate.get(incoming.scanDate) ?? emptyHistoryRow(incoming.scanDate);
    const next = { ...current };
    for (const key of Object.keys(incoming) as Array<keyof DexaHistoryRow>) {
      if (key === "scanDate") continue;
      const value = incoming[key];
      if (value === null) continue;
      if (wins || next[key] === null) next[key] = value;
    }
    byDate.set(incoming.scanDate, next);
  };

  const ordered = [...reports].sort((a, b) => a.scanDate.localeCompare(b.scanDate));
  for (const report of ordered) for (const row of report.history) merge(row, false);
  for (const report of ordered) merge(dexaScanTotals(report), true);

  const points = [...byDate.values()].sort((a, b) => a.scanDate.localeCompare(b.scanDate));
  const series: DexaTrendSeries[] = [];
  for (const metric of DEXA_TREND_METRICS) {
    const measured = points.filter((point) => point[metric.key] !== null);
    if (measured.length < 2) continue;
    const first = measured[0][metric.key] as number;
    const rows = measured.map((point, index): DexaTrendRow => {
      const value = point[metric.key] as number;
      const previous = index > 0 ? (measured[index - 1][metric.key] as number) : null;
      return {
        scanDate: point.scanDate,
        ageYears: point.ageYears,
        value,
        changePrevious: previous === null ? null : value - previous,
        changePreviousPercent: previous === null ? null : percentChange(previous, value),
        changeFirst: index === 0 ? null : value - first,
        changeFirstPercent: index === 0 ? null : percentChange(first, value),
      };
    });
    series.push({
      key: metric.key,
      label: metric.label,
      unit: metric.unit,
      decimals: metric.decimals,
      rows: rows.reverse(),
    });
  }
  return series;
}
