/**
 * How a DEXA scan is worded on the report template.
 * Numbers are shown as the provider printed them. No result is graded here.
 */
import {
  DEXA_COMPOSITION_COLUMNS,
  DEXA_INDEX_GROUP_LABEL,
  DEXA_INDICES,
  type DexaCompositionKey,
  type DexaIndexGroup,
  type DexaIndexKey,
  type DexaPercentile,
  type DexaReportData,
} from "@/lib/dexa/report";

const MINUS = "\u2212";

/** A number with grouping, and between min and max decimal places. */
export function formatDexaNumber(value: number, min = 0, max = 3): string {
  const text = new Intl.NumberFormat("en-AU", {
    minimumFractionDigits: min,
    maximumFractionDigits: Math.max(min, max),
  }).format(Math.abs(value));
  return value < 0 && Number(text.replace(/,/g, "")) !== 0 ? `${MINUS}${text}` : text;
}

/** A change with its sign always shown, such as +511 or −2,183. */
export function formatDexaChange(value: number, min = 0, max = 1): string {
  const text = formatDexaNumber(value, min, max);
  if (text.startsWith(MINUS)) return text;
  return Number(text.replace(/,/g, "")) === 0 ? text : `+${text}`;
}

const COMPOSITION_DECIMALS: Record<DexaCompositionKey, [number, number]> = {
  percentFat: [1, 1],
  tissueG: [0, 1],
  tissueAreaCm2: [1, 2],
  fatG: [0, 1],
  leanG: [0, 1],
  bmcG: [1, 2],
  bmcAreaCm2: [1, 2],
  leanPlusBmcG: [0, 1],
  totalMassKg: [1, 1],
  totalMassG: [0, 1],
  percentFatYoungNormal: [0, 0],
  percentFatAgeMatched: [0, 0],
};

export interface DexaColumn {
  key: DexaCompositionKey;
  label: string;
  unit: string;
  decimals: [number, number];
}

/** The body composition columns this report filled in, in the order the reports print them. */
export function dexaCompositionColumns(report: DexaReportData): DexaColumn[] {
  return DEXA_COMPOSITION_COLUMNS.filter((column) =>
    report.composition.some((row) => row[column.key] !== null)
  ).map((column) => ({
    key: column.key,
    label: column.label,
    unit: column.unit,
    decimals: COMPOSITION_DECIMALS[column.key],
  }));
}

export interface DexaIndexLine {
  key: DexaIndexKey;
  label: string;
  unit: string;
  value: number;
  percentile: DexaPercentile | null;
}

/** The indices this report printed, in the groups the report template shows. */
export function dexaIndexGroups(
  report: DexaReportData
): Array<{ group: DexaIndexGroup; label: string; lines: DexaIndexLine[] }> {
  const groups: DexaIndexGroup[] = ["body", "distribution", "visceral", "lean"];
  return groups
    .map((group) => ({
      group,
      label: DEXA_INDEX_GROUP_LABEL[group],
      lines: DEXA_INDICES.filter((index) => index.group === group).flatMap((index) => {
        const value = report.indices[index.key];
        if (value === null) return [];
        return [
          {
            key: index.key,
            label: index.label,
            unit: index.unit,
            value,
            percentile: report.percentiles[index.key] ?? null,
          },
        ];
      }),
    }))
    .filter((group) => group.lines.length > 0);
}

export interface DexaHeadline {
  id: "fat" | "lean" | "visceral" | "bone";
  label: string;
  value: string;
  unit: string;
  /** Supporting numbers from the same report. */
  detail: string | null;
  /** Wording the provider printed beside this number, shown as theirs. */
  providerNote: string | null;
}

