/**
 * Biomarker history: where each marker has been, not only where it is.
 *
 * Pure logic. One point per test day per marker, each scored by the single
 * status function, so a sparkline, a history chart and a past-result card can
 * never disagree with the badge on the latest result.
 */
import { evaluateMarker } from "@/lib/biomarkers/status/marker-status";
import { formatThreshold, spreadLabelPositions } from "@/lib/biomarkers/status/range-bar";
import type { RangeSegment } from "@/lib/biomarkers/status/segments";
import {
  STATUS_LABEL,
  isMemberStatus,
  normaliseSex,
  type MemberStatus,
  type SegmentStatus,
} from "@/lib/biomarkers/status/vocabulary";
import { dayKeyLabel, dayKeyMonthLabel, parseDayKey } from "./date-labels";
import { formatResultValue, groupResultsByTestDay, type RecordResultInput } from "./records";

export interface MarkerHistoryPoint {
  /** Test day, YYYY-MM-DD. Also the id of the record the result came from. */
  dateKey: string;
  /** Value in the marker's canonical unit. */
  value: number;
  status: MemberStatus;
}

/** Marker id to its results, oldest first. */
export type MarkerHistories = Record<string, MarkerHistoryPoint[]>;

/** Enough for a decade of quarterly tests; older results stay in Records. */
export const MARKER_HISTORY_MAX_POINTS = 40;

/**
 * Every marker's results in date order, oldest first, one per test day.
 * Uses the same grouping as Records, so a history point always has a record.
 */
export function buildMarkerHistories(
  results: readonly RecordResultInput[],
  sex: string | null | undefined
): MarkerHistories {
  const memberSex = normaliseSex(sex);
  const histories: MarkerHistories = {};
  const days = groupResultsByTestDay(results, memberSex);

  // Days arrive newest first; walk them backwards so each list is oldest first.
  for (let index = days.length - 1; index >= 0; index--) {
    const day = days[index];
    for (const result of day.results) {
      const evaluation = evaluateMarker(result.biomarkerId, result.value, memberSex);
      if (!Number.isFinite(evaluation.value)) continue;
      (histories[result.biomarkerId] ??= []).push({
        dateKey: day.dateKey,
        value: evaluation.value,
        status: evaluation.status,
      });
    }
  }

  for (const id of Object.keys(histories)) {
    const points = histories[id];
    if (points.length > MARKER_HISTORY_MAX_POINTS) {
      histories[id] = points.slice(-MARKER_HISTORY_MAX_POINTS);
    }
  }
  return histories;
}

/** Check a histories object that arrived over the network before trusting it. */
export function parseMarkerHistories(raw: unknown): MarkerHistories | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const histories: MarkerHistories = {};
  for (const [id, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) return null;
    const points: MarkerHistoryPoint[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") return null;
      const { dateKey, value, status } = item as Record<string, unknown>;
      if (typeof dateKey !== "string" || !parseDayKey(dateKey)) return null;
      if (typeof value !== "number" || !Number.isFinite(value)) return null;
      if (!isMemberStatus(status)) return null;
      points.push({ dateKey, value, status });
    }
    points.sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0));
    histories[id] = points;
  }
  return histories;
}

/**
 * A marker's history as far as one test day. A card showing the result of a
 * given day draws only what was known up to it, so its line always ends on
 * the value printed beside it.
 */
export function historyUpTo(
  points: readonly MarkerHistoryPoint[] | null | undefined,
  dateKey: string | null | undefined
): MarkerHistoryPoint[] {
  if (!points || points.length === 0) return [];
  if (!dateKey || !parseDayKey(dateKey)) return [...points];
  return points.filter((point) => point.dateKey <= dateKey);
}

/* ------------------------------------------------------------------ */
/* Words                                                               */
/* ------------------------------------------------------------------ */

/** "Nov 2026": when the latest result was taken, or empty with no results. */
export function latestResultLabel(points: readonly MarkerHistoryPoint[] | null | undefined): string {
  const latest = points?.[points.length - 1];
  return latest ? dayKeyMonthLabel(latest.dateKey) : "";
}

