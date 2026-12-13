/**
 * Pure history, sparkline and trend-chart geometry for biomarkers.
 *
 * Every historical point is evaluated through the single status engine so
 * sparklines, history charts and past-result cards always agree with the
 * current badge and range bar.
 */

import { evaluateMarker } from "@/lib/biomarkers/status";
import type { MemberStatus, RangeSegment } from "@/lib/biomarkers/status";
import { SHORT_MONTHS } from "@/lib/portal/date-labels";

export interface RawHistoryPoint {
  id?: string;
  value: number;
  testedAt: string | Date;
}

export interface EvaluatedHistoryPoint {
  id: string;
  /** ISO date or timestamp string. */
  testedAt: string;
  /** YYYY-MM-DD in UTC. */
  dateKey: string;
  /** "Nov 2026" */
  monthYear: string;
  /** "24 Nov 2026" */
  dateLabel: string;
  /** Normalised numeric value from the status engine. */
  value: number;
  unit: string;
  status: MemberStatus;
}

export interface SparklineModel {
  points: { x: number; y: number; value: number; status: MemberStatus }[];
  polyline: string;
  latestStatus: MemberStatus;
  /** True when there are at least two points to draw a line. */
  hasLine: boolean;
}

export interface ChartBand {
  status: MemberStatus;
  yTop: number;
  height: number;
}

export interface ChartThreshold {
  value: number;
  y: number;
}

export interface HistoryChartModel {
  width: number;
  height: number;
  padX: number;
  padY: number;
  minY: number;
  maxY: number;
  bands: ChartBand[];
  thresholds: ChartThreshold[];
  points: {
    id: string;
    x: number;
    y: number;
    value: number;
    status: MemberStatus;
    monthYear: string;
    dateLabel: string;
  }[];
  polyline: string;
  isBaseline: boolean;
}

