import type { DexaSpecCategory, DexaSpecMetricDef } from "./spec-types";

export const DEXA_SPEC_CATEGORY_LABEL: Record<DexaSpecCategory, string> = {
  muscle_longevity: "Muscle Mass & Longevity",
  metabolic_health: "Metabolic Health",
  bone_health: "Bone Health",
};

export const DEXA_SPEC_CATEGORY_ORDER: readonly DexaSpecCategory[] = [
  "muscle_longevity",
  "metabolic_health",
  "bone_health",
];

/** Display order from the DEXA results spec. A metric can sit in more than one category. */
export const DEXA_SPEC_METRICS: readonly DexaSpecMetricDef[] = [
  { key: "ffmi", label: "Fat free mass index (FFMI)", unit: "kg/m²", hasRange: true, categories: ["muscle_longevity"], decimals: 2 },
  { key: "total_lean_mass", label: "Total lean mass", unit: "kg", hasRange: false, categories: ["muscle_longevity"], decimals: 1 },
  { key: "total_fat_mass", label: "Total fat mass", unit: "kg", hasRange: false, categories: ["muscle_longevity"], decimals: 1 },
  { key: "left_arm_lean", label: "Left arm lean mass", unit: "kg", hasRange: false, categories: ["muscle_longevity"], decimals: 2 },
  { key: "right_arm_lean", label: "Right arm lean mass", unit: "kg", hasRange: false, categories: ["muscle_longevity"], decimals: 2 },
  { key: "left_leg_lean", label: "Left leg lean mass", unit: "kg", hasRange: false, categories: ["muscle_longevity"], decimals: 2 },
  { key: "right_leg_lean", label: "Right leg lean mass", unit: "kg", hasRange: false, categories: ["muscle_longevity"], decimals: 2 },
  { key: "body_fat_pct", label: "Total body fat %", unit: "%", hasRange: true, categories: ["muscle_longevity", "metabolic_health"], decimals: 1 },
  { key: "rsmi", label: "Muscle index (RSMI)", unit: "kg/m²", hasRange: true, categories: ["muscle_longevity", "metabolic_health"], decimals: 2 },
  { key: "bmi", label: "Body mass index (BMI)", unit: "kg/m²", hasRange: true, categories: ["muscle_longevity"], decimals: 1 },
  { key: "height", label: "Height", unit: "cm", hasRange: false, categories: ["muscle_longevity"], decimals: 0 },
  { key: "weight", label: "Weight", unit: "kg", hasRange: false, categories: ["muscle_longevity"], decimals: 1 },
  { key: "vat_mass", label: "Visceral fat mass (VAT)", unit: "g", hasRange: true, categories: ["metabolic_health"], decimals: 0 },
  { key: "fmi", label: "Fat mass index (FMI)", unit: "kg/m²", hasRange: true, categories: ["metabolic_health"], decimals: 2 },
  { key: "android_gynoid", label: "Android/gynoid ratio", unit: "ratio", hasRange: true, categories: ["metabolic_health"], decimals: 2 },
  { key: "spine_z", label: "Spine density z-score", unit: "z-score", hasRange: true, categories: ["bone_health"], decimals: 1 },
  { key: "hip_z_left", label: "Hip density z-score - left", unit: "z-score", hasRange: true, categories: ["bone_health"], decimals: 1 },
  { key: "hip_z_right", label: "Hip density z-score - right", unit: "z-score", hasRange: true, categories: ["bone_health"], decimals: 1 },
  { key: "spine_t", label: "Spine density t-score", unit: "t-score", hasRange: true, categories: ["bone_health"], decimals: 1 },
  { key: "hip_t_left", label: "Hip density t-score - left", unit: "t-score", hasRange: true, categories: ["bone_health"], decimals: 1 },
  { key: "hip_t_right", label: "Hip density t-score - right", unit: "t-score", hasRange: true, categories: ["bone_health"], decimals: 1 },
];

export const DEXA_SPEC_METRIC_BY_KEY = Object.fromEntries(DEXA_SPEC_METRICS.map((metric) => [metric.key, metric])) as Record<
  string,
  DexaSpecMetricDef
>;

export function specMetricsForCategory(category: DexaSpecCategory): DexaSpecMetricDef[] {
  return DEXA_SPEC_METRICS.filter((metric) => metric.categories.includes(category));
}

export function scanMonthLabel(scanDate: string): string {
  const date = new Date(`${scanDate}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return scanDate;
  return date.toLocaleString("en-AU", { month: "short", year: "numeric", timeZone: "UTC" });
}
