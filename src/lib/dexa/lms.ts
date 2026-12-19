/**
 * Kelly / NHANES LMS lookup for adult DEXA body-composition measures.
 *
 * Grades come only from published L, M, σ tables. Ethnicity falls back to White
 * when the member's group is not one of the three NHANES curves. Status bands
 * use |z|: ≤1 Optimal, ≤1.645 Suboptimal, else Out of range.
 */
import type { MemberStatus } from "@/lib/biomarkers/status/vocabulary";
import appendicularLeanIndex from "./nhanes/appendicularLeanIndex.json";
import bmcTotal from "./nhanes/bmcTotal.json";
import fatMassIndex from "./nhanes/fatMassIndex.json";
import leanMassIndex from "./nhanes/leanMassIndex.json";
import percentFat from "./nhanes/percentFat.json";
import totalBmd from "./nhanes/totalBmd.json";
import trunkLegsFatRatio from "./nhanes/trunkLegsFatRatio.json";
import trunkLimbFatMassRatio from "./nhanes/trunkLimbFatMassRatio.json";

export type NhanesEthnicity = "white" | "black" | "mexican_american";
export type LmsSex = "female" | "male";
export type LmsFamily = "adiposity" | "lean" | "bone";

export type LmsMeasureId =
  | "fatMassIndex"
  | "percentFat"
  | "trunkLegsFatRatio"
  | "trunkLimbFatMassRatio"
  | "leanMassIndex"
  | "appendicularLeanIndex"
  | "totalBmd"
  | "bmcTotal";

interface LmsPoint {
  age: number;
  M: number;
  sigma: number;
  L: number;
}

interface LmsCurveFile {
  id: LmsMeasureId;
  label: string;
  unit: string;
  family: LmsFamily;
  meta: {
    citation: string;
    doi: string;
    url: string;
    ageRangeYears: [number, number];
  };
  curves: Record<LmsSex, Record<NhanesEthnicity, LmsPoint[]>>;
}

const TABLES: Record<LmsMeasureId, LmsCurveFile> = {
  fatMassIndex: fatMassIndex as unknown as LmsCurveFile,
  percentFat: percentFat as unknown as LmsCurveFile,
  trunkLegsFatRatio: trunkLegsFatRatio as unknown as LmsCurveFile,
  trunkLimbFatMassRatio: trunkLimbFatMassRatio as unknown as LmsCurveFile,
  leanMassIndex: leanMassIndex as unknown as LmsCurveFile,
  appendicularLeanIndex: appendicularLeanIndex as unknown as LmsCurveFile,
  totalBmd: totalBmd as unknown as LmsCurveFile,
  bmcTotal: bmcTotal as unknown as LmsCurveFile,
};

export const LMS_MEASURE_IDS = Object.keys(TABLES) as LmsMeasureId[];

const AGE_MIN = 20;
const AGE_MAX = 85;

const ETHNICITY_LABEL: Record<NhanesEthnicity, string> = {
  white: "White",
  black: "Black",
  mexican_american: "Mexican American",
};

/** Map free-text ethnicity from Health background onto Kelly NHANES groups. */
export function mapNhanesEthnicity(raw: string | null | undefined): {
  ethnicity: NhanesEthnicity;
  matched: boolean;
  label: string;
} {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ethnicity: "white", matched: false, label: ETHNICITY_LABEL.white };
  }
  const value = raw.trim().toLowerCase();
  if (
    /\b(mexican\s*american|mexican-american|hispanic|latino|latina|latinx)\b/.test(value) ||
    value === "mexican american"
  ) {
    return { ethnicity: "mexican_american", matched: true, label: ETHNICITY_LABEL.mexican_american };
  }
  if (/\b(black|african\s*american|afro-?caribbean|caribbean)\b/.test(value) || value === "black") {
    return { ethnicity: "black", matched: true, label: ETHNICITY_LABEL.black };
  }
  if (
    /\b(white|caucasian|european|anglo|australian|new\s*zealand|nz\s*european)\b/.test(value) ||
    value === "white"
  ) {
    return { ethnicity: "white", matched: true, label: ETHNICITY_LABEL.white };
  }
  return { ethnicity: "white", matched: false, label: ETHNICITY_LABEL.white };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Interpolate L, M, σ between 5-year age knots. Clamp outside 20–85. */
export function interpolateLms(
  measureId: LmsMeasureId,
  sex: LmsSex,
  ethnicity: NhanesEthnicity,
  ageYears: number
): { L: number; M: number; sigma: number; ageUsed: number } | null {
  if (!Number.isFinite(ageYears)) return null;
  const rows = TABLES[measureId]?.curves[sex]?.[ethnicity];
  if (!rows?.length) return null;
  const age = Math.min(AGE_MAX, Math.max(AGE_MIN, ageYears));
  if (age <= rows[0].age) {
    const row = rows[0];
    return { L: row.L, M: row.M, sigma: row.sigma, ageUsed: row.age };
  }
  const last = rows[rows.length - 1];
  if (age >= last.age) {
    return { L: last.L, M: last.M, sigma: last.sigma, ageUsed: last.age };
  }
  for (let i = 0; i < rows.length - 1; i += 1) {
    const a = rows[i];
    const b = rows[i + 1];
    if (age >= a.age && age <= b.age) {
      const t = (age - a.age) / (b.age - a.age);
      return {
        L: lerp(a.L, b.L, t),
        M: lerp(a.M, b.M, t),
        sigma: lerp(a.sigma, b.sigma, t),
        ageUsed: age,
      };
    }
  }
  return null;
}

