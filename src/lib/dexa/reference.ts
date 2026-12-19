/**
 * Published comparisons for a DEXA scan.
 *
 * Composition metrics with age and sex use Kelly NHANES LMS curves (percentile
 * and |z| status bands). Fixed cut-offs still grade BMI, VAT area, android/gynoid,
 * ALM÷BMI and EWGSOP2 appendicular lean. Nothing here diagnoses obesity,
 * sarcopenia or osteoporosis. A low whole-body T-score is flagged for follow-up,
 * and a high one is never marked as favourable: a whole-body scan can miss low
 * density at the hip or spine.
 *
 * These ranges are a published starting point and are not signed off as Sanative's own.
 *
 * Bounds follow the published tables. A shared boundary belongs to the band that
 * starts there, and a closed top (such as "5–9") includes its top value.
 */
import type { RangeSegment } from "@/lib/biomarkers/status/segments";
import type { MemberStatus } from "@/lib/biomarkers/status/vocabulary";
import { dexaHeadlines, formatDexaNumber } from "./display";
import { badgeFromStatus, lmsCitation, lookupLms, type LmsLookupResult, type LmsMeasureId } from "./lms";
import {
  DEXA_REGION_LABEL,
  type DexaCompositionRow,
  type DexaIndexKey,
  type DexaRegion,
  type DexaReportData,
} from "./report";

/** Optional member demographics used when the scan omits age, sex or ethnicity. */
export interface DexaDemographics {
  ageYears?: number | null;
  sex?: "female" | "male" | null;
  /** Free-text ethnicity from Health background. */
  ethnicity?: string | null;
}

export const DEXA_REFERENCE_SIGNED_OFF = false;

export const DEXA_REFERENCE_NOTICE = DEXA_REFERENCE_SIGNED_OFF
  ? "These comparisons use published ranges. They describe the measurement, and they are not a diagnosis or a target set for you. Your practitioner reads them with the rest of your results."
  : "These comparisons use published ranges as a starting point. They have not been signed off as Sanative's own ranges. They are not a diagnosis, and they are not a target set for you. Your practitioner reads them with the rest of your results.";

export const DEXA_CATEGORIES = [
  { id: "body", label: "Body composition", about: "Body weight, and how much of it is fat, lean tissue and bone." },
  { id: "metabolic", label: "Metabolic health", about: "Fat mass for your height, and the fat stored around your organs." },
  {
    id: "muscle",
    label: "Muscle health",
    about: "Lean tissue in the arms, legs and trunk, and an estimate of skeletal muscle. Strength is measured separately and is not on this scan.",
  },
  { id: "distribution", label: "Fat distribution", about: "Where fat sits: around the waist, the hips, the trunk and the limbs." },
  {
    id: "bone",
    label: "Bone health",
    about: "Whole-body and regional bone density. A whole-body scan is not the scan used to diagnose osteoporosis.",
  },
  { id: "energy", label: "Energy metabolism", about: "The energy the scan estimates your body uses at rest." },
] as const;

export type DexaCategoryId = (typeof DEXA_CATEGORIES)[number]["id"];

export type DexaTone = "steady" | "attention" | "alert" | "plain";

export interface DexaMeasure {
  id: string;
  category: DexaCategoryId;
  label: string;
  value: number;
  display: string;
  unit: string;
  /** The comparison in words. Tracking and unclassified results still get a plain phrase. */
  badge: string;
  tone: DexaTone;
  /**
   * The same status a blood result uses. A measurement with no published range is unclassified.
   * Optimal, Suboptimal and Out of range are the only grades shown.
   */
  status: MemberStatus;
  /** Segments for the same range bar the biomarker list draws. Empty when there is no range. */
  segments: RangeSegment[];
  /** What this measurement is, in plain words. */
  about: string | null;
  /** The published comparison, in words, shown when the result is opened. */
  reference: string | null;
  note: string | null;
  /** Why a flagged result is worth raising. Only set when the result is not favourable. */
  concern: string | null;
  /** Wording the scan provider printed, shown as theirs. */
  providerPrinted: string | null;
  /** NHANES LMS percentile when an age/sex curve was applied. */
  percentile: number | null;
  /** Short label such as "72nd for age/sex/ethnicity (NHANES)". */
  percentileLabel: string | null;
  /** LMS z-score when applied. */
  zScore: number | null;
  /** True when Optimal/Suboptimal/Out of range came from NHANES LMS |z| bands. */
  usesLmsStatus: boolean;
  previous: { display: string; value: number; status: MemberStatus; date: string } | null;
}

export interface DexaReferenceOptions {
  previous?: { scanDate: string; report: DexaReportData } | null;
  demographics?: DexaDemographics | null;
}

export interface DexaSummaryItem {
  id: string;
  label: string;
  display: string;
  unit: string;
  status: MemberStatus;
  /** The comparison, and for a flagged result why it is worth raising. */
  text: string;
}

export interface DexaSummaryReading {
  /** The category or theme this paragraph covers. */
  title: string;
  /** One or two sentences that restate the numbers on file for this area. */
  body: string;
}

export interface DexaSummary {
  headline: string;
  statement: string;
  /**
   * A short reading of each area with numbers on file.
   * Deterministic: it only restates the comparisons and tracked results above.
   */
  readings: DexaSummaryReading[];
  /** Results outside the favourable range, most marked first. */
  concerns: DexaSummaryItem[];
  /** Results in the favourable range of a published guide value. */
  favourable: DexaSummaryItem[];
  /** Results followed over time, with no grade. */
  tracked: number;
  /** What this scan cannot show. */
  limits: string[];
}

export interface DexaGuide {
  id: "scan" | "visceral" | "numbers" | "bone" | "prepare";
  title: string;
  paragraphs: string[];
  points: string[];
}

export interface DexaGlance {
  id: string;
  label: string;
  value: string;
  unit: string;
  detail: string | null;
  providerNote: string | null;
}

export interface DexaReferenceReport {
  scanDate: string;
  sex: "female" | "male" | null;
  ageYears: number | null;
  heightCm: number | null;
  weightKg: number | null;
  notice: string;
  /** The four headline numbers the Health scan page leads with. */
  glance: DexaGlance[];
  /** Footnotes the scan provider printed on the report. */
  notes: string[];
  summary: DexaSummary;
  categories: Array<{ id: DexaCategoryId; label: string; about: string; measures: DexaMeasure[] }>;
  guides: DexaGuide[];
  sources: Array<{ title: string; detail: string }>;
}

const PLACES: Record<string, number> = {
  totalMassKg: 1,
  bmi: 2,
  metabolicRateKcal: 0,
  percentFat: 1,
  fatMassIndex: 2,
  androidGynoidRatio: 2,
  trunkLegsFatRatio: 2,
  trunkLimbFatMassRatio: 2,
  vatAreaCm2: 1,
  vatMassG: 0,
  vatVolumeCm3: 0,
  satAreaCm2: 1,
  percentLean: 1,
  leanMassIndex: 2,
  appendicularLeanIndex: 2,
  appendicularLeanKg: 1,
  percentBone: 1,
  bmcHeightIndex: 2,
  totalBmd: 3,
  tScore: 1,
  zScore: 1,
};

const LIMB_REGIONS = ["left_arm", "right_arm", "left_leg", "right_leg"] as const;

/** Regions that make up the trunk on a report that does not print a trunk line. */
const TRUNK_PARTS = ["left_ribs", "right_ribs", "t_spine", "l_spine", "pelvis"] as const;

/** Bone regions shown on their own line. The total has its own entry, and the head is left out. */
const BONE_REGIONS: readonly DexaRegion[] = [
  "left_arm",
  "right_arm",
  "left_ribs",
  "right_ribs",
  "t_spine",
  "l_spine",
  "pelvis",
  "trunk",
  "left_leg",
  "right_leg",
];

/** Android / gynoid guide values: below 0.8 for women and below 1.0 for men. */
const ANDROID_GYNOID_GUIDE = { female: 0.8, male: 1 } as const;

/** Appendicular lean mass divided by BMI, FNIH Sarcopenia Project 2014. */
const ALM_BMI_CUT = { female: 0.512, male: 0.789 } as const;

/** The skeletal muscle equation was developed in adults with a BMI under 35. */
const MUSCLE_ESTIMATE_BMI_LIMIT = 35;

const UC_DAVIS = "UC Davis Health, DXA body composition guide";

type Draft = Omit<DexaMeasure, "previous" | "status"> & { segments?: RangeSegment[] };

interface Grade {
  badge: string;
  tone: DexaTone;
  reference: string | null;
  note: string | null;
  concern?: string | null;
  percentile?: number | null;
  percentileLabel?: string | null;
  zScore?: number | null;
  /** When true, status came from NHANES LMS |z| bands. */
  lms?: boolean;
  /** Pre-built range bar (LMS value-space bands, or leave unset for dexaSegments). */
  segments?: RangeSegment[];
}