export interface MarkerChange {
  previous: MarkerHistoryPoint;
  latest: MarkerHistoryPoint;
  direction: "up" | "down" | "same";
  /** Size of the move, always positive, as it should be printed. */
  amountLabel: string;
  statusChanged: boolean;
}

/** The move from the previous result to the latest, or null with fewer than two. */
export function describeChange(points: readonly MarkerHistoryPoint[] | null | undefined): MarkerChange | null {
  if (!points || points.length < 2) return null;
  const latest = points[points.length - 1];
  const previous = points[points.length - 2];
  // Work from the figures as printed, so the sentence always matches the two
  // values on screen and a difference too small to print is not called a move.
  const shownLatest = Number(formatResultValue(latest.value));
  const shownPrevious = Number(formatResultValue(previous.value));
  const amountLabel = formatResultValue(Math.abs(shownLatest - shownPrevious));
  const moved = Number(amountLabel) !== 0;
  return {
    previous,
    latest,
    direction: !moved ? "same" : shownLatest > shownPrevious ? "up" : "down",
    amountLabel,
    statusChanged: latest.status !== previous.status,
  };
}

/**
 * One plain sentence about the latest move. States the direction and the
 * size, never whether it is good or bad: that is what the status says.
 */
export function changeSentence(
  points: readonly MarkerHistoryPoint[] | null | undefined,
  unit: string | null | undefined
): string {
  if (!points || points.length === 0) return "";
  if (points.length === 1) {
    return "Your baseline. Your next test will show how this is changing.";
  }
  const change = describeChange(points);
  if (!change) return "";
  const since = dayKeyMonthLabel(change.previous.dateKey);
  const suffix = unit ? ` ${unit}` : "";
  if (change.direction === "same") return `Unchanged since ${since}.`;
  const verb = change.direction === "up" ? "Up" : "Down";
  return `${verb} ${change.amountLabel}${suffix} since ${since}.`;
}

/** Text alternative for a chart: every result, newest first. */
export function historyAsText(
  points: readonly MarkerHistoryPoint[],
  unit: string | null | undefined
): string[] {
  const suffix = unit ? ` ${unit}` : "";
  return [...points]
    .reverse()
    .map(
      (point) =>
        `${dayKeyLabel(point.dateKey)}: ${formatResultValue(point.value)}${suffix}, ${STATUS_LABEL[point.status]}`
    );
}

/* ------------------------------------------------------------------ */
/* Sparkline                                                           */
/* ------------------------------------------------------------------ */

function dayNumber(dateKey: string): number {
  const parts = parseDayKey(dateKey);
  return parts ? Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000 : 0;
}

/** Horizontal position of each point between 0 and 1, spaced by time. */
function timePositions(points: readonly MarkerHistoryPoint[]): number[] {
  if (points.length === 1) return [0.5];
  const days = points.map((point) => dayNumber(point.dateKey));
  const first = days[0];
  const span = days[days.length - 1] - first;
  // Same-day or unordered input: fall back to even spacing.
  if (!(span > 0)) return points.map((_, index) => index / (points.length - 1));
  return days.map((day) => Math.min(1, Math.max(0, (day - first) / span)));
}

const round = (n: number) => Math.round(n * 100) / 100;

export interface SparklinePoint {
  x: number;
  y: number;
  status: MemberStatus;
}

export interface SparklineModel {
  width: number;
  height: number;
  points: SparklinePoint[];
  /** One stroke per step, coloured by the status of the result it arrives at. */
  steps: Array<{ x1: number; y1: number; x2: number; y2: number; status: MemberStatus }>;
}

/**
 * A small trend line. With one result it is a single dot in the middle.
 * Null when there is nothing to draw.
 */