function toDate(input: string | Date): Date | null {
  const d = input instanceof Date ? input : new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Nov 2026" from an ISO date/timestamp, using the fixed month table. */
export function formatMonthYearShort(input: string | Date | null | undefined): string {
  if (!input) return "";
  const d = toDate(input);
  if (!d) return "";
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "24 Nov 2026" from an ISO date/timestamp, using the fixed month table. */
export function formatDayMonthYear(input: string | Date | null | undefined): string {
  if (!input) return "";
  const d = toDate(input);
  if (!d) return "";
  return `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function utcDateKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Evaluate and sort a marker's history oldest-first, deduplicating readings
 * taken on the same UTC day (keeping the latest reading for that day).
 */
export function buildEvaluatedHistory(
  biomarkerId: string,
  rawPoints: readonly RawHistoryPoint[],
  gender: "male" | "female"
): EvaluatedHistoryPoint[] {
  const byDay = new Map<string, { at: number; point: EvaluatedHistoryPoint }>();

  for (let i = 0; i < rawPoints.length; i++) {
    const raw = rawPoints[i];
    if (!Number.isFinite(raw.value)) continue;
    const d = toDate(raw.testedAt);
    if (!d) continue;
    const dateKey = utcDateKey(d);
    const at = d.getTime();
    const existing = byDay.get(dateKey);
    if (existing && existing.at > at) continue;

    const evaluated = evaluateMarker(biomarkerId, raw.value, gender);
    byDay.set(dateKey, {
      at,
      point: {
        id: raw.id || `${biomarkerId}:${dateKey}`,
        testedAt: d.toISOString(),
        dateKey,
        monthYear: formatMonthYearShort(d),
        dateLabel: formatDayMonthYear(d),
        value: evaluated.value,
        unit: evaluated.unit,
        status: evaluated.status,
      },
    });
  }

  return Array.from(byDay.values())
    .sort((a, b) => a.at - b.at)
    .map((entry) => entry.point);
}

/** Build SVG coordinates for a compact inline sparkline. */
export function buildSparkline(
  points: readonly Pick<EvaluatedHistoryPoint, "value" | "status">[],
  width = 72,
  height = 24,
  pad = 3
): SparklineModel | null {
  if (points.length === 0) return null;

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const innerW = Math.max(1, width - pad * 2);
  const innerH = Math.max(1, height - pad * 2);

  const mapped = points.map((p, index) => {
    const x =
      points.length === 1
        ? width / 2
        : pad + (index / (points.length - 1)) * innerW;
    const y =
      span === 0
        ? height / 2
        : pad + (1 - (p.value - min) / span) * innerH;
    return {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      value: p.value,
      status: p.status,
    };
  });

  return {
    points: mapped,
    polyline: mapped.map((p) => `${p.x},${p.y}`).join(" "),
    latestStatus: points[points.length - 1].status,
    hasLine: points.length >= 2,
  };
}

/**
 * Build an SVG line chart model for the biomarker drawer, with shaded range
 * bands and threshold lines behind the member's readings.
 */
export function buildHistoryChart(
  points: readonly EvaluatedHistoryPoint[],
  segments: readonly RangeSegment[],
  width = 480,
  height = 176
): HistoryChartModel | null {
  if (points.length === 0) return null;

  const padX = 44;
  const padY = 18;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);

  // Collect all finite thresholds from segments.
  const thresholdSet = new Set<number>();
  for (const seg of segments) {
    if (seg.min !== undefined && Number.isFinite(seg.min)) thresholdSet.add(seg.min);
    if (seg.max !== undefined && Number.isFinite(seg.max)) thresholdSet.add(seg.max);
  }
  const thresholdValues = Array.from(thresholdSet).sort((a, b) => a - b);

  // Domain covers both the member's values and the finite thresholds.
  const allY = [...points.map((p) => p.value), ...thresholdValues];
  let rawMin = Math.min(...allY);
  let rawMax = Math.max(...allY);
  if (rawMin === rawMax) {
    const margin = rawMin === 0 ? 1 : Math.abs(rawMin) * 0.2;
    rawMin -= margin;
    rawMax += margin;
  } else {
    const margin = (rawMax - rawMin) * 0.14;
    rawMin -= margin;
    rawMax += margin;
  }

  const yFor = (val: number) => {
    const clamped = Math.min(rawMax, Math.max(rawMin, val));
    const ratio = (clamped - rawMin) / (rawMax - rawMin);
    return Math.round((padY + (1 - ratio) * innerH) * 10) / 10;
  };

  const bands: ChartBand[] = [];
  for (const seg of segments) {
    const lo = seg.min !== undefined ? Math.max(seg.min, rawMin) : rawMin;
    const hi = seg.max !== undefined ? Math.min(seg.max, rawMax) : rawMax;
    if (hi <= lo) continue;
    const yTop = yFor(hi);
    const yBottom = yFor(lo);
    const bandHeight = Math.max(0, Math.round((yBottom - yTop) * 10) / 10);
    if (bandHeight > 0) {
      bands.push({ status: seg.status, yTop, height: bandHeight });
    }
  }

  const thresholds: ChartThreshold[] = thresholdValues
    .filter((v) => v >= rawMin && v <= rawMax)
    .map((value) => ({ value, y: yFor(value) }));

  const mappedPoints = points.map((p, index) => {
    const x =
      points.length === 1
        ? Math.round((padX + innerW / 2) * 10) / 10
        : Math.round((padX + (index / (points.length - 1)) * innerW) * 10) / 10;
    return {
      id: p.id,
      x,
      y: yFor(p.value),
      value: p.value,
      status: p.status,
      monthYear: p.monthYear,
      dateLabel: p.dateLabel,
    };
  });

  return {
    width,
    height,
    padX,
    padY,
    minY: rawMin,
    maxY: rawMax,
    bands,
    thresholds,
    points: mappedPoints,
    polyline: mappedPoints.map((p) => `${p.x},${p.y}`).join(" "),
    isBaseline: points.length === 1,
  };
}