function resolveSex(
  report: DexaReportData,
  demographics?: DexaDemographics | null
): "female" | "male" | null {
  return report.sex ?? demographics?.sex ?? null;
}

function resolveAgeYears(
  report: DexaReportData,
  demographics?: DexaDemographics | null
): number | null {
  if (typeof report.ageYears === "number" && Number.isFinite(report.ageYears)) return report.ageYears;
  if (typeof demographics?.ageYears === "number" && Number.isFinite(demographics.ageYears)) {
    return demographics.ageYears;
  }
  return null;
}

function percentileLabelOf(lms: LmsLookupResult): string {
  const rounded = Math.round(lms.percentile);
  const mod100 = rounded % 100;
  const suffix =
    mod100 >= 11 && mod100 <= 13
      ? "th"
      : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[rounded % 10] ?? "th";
  return `${rounded}${suffix} for age/sex/ethnicity (NHANES)`;
}

function gradeFromLms(lms: LmsLookupResult): Grade {
  return {
    badge: lms.badge,
    tone: lms.tone,
    reference: lms.reference,
    note: lms.note,
    concern: lms.concern,
    percentile: lms.percentile,
    percentileLabel: percentileLabelOf(lms),
    zScore: lms.zScore,
    lms: true,
    segments: lms.segments,
  };
}

/** LMS grade when age and sex are known; otherwise null. */
function tryLms(
  measureId: LmsMeasureId,
  value: number,
  sex: "female" | "male" | null,
  ageYears: number | null,
  ethnicity: string | null | undefined
): Grade | null {
  if (sex === null || ageYears === null) return null;
  const lms = lookupLms({ measureId, value, sex, ageYears, ethnicityText: ethnicity });
  return lms ? gradeFromLms(lms) : null;
}

/** The biomarker status that matches a comparison. */
export function dexaStatus(tone: DexaTone): MemberStatus {
  if (tone === "steady") return "optimal";
  if (tone === "attention") return "suboptimal";
  if (tone === "alert") return "out_of_range";
  return "unclassified";
}

/** Weight cut-offs in kg for a height, from the same adult BMI bands (18.5 / 25 / 30). */
export function weightBandsForHeightM(heightM: number): { low: number; high: number; excess: number } | null {
  if (!(heightM > 0) || !Number.isFinite(heightM)) return null;
  const area = heightM * heightM;
  return { low: 18.5 * area, high: 25 * area, excess: 30 * area };
}

/** The range bar for a classified measurement. Empty when it is not classified. */
export function dexaSegments(
  id: string,
  sex: "female" | "male" | null,
  _usesLmsStatus = false,
  heightCm: number | null = null
): RangeSegment[] {
  if (id === "bmi") {
    return [
      { status: "suboptimal", max: 18.5 },
      { status: "optimal", min: 18.5, max: 25 },
      { status: "suboptimal", min: 25, max: 30 },
      { status: "out_of_range", min: 30 },
    ];
  }
  if (id === "totalMassKg" && typeof heightCm === "number" && heightCm > 0) {
    const bands = weightBandsForHeightM(heightCm / 100);
    if (!bands) return [];
    return [
      { status: "suboptimal", max: bands.low },
      { status: "optimal", min: bands.low, max: bands.high },
      { status: "suboptimal", min: bands.high, max: bands.excess },
      { status: "out_of_range", min: bands.excess },
    ];
  }
  if (id === "fatMassIndex" && sex) {
    const low = sex === "female" ? 5 : 3;
    const high = sex === "female" ? 9 : 6;
    const excess = sex === "female" ? 13 : 9;
    return [
      { status: "suboptimal", max: low },
      { status: "optimal", min: low, max: high },
      { status: "suboptimal", min: high, max: excess },
      { status: "out_of_range", min: excess },
    ];
  }
  if (id === "vatAreaCm2") {
    return [
      { status: "optimal", max: 100 },
      { status: "suboptimal", min: 100, max: 160 },
      { status: "out_of_range", min: 160 },
    ];
  }
  if ((id === "appendicularLeanIndex" || id === "appendicularLeanKg") && sex) {
    const cut = id === "appendicularLeanIndex" ? (sex === "female" ? 5.5 : 7) : sex === "female" ? 15 : 20;
    return [
      { status: "suboptimal", max: cut },
      { status: "optimal", min: cut },
    ];
  }
  if (id === "almBmi" && sex) {
    return [
      { status: "suboptimal", max: ALM_BMI_CUT[sex] },
      { status: "optimal", min: ALM_BMI_CUT[sex] },
    ];
  }
  if (id === "androidGynoidRatio" && sex) {
    return [
      { status: "optimal", max: ANDROID_GYNOID_GUIDE[sex] },
      { status: "suboptimal", min: ANDROID_GYNOID_GUIDE[sex] },
    ];
  }
  // The whole-body T-score has no bar: a high score is not marked as favourable.
  return [];
}

function shown(value: number, places: number): string {
  return formatDexaNumber(value, places, places);
}

