/**
 * A VALD test report as it sits on a member's file.
 * The report is a set of tiles, one for each test and measure, as the provider's PDF prints them.
 * No imports, so the server, the import dialog and the tests share one shape and one set of checks.
 * The person's name, their birth date and the clinic's details are never part of it.
 */

export type ValdSide = "left" | "right";

/** One printed result. */
export interface ValdReading {
  value: number;
  /** Decimal places as printed, so 34.43 and 1942 show as they do on the report. */
  decimals: number;
  /** Percentile printed beside the result. Null when the report gives none. */
  percentile: number | null;
}

export interface ValdAsymmetry {
  percent: number;
  decimals: number;
  /** The side the report names. Null when it shows the side only as a bar. */
  side: ValdSide | null;
}

/** The small chart on a tile: its scale and the shaded range the report draws. */
export interface ValdChart {
  min: number;
  max: number;
  /** The numbers printed down the scale, lowest first. */
  ticks: number[];
  /** The shaded range, read from the drawing. Null when the report draws none. */
  band: { low: number; high: number } | null;
}

export interface ValdTile {
  /** The test, such as "Isometric Squat Hold". */
  test: string;
  /** What was measured, such as "Max Peak Vertical Force / BM". */
  metric: string;
  unit: string | null;
  left: ValdReading | null;
  right: ValdReading | null;
  /** A result that is not for one side. */
  total: ValdReading | null;
  asymmetry: ValdAsymmetry | null;
  chart: ValdChart | null;
}

export interface ValdReportData {
  version: 1;
  /** YYYY-MM-DD printed on the report. Empty while staff must enter it. */
  reportDate: string;
  ageYears: number | null;
  tiles: ValdTile[];
}

export const MAX_VALD_TILES = 40;

export function emptyValdReport(): ValdReportData {
  return { version: 1, reportDate: "", ageYears: null, tiles: [] };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isValdDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** The day of the report as stored: midday UTC, so it reads as the same day everywhere. */
export function valdReportedAt(report: Pick<ValdReportData, "reportDate">): Date {
  return new Date(`${report.reportDate}T12:00:00.000Z`);
}

function finite(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value < min || value > max ? null : value;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return clean || null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function reading(value: unknown): ValdReading | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const number = finite(input.value, -1_000_000, 10_000_000);
  if (number === null) return null;
  const decimals = finite(input.decimals, 0, 4);
  const percentile = finite(input.percentile, 0, 100);
  return {
    value: number,
    decimals: decimals === null ? 0 : Math.round(decimals),
    percentile: percentile === null ? null : Math.round(percentile),
  };
}

function asymmetry(value: unknown): ValdAsymmetry | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const percent = finite(input.percent, 0, 999);
  if (percent === null) return null;
  const decimals = finite(input.decimals, 0, 2);
  return {
    percent,
    decimals: decimals === null ? 0 : Math.round(decimals),
    side: input.side === "left" || input.side === "right" ? input.side : null,
  };
}

function chart(value: unknown): ValdChart | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const min = finite(input.min, -1_000_000, 10_000_000);
  const max = finite(input.max, -1_000_000, 10_000_000);
  if (min === null || max === null || max <= min) return null;
  const span = max - min;
  const ticks: number[] = [];
  if (Array.isArray(input.ticks)) {
    for (const entry of input.ticks.slice(0, 12)) {
      const tick = finite(entry, min - span * 0.01, max + span * 0.01);
      if (tick === null || (ticks.length > 0 && tick <= ticks[ticks.length - 1])) return null;
      ticks.push(tick);
    }
  }
  if (ticks.length < 2) return null;
  const bandInput = record(input.band);
  const low = finite(bandInput.low, -1_000_000, 10_000_000);
  const high = finite(bandInput.high, -1_000_000, 10_000_000);
  return { min, max, ticks, band: low !== null && high !== null && high > low ? { low, high } : null };
}

function tile(value: unknown): ValdTile | null {
  const input = record(value);
  const test = text(input.test, 80);
  if (!test) return null;
  const built: ValdTile = {
    test,
    metric: text(input.metric, 100) ?? "",
    unit: text(input.unit, 12),
    left: reading(input.left),
    right: reading(input.right),
    total: reading(input.total),
    asymmetry: asymmetry(input.asymmetry),
    chart: chart(input.chart),
  };
  return built.left || built.right || built.total ? built : null;
}

export type ValdReportCheck = { ok: true; report: ValdReportData } | { ok: false; error: string };

/**
 * Rebuild a report from something untrusted, keeping only the fields we know.
 * Refuses a report with no date, no results, or a tile that has no test name or no result.
 */
export function checkValdReport(input: unknown, today: Date = new Date()): ValdReportCheck {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "That report could not be read" };
  }
  const source = input as Record<string, unknown>;
  if (!isValdDayKey(source.reportDate)) return { ok: false, error: "Enter the report date" };
  const tomorrow = new Date(today.getTime() + 86_400_000).toISOString().slice(0, 10);
  if (source.reportDate > tomorrow) return { ok: false, error: "The report date cannot be in the future" };

  const tiles: ValdTile[] = [];
  const list = Array.isArray(source.tiles) ? source.tiles : [];
  if (list.length > MAX_VALD_TILES) {
    return { ok: false, error: "That report has more results than one report can hold" };
  }
  for (const entry of list) {
    const built = tile(entry);
    if (!built) return { ok: false, error: "That report did not read cleanly, so it was not saved" };
    tiles.push(built);
  }
  if (tiles.length === 0) return { ok: false, error: "That report has no results to save" };

  const age = finite(source.ageYears, 0, 120);
  return {
    ok: true,
    report: {
      version: 1,
      reportDate: source.reportDate,
      ageYears: age === null ? null : Math.round(age),
      tiles,
    },
  };
}

/**
 * The lowest and highest asymmetry the printed left and right results allow.
 * Asymmetry is the gap between the sides as a share of the higher side. The report works it out
 * from unrounded numbers, so the printed results give a small range, not one number.
 */
export function valdAsymmetryRange(left: ValdReading, right: ValdReading): { low: number; high: number } | null {
  const hi = left.value >= right.value ? left : right;
  const lo = left.value >= right.value ? right : left;
  if (hi.value <= 0 || lo.value < 0) return null;
  const hiStep = 0.5 / 10 ** hi.decimals;
  const loStep = 0.5 / 10 ** lo.decimals;
  const share = (high: number, low: number) => (high <= 0 ? 0 : Math.max(0, ((high - low) / high) * 100));
  return {
    low: share(hi.value - hiStep, lo.value + loStep),
    high: share(hi.value + hiStep, Math.max(0, lo.value - loStep)),
  };
}