export function buildSparkline(
  points: readonly MarkerHistoryPoint[] | null | undefined,
  options: {
    width?: number;
    height?: number;
    pad?: number;
    /** The marker's range. When given, the line is scaled against it like the chart. */
    segments?: readonly RangeSegment[];
  } = {}
): SparklineModel | null {
  if (!points || points.length === 0) return null;
  const width = options.width ?? 72;
  const height = options.height ?? 24;
  const pad = options.pad ?? 4;

  const domain = historyDomain(
    points.map((point) => point.value),
    options.segments ?? []
  );
  if (!domain) return null;
  const span = domain.max - domain.min;
  const xs = timePositions(points);

  const laidOut: SparklinePoint[] = points.map((point, index) => ({
    x: round(pad + xs[index] * (width - pad * 2)),
    y: round(
      points.length > 1 && span > 0
        ? pad + (1 - (point.value - domain.min) / span) * (height - pad * 2)
        : // A single result has no trend to place it on: centre it.
          height / 2
    ),
    status: point.status,
  }));

  const steps = laidOut.slice(1).map((point, index) => ({
    x1: laidOut[index].x,
    y1: laidOut[index].y,
    x2: point.x,
    y2: point.y,
    status: point.status,
  }));

  return { width, height, points: laidOut, steps };
}

/* ------------------------------------------------------------------ */
/* History chart                                                       */
/* ------------------------------------------------------------------ */

export interface HistoryChartBand {
  status: SegmentStatus;
  y: number;
  height: number;
}

export interface HistoryChartTick {
  value: number;
  label: string;
  /** Where the threshold line is drawn. */
  y: number;
  /** Where its label is printed; moved off `y` only to avoid overlapping a neighbour. */
  labelY: number;
}

export interface HistoryChartPoint {
  x: number;
  y: number;
  status: MemberStatus;
  dateKey: string;
  value: number;
}

