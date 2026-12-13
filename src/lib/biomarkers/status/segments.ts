import type { MemberStatus, SegmentStatus, Urgency } from "./vocabulary";

/**
 * One slice of a marker's range. An open-ended segment omits `min` or `max`.
 * Bounds are inclusive; where two segments share a boundary the better status
 * wins (see {@link classifyValue}).
 */
export interface RangeSegment {
  status: SegmentStatus;
  min?: number;
  max?: number;
}

/** Sanative's stored range shape: an optimal band inside a lab reference band. */
export interface ReferenceBand {
  optimalLow: number;
  optimalHigh: number;
  normalLow: number;
  normalHigh: number;
  criticalLow?: number;
  criticalHigh?: number;
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** A band is usable when its four bounds are real numbers in a sane order. */
export function isUsableBand(band: ReferenceBand | null | undefined): band is ReferenceBand {
  if (!band) return false;
  const { normalLow, optimalLow, optimalHigh, normalHigh } = band;
  if (![normalLow, optimalLow, optimalHigh, normalHigh].every(isFiniteNumber)) return false;
  return normalLow <= optimalLow && optimalLow <= optimalHigh && optimalHigh <= normalHigh;
}

/**
 * Convert Sanative's band into ordered range segments:
 * the optimal band becomes Optimal, the rest of the reference range becomes
 * Suboptimal, and everything outside becomes Out of range.
 *
 * A marker whose reference range starts at zero has no "low" out-of-range
 * segment, because a concentration cannot fall below zero.
 */
export function segmentsFromBand(band: ReferenceBand | null | undefined): RangeSegment[] {
  if (!isUsableBand(band)) return [];
  const { normalLow, optimalLow, optimalHigh, normalHigh } = band;
  const segments: RangeSegment[] = [];

  if (normalLow !== 0) {
    segments.push({ status: "out_of_range", max: normalLow });
  }
  if (normalLow < optimalLow) {
    segments.push({ status: "suboptimal", min: normalLow, max: optimalLow });
  }
  segments.push({ status: "optimal", min: optimalLow, max: optimalHigh });
  if (optimalHigh < normalHigh) {
    segments.push({ status: "suboptimal", min: optimalHigh, max: normalHigh });
  }
  segments.push({ status: "out_of_range", min: normalHigh });

  return segments;
}

function inSegment(value: number, segment: RangeSegment): boolean {
  if (segment.min !== undefined && value < segment.min) return false;
  if (segment.max !== undefined && value > segment.max) return false;
  return true;
}

/**
 * Status is whichever segment the value falls in. On a shared boundary the
 * better status wins: optimal, then suboptimal, then out of range.
 *
 * No segments, or a value that is not a real number, is unclassified.
 * A value that falls outside every defined segment is out of range.
 */
export function classifyValue(
  value: number | null | undefined,
  segments: readonly RangeSegment[]
): MemberStatus {
  if (!isFiniteNumber(value) || segments.length === 0) return "unclassified";
  for (const status of ["optimal", "suboptimal"] as const) {
    if (segments.some((segment) => segment.status === status && inSegment(value, segment))) {
      return status;
    }
  }
  return "out_of_range";
}

/**
 * Which side of the optimal band a value sits on. Null when optimal or when
 * the value cannot be placed.
 */
export function directionFromBand(
  value: number | null | undefined,
  band: ReferenceBand | null | undefined
): "low" | "high" | null {
  if (!isFiniteNumber(value) || !isUsableBand(band)) return null;
  if (value < band.optimalLow) return "low";
  if (value > band.optimalHigh) return "high";
  return null;
}

/**
 * How far past the reference range a result has to be before it is raised
 * for prompt review when the marker has no usable critical threshold: 20%
 * of the limit. This is the margin the stored "CRITICAL" status has always
 * used, so nothing that was raised before goes unraised now.
 */
export const URGENCY_MARGIN = 0.2;

/** Which side, if any, the value is past the reference range by more than the margin. */
export function urgencyMarginSide(value: number, band: ReferenceBand): "low" | "high" | null {
  const lowLimit = band.normalLow - URGENCY_MARGIN * Math.abs(band.normalLow);
  const highLimit = band.normalHigh + URGENCY_MARGIN * Math.abs(band.normalHigh);
  if (value < lowLimit) return "low";
  if (value > highLimit) return "high";
  return null;
}

/** True when the value is past the reference range by more than the margin. */
export function isBeyondUrgencyMargin(value: number, band: ReferenceBand): boolean {
  return urgencyMarginSide(value, band) !== null;
}

/**
 * A critical-low threshold the marker can actually cross. Several markers
 * (ferritin, iron, platelets) carry a critical low of 0 against a reference
 * range that starts above 0. No result can be below 0, so that threshold
 * would never raise anything.
 */
export function hasUsableCriticalLow(band: ReferenceBand): boolean {
  if (!isFiniteNumber(band.criticalLow)) return false;
  if (band.criticalLow > band.normalLow) return false;
  return !(band.criticalLow <= 0 && band.normalLow > 0);
}

export function hasUsableCriticalHigh(band: ReferenceBand): boolean {
  return isFiniteNumber(band.criticalHigh) && band.criticalHigh >= band.normalHigh;
}

/**
 * Urgency never changes the status badge; it only raises priority for
 * clinical review.
 *
 * One rule per side of the range:
 *   - where the marker has a usable critical threshold, that threshold
 *     decides, and nothing else;
 *   - where it has none, a result more than URGENCY_MARGIN past the
 *     reference range is raised. This is the safety net for markers such
 *     as ferritin and iron.
 */
export function urgencyFromBand(
  value: number | null | undefined,
  band: ReferenceBand | null | undefined
): Urgency {
  if (!isFiniteNumber(value) || !isUsableBand(band)) return "none";
  const marginSide = urgencyMarginSide(value, band);

  const urgentLow = hasUsableCriticalLow(band)
    ? value < (band.criticalLow as number)
    : marginSide === "low";
  const urgentHigh = hasUsableCriticalHigh(band)
    ? value > (band.criticalHigh as number)
    : marginSide === "high";

  return urgentLow || urgentHigh ? "prompt_review" : "none";
}

/** Finite boundary values in ascending order, for labelling a range bar. */
export function segmentThresholds(segments: readonly RangeSegment[]): number[] {
  const values = new Set<number>();
  for (const segment of segments) {
    if (isFiniteNumber(segment.min)) values.add(segment.min);
    if (isFiniteNumber(segment.max)) values.add(segment.max);
  }
  return [...values].sort((a, b) => a - b);
}
