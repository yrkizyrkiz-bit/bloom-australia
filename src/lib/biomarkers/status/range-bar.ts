import type { RangeSegment } from "./segments";
import type { SegmentStatus } from "./vocabulary";

export interface RangeBarSegment {
  status: SegmentStatus;
  /** Left edge and width as percentages of the bar. */
  left: number;
  width: number;
}

export interface RangeBarThreshold {
  value: number;
  /** Position as a percentage of the bar. */
  position: number;
  /**
   * Where to print the label, as a percentage of the bar. Equal to `position`
   * unless a neighbouring label would be printed on top of it, in which case
   * the two are moved apart by the smallest amount that keeps both readable.
   */
  labelPosition: number;
  label: string;
}

/** Smallest distance between two printed labels, as a percentage of the bar. */
export const LABEL_MIN_GAP = 9;
/** Labels are centred on their position, so they stay this far from each end. */
export const LABEL_EDGE = 4;

/**
 * Move printed labels apart so that none overlap, changing each position as
 * little as possible and never changing their order.
 *
 * Two boundaries that sit close together (TSH 0.4 and 0.5, for example) would
 * otherwise be printed on top of each other and read as one number.
 */
export function spreadLabelPositions(
  positions: readonly number[],
  minGap: number = LABEL_MIN_GAP,
  lo: number = LABEL_EDGE,
  hi: number = 100 - LABEL_EDGE
): number[] {
  const count = positions.length;
  if (count === 0) return [];
  if (!(hi > lo)) return positions.map(() => lo);

  // With more labels than fit at the preferred gap, share the bar evenly.
  const gap = count > 1 ? Math.min(Math.max(minGap, 0), (hi - lo) / (count - 1)) : 0;
  const clamp = (n: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

  // Subtracting each label's share of the gap turns "at least `gap` apart"
  // into "never decreasing", which pooling neighbours solves with the least movement.
  const blocks: { sum: number; size: number }[] = [];
  positions.forEach((position, index) => {
    blocks.push({ sum: clamp(position) - index * gap, size: 1 });
    while (blocks.length > 1) {
      const current = blocks[blocks.length - 1];
      const previous = blocks[blocks.length - 2];
      if (previous.sum / previous.size <= current.sum / current.size) break;
      previous.sum += current.sum;
      previous.size += current.size;
      blocks.pop();
    }
  });

  const highestStart = hi - (count - 1) * gap;
  const spread: number[] = [];
  for (const block of blocks) {
    const start = Math.min(highestStart, Math.max(lo, block.sum / block.size));
    for (let i = 0; i < block.size; i++) {
      spread.push(start + spread.length * gap);
    }
  }
  return spread;
}

export interface RangeBarLayout {
  segments: RangeBarSegment[];
  thresholds: RangeBarThreshold[];
  /** Marker position as a percentage, clamped to the bar; null without a real value. */
  marker: number | null;
  /** True when the value lies beyond the drawn scale and the marker is pinned to an edge. */
  markerClamped: boolean;
  min: number;
  max: number;
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** Compact threshold label: no trailing zeros, no float noise. */
export function formatThreshold(value: number): string {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  const places = abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : 3;
  return String(Number(value.toFixed(places)));
}

/**
 * Lay out a range bar from a marker's segments.
 *
 * Open-ended segments at either end are given a fixed share of the bar, so
 * the bounded segments in the middle stay readable whatever the numbers are.
 * Returns null when there is nothing to draw.
 */
export function buildRangeBarLayout(
  segments: readonly RangeSegment[],
  value: number | null | undefined
): RangeBarLayout | null {
  if (segments.length === 0) return null;

  const bounds = segments
    .flatMap((segment) => [segment.min, segment.max])
    .filter(isFiniteNumber);
  if (bounds.length === 0) return null;

  const innerMin = Math.min(...bounds);
  const innerMax = Math.max(...bounds);
  const innerSpan = innerMax - innerMin;
  // A single threshold (e.g. "anything above 5 is out of range") still needs a scale.
  const pad = innerSpan > 0 ? innerSpan * 0.25 : Math.max(Math.abs(innerMax) * 0.5, 1);

  const first = segments[0];
  const last = segments[segments.length - 1];
  const min = first.min === undefined ? innerMin - pad : innerMin;
  const max = last.max === undefined ? innerMax + pad : innerMax;
  const span = max - min;
  if (!(span > 0)) return null;

  const toPercent = (n: number) => ((n - min) / span) * 100;

  const laidOut: RangeBarSegment[] = [];
  for (const segment of segments) {
    const start = segment.min === undefined ? min : segment.min;
    const end = segment.max === undefined ? max : segment.max;
    const width = toPercent(end) - toPercent(start);
    if (!(width > 0)) continue;
    laidOut.push({ status: segment.status, left: toPercent(start), width });
  }
  if (laidOut.length === 0) return null;

  const sortedBounds = [...new Set(bounds)].sort((a, b) => a - b);
  const labelPositions = spreadLabelPositions(sortedBounds.map(toPercent));
  const thresholds: RangeBarThreshold[] = sortedBounds.map((bound, index) => ({
    value: bound,
    position: toPercent(bound),
    labelPosition: labelPositions[index],
    label: formatThreshold(bound),
  }));

  let marker: number | null = null;
  let markerClamped = false;
  if (isFiniteNumber(value)) {
    const raw = toPercent(value);
    marker = Math.min(100, Math.max(0, raw));
    markerClamped = raw < 0 || raw > 100;
  }

  return { segments: laidOut, thresholds, marker, markerClamped, min, max };
}
