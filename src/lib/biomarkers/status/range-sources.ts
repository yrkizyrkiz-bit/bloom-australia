/**
 * Where each marker's range comes from.
 *
 * Most markers use Sanative's own range. A marker listed here has had its
 * optimal and reference bands adopted from the reference product, so the two
 * can be compared result by result. The range the marker had before is kept
 * beside it, which makes the comparison (and a rollback) a matter of record.
 *
 * The numbers that drive status live in `bloodPanelConfig` (and are mirrored
 * in the member catalogue, `src/data/biomarkers.ts`). A test fails if either
 * table drifts from what is recorded here.
 *
 * Urgency thresholds are not adopted: the reference product publishes none,
 * so each marker keeps the critical thresholds it already had.
 */

export type RangeOrigin = "reference-product" | "sanative" | "none";

export interface RangeBandRecord {
  optimalLow: number;
  optimalHigh: number;
  normalLow: number;
  normalHigh: number;
}

export interface AdoptedRange {
  biomarkerId: string;
  origin: "reference-product";
  /** Date of the reference sheet the thresholds were taken from (ISO, day). */
  transcribedOn: string;
  /** Date they were adopted in this table (ISO, day). */
  adoptedOn: string;
  /** The reference product's own wording, for the clinical reviewer. */
  referenceWording: { optimal: string; suboptimal: string; outOfRange: string };
  band: RangeBandRecord;
  /** Sanative's range for this marker before adoption. */
  previousBand: RangeBandRecord;
  /** Set to the reviewer and date once the clinical lead has signed the range off. */
  clinicalSignOff: string | null;
}

export const ADOPTED_REFERENCE_RANGES: readonly AdoptedRange[] = [
  {
    biomarkerId: "glucose",
    origin: "reference-product",
    transcribedOn: "2026-12-10",
    adoptedOn: "2026-12-11",
    referenceWording: {
      optimal: "4.0–5.6 mmol/L",
      suboptimal: "5.6–7.0 mmol/L",
      outOfRange: "<4.0 or >7.0 mmol/L",
    },
    band: { optimalLow: 4, optimalHigh: 5.6, normalLow: 4, normalHigh: 7 },
    previousBand: { optimalLow: 3, optimalHigh: 5.5, normalLow: 3, normalHigh: 7 },
    clinicalSignOff: null,
  },
  {
    biomarkerId: "tsh",
    origin: "reference-product",
    transcribedOn: "2026-12-10",
    adoptedOn: "2026-12-11",
    referenceWording: {
      optimal: "0.5–2.5 mIU/L",
      suboptimal: "0.4–0.5 or 2.5–4.0 mIU/L",
      outOfRange: "<0.4 or >4.0 mIU/L",
    },
    band: { optimalLow: 0.5, optimalHigh: 2.5, normalLow: 0.4, normalHigh: 4 },
    previousBand: { optimalLow: 0.27, optimalHigh: 4.2, normalLow: 0.27, normalHigh: 10 },
    clinicalSignOff: null,
  },
];

const ADOPTED_BY_ID: ReadonlyMap<string, AdoptedRange> = new Map(
  ADOPTED_REFERENCE_RANGES.map((range) => [range.biomarkerId, range])
);

/** The adoption record for a marker, or null when it uses Sanative's own range. */
export function getAdoptedRange(biomarkerId: string): AdoptedRange | null {
  return ADOPTED_BY_ID.get(biomarkerId) ?? null;
}

/** Origin of a marker's range. `hasRange` is false for markers with no usable range. */
export function getRangeOrigin(biomarkerId: string, hasRange: boolean): RangeOrigin {
  if (!hasRange) return "none";
  return ADOPTED_BY_ID.has(biomarkerId) ? "reference-product" : "sanative";
}

/** Adopted ranges still waiting for clinical sign-off. */
export function getRangesAwaitingSignOff(): AdoptedRange[] {
  return ADOPTED_REFERENCE_RANGES.filter((range) => range.clinicalSignOff === null);
}