/**
 * Cole LMS z-score. Kelly tables store σ as the population SD (= S × M),
 * so S = σ / M.
 */
export function lmsZScore(value: number, L: number, M: number, sigma: number): number | null {
  if (!(value > 0) || !(M > 0) || !(sigma > 0) || !Number.isFinite(value)) return null;
  const S = sigma / M;
  if (!Number.isFinite(S) || S <= 0) return null;
  if (Math.abs(L) < 1e-12) return Math.log(value / M) / S;
  return (Math.pow(value / M, L) - 1) / (L * S);
}

/** Invert LMS: value at a given z. Null when the transform is not real/positive. */
export function lmsValueAtZ(z: number, L: number, M: number, sigma: number): number | null {
  if (!(M > 0) || !(sigma > 0) || !Number.isFinite(z)) return null;
  const S = sigma / M;
  if (!Number.isFinite(S) || S <= 0) return null;
  if (Math.abs(L) < 1e-12) {
    const value = M * Math.exp(S * z);
    return value > 0 && Number.isFinite(value) ? value : null;
  }
  const inside = 1 + L * S * z;
  if (inside <= 0) return null;
  const value = M * Math.pow(inside, 1 / L);
  return value > 0 && Number.isFinite(value) ? value : null;
}

/**
 * Range-bar segments in measurement units.
 * Adiposity: higher is worse (low fat stays Optimal).
 * Lean / bone: lower is worse (high lean/bone stays Optimal).
 */
export function lmsRangeSegments(
  L: number,
  M: number,
  sigma: number,
  family: LmsFamily = "adiposity"
): Array<{ status: "optimal" | "suboptimal" | "out_of_range"; min?: number; max?: number }> {
  if (family === "adiposity") {
    const hiSub = lmsValueAtZ(1, L, M, sigma);
    const hiOut = lmsValueAtZ(1.645, L, M, sigma);
    if (hiSub === null || hiOut === null || !(hiSub < hiOut)) return [];
    return [
      { status: "optimal", max: hiSub },
      { status: "suboptimal", min: hiSub, max: hiOut },
      { status: "out_of_range", min: hiOut },
    ];
  }
  // lean / bone — lower is worse
  const loOut = lmsValueAtZ(-1.645, L, M, sigma);
  const loSub = lmsValueAtZ(-1, L, M, sigma);
  if (loOut === null || loSub === null || !(loOut < loSub)) return [];
  return [
    { status: "out_of_range", max: loOut },
    { status: "suboptimal", min: loOut, max: loSub },
    { status: "optimal", min: loSub },
  ];
}

/** Standard normal CDF via erf. */
export function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const t = 1 / (1 + p * ax);
  const y = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-ax * ax);
  return sign * y;
}

export function percentileFromZ(z: number): number {
  return normalCdf(z) * 100;
}

/**
 * Member status from LMS z with direction:
 * - adiposity: only high values flag (low fat is Optimal)
 * - lean / bone: only low values flag (high lean/bone is Optimal)
 */
export function statusFromZ(
  z: number,
  family: LmsFamily
): Exclude<MemberStatus, "unclassified"> {
  if (family === "adiposity") {
    if (z <= 1) return "optimal";
    if (z <= 1.645) return "suboptimal";
    return "out_of_range";
  }
  // lean / bone
  if (z >= -1) return "optimal";
  if (z >= -1.645) return "suboptimal";
  return "out_of_range";
}

/** @deprecated Prefer {@link statusFromZ} with a family. Kept for two-sided |z| checks in tests. */
export function statusFromAbsZ(absZ: number): Exclude<MemberStatus, "unclassified"> {
  if (absZ <= 1) return "optimal";
  if (absZ <= 1.645) return "suboptimal";
  return "out_of_range";
}

export function toneFromStatus(status: Exclude<MemberStatus, "unclassified">): "steady" | "attention" | "alert" {
  if (status === "optimal") return "steady";
  if (status === "suboptimal") return "attention";
  return "alert";
}

export function badgeFromStatus(status: Exclude<MemberStatus, "unclassified">): string {
  if (status === "optimal") return "Optimal";
  if (status === "suboptimal") return "Suboptimal";
  return "Out of range";
}

function ordinal(value: number): string {
  const rounded = Math.round(value);
  const mod100 = rounded % 100;
  const suffix =
    mod100 >= 11 && mod100 <= 13
      ? "th"
      : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[rounded % 10] ?? "th";
  return `${rounded}${suffix}`;
}