export interface HistoryChartModel {
  width: number;
  height: number;
  plot: { left: number; right: number; top: number; bottom: number };
  bands: HistoryChartBand[];
  ticks: HistoryChartTick[];
  points: HistoryChartPoint[];
  /** SVG path through the points; empty with a single result. */
  path: string;
  /**
   * Colour stops down the plot, top to bottom, as fractions of its height, so
   * the line can change colour where it crosses a threshold.
   */
  stops: Array<{ offset: number; status: SegmentStatus }>;
  /** A few date labels along the bottom. */
  dates: Array<{ x: number; label: string; anchor: "start" | "middle" | "end" }>;
  yMin: number;
  yMax: number;
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * The vertical scale for a chart: the results, widened to the nearest
 * threshold on either side of them. A change is then drawn at its true size
 * against the range, so a small move inside a wide range looks small.
 */
export function historyDomain(
  values: readonly number[],
  segments: readonly RangeSegment[]
): { min: number; max: number } | null {
  const real = values.filter(isFiniteNumber);
  if (real.length === 0) return null;
  const dataMin = Math.min(...real);
  const dataMax = Math.max(...real);
  const bounds = segments.flatMap((segment) => [segment.min, segment.max]).filter(isFiniteNumber);

  const below = bounds.filter((bound) => bound <= dataMin);
  const above = bounds.filter((bound) => bound >= dataMax);
  let min = below.length > 0 ? Math.max(...below) : dataMin;
  let max = above.length > 0 ? Math.min(...above) : dataMax;

  let span = max - min;
  if (!(span > 0)) {
    span = Math.max(Math.abs(max) * 0.2, 1);
    min -= span / 2;
    max += span / 2;
    span = max - min;
  }
  const pad = span * 0.12;
  const floor = dataMin >= 0 && bounds.every((bound) => bound >= 0) ? 0 : -Infinity;
  return { min: Math.max(floor, min - pad), max: max + pad };
}

/**
 * Lay out the history chart: status bands behind, thresholds on the left,
 * results joined by a line. Null when there are no results to draw.
 */
export function buildHistoryChart(
  points: readonly MarkerHistoryPoint[] | null | undefined,
  segments: readonly RangeSegment[],
  options: { width?: number; height?: number } = {}
): HistoryChartModel | null {
  if (!points || points.length === 0) return null;
  const domain = historyDomain(
    points.map((point) => point.value),
    segments
  );
  if (!domain) return null;

  const width = options.width ?? 480;
  const height = options.height ?? 200;
  const plot = { left: 44, right: width - 14, top: 12, bottom: height - 26 };
  const plotHeight = plot.bottom - plot.top;
  const plotWidth = plot.right - plot.left;
  const span = domain.max - domain.min;
  const toY = (value: number) => plot.top + (1 - (value - domain.min) / span) * plotHeight;

  const bands: HistoryChartBand[] = [];
  for (const segment of segments) {
    const low = Math.max(domain.min, segment.min ?? -Infinity);
    const high = Math.min(domain.max, segment.max ?? Infinity);
    if (!(high > low)) continue;
    bands.push({ status: segment.status, y: round(toY(high)), height: round(toY(low) - toY(high)) });
  }
  bands.sort((a, b) => a.y - b.y);

  const stops: HistoryChartModel["stops"] = [];
  for (const band of bands) {
    const start = Math.min(1, Math.max(0, (band.y - plot.top) / plotHeight));
    const end = Math.min(1, Math.max(0, (band.y + band.height - plot.top) / plotHeight));
    stops.push({ offset: round(start), status: band.status }, { offset: round(end), status: band.status });
  }

  const inView = [...new Set(segments.flatMap((segment) => [segment.min, segment.max]).filter(isFiniteNumber))]
    .filter((bound) => bound > domain.min && bound < domain.max)
    .sort((a, b) => b - a);
  // Labels are spread on a 0 to 100 scale down the plot, then mapped back.
  const labelPercents = spreadLabelPositions(
    inView.map((bound) => ((toY(bound) - plot.top) / plotHeight) * 100),
    9,
    3,
    97
  );
  const ticks: HistoryChartTick[] = inView.map((bound, index) => ({
    value: bound,
    label: formatThreshold(bound),
    y: round(toY(bound)),
    labelY: round(plot.top + (labelPercents[index] / 100) * plotHeight),
  }));

  const xs = timePositions(points);
  const inset = points.length === 1 ? 0 : 10;
  const laidOut: HistoryChartPoint[] = points.map((point, index) => ({
    x: round(plot.left + inset + xs[index] * (plotWidth - inset * 2)),
    y: round(toY(point.value)),
    status: point.status,
    dateKey: point.dateKey,
    value: point.value,
  }));

  const path =
    laidOut.length > 1
      ? laidOut.map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`).join(" ")
      : "";

  return {
    width,
    height,
    plot,
    bands,
    ticks,
    points: laidOut,
    path,
    stops,
    dates: dateLabels(laidOut),
    yMin: domain.min,
    yMax: domain.max,
  };
}

/** First and last dates always; ones in between only where there is room. */
function dateLabels(points: readonly HistoryChartPoint[]): HistoryChartModel["dates"] {
  if (points.length === 0) return [];
  if (points.length === 1) {
    return [{ x: points[0].x, label: dayKeyMonthLabel(points[0].dateKey), anchor: "middle" }];
  }
  const first = points[0];
  const last = points[points.length - 1];
  const labels: HistoryChartModel["dates"] = [
    { x: first.x, label: dayKeyMonthLabel(first.dateKey), anchor: "start" },
  ];
  const minGap = 76;
  let previousX = first.x;
  for (const point of points.slice(1, -1)) {
    if (point.x - previousX < minGap || last.x - point.x < minGap) continue;
    const label = dayKeyMonthLabel(point.dateKey);
    if (labels.some((existing) => existing.label === label)) continue;
    labels.push({ x: point.x, label, anchor: "middle" });
    previousX = point.x;
  }
  const lastLabel = dayKeyMonthLabel(last.dateKey);
  if (lastLabel !== labels[0].label) labels.push({ x: last.x, label: lastLabel, anchor: "end" });
  return labels;
}
