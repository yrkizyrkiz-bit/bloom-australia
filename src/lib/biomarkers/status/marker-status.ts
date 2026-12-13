import {
  bloodPanelConfig,
  getEffectiveRange,
  type BloodPanelBiomarker,
  type BloodPanelCategoryKey,
} from "@/data/bloodPanelConfig";
import { DERIVED_BIOMARKER_IDS } from "@/lib/derived-biomarkers";
import {
  classifyValue,
  directionFromBand,
  isUsableBand,
  segmentsFromBand,
  urgencyFromBand,
  type RangeSegment,
  type ReferenceBand,
} from "./segments";
import { getRangeOrigin, type RangeOrigin } from "./range-sources";
import { normaliseMarkerValue } from "./units";
import { normaliseSex, type MemberStatus, type Sex, type Urgency } from "./vocabulary";

/**
 * The canonical range table for member-facing status.
 *
 * `bloodPanelConfig` is the table the Biomarkers page, the admin customer
 * view and the GP dashboard already classify against, so adopting it keeps
 * those surfaces unchanged. Swapping the table means changing this file only.
 */
export const CANONICAL_RANGE_SOURCE = "sanative-blood-panel" as const;

export interface MarkerRangeModel {
  biomarkerId: string;
  name: string;
  shortName: string;
  unit: string;
  /** Categories this marker is shown under. A few markers sit in two. */
  categories: BloodPanelCategoryKey[];
  band: ReferenceBand | null;
  segments: RangeSegment[];
  /** True when male and female ranges differ. */
  sexSpecific: boolean;
  /** Calculated from other results rather than measured by the lab. */
  derived: boolean;
  source: typeof CANONICAL_RANGE_SOURCE | "none";
  /**
   * Whose thresholds these are: Sanative's own, or adopted from the reference
   * product for comparison. For staff and audit use; not shown to members.
   */
  rangeOrigin: RangeOrigin;
}

const DERIVED_IDS: ReadonlySet<string> = new Set<string>(DERIVED_BIOMARKER_IDS);

type PanelEntry = { biomarker: BloodPanelBiomarker; categories: BloodPanelCategoryKey[] };

const PANEL_INDEX: ReadonlyMap<string, PanelEntry> = (() => {
  const index = new Map<string, PanelEntry>();
  for (const [category, config] of Object.entries(bloodPanelConfig)) {
    for (const biomarker of config.biomarkers) {
      const existing = index.get(biomarker.id);
      if (existing) {
        existing.categories.push(category as BloodPanelCategoryKey);
      } else {
        index.set(biomarker.id, {
          biomarker,
          categories: [category as BloodPanelCategoryKey],
        });
      }
    }
  }
  return index;
})();

/** Every marker id in the canonical table. */
export function getCanonicalMarkerIds(): string[] {
  return [...PANEL_INDEX.keys()];
}

export function isDerivedMarker(biomarkerId: string): boolean {
  return DERIVED_IDS.has(biomarkerId);
}

/** Range model for one marker and sex, or null when the marker is not in the catalogue. */
export function getMarkerRangeModel(
  biomarkerId: string,
  sex: Sex | string | null | undefined
): MarkerRangeModel | null {
  const entry = PANEL_INDEX.get(biomarkerId);
  if (!entry) return null;

  const { biomarker, categories } = entry;
  const effective = getEffectiveRange(biomarker, normaliseSex(sex));
  const band: ReferenceBand | null = isUsableBand(effective) ? { ...effective } : null;
  const segments = segmentsFromBand(band);

  return {
    biomarkerId,
    name: biomarker.name,
    shortName: biomarker.shortName,
    unit: biomarker.unit,
    categories: [...categories],
    band,
    segments,
    sexSpecific: Boolean(biomarker.maleRange || biomarker.femaleRange),
    derived: isDerivedMarker(biomarkerId),
    source: segments.length > 0 ? CANONICAL_RANGE_SOURCE : "none",
    rangeOrigin: getRangeOrigin(biomarkerId, segments.length > 0),
  };
}

export interface MarkerEvaluation {
  biomarkerId: string;
  status: MemberStatus;
  urgency: Urgency;
  /** Value in the marker's canonical unit. Compare and display this one. */
  value: number;
  /** Value exactly as stored. */
  rawValue: number;
  unit: string;
  /** True when the stored value was in another unit and has been converted. */
  unitConverted: boolean;
  convertedFromUnit: string | null;
  /** Side of the optimal band the value sits on; null when optimal or unclassified. */
  direction: "low" | "high" | null;
  segments: RangeSegment[];
  band: ReferenceBand | null;
  /** False when the marker is not in the catalogue at all. */
  inCatalogue: boolean;
}

/**
 * The single status function. Every member-facing card, drawer, count and
 * report derives a result's status from here and nowhere else.
 */
export function evaluateMarker(
  biomarkerId: string,
  rawValue: number,
  sex: Sex | string | null | undefined
): MarkerEvaluation {
  const model = getMarkerRangeModel(biomarkerId, sex);
  const normalised = normaliseMarkerValue(biomarkerId, rawValue);
  const band = model?.band ?? null;
  const segments = model?.segments ?? [];
  const status = classifyValue(normalised.value, segments);

  return {
    biomarkerId,
    status,
    // Only an out-of-range result can need prompt review.
    urgency: status === "out_of_range" ? urgencyFromBand(normalised.value, band) : "none",
    value: normalised.value,
    rawValue,
    unit: model?.unit ?? "",
    unitConverted: normalised.converted,
    convertedFromUnit: normalised.fromUnit,
    direction: status === "unclassified" ? null : directionFromBand(normalised.value, band),
    segments,
    band,
    inCatalogue: model !== null,
  };
}

/** Convenience for callers that only need the status word. */
export function getMarkerStatus(
  biomarkerId: string,
  rawValue: number,
  sex: Sex | string | null | undefined
): MemberStatus {
  return evaluateMarker(biomarkerId, rawValue, sex).status;
}

/** Plain-language name first, lab code second. Avoids repeating identical text. */
export function getMarkerDisplayName(
  biomarkerId: string,
  fallback?: { name?: string | null; shortName?: string | null }
): { name: string; code: string | null } {
  const entry = PANEL_INDEX.get(biomarkerId);
  const name = (entry?.biomarker.name ?? fallback?.name ?? "").trim();
  const code = (entry?.biomarker.shortName ?? fallback?.shortName ?? "").trim();
  const resolvedName = name || code || biomarkerId;
  const showCode = code.length > 0 && code.toLowerCase() !== resolvedName.toLowerCase();
  return { name: resolvedName, code: showCode ? code : null };
}