/** The four numbers the reports lead with. A card is left out when the report did not print it. */
export function dexaHeadlines(report: DexaReportData): DexaHeadline[] {
  const total = report.composition.find((row) => row.region === "total") ?? null;
  const cards: DexaHeadline[] = [];
  const { indices, printed, boneSummary } = report;

  if (indices.percentFat !== null) {
    cards.push({
      id: "fat",
      label: "Total body fat",
      value: formatDexaNumber(indices.percentFat, 1, 1),
      unit: "%",
      detail:
        total?.fatG !== null && total?.fatG !== undefined
          ? `${formatDexaNumber(total.fatG / 1000, 1, 1)} kg of fat`
          : null,
      providerNote: printed.bodyFatRecommended
        ? `Provider's recommended limits: ${printed.bodyFatRecommended}`
        : null,
    });
  }

  if (total?.leanG !== null && total?.leanG !== undefined) {
    cards.push({
      id: "lean",
      label: "Lean mass",
      value: formatDexaNumber(total.leanG / 1000, 1, 1),
      unit: "kg",
      detail:
        indices.leanMassIndex !== null
          ? `${formatDexaNumber(indices.leanMassIndex, 1, 2)} kg/m² for your height`
          : null,
      providerNote: null,
    });
  }

  if (indices.vatAreaCm2 !== null) {
    cards.push({
      id: "visceral",
      label: "Visceral fat area",
      value: formatDexaNumber(indices.vatAreaCm2, 1, 1),
      unit: "cm²",
      detail:
        indices.vatMassG !== null ? `${formatDexaNumber(indices.vatMassG, 0, 1)} g estimated mass` : null,
      providerNote: printed.vatRisk ? `Provider's label: ${printed.vatRisk}` : null,
    });
  }

  if (indices.totalBmd !== null) {
    const scores = [
      boneSummary.tScore !== null ? `T-score ${formatDexaNumber(boneSummary.tScore, 1, 1)}` : null,
      boneSummary.zScore !== null ? `Z-score ${formatDexaNumber(boneSummary.zScore, 1, 1)}` : null,
    ].filter((score): score is string => score !== null);
    cards.push({
      id: "bone",
      label: "Total body bone density",
      value: formatDexaNumber(indices.totalBmd, 3, 3),
      unit: "g/cm²",
      detail: scores.length > 0 ? scores.join(", ") : null,
      providerNote: null,
    });
  }

  return cards;
}

/** Where a value sits along a scale, as a percentage of its width, kept inside the bar. */
export function dexaScalePosition(stops: readonly number[], value: number): number {
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (last <= first) return 0;
  return Math.min(100, Math.max(0, ((value - first) / (last - first)) * 100));
}

/** Plain meanings for the measures on the report. Definitions only, with no targets. */
export const DEXA_GLOSSARY: ReadonlyArray<{ term: string; meaning: string }> = [
  {
    term: "Total body fat",
    meaning: "The share of your scanned body mass that is fat.",
  },
  {
    term: "Fat mass / height² (FMI)",
    meaning: "Fat mass in kilograms divided by your height in metres, squared. It looks at the amount of fat, separate from muscle.",
  },
  {
    term: "Android and gynoid",
    meaning: "Android is the area around the waist. Gynoid is the area around the hips and thighs. The ratio compares the fat percentage in each.",
  },
  {
    term: "Trunk / legs and trunk / limb ratios",
    meaning: "How fat is spread between the torso and the arms and legs.",
  },
  {
    term: "Visceral fat",
    meaning: "Fat held around the organs in the abdomen. The scanner estimates its area, mass and volume.",
  },
  {
    term: "Subcutaneous fat",
    meaning: "Fat that sits directly under the skin.",
  },
  {
    term: "Lean mass / height²",
    meaning: "Lean tissue in kilograms divided by your height in metres, squared.",
  },
  {
    term: "Appendicular lean mass",
    meaning: "Lean tissue in the arms and legs, where most of it is muscle.",
  },
  {
    term: "Bone mineral density (BMD)",
    meaning: "The amount of bone mineral in each square centimetre of bone the scanner saw.",
  },
  {
    term: "T-score and Z-score",
    meaning: "A T-score compares bone density with a young adult reference group. A Z-score compares it with people of the same age and sex.",
  },
  {
    term: "Metabolic rate at rest",
    meaning: "An estimate of the energy your body uses in a day at rest. It is calculated from the scan, not measured.",
  },
];