export interface LmsLookupInput {
  measureId: LmsMeasureId;
  value: number;
  sex: LmsSex;
  ageYears: number;
  /** Free-text ethnicity; unmatched falls back to White. */
  ethnicityText?: string | null;
}

export interface LmsLookupResult {
  measureId: LmsMeasureId;
  family: LmsFamily;
  zScore: number;
  absZ: number;
  percentile: number;
  status: Exclude<MemberStatus, "unclassified">;
  badge: string;
  tone: "steady" | "attention" | "alert";
  ethnicity: NhanesEthnicity;
  ethnicityMatched: boolean;
  ethnicityLabel: string;
  median: number;
  ageUsed: number;
  /** Value-space segments for the range bar (|z| bands). */
  segments: ReturnType<typeof lmsRangeSegments>;
  /** One line for the measure dialog: percentile against NHANES. */
  reference: string;
  note: string;
  concern: string | null;
}

function concernFor(
  family: LmsFamily,
  status: Exclude<MemberStatus, "unclassified">
): string | null {
  if (status === "optimal") return null;
  if (family === "adiposity") {
    return status === "out_of_range"
      ? "Fat for your age, sex and ethnicity sits well above the published NHANES middle."
      : "Fat for your age, sex and ethnicity sits above the published NHANES middle.";
  }
  if (family === "lean") {
    return status === "out_of_range"
      ? "Lean tissue for your age, sex and ethnicity sits well below the published NHANES middle."
      : "Lean tissue for your age, sex and ethnicity sits below the published NHANES middle.";
  }
  return status === "out_of_range"
    ? "Whole-body bone mineral for your age, sex and ethnicity sits well below the published NHANES middle. This is not a diagnosis of osteoporosis."
    : "Whole-body bone mineral for your age, sex and ethnicity sits below the published NHANES middle. This is not a diagnosis of osteoporosis.";
}

/** Look up one measure on the Kelly NHANES LMS curves. Null when inputs are incomplete. */
export function lookupLms(input: LmsLookupInput): LmsLookupResult | null {
  const table = TABLES[input.measureId];
  if (!table) return null;
  const mapped = mapNhanesEthnicity(input.ethnicityText);
  const params = interpolateLms(input.measureId, input.sex, mapped.ethnicity, input.ageYears);
  if (!params) return null;
  const z = lmsZScore(input.value, params.L, params.M, params.sigma);
  if (z === null || !Number.isFinite(z)) return null;
  const absZ = Math.abs(z);
  const status = statusFromZ(z, table.family);
  const percentile = percentileFromZ(z);
  const ethnicityNote = mapped.matched
    ? null
    : "Your ethnicity was not matched to the NHANES White, Black or Mexican American groups, so the White curve was used.";
  const boneNote =
    table.family === "bone"
      ? "A whole-body bone figure is not the scan used to diagnose osteoporosis at the hip or spine."
      : null;
  const directionNote =
    table.family === "adiposity"
      ? "Only higher fat than the NHANES middle is flagged; lower fat stays Optimal."
      : table.family === "lean"
        ? "Only lower lean tissue than the NHANES middle is flagged; higher lean stays Optimal."
        : null;
  const note = [ethnicityNote, boneNote, directionNote].filter(Boolean).join(" ");

  return {
    measureId: input.measureId,
    family: table.family,
    zScore: z,
    absZ,
    percentile,
    status,
    badge: badgeFromStatus(status),
    tone: toneFromStatus(status),
    ethnicity: mapped.ethnicity,
    ethnicityMatched: mapped.matched,
    ethnicityLabel: mapped.label,
    median: params.M,
    ageUsed: params.ageUsed,
    segments: lmsRangeSegments(params.L, params.M, params.sigma, table.family),
    reference: `${ordinal(percentile)} percentile for age, sex and ethnicity (Kelly et al., 2009, NHANES ${mapped.label}). Median for this group: ${formatMedian(params.M, input.measureId)}.`,
    note: note || "Compared with published NHANES age, sex and ethnicity curves. Not a diagnosis.",
    concern: concernFor(table.family, status),
  };
}

function formatMedian(M: number, measureId: LmsMeasureId): string {
  if (measureId === "bmcTotal") return `${Math.round(M)} g`;
  if (measureId === "totalBmd") return `${M.toFixed(3)} g/cm²`;
  if (measureId === "percentFat") return `${M.toFixed(1)}%`;
  if (measureId === "trunkLegsFatRatio" || measureId === "trunkLimbFatMassRatio") return M.toFixed(3);
  return `${M.toFixed(2)} kg/m²`;
}

export function lmsCitation(): { title: string; detail: string } {
  const meta = TABLES.fatMassIndex.meta;
  return {
    title: "NHANES body-composition LMS curves",
    detail: `${meta.citation} DOI ${meta.doi}. Adult ages 20–85, White / Black / Mexican American.`,
  };
}

export function isLmsMeasureId(id: string): id is LmsMeasureId {
  return id in TABLES;
}
