import { bloodPanelCategoryInfo, type BloodPanelCategoryKey } from "@/data/bloodPanelConfig";
import { isCatalogBiomarker } from "@/lib/catalog-biomarkers";
import { CATEGORY_ORDER, shouldShowPortalMarkerCard } from "@/lib/biomarkers/panel-biomarker-display";
import { filterToLatestPanelDate, filterToPanelDate, getLatestPanelDateKey } from "@/lib/biomarkers/panel-scoped";
import {
  CANONICAL_RANGE_SOURCE,
  evaluateMarker,
  getCanonicalMarkerIds,
  getMarkerDisplayName,
  getMarkerRangeModel,
  isDerivedMarker,
} from "./marker-status";
import {
  normaliseSex,
  STATUS_PRIORITY,
  type MemberStatus,
  type Sex,
  type Urgency,
} from "./vocabulary";

export const BIOMARKER_SUMMARY_VERSION = 1;

export interface SummaryInputResult {
  id: string;
  biomarkerId: string;
  value: number;
  testedAt: Date | string;
  labReportId?: string | null;
}

export interface SummaryMarker {
  resultId: string;
  biomarkerId: string;
  /** Plain-language name. */
  name: string;
  /** Lab short code, or null when it would only repeat the name. */
  code: string | null;
  unit: string;
  /** Value in the canonical unit. */
  value: number;
  rawValue: number;
  unitConverted: boolean;
  status: MemberStatus;
  urgency: Urgency;
  direction: "low" | "high" | null;
  testedAt: string;
  categories: BloodPanelCategoryKey[];
  derived: boolean;
  labReportId: string | null;
}

export interface StatusCounts {
  /** Markers with a result on the current panel. */
  tested: number;
  optimal: number;
  suboptimal: number;
  outOfRange: number;
  unclassified: number;
}

export interface CategorySummary extends StatusCounts {
  key: BloodPanelCategoryKey;
  name: string;
  color: string;
  /** Markers shown for this member in the category, tested or not. */
  inPanel: number;
  notTested: number;
  /** Category status score out of 100; null until a result can be classified. */
  score: number | null;
}

export interface BiomarkerSummary {
  version: typeof BIOMARKER_SUMMARY_VERSION;
  rangeSource: typeof CANONICAL_RANGE_SOURCE;
  sex: Sex;
  /** UTC day of the panel these numbers describe, or null with no results. */
  panelDate: string | null;
  counts: StatusCounts & {
    inPanel: number;
    notTested: number;
    /** Results carrying the urgency flag. Not a status. */
    promptReview: number;
  };
  categories: CategorySummary[];
  /** One entry per tested marker, keyed by biomarker id. */
  markers: Record<string, SummaryMarker>;
  /** Out-of-range marker ids, most urgent first. */
  attention: string[];
}

const emptyCounts = (): StatusCounts => ({
  tested: 0,
  optimal: 0,
  suboptimal: 0,
  outOfRange: 0,
  unclassified: 0,
});

function addStatus(counts: StatusCounts, status: MemberStatus) {
  counts.tested += 1;
  if (status === "optimal") counts.optimal += 1;
  else if (status === "suboptimal") counts.suboptimal += 1;
  else if (status === "out_of_range") counts.outOfRange += 1;
  else counts.unclassified += 1;
}

/**
 * Category status score. Unclassified results carry no weight, so a category
 * with nothing classified has no score rather than a misleading zero.
 */
export function categoryStatusScore(counts: StatusCounts): number | null {
  const classified = counts.optimal + counts.suboptimal + counts.outOfRange;
  if (classified === 0) return null;
  return Math.round(
    (counts.optimal * 100 + counts.suboptimal * 70 + counts.outOfRange * 25) / classified
  );
}

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/**
 * The one place member-facing biomarker numbers are computed.
 *
 * Accepts any set of a member's results and always describes the newest
 * panel: catalogue markers only, one result per marker, each marker counted
 * once in the totals even when it is shown under two categories.
 */