function index(report: DexaReportData, key: DexaIndexKey): number | null {
  const value = report.indices[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function row(report: DexaReportData, region: DexaRegion): DexaCompositionRow | null {
  return report.composition.find((entry) => entry.region === region) ?? null;
}

/** Arms and legs lean tissue, in kg, when every limb was printed. */
export function appendicularLeanKg(report: DexaReportData): number | null {
  const grams = LIMB_REGIONS.map((region) => row(report, region)?.leanG ?? null);
  if (grams.some((value) => value === null)) return null;
  return (grams as number[]).reduce((sum, value) => sum + value, 0) / 1000;
}

/**
 * Total skeletal muscle, in kg, from Kim et al. 2002:
 * 1.13 × appendicular lean tissue − 0.02 × age + 0.61 for men + 0.97.
 * Null when a limb, the age or the sex is missing, or the BMI is outside the group it was built on.
 */
export function skeletalMuscleKg(report: DexaReportData): number | null {
  const limbs = appendicularLeanKg(report);
  if (limbs === null || report.sex === null || typeof report.ageYears !== "number") return null;
  const bmi = index(report, "bmi");
  if (bmi !== null && bmi >= MUSCLE_ESTIMATE_BMI_LIMIT) return null;
  const estimate = 1.13 * limbs - 0.02 * report.ageYears + (report.sex === "male" ? 0.61 : 0) + 0.97;
  return estimate > 0 ? estimate : null;
}

interface RegionSum {
  fatG: number;
  leanG: number | null;
  /** Fat as a share of the tissue the scanner weighed in these regions. */
  percentFat: number;
  /** True when more than one printed region was added together. */
  added: boolean;
}

/** Fat and lean across one or more regions. Null unless every region printed its fat and its mass. */
function regionSum(report: DexaReportData, regions: readonly DexaRegion[]): RegionSum | null {
  let fat = 0;
  let mass = 0;
  let lean = 0;
  let hasLean = true;
  for (const region of regions) {
    const entry = row(report, region);
    const regionMass = entry?.tissueG ?? entry?.totalMassG ?? null;
    if (!entry || entry.fatG === null || regionMass === null || regionMass <= 0) return null;
    fat += entry.fatG;
    mass += regionMass;
    if (entry.leanG === null) hasLean = false;
    else lean += entry.leanG;
  }
  if (regions.length === 0 || mass <= 0) return null;
  const only = regions.length === 1 ? row(report, regions[0]) : null;
  return {
    fatG: fat,
    leanG: hasLean ? lean : null,
    percentFat: only?.percentFat ?? (fat / mass) * 100,
    added: regions.length > 1,
  };
}

/** The trunk as the report printed it, or added from the ribs, spine and pelvis. */
function trunkSum(report: DexaReportData): RegionSum | null {
  return regionSum(report, ["trunk"]) ?? regionSum(report, TRUNK_PARTS);
}

function sexLabel(sex: "female" | "male"): string {
  return sex === "female" ? "women" : "men";
}

/** Member-facing badge for a graded (non-plain) tone. */
function gradedBadge(tone: "steady" | "attention" | "alert"): string {
  return badgeFromStatus(tone === "steady" ? "optimal" : tone === "attention" ? "suboptimal" : "out_of_range");
}

/**
 * Fat mass index bands from Kelly et al. 2009 (NHANES), sex-only fallback when age is missing.
 * Direction matches LMS adiposity: only high fat flags; at or below the published middle stays Optimal.
 */
export function classifyFatMassIndex(
  value: number,
  sex: "female" | "male"
): { badge: string; tone: DexaTone; reference: string; note: string | null; concern: string | null } {
  const female = sex === "female";
  const normal = female ? "5–9" : "3–6";
  const reference = `Published range for ${sexLabel(sex)}: ${normal} kg/m² (Kelly et al., 2009, NHANES).`;
  const note =
    "Only higher fat than this published band is flagged. Lower fat for height stays Optimal on this scale (same direction as the age-specific NHANES curves).";
  const normalLow = female ? 5 : 3;
  const normalHigh = female ? 9 : 6;
  const excessHigh = female ? 13 : 9;
  const high = "Fat mass is high for your height.";
  if (value < normalLow) {
    return { badge: gradedBadge("steady"), tone: "steady", reference, note, concern: null };
  }
  if (value <= normalHigh) {
    return { badge: gradedBadge("steady"), tone: "steady", reference, note, concern: null };
  }
  if (value <= excessHigh) {
    return { badge: gradedBadge("attention"), tone: "attention", reference, note, concern: high };
  }
  return { badge: gradedBadge("alert"), tone: "alert", reference, note, concern: high };
}

function classifyBmi(value: number): Grade {
  const reference = "General adult range: 18.5–24.9 kg/m².";
  const note =
    "BMI is two-sided: both underweight and high weight-for-height are flagged. That is different from body-fat measures, where only higher fat is flagged. BMI cannot tell fat from muscle, and it is not an age-specific target.";
  const low = "Body weight is low for your height.";
  const high = "Body weight is high for your height. BMI cannot tell fat from muscle, so it is read with fat mass index.";
  if (value < 18.5) {
    return { badge: gradedBadge("attention"), tone: "attention", reference, note, concern: low };
  }
  if (value < 25) return { badge: gradedBadge("steady"), tone: "steady", reference, note };
  if (value < 30) {
    return { badge: gradedBadge("attention"), tone: "attention", reference, note, concern: high };
  }
  return { badge: gradedBadge("alert"), tone: "alert", reference, note, concern: high };
}

/**
 * Grade absolute weight using the adult BMI bands at this height
 * (weight = BMI × height²). Same status story as BMI; still cannot tell fat from muscle.
 */
export function classifyWeightForHeight(valueKg: number, heightCm: number): Grade {
  const bands = weightBandsForHeightM(heightCm / 100);
  const reference =
    bands != null
      ? `For your height (${shown(heightCm, 0)} cm), the general adult BMI bands of 18.5–24.9 kg/m² correspond to about ${shown(bands.low, 1)}–${shown(bands.high, 1)} kg.`
      : "General adult BMI bands applied to your height.";
  const note =
    "This is the same two-sided comparison as BMI, shown in kilograms for your height: both low and high weight-for-height are flagged. That differs from body-fat grades, where only higher fat is flagged. Weight alone cannot tell fat from muscle, and it is not an age-specific target.";
  const low = "Body weight is low for your height.";
  const high = "Body weight is high for your height. Weight alone cannot tell fat from muscle, so it is read with fat mass index.";
  if (!bands) {
    return {
      badge: "Tracking",
      tone: "plain",
      reference: null,
      note: "Height is needed to grade body weight. It is followed over time.",
    };
  }
  if (valueKg < bands.low) {
    return { badge: gradedBadge("attention"), tone: "attention", reference, note, concern: low };
  }
  if (valueKg < bands.high) return { badge: gradedBadge("steady"), tone: "steady", reference, note };
  if (valueKg < bands.excess) {
    return { badge: gradedBadge("attention"), tone: "attention", reference, note, concern: high };
  }
  return { badge: gradedBadge("alert"), tone: "alert", reference, note, concern: high };
}

function classifyVatArea(value: number): Grade {
  const reference = "Indicative thresholds: below 100, 100–160, and above 160 cm².";
  const note =
    "Higher visceral fat is what is flagged. These thresholds are not specific to this scanner, and they depend on sex and the reference population. A result below 100 cm² does not rule out metabolic or cardiovascular disease.";
  const concern =
    "Fat around the organs is at a level that published research links with a higher risk of metabolic and heart disease.";
  if (value < 100) return { badge: gradedBadge("steady"), tone: "steady", reference, note };
  if (value <= 160) return { badge: gradedBadge("attention"), tone: "attention", reference, note, concern };
  return { badge: gradedBadge("alert"), tone: "alert", reference, note, concern };
}

function classifyLowMass(
  value: number,
  cut: string,
  threshold: number,
  sex: "female" | "male",
  source: string
): Grade {
  const reference = `Low-mass threshold for ${sexLabel(sex)}: ${cut} (${source}).`;
  const note =
    "Only low lean mass against this threshold is flagged; higher lean mass stays Optimal. Being above or below the threshold is not a diagnosis of sarcopenia. Strength and physical performance are separate.";
  if (value < threshold) {
    return {
      badge: gradedBadge("attention"),
      tone: "attention",
      reference,
      note,
      concern:
        "Lean tissue in the arms and legs is below a published low-mass threshold. Strength and physical performance are checked separately.",
    };
  }
  return { badge: gradedBadge("steady"), tone: "steady", reference, note };
}

function classifyAndroidGynoid(value: number, sex: "female" | "male"): Grade {
  const cut = ANDROID_GYNOID_GUIDE[sex];
  const reference = `Guide value for ${sexLabel(sex)}: below ${shown(cut, 1)} (${UC_DAVIS}).`;
  const note =
    "Higher waist-to-hip fat share is what is flagged. This is a guide value, not a firm limit, and it does not adjust for age. It is read with visceral fat and the rest of your results.";
  if (value < cut) return { badge: gradedBadge("steady"), tone: "steady", reference, note };
  return {
    badge: gradedBadge("attention"),
    tone: "attention",
    reference,
    note,
    concern: "More fat is carried around the waist than around the hips, compared with the guide value.",
  };
}

/**
 * A low whole-body T-score is flagged for follow-up. A score above −1.0 stays ungraded,
 * because a whole-body scan can miss low density at the hip or spine.
 */
function gradeTScore(value: number): Grade {
  const reference = `On whole-body guides (${UC_DAVIS}): above −1.0 is often described as typical against a young adult; −1.0 to −2.5 is linked with a higher chance of low bone mass; below −2.5 with a higher chance of osteoporosis. Those bands are for context on a whole-body scan only.`;
  const note =
    "This number does not diagnose brittle bones, low bone mass or osteoporosis, and it does not mean fracture risk is zero. A whole-body scan averages the skeleton and can miss low density at the hip and spine — the sites used for a diagnostic bone scan. Your doctor reads it with age, falls, fractures, medicines and hormones. A higher T-score is never marked Optimal here, because the scan can miss low density at the hip or spine.";
  if (value > -1) return { badge: "Not for diagnosis", tone: "plain", reference, note };
  const concern =
    value >= -2.5
      ? "On whole-body guides this T-score sits in the band linked with a higher chance of low bone mass. It is not a diagnosis. Ask your doctor whether a dedicated hip and spine bone density scan is needed."
      : "On whole-body guides this T-score sits in the band linked with a higher chance of osteoporosis. It is not a diagnosis of brittle bones. Ask your doctor about a dedicated hip and spine bone density scan.";
  const tone: DexaTone = value >= -2.5 ? "attention" : "alert";
  return { badge: gradedBadge(tone), tone, reference, note, concern };
}

function unavailable(sex: "female" | "male" | null, what: string): Grade {
  if (sex === null) {
    return {
      badge: "Reference not on file",
      tone: "plain",
      reference: null,
      note: `Sex is not recorded on this scan, so ${what} is not classified.`,
    };
  }
  return {
    badge: "Reference not on file",
    tone: "plain",
    reference: null,
    note: `${what} needs an age and sex reference curve, which is not on file. It is not classified.`,
  };
}

function tracking(note: string): Grade {
  return { badge: "Tracking", tone: "plain", reference: null, note };
}

function ordinal(value: number): string {
  const rounded = Math.round(value);
  const mod100 = rounded % 100;
  const suffix =
    mod100 >= 11 && mod100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[rounded % 10] ?? "th";
  return `${rounded}${suffix}`;
}

function providerPercentile(report: DexaReportData, key: DexaIndexKey): string | null {
  const printed = report.percentiles[key];
  if (!printed) return null;
  const parts: string[] = [];
  if (printed.youngNormal !== null) parts.push(`${ordinal(printed.youngNormal)} percentile against young adults`);
  if (printed.ageMatched !== null) parts.push(`${ordinal(printed.ageMatched)} percentile against people your age`);
  if (parts.length === 0) return null;
  return `On the scan provider's report: ${parts.join("; ")}.`;
}

const UNITS: Partial<Record<DexaIndexKey, string>> = {
  totalMassKg: "kg",
  bmi: "kg/m²",
  metabolicRateKcal: "kcal/day",
  percentFat: "%",
  fatMassIndex: "kg/m²",
  vatAreaCm2: "cm²",
  vatMassG: "g",
  vatVolumeCm3: "cm³",
  satAreaCm2: "cm²",
  percentLean: "%",
  leanMassIndex: "kg/m²",
  appendicularLeanIndex: "kg/m²",
  percentBone: "%",
  totalBmd: "g/cm²",
};

const REGIONAL_BONE_NOTE =
  "Bone density in this region from the whole-body pass. Use it to follow change at that site over time. It is not the reading used to diagnose osteoporosis at the hip or spine.";

function measuresOf(report: DexaReportData, demographics?: DexaDemographics | null): Draft[] {
  const sex = resolveSex(report, demographics);
  const ageYears = resolveAgeYears(report, demographics);
  const ethnicity = demographics?.ethnicity ?? null;
  const list: Draft[] = [];

  const add = (
    base: {
      id: string;
      category: DexaCategoryId;
      label: string;
      value: number;
      places: number;
      unit: string;
      about: string | null;
      providerPrinted?: string | null;
    },
    grade: Grade
  ) => {
    list.push({
      id: base.id,
      category: base.category,
      label: base.label,
      value: base.value,
      display: shown(base.value, base.places),
      unit: base.unit,
      about: base.about,
      badge: grade.badge,
      tone: grade.tone,
      reference: grade.reference,
      note: grade.note,
      concern: grade.concern ?? null,
      providerPrinted: base.providerPrinted ?? null,
      percentile: grade.percentile ?? null,
      percentileLabel: grade.percentileLabel ?? null,
      zScore: grade.zScore ?? null,
      usesLmsStatus: grade.lms === true,
      segments: grade.segments,
    });
  };

  const addIndex = (
    key: DexaIndexKey,
    category: DexaCategoryId,
    label: string,
    about: string,
    grade: Grade,
    providerPrinted: string | null = null
  ) => {
    const value = index(report, key);
    if (value === null) return;
    add({ id: key, category, label, value, places: PLACES[key] ?? 1, unit: UNITS[key] ?? "", about, providerPrinted }, grade);
  };

  const total = row(report, "total");
  const bmi = index(report, "bmi");
  const weight = index(report, "totalMassKg") ?? report.weightKg;
  const heightM =
    typeof report.heightCm === "number" && report.heightCm > 0
      ? report.heightCm / 100
      : weight != null && bmi != null && bmi > 0
        ? Math.sqrt(weight / bmi)
        : null;
  /** Height used to turn BMI bands into kg bands (printed height, or implied from weight ÷ BMI). */
  const heightCmForWeight = heightM != null && heightM > 0 ? heightM * 100 : null;

  /* ---------------------------- Body composition ---------------------------- */

  {
    const weightKg = index(report, "totalMassKg");
    const weightGrade =
      weightKg !== null && heightCmForWeight !== null
        ? classifyWeightForHeight(weightKg, heightCmForWeight)
        : tracking("Height is needed to grade body weight against the adult BMI bands. It is followed over time.");
    addIndex(
      "totalMassKg",
      "body",
      "Total body weight",
      "Your weight as the scanner measured it: fat, lean tissue and bone together.",
      weightGrade
    );
  }

  if (bmi !== null) {
    add(
      {
        id: "bmi",
        category: "body",
        label: "Body mass index (BMI)",
        value: bmi,
        places: PLACES.bmi,
        unit: "kg/m²",
        about: "Body weight divided by height squared. It cannot tell fat from muscle.",
      },
      classifyBmi(bmi)
    );
  }

  const wholeFat = index(report, "percentFat");
  const bodyFatLms = wholeFat !== null ? tryLms("percentFat", wholeFat, sex, ageYears, ethnicity) : null;
  const bodyFat = bodyFatLms ?? unavailable(sex, "Total body fat");
  const tissueFat = total?.percentFat ?? null;
  if (tissueFat !== null && wholeFat !== null && Math.abs(tissueFat - wholeFat) >= 0.2) {
    bodyFat.note = `${bodyFat.note ?? ""} The scan also prints ${shown(tissueFat, 1)}% tissue fat. The two use different denominators and are not interchangeable.`.trim();
  }
  addIndex(
    "percentFat",
    "body",
    "Total body fat",
    "The share of your body mass that is fat. It moves when fat changes, and also when lean tissue changes.",
    bodyFat,
    providerPercentile(report, "percentFat")
  );

  if (total?.fatG != null) {
    add(
      {
        id: "fatMassKg",
        category: "body",
        label: "Total fat mass",
        value: total.fatG / 1000,
        places: 1,
        unit: "kg",
        about: "The weight of all the fat the scanner measured.",
      },
      tracking("A mass in kilograms is individual. It is followed over time, and fat mass index compares it with your height.")
    );
  }

  addIndex(
    "percentLean",
    "body",
    "Total body lean",
    "The share of your body mass that is lean tissue: muscle, organs and body water.",
    unavailable(sex, "Total body lean")
  );

  if (total?.leanG != null) {
    add(
      {
        id: "leanMassKg",
        category: "body",
        label: "Total lean mass",
        value: total.leanG / 1000,
        places: 1,
        unit: "kg",
        about: "The weight of everything that is not fat or bone mineral: muscle, organs and body water.",
      },
      tracking("A mass in kilograms is individual. It is followed over time.")
    );
  }

  const fatFreeG =
    total?.leanPlusBmcG ?? (total && total.leanG !== null && total.bmcG !== null ? total.leanG + total.bmcG : null);
  if (fatFreeG !== null) {
    add(
      {
        id: "fatFreeMassKg",
        category: "body",
        label: "Fat-free mass",
        value: fatFreeG / 1000,
        places: 1,
        unit: "kg",
        about: "Lean tissue and bone mineral together: everything that is not fat.",
      },
      tracking("A mass in kilograms is individual. It is followed over time.")
    );
  }

  /* ---------------------------- Metabolic health ---------------------------- */

  const fmi = index(report, "fatMassIndex");
  if (fmi !== null) {
    const lms = tryLms("fatMassIndex", fmi, sex, ageYears, ethnicity);
    const graded =
      lms ??
      (sex === null ? unavailable(null, "fat mass index") : classifyFatMassIndex(fmi, sex));
    add(
      {
        id: "fatMassIndex",
        category: "metabolic",
        label: "Fat mass / height² (FMI)",
        value: fmi,
        places: 2,
        unit: "kg/m²",
        about: "Fat mass in kilograms divided by height in metres squared. It shows how much fat you carry for your size, whatever your lean mass.",
      },
      graded
    );
  }

  const vat = index(report, "vatAreaCm2");
  if (vat !== null) {
    add(
      {
        id: "vatAreaCm2",
        category: "metabolic",
        label: "Visceral fat area",
        value: vat,
        places: 1,
        unit: "cm²",
        about:
          "An estimate of the fat stored around the organs in your abdomen. It is different from the fat under the skin, and it is the type most closely linked with metabolic and heart disease.",
        providerPrinted: report.printed.vatRisk ? `On the scan provider's report: labelled "${report.printed.vatRisk}".` : null,
      },
      classifyVatArea(vat)
    );
  }

  const scannerNote = "This figure depends on the scanner. It is here to follow over time, and it is not classified.";
  addIndex("vatMassG", "metabolic", "Visceral fat mass", "The estimated weight of the fat around your organs.", tracking(scannerNote));
  addIndex("vatVolumeCm3", "metabolic", "Visceral fat volume", "The estimated volume of the fat around your organs.", tracking(scannerNote));
  addIndex(
    "satAreaCm2",
    "metabolic",
    "Subcutaneous fat area",
    "Fat directly under the skin, measured in the same part of the abdomen as visceral fat.",
    tracking("There is no published range for this. It is here to follow over time.")
  );

  /* ------------------------------ Muscle health ------------------------------ */

  const limbs = appendicularLeanKg(report);
  const limbsNote = "Added from the lean tissue the scan printed for both arms and both legs.";

  const almi = index(report, "appendicularLeanIndex");
  if (almi !== null) {
    const ewg =
      sex === null
        ? unavailable(null, "appendicular lean mass index")
        : classifyLowMass(almi, `${shown(sex === "female" ? 5.5 : 7, 1)} kg/m²`, sex === "female" ? 5.5 : 7, sex, "EWGSOP2");
    // EWGSOP2 keeps the status; NHANES LMS adds the age/ethnicity percentile only.
    const almiLms = tryLms("appendicularLeanIndex", almi, sex, ageYears, ethnicity);
    const graded: Grade = almiLms
      ? {
          ...ewg,
          percentile: almiLms.percentile,
          percentileLabel: almiLms.percentileLabel,
          zScore: almiLms.zScore,
          reference: [ewg.reference, almiLms.reference].filter(Boolean).join(" "),
          note: [ewg.note, almiLms.note].filter(Boolean).join(" "),
        }
      : ewg;
    add(
      {
        id: "appendicularLeanIndex",
        category: "muscle",
        label: "Appendicular lean mass / height²",
        value: almi,
        places: 2,
        unit: "kg/m²",
        about:
          "Lean tissue in the arms and legs, divided by height squared. Most lean tissue in the limbs is muscle. This check is most useful when body weight is not high for height.",
      },
      graded
    );
  }

  if (limbs !== null) {
    const graded =
      sex === null
        ? unavailable(null, "appendicular lean mass")
        : classifyLowMass(limbs, `${sex === "female" ? 15 : 20} kg`, sex === "female" ? 15 : 20, sex, "EWGSOP2");
    add(
      {
        id: "appendicularLeanKg",
        category: "muscle",
        label: "Appendicular lean mass",
        value: limbs,
        places: 1,
        unit: "kg",
        about: "Lean tissue in both arms and both legs, added together.",
      },
      { ...graded, note: `${graded.note} ${limbsNote}` }
    );
  }

  if (limbs !== null && bmi !== null && bmi > 0) {
    const graded =
      sex === null
        ? unavailable(null, "appendicular lean mass for BMI")
        : classifyLowMass(limbs / bmi, shown(ALM_BMI_CUT[sex], 3), ALM_BMI_CUT[sex], sex, "FNIH Sarcopenia Project, 2014");
    add(
      {
        id: "almBmi",
        category: "muscle",
        label: "Appendicular lean mass / BMI",
        value: limbs / bmi,
        places: 3,
        unit: "",
        about:
          "Lean tissue in the arms and legs, in kilograms, divided by BMI. It is the more useful low-mass check when body weight is high for height.",
      },
      { ...graded, note: `${graded.note} Worked out from the scan's limb lean tissue and BMI.` }
    );
  }

  const muscle = skeletalMuscleKg(report);
  if (muscle !== null) {
    const estimateNote =
      "An estimate from a published equation (Kim et al., 2002), which was within about 1.6 kg of an MRI measurement on average. It is followed over time and is not classified.";
    add(
      {
        id: "skeletalMuscleKg",
        category: "muscle",
        label: "Skeletal muscle mass (estimate)",
        value: muscle,
        places: 1,
        unit: "kg",
        about:
          "An estimate of your total skeletal muscle. The scan cannot separate skeletal muscle from organs and other lean tissue, so it is worked out from the lean tissue in your arms and legs, your age and your sex.",
      },
      tracking(estimateNote)
    );
    if (typeof weight === "number" && weight > 0) {
      add(
        {
          id: "skeletalMusclePercent",
          category: "muscle",
          label: "Skeletal muscle share (estimate)",
          value: (muscle / weight) * 100,
          places: 1,
          unit: "%",
          about: "Estimated skeletal muscle as a share of your body weight. Like body fat percentage, it moves when either part changes.",
        },
        tracking(estimateNote)
      );
    }
  }

  {
    const lean = index(report, "leanMassIndex");
    const leanGrade =
      lean !== null ? tryLms("leanMassIndex", lean, sex, ageYears, ethnicity) : null;
    addIndex(
      "leanMassIndex",
      "muscle",
      "Lean mass / height²",
      "Lean tissue in kilograms divided by height in metres squared.",
      leanGrade ?? unavailable(sex, "Lean mass index")
    );
  }

  if (fatFreeG !== null && heightM !== null) {
    add(
      {
        id: "fatFreeMassIndex",
        category: "muscle",
        label: "Fat-free mass / height² (FFMI)",
        value: fatFreeG / 1000 / (heightM * heightM),
        places: 1,
        unit: "kg/m²",
        about:
          "Everything that is not fat, divided by height in metres squared. It gives a sense of muscle for your size, mainly when body fat is low.",
      },
      tracking("Worked out from the scan's lean tissue, bone mineral and height. There is no range on file for it, so it is followed over time.")
    );
  }

  const trunk = trunkSum(report);
  if (trunk?.leanG != null) {
    add(
      {
        id: "lean.trunk",
        category: "muscle",
        label: "Trunk lean mass",
        value: trunk.leanG / 1000,
        places: 1,
        unit: "kg",
        about: "Lean tissue in the torso. It includes the organs as well as muscle.",
      },
      tracking(
        trunk.added
          ? "Added from the ribs, spine and pelvis regions the scan printed. It is kept so a later scan can be compared with it."
          : "A regional measurement, kept so a later scan can be compared with it."
      )
    );
  }

  for (const region of LIMB_REGIONS) {
    const lean = row(report, region)?.leanG ?? null;
    if (lean === null) continue;
    add(
      {
        id: `lean.${region}`,
        category: "muscle",
        label: `${DEXA_REGION_LABEL[region]} lean mass`,
        value: lean / 1000,
        places: 2,
        unit: "kg",
        about: "Lean tissue in this limb. Most of it is muscle.",
      },
      tracking("A limb measurement, kept so a later scan can be compared with it.")
    );
  }

  for (const [id, label, left, right] of [
    ["symmetry.arms", "Arm lean mass difference", "left_arm", "right_arm"],
    ["symmetry.legs", "Leg lean mass difference", "left_leg", "right_leg"],
  ] as const) {
    const leftLean = row(report, left)?.leanG ?? null;
    const rightLean = row(report, right)?.leanG ?? null;
    if (leftLean === null || rightLean === null || leftLean + rightLean <= 0) continue;
    add(
      {
        id,
        category: "muscle",
        label,
        value: (Math.abs(leftLean - rightLean) / ((leftLean + rightLean) / 2)) * 100,
        places: 1,
        unit: "%",
        about: "The gap in lean tissue between your left and right side, as a share of their average.",
      },
      tracking(
        `Left ${shown(leftLean / 1000, 2)} kg, right ${shown(rightLean / 1000, 2)} kg. There is no agreed range for this difference, so it is followed over time.`
      )
    );
  }

  /* ----------------------------- Fat distribution ---------------------------- */

  const ratio = index(report, "androidGynoidRatio");
  if (ratio !== null) {
    add(
      {
        id: "androidGynoidRatio",
        category: "distribution",
        label: "Android / gynoid fat ratio",
        value: ratio,
        places: 2,
        unit: "",
        about:
          "Compares the fat percentage around your waist (android) with the fat percentage around your hips and thighs (gynoid). A higher number means more is carried around the waist.",
      },
      sex === null ? unavailable(null, "this ratio") : classifyAndroidGynoid(ratio, sex)
    );
  }

  const regionalFat = (id: string, label: string, sum: RegionSum | null, about: string) => {
    if (!sum) return;
    add(
      { id, category: "distribution", label, value: sum.percentFat, places: 1, unit: "%", about },
      tracking(
        `${shown(sum.fatG / 1000, 2)} kg of fat in this region.${sum.added ? " Added from the regions the scan printed." : ""} There is no range on file for a regional fat percentage, so it is followed over time.`
      )
    );
  };
  regionalFat("fat.android", "Android (waist) fat", regionSum(report, ["android"]), "The fat percentage in the band around your waist.");
  regionalFat("fat.gynoid", "Gynoid (hips) fat", regionSum(report, ["gynoid"]), "The fat percentage in the band around your hips and upper thighs.");

  {
    const trunkLegs = index(report, "trunkLegsFatRatio");
    const trunkLegsGrade =
      trunkLegs !== null ? tryLms("trunkLegsFatRatio", trunkLegs, sex, ageYears, ethnicity) : null;
    addIndex(
      "trunkLegsFatRatio",
      "distribution",
      "Trunk / legs % fat ratio",
      "Compares the fat percentage in your trunk with the fat percentage in your legs.",
      trunkLegsGrade ?? unavailable(sex, "This ratio")
    );
  }
  {
    const trunkLimb = index(report, "trunkLimbFatMassRatio");
    const trunkLimbGrade =
      trunkLimb !== null ? tryLms("trunkLimbFatMassRatio", trunkLimb, sex, ageYears, ethnicity) : null;
    addIndex(
      "trunkLimbFatMassRatio",
      "distribution",
      "Trunk / limb fat mass ratio",
      "Compares the weight of fat in your trunk with the weight of fat in your arms and legs.",
      trunkLimbGrade ?? unavailable(sex, "This ratio")
    );
  }

  regionalFat("fat.trunk", "Trunk fat", trunk, "The fat percentage in your torso.");
  regionalFat("fat.arms", "Arms fat", regionSum(report, ["left_arm", "right_arm"]), "The fat percentage across both arms.");
  regionalFat("fat.legs", "Legs fat", regionSum(report, ["left_leg", "right_leg"]), "The fat percentage across both legs.");

  /* -------------------------------- Bone health ------------------------------ */

  {
    const bmd = index(report, "totalBmd");
    const bmdLms = bmd !== null ? tryLms("totalBmd", bmd, sex, ageYears, ethnicity) : null;
    const boneAverageNote =
      "This average cannot tell you that bones are strong or brittle, and it cannot clear you of osteoporosis. Fracture risk at the hip and spine needs a dedicated bone density scan of those sites, read with your clinical history.";
    addIndex(
      "totalBmd",
      "bone",
      "Total body bone mineral density",
      "Average mineral density across the whole skeleton, in grams per square centimetre. Higher usually means denser bone on this pass; the number is mainly for comparing later scans.",
      bmdLms
        ? {
            ...bmdLms,
            note: [bmdLms.note, boneAverageNote].filter(Boolean).join(" "),
          }
        : {
            badge: "Not for diagnosis",
            tone: "plain",
            reference: null,
            note: boneAverageNote,
          }
    );
  }

  const { tScore, tScorePercent, zScore, zScorePercent } = report.boneSummary;
  if (typeof tScore === "number") {
    add(
      {
        id: "tScore",
        category: "bone",
        label: "Total body bone T-score",
        value: tScore,
        places: 1,
        unit: "",
        about:
          "How your whole-body bone density compares with a young adult reference. About 0 means similar to that group; negative means lower; positive means higher. It is a comparison score, not a strength test and not a fracture prediction on its own.",
        providerPrinted:
          typeof tScorePercent === "number"
            ? `On the scan provider's report: printed with ${shown(tScorePercent, 0)}% beside it.`
            : null,
      },
      gradeTScore(tScore)
    );
  }
  if (typeof zScore === "number") {
    add(
      {
        id: "zScore",
        category: "bone",
        label: "Total body bone Z-score",
        value: zScore,
        places: 1,
        unit: "",
        about:
          "How your whole-body bone density compares with people of a similar age and sex. Near 0 is typical for that peer group on this scan; clearly negative can be a reason for your doctor to look for causes of lower bone mass for your age.",
        providerPrinted:
          typeof zScorePercent === "number"
            ? `On the scan provider's report: printed with ${shown(zScorePercent, 0)}% beside it.`
            : null,
      },
      {
        badge: "Not for diagnosis",
        tone: "plain",
        reference: `Shown as the scan printed it. A clearly low Z-score (often around −2.0 or lower in clinical practice) can prompt a search for secondary causes; that decision belongs to your doctor, not this whole-body report.`,
        note:
          "The Z-score does not diagnose osteoporosis and does not mean fracture risk is zero. It answers “how do I compare with people my age on this whole-body scan?”, not “are my bones brittle?”.",
      }
    );
  }

  const totalBmc = report.bone.find((entry) => entry.region === "total")?.bmcG ?? total?.bmcG ?? null;
  if (totalBmc !== null) {
    const bmcLms = tryLms("bmcTotal", totalBmc, sex, ageYears, ethnicity);
    add(
      {
        id: "bmcTotal",
        category: "bone",
        label: "Total bone mineral content",
        value: totalBmc,
        places: 0,
        unit: "g",
        about: "The total weight of mineral in your bones.",
      },
      bmcLms ?? tracking("It depends on body size, so it is followed over time rather than classified.")
    );
  }

  addIndex(
    "bmcHeightIndex",
    "bone",
    "Bone mineral content / height²",
    "Bone mineral content compared with your height.",
    tracking("The unit of this figure is not confirmed, so it is not compared with a range.")
  );
  addIndex(
    "percentBone",
    "bone",
    "Total body bone",
    "Bone mineral as a share of your body weight.",
    tracking("There is no published range for this share of body weight. It is here to follow over time.")
  );

  for (const region of BONE_REGIONS) {
    const bmd = report.bone.find((entry) => entry.region === region)?.bmd ?? null;
    if (bmd === null) continue;
    add(
      {
        id: `bmd.${region}`,
        category: "bone",
        label: `${DEXA_REGION_LABEL[region]} bone density`,
        value: bmd,
        places: 3,
        unit: "g/cm²",
        about: "Bone mineral density in this region, taken from the whole-body scan.",
      },
      { badge: "Tracking", tone: "plain", reference: null, note: REGIONAL_BONE_NOTE }
    );
  }

  /* ----------------------------- Energy metabolism --------------------------- */

  addIndex(
    "metabolicRateKcal",
    "energy",
    "Metabolic rate at rest",
    "The energy your body is estimated to use in a day at rest. It is worked out from the amount of each tissue on the scan, and it is not measured.",
    tracking("This is the scan's own estimate. It is individual, so it is followed over time rather than classified.")
  );

  return list;
}

function summaryItem(measure: DexaMeasure): DexaSummaryItem {
  return {
    id: measure.id,
    label: measure.label,
    display: measure.display,
    unit: measure.unit,
    status: measure.status,
    text: [`${measure.badge}.`, measure.concern].filter(Boolean).join(" "),
  };
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function byId(measures: DexaMeasure[], id: string): DexaMeasure | undefined {
  return measures.find((measure) => measure.id === id);
}

function valueLine(measure: DexaMeasure | undefined): string | null {
  if (!measure) return null;
  const unit = measure.unit ? ` ${measure.unit}` : "";
  return `${measure.display}${unit}`;
}

/**
 * A short reading of each area that has numbers on file.
 * Only restates graded and tracked results. Does not invent a diagnosis.
 */
function buildReadings(measures: DexaMeasure[]): DexaSummaryReading[] {
  const readings: DexaSummaryReading[] = [];
  const pick = (id: string) => byId(measures, id);

  const weight = pick("totalMassKg");
  const bmi = pick("bmi");
  const percentFat = pick("percentFat");
  const fatMass = pick("fatMassKg");
  const percentLean = pick("percentLean");
  const leanMass = pick("leanMassKg");
  if (weight || bmi || percentFat || leanMass) {
    const bits: string[] = [];
    if (weight) bits.push(`body weight ${valueLine(weight)}`);
    if (bmi) bits.push(`BMI ${valueLine(bmi)} (${bmi.badge.toLowerCase()})`);
    if (percentFat) bits.push(`total body fat ${valueLine(percentFat)}`);
    if (fatMass) bits.push(`${valueLine(fatMass)} of fat`);
    if (percentLean) bits.push(`lean tissue ${valueLine(percentLean)}`);
    if (leanMass) bits.push(`${valueLine(leanMass)} lean`);
    readings.push({
      title: "Body composition",
      body: `This scan recorded ${bits.join(", ")}. Total body fat percentage needs an age and sex reference curve before it can be graded, so it is followed over time.`,
    });
  }

  const fmi = pick("fatMassIndex");
  const vat = pick("vatAreaCm2");
  const vatMass = pick("vatMassG");
  const sat = pick("satAreaCm2");
  if (fmi || vat) {
    const bits: string[] = [];
    if (fmi) bits.push(`fat mass for your height was ${valueLine(fmi)} (${fmi.badge.toLowerCase()})`);
    if (vat) {
      bits.push(
        `visceral fat area was ${valueLine(vat)} (${vat.badge.toLowerCase()}${
          vatMass ? `, about ${valueLine(vatMass)}` : ""
        })`
      );
    }
    if (sat) bits.push(`subcutaneous fat area was ${valueLine(sat)}`);
    const vatNote =
      vat && vat.status === "optimal"
        ? " Visceral fat below the indicative threshold is favourable for metabolic risk on this guide, and it does not rule out other disease."
        : vat && (vat.status === "suboptimal" || vat.status === "out_of_range")
          ? " Larger visceral fat stores are linked with insulin resistance, type 2 diabetes, raised blood fats, high blood pressure, and heart and blood vessel disease. This is a guide, not a diagnosis."
          : "";
    readings.push({
      title: "Metabolic health",
      body: `On the graded fat measures, ${bits.join("; ")}.${vatNote}`,
    });
  }

  const almi = pick("appendicularLeanIndex");
  const limbs = pick("appendicularLeanKg");
  const almBmi = pick("almBmi");
  const muscle = pick("skeletalMuscleKg");
  const musclePct = pick("skeletalMusclePercent");
  const symmetryArms = pick("symmetry.arms");
  const symmetryLegs = pick("symmetry.legs");
  if (almi || limbs || muscle) {
    const bits: string[] = [];
    if (almi) bits.push(`appendicular lean mass / height² ${valueLine(almi)} (${almi.badge.toLowerCase()})`);
    if (limbs) bits.push(`limb lean mass ${valueLine(limbs)} (${limbs.badge.toLowerCase()})`);
    if (almBmi) bits.push(`limb lean mass / BMI ${valueLine(almBmi)} (${almBmi.badge.toLowerCase()})`);
    if (muscle) {
      bits.push(
        `estimated skeletal muscle ${valueLine(muscle)}${musclePct ? ` (${valueLine(musclePct)} of body mass)` : ""}`
      );
    }
    const symmetry: string[] = [];
    if (symmetryArms) symmetry.push(`arms ${valueLine(symmetryArms)}`);
    if (symmetryLegs) symmetry.push(`legs ${valueLine(symmetryLegs)}`);
    const symmetryLine =
      symmetry.length > 0 ? ` Left–right lean symmetry on this scan: ${symmetry.join(", ")}.` : "";
    readings.push({
      title: "Muscle health",
      body: `${bits.join("; ")}. Low lean mass alone is not sarcopenia; strength and physical performance are separate.${symmetryLine}`,
    });
  }

  const android = pick("androidGynoidRatio");
  const fatAndroid = pick("fat.android");
  const fatGynoid = pick("fat.gynoid");
  const trunkLegs = pick("trunkLegsFatRatio");
  if (android || fatAndroid || trunkLegs) {
    const bits: string[] = [];
    if (android) bits.push(`android / gynoid ratio ${valueLine(android)} (${android.badge.toLowerCase()})`);
    if (fatAndroid && fatGynoid) {
      bits.push(`android region ${valueLine(fatAndroid)} fat, gynoid region ${valueLine(fatGynoid)} fat`);
    }
    if (trunkLegs) bits.push(`trunk / legs fat ratio ${valueLine(trunkLegs)}`);
    const concern =
      android && (android.status === "suboptimal" || android.status === "out_of_range")
        ? " A higher ratio means more fat around the waist relative to the hips, which is the pattern more often linked with metabolic risk. Your practitioner reads this with visceral fat and the rest of your results."
        : " Guide values are below 0.8 for women and below 1.0 for men; they are a guide, not a firm limit.";
    readings.push({
      title: "Fat distribution",
      body: `${bits.join("; ")}.${concern}`,
    });
  }

  const bmd = pick("totalBmd");
  const tScore = pick("tScore");
  const zScore = pick("zScore");
  const bmc = pick("bmcTotal");
  if (bmd || tScore) {
    const story: string[] = [];
    if (bmd) {
      story.push(
        `Whole-body bone mineral density was ${valueLine(bmd)}${
          bmc ? `, with ${valueLine(bmc)} of bone mineral in total` : ""
        }.`
      );
    }
    if (tScore) {
      if (tScore.status === "out_of_range") {
        story.push(
          `The whole-body T-score was ${valueLine(tScore)}. On published whole-body guides that sits in the band linked with a higher chance of osteoporosis — it is not a diagnosis of brittle bones, and it is a clear reason to discuss a dedicated hip and spine bone density scan with your doctor.`
        );
      } else if (tScore.status === "suboptimal") {
        story.push(
          `The whole-body T-score was ${valueLine(tScore)}. On published whole-body guides that sits in the band linked with a higher chance of low bone mass — not a diagnosis, and a reason to ask whether a dedicated hip and spine scan is needed.`
        );
      } else {
        story.push(
          `The whole-body T-score was ${valueLine(tScore)}. On published whole-body guides, scores above −1.0 are often described as typical against a young adult reference. That does not mean fracture risk is zero or that bones cannot be brittle: this scan averages the whole skeleton and can miss low density at the hip and spine.`
        );
      }
    }
    if (zScore) {
      story.push(
        `The Z-score was ${valueLine(zScore)}, which compares you with people of a similar age on this whole-body scan — useful context for your doctor, not a pass or fail for brittle bones.`
      );
    }
    story.push(
      "What a patient and doctor can use these numbers for: follow change on later whole-body scans, and decide whether a diagnostic hip/spine DEXA or other bone assessment is warranted from history (fractures, falls, steroids, early menopause, height loss). What they cannot do: clear you of osteoporosis, grade “strong bones”, or replace a site-specific bone density test."
    );
    readings.push({
      title: "Bone health",
      body: story.join(" "),
    });
  }

  const rmr = pick("metabolicRateKcal");
  if (rmr) {
    readings.push({
      title: "Energy metabolism",
      body: `Resting metabolic rate on this scan was estimated at ${valueLine(rmr)}. It is calculated from tissue amounts, not measured directly, and it is followed over time.`,
    });
  }

  return readings;
}

/** What the graded results add up to. Deterministic: it only restates the comparisons above. */
function summarise(measures: DexaMeasure[]): DexaSummary {
  const flagged = [
    ...measures.filter((measure) => measure.status === "out_of_range"),
    ...measures.filter((measure) => measure.status === "suboptimal"),
  ];
  const favourable = measures.filter((measure) => measure.status === "optimal");
  const tracked = measures.filter((measure) => measure.status === "unclassified").length;
  const graded = flagged.length + favourable.length;
  const readings = buildReadings(measures);

  const headline =
    graded === 0
      ? "Nothing on this scan could be compared with a published guide value."
      : flagged.length === 0
        ? "No areas of concern were flagged on this scan."
        : `${plural(flagged.length, "result is", "results are")} worth raising with your practitioner.`;

  const parts: string[] = [];
  if (graded > 0) {
    parts.push(
      `${plural(graded, "result was", "results were")} compared with a published guide value: ${favourable.length} in the favourable range and ${flagged.length} outside it.`
    );
  }
  if (tracked > 0) {
    parts.push(`${plural(tracked, "more is", "more are")} followed over time and not graded.`);
  }
  if (flagged.length > 0) {
    parts.push(
      `Flagged: ${flagged.map((measure) => `${measure.label} ${valueLine(measure)}`).join("; ")}.`
    );
  }

  const limits: string[] = [];
  if (measures.some((measure) => measure.category === "bone")) {
    limits.push("A whole-body scan cannot diagnose or rule out low bone density. That needs a dedicated hip and spine scan.");
  }
  if (measures.some((measure) => measure.category === "muscle")) {
    limits.push("The scan measures how much lean tissue you have. It does not measure strength or physical performance.");
  }
  if (measures.some((measure) => measure.id === "vatAreaCm2")) {
    limits.push(
      "Visceral fat below a published threshold does not rule out metabolic or cardiovascular disease. Body weight and BMI cannot show how much visceral fat you have."
    );
  }
  limits.push("A result in the favourable range does not rule out disease, and a flagged result is not a diagnosis.");

  return {
    headline,
    statement: parts.join(" "),
    readings,
    concerns: flagged.map(summaryItem),
    favourable: favourable.map(summaryItem),
    tracked,
    limits,
  };
}

/** Background for the member, in plain words. General information, not advice for one person. */
function guidesFor(measures: DexaMeasure[]): DexaGuide[] {
  const visceral = measures.find((measure) => measure.id === "vatAreaCm2");
  const subcutaneous = measures.find((measure) => measure.id === "satAreaCm2");
  const visceralLine = visceral
    ? `On this scan your visceral fat area was ${visceral.display} cm²: ${visceral.badge.toLowerCase()}${
        subcutaneous ? `. Subcutaneous fat area was ${subcutaneous.display} cm²` : ""
      }.`
    : null;

  return [
    {
      id: "scan",
      title: "What a DEXA scan measures",
      paragraphs: [
        "A DEXA (dual-energy X-ray absorptiometry) scan passes two low-energy X-ray beams over your body. Bone, lean tissue and fat absorb them differently, so the scan can estimate how much of each you have, and where it sits. It is more precise than body weight or BMI alone.",
        "Lean tissue is everything that is not fat or bone mineral: muscle, organs and body water. The scan cannot separate skeletal muscle from the rest, which is why skeletal muscle is given as an estimate from published equations.",
        "Whole-body bone density is an average across the skeleton. It can show a change over time, and it is not the scan used to diagnose osteoporosis or to grade fracture risk at the hip and spine.",
      ],
      points: [],
    },
    {
      id: "visceral",
      title: "Visceral fat, and why it is measured",
      paragraphs: [
        ...(visceralLine ? [visceralLine] : []),
        "Not all body fat behaves the same way. Subcutaneous fat sits under the skin. It stores energy and provides insulation. Visceral fat sits deeper, around organs such as the liver, stomach and intestines.",
        "Visceral fat is metabolically active. It releases fatty acids and inflammatory signals. Larger amounts are linked with insulin resistance, type 2 diabetes, raised blood fats, high blood pressure, and heart and blood vessel disease. These changes often build slowly, without early symptoms.",
        "Body weight and BMI cannot show how much visceral fat you have. That is why the scan estimates visceral fat area, mass and volume separately from fat under the skin.",
        "Visceral fat often responds to daily habits before the scales move. Approaches most often studied combine regular endurance and strength training with a Mediterranean-style pattern of eating. This is general information. Your practitioner can help you decide what suits you.",
      ],
      points: [],
    },
    {
      id: "numbers",
      title: "How to read the numbers",
      paragraphs: [
        "The report uses the same Optimal, Suboptimal and Out of range marks as a blood result when a published guide value exists. Everything else is Tracked: the number is on file so you can follow it, and it is not graded.",
      ],
      points: [
        "Total body fat %: the share of scanned body mass that is fat. It changes with both fat and lean tissue, and it waits for an age and sex curve before it is graded.",
        "Fat mass / height² (FMI): fat in kilograms relative to your height. It looks at fat separately from lean tissue.",
        "Visceral adipose tissue (VAT): estimated fat around the organs. Research often uses about 100–160 cm² as elevated-risk bands; your scanner may differ.",
        "Android / gynoid ratio: waist (apple) versus hip (pear) fat. Guide values are often below 0.8 for women and below 1.0 for men.",
        "Fat-free mass / height² (FFMI): non-fat mass relative to height, including muscle, bone, organs and connective tissue.",
        "Appendicular lean mass / height² and / BMI: lean tissue in the arms and legs. Low values are a research risk factor for low muscle mass, not a sarcopenia diagnosis on their own.",
        "Resting metabolic rate: energy the scan estimates you use at rest, from tissue amounts and tissue-specific rates. It is an estimate, not a measured calorimetry result.",
      ],
    },
    {
      id: "bone",
      title: "What bone numbers on this scan mean",
      paragraphs: [
        "Bone on a body-composition DEXA is easy to misread. Patients often ask whether the result means brittle bones, osteoporosis, or “no risk”. This scan cannot answer those questions as a diagnosis.",
        "Bone mineral density (BMD) is how much mineral the scanner saw per square centimetre, averaged across the whole body or a region. More mineral usually means denser bone on that pass. The number is most useful when you compare it with your next scan under similar conditions.",
        "The T-score asks: how does that density compare with a young adult reference? Guides for whole-body scans often treat above −1.0 as typical, −1.0 to −2.5 as linked with a higher chance of low bone mass, and below −2.5 as linked with a higher chance of osteoporosis. On this report a low score is flagged for follow-up; a high or typical score is never marked Optimal, because the scan can miss problems at the hip and spine.",
        "The Z-score asks: how do you compare with people of a similar age? It helps a doctor judge whether bone mass looks unexpected for your age. It still does not diagnose brittle bones.",
        "Fracture risk (“will I break a bone?”) depends on density at critical sites, age, falls, previous fractures, medicines, hormones and other health factors. Only a dedicated hip and spine bone density scan — plus that clinical picture — is used to diagnose osteoporosis and guide treatment. A reassuring whole-body score does not mean zero risk; a low whole-body score does not by itself mean you have osteoporosis.",
      ],
      points: [
        "Use whole-body BMD, T-score and Z-score to track change and to prompt a conversation.",
        "Do not read “Not for diagnosis” or Tracked as “bones are fine” or “bones are brittle”.",
        "Ask about a diagnostic hip/spine DEXA if there is height loss, a fracture from a minor fall, long-term steroids, early menopause, or other bone risk your doctor recognises.",
      ],
    },
    {
      id: "prepare",
      title: "Getting a comparable repeat scan",
      paragraphs: [
        "Changes are easiest to read when each scan is done under similar conditions. This is general preparation advice. Your scan provider's own instructions come first.",
      ],
      points: [
        "Be well hydrated, and do not eat for at least three hours beforehand.",
        "Wear light clothing, and remove watches, jewellery, and clothing with zips or underwire where you can.",
        "Tell the clinic if you could be pregnant. The scan is not done during pregnancy.",
        "Leave at least two weeks after any scan or procedure that used contrast dye.",
        "Body-composition guides often suggest 3 to 6 months between scans; bone density is often reviewed about once a year when that is the focus.",
      ],
    },
  ];
}

const SOURCES: DexaReferenceReport["sources"] = [
  {
    title: "Fat mass index",
    detail: "Sex-specific bands from Kelly et al., 2009, NHANES body-composition reference values. Shown with the same Optimal, Suboptimal and Out of range marks as a blood result.",
  },
  {
    title: "Body mass index",
    detail: "General adult range of 18.5–24.9 kg/m². Not an age-specific target.",
  },
  {
    title: "Visceral fat area",
    detail: "Indicative thresholds of 100 and 160 cm² used in published research. Not confirmed for this scanner.",
  },
  {
    title: "Appendicular lean mass",
    detail:
      "EWGSOP2 low-mass thresholds: 5.5 kg/m² and 15 kg for women, 7.0 kg/m² and 20 kg for men. For lean mass divided by BMI: 0.512 for women and 0.789 for men (FNIH Sarcopenia Project, 2014). Low mass alone is not sarcopenia.",
  },
  {
    title: "Android / gynoid ratio",
    detail: `Guide values of below 0.8 for women and below 1.0 for men (${UC_DAVIS}). A guide, not a firm limit.`,
  },
  {
    title: "Whole-body T-score",
    detail: `A score of −1.0 or lower is flagged for follow-up (${UC_DAVIS}). A higher score is not graded, because a whole-body scan can underestimate risk at the hip and spine.`,
  },
  {
    title: "Skeletal muscle estimate",
    detail: "Kim et al., 2002: 1.13 × appendicular lean tissue − 0.02 × age + 0.61 for men + 0.97, in kilograms. An estimate, not a measurement.",
  },
  {
    title: "Background on visceral fat and scan preparation",
    detail: `General information drawn from the ${UC_DAVIS}, and from a published review of fat distribution and metabolic disease (Chait and den Hartigh, 2020).`,
  },
  {
    title: "Not classified here",
    detail:
      "Regional fat and lean figures, limb symmetry, weight and resting metabolic rate stay tracked only. Whole-body bone density uses NHANES when age and sex are on file, and is still not a diagnosis of osteoporosis.",
  },
  lmsCitation(),
];

/**
 * Compare one scan with the one before it, when there is one.
 * Pass member demographics when the scan omits age, sex or ethnicity.
 */
export function buildDexaReference(
  report: DexaReportData,
  previousOrOptions?: { scanDate: string; report: DexaReportData } | null | DexaReferenceOptions
): DexaReferenceReport {
  const options: DexaReferenceOptions =
    previousOrOptions == null
      ? {}
      : "report" in previousOrOptions && !("previous" in previousOrOptions) && !("demographics" in previousOrOptions)
        ? { previous: previousOrOptions }
        : (previousOrOptions as DexaReferenceOptions);
  const previous = options.previous ?? null;
  const demographics = options.demographics ?? null;
  const sex = resolveSex(report, demographics);
  const ageYears = resolveAgeYears(report, demographics);
  const weightForHeight = index(report, "totalMassKg") ?? report.weightKg;
  const bmiForHeight = index(report, "bmi");
  const heightCmForSegments =
    typeof report.heightCm === "number" && report.heightCm > 0
      ? report.heightCm
      : weightForHeight != null && bmiForHeight != null && bmiForHeight > 0
        ? Math.sqrt(weightForHeight / bmiForHeight) * 100
        : null;

  const current = measuresOf(report, demographics);
  const earlier = previous
    ? new Map(measuresOf(previous.report, demographics).map((measure) => [measure.id, measure]))
    : new Map();
  const measures: DexaMeasure[] = current.map((measure) => {
    const before = earlier.get(measure.id);
    const changed = before && before.display !== measure.display;
    const status = dexaStatus(measure.tone);
    return {
      ...measure,
      status,
      segments:
        measure.segments && measure.segments.length > 0
          ? measure.segments
          : dexaSegments(measure.id, sex, measure.usesLmsStatus, heightCmForSegments),
      previous:
        changed && before && previous
          ? { display: before.display, value: before.value, status: dexaStatus(before.tone), date: previous.scanDate }
          : null,
    };
  });

  const glance = dexaHeadlines(report).map((card) => ({
    id: card.id,
    label: card.label,
    value: card.value,
    unit: card.unit,
    detail: card.detail,
    providerNote: card.providerNote,
  }));

  const sources = [...SOURCES];
  if (!measures.some((measure) => measure.percentile !== null)) {
    const lmsSource = lmsCitation();
    const idx = sources.findIndex((source) => source.title === lmsSource.title);
    if (idx >= 0) sources.splice(idx, 1);
  }

  return {
    scanDate: report.scanDate,
    sex,
    ageYears,
    heightCm: typeof report.heightCm === "number" ? report.heightCm : null,
    weightKg: typeof report.weightKg === "number" ? report.weightKg : null,
    notice: DEXA_REFERENCE_NOTICE,
    glance,
    notes: Array.isArray(report.notes) ? report.notes.filter((note) => typeof note === "string" && note.trim()) : [],
    summary: summarise(measures),
    categories: DEXA_CATEGORIES.flatMap((category) => {
      const inCategory = measures.filter((measure) => measure.category === category.id);
      return inCategory.length > 0 ? [{ ...category, measures: inCategory }] : [];
    }),
    guides: guidesFor(measures),
    sources,
  };
}