export function buildBiomarkerSummary(
  results: readonly SummaryInputResult[],
  sexInput: Sex | string | null | undefined,
  panelDateInput?: string | null
): BiomarkerSummary {
  const sex = normaliseSex(sexInput);

  const usable = results.filter(
    (result) =>
      result &&
      typeof result.biomarkerId === "string" &&
      isCatalogBiomarker(result.biomarkerId) &&
      getMarkerRangeModel(result.biomarkerId, sex) !== null
  );
  const requestedDay = panelDateInput?.trim() || null;
  const panel = requestedDay ? filterToPanelDate([...usable], requestedDay) : filterToLatestPanelDate([...usable]);
  const panelDate = requestedDay && panel.length > 0 ? requestedDay : getLatestPanelDateKey(panel);

  const markers: Record<string, SummaryMarker> = {};
  const totals = emptyCounts();
  let promptReview = 0;

  for (const result of panel) {
    const evaluation = evaluateMarker(result.biomarkerId, result.value, sex);
    const model = getMarkerRangeModel(result.biomarkerId, sex);
    const display = getMarkerDisplayName(result.biomarkerId);
    markers[result.biomarkerId] = {
      resultId: result.id,
      biomarkerId: result.biomarkerId,
      name: display.name,
      code: display.code,
      unit: evaluation.unit,
      value: evaluation.value,
      rawValue: evaluation.rawValue,
      unitConverted: evaluation.unitConverted,
      status: evaluation.status,
      urgency: evaluation.urgency,
      direction: evaluation.direction,
      testedAt: toIsoString(result.testedAt),
      categories: model?.categories ?? [],
      derived: isDerivedMarker(result.biomarkerId),
      labReportId: result.labReportId ?? null,
    };
    addStatus(totals, evaluation.status);
    if (evaluation.urgency === "prompt_review") promptReview += 1;
  }

  // Coverage: every marker this member is shown, tested or not.
  const visibleIds = getCanonicalMarkerIds().filter(
    (id) => isCatalogBiomarker(id) && shouldShowPortalMarkerCard(id, id in markers)
  );
  const inPanel = visibleIds.length;

  const categories: CategorySummary[] = [];
  for (const key of CATEGORY_ORDER) {
    const counts = emptyCounts();
    let categoryInPanel = 0;
    for (const id of visibleIds) {
      const model = getMarkerRangeModel(id, sex);
      if (!model?.categories.includes(key)) continue;
      categoryInPanel += 1;
      const marker = markers[id];
      if (marker) addStatus(counts, marker.status);
    }
    if (categoryInPanel === 0) continue;
    categories.push({
      key,
      name: bloodPanelCategoryInfo[key].name,
      color: bloodPanelCategoryInfo[key].color,
      inPanel: categoryInPanel,
      notTested: categoryInPanel - counts.tested,
      score: categoryStatusScore(counts),
      ...counts,
    });
  }

  const attention = Object.values(markers)
    .filter((marker) => marker.status === "out_of_range")
    .sort((a, b) => {
      if (a.urgency !== b.urgency) return a.urgency === "prompt_review" ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .map((marker) => marker.biomarkerId);

  return {
    version: BIOMARKER_SUMMARY_VERSION,
    rangeSource: CANONICAL_RANGE_SOURCE,
    sex,
    panelDate,
    counts: {
      ...totals,
      inPanel,
      notTested: inPanel - totals.tested,
      promptReview,
    },
    categories,
    markers,
    attention,
  };
}

/** Markers ordered for display: out of range first, then suboptimal, optimal, unclassified. */
export function sortMarkersByPriority(markers: readonly SummaryMarker[]): SummaryMarker[] {
  return [...markers].sort((a, b) => {
    const byStatus = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    if (byStatus !== 0) return byStatus;
    if (a.urgency !== b.urgency) return a.urgency === "prompt_review" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Legacy `biomarkerStats` shape, derived from the summary so that older
 * readers cannot disagree with it. `critical` is always zero: urgency is no
 * longer a status.
 */
export function toLegacyBiomarkerStats(summary: BiomarkerSummary) {
  return {
    total: summary.counts.tested,
    optimal: summary.counts.optimal,
    normal: summary.counts.suboptimal,
    outOfRange: summary.counts.outOfRange,
    critical: 0,
    unclassified: summary.counts.unclassified,
  };
}
