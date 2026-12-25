import { DEXA_SPEC_METRIC_BY_KEY } from "./spec-catalogue";
import {
  duplicateBloodTestError,
  familyConditionFacts,
  flaggedPriorities,
  historyItems,
  isLegacyNextSteps,
  limbFactNumbers,
  limbSideError,
  narrativeQualityError,
  practitionerRole,
  statedMarkerCountError,
} from "./spec-facts";
import { optimalRangeLabel, statusWording } from "./spec-ranges";
import type {
  DexaSpecCategory,
  DexaSpecMemberContext,
  DexaSpecMetric,
  DexaSpecNarrative,
  DexaSpecTargets,
} from "./spec-types";

/** Plain numbers, and thousands written as 1,000 or 65,468.8. A hyphen in 2-3 is not a minus. */
const NUMBER = /(?<!\d)-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g;

const RECOMMENDATION_CONTEXT =
  /\b(?:sessions?|times?\s+(?:a|per)\s+week|hours?\s+(?:of\s+)?sleep|hours?\s+(?:a|per)\s+night)\b/i;

const AGE_CONTEXT = /\b(?:age[d]?|years?(?:\s+old)?|-year-old)\b/i;

const RANGE_CONTEXT =
  /\b(?:optimal|range|band|target|above|below|under|over|higher|lower|cut-?offs?|expected|threshold|greater)\b/i;

const METRIC_HINTS: Record<string, RegExp> = {
  ffmi: /\bffmi\b|fat[- ]free mass index/i,
  body_fat_pct: /\bbody fat\b|fat percentage/i,
  rsmi: /\brsmi\b|muscle index/i,
  bmi: /\bbmi\b|body mass index/i,
  vat_mass: /\bvat\b|visceral fat/i,
  fmi: /\bfmi\b|fat mass index/i,
  android_gynoid: /\bandroid\b|\bgynoid\b/i,
  spine_z: /\bz-?scores?\b/i,
  hip_z_left: /\bz-?scores?\b/i,
  hip_z_right: /\bz-?scores?\b/i,
  spine_t: /\bt-?scores?\b/i,
  hip_t_left: /\bt-?scores?\b/i,
  hip_t_right: /\bt-?scores?\b/i,
};

export interface NarrativeNumberCheck {
  ageYears?: number | null;
}

function normaliseNumber(token: string): string {
  return token.replace(/,/g, "").replace(/\u2212/g, "-");
}

function allowedNumbers(metrics: readonly DexaSpecMetric[]): Set<string> {
  const allowed = new Set<string>();
  for (const metric of metrics) {
    allowed.add(String(metric.value));
    allowed.add(normaliseNumber(metric.display));
    allowed.add(metric.value.toFixed(0));
    allowed.add(metric.value.toFixed(1));
    allowed.add(metric.value.toFixed(2));
  }
  return allowed;
}

function rangeBounds(metrics: readonly DexaSpecMetric[]): Set<string> {
  const bounds = new Set<string>();
  for (const metric of metrics) {
    for (const segment of metric.segments) {
      if (segment.min !== undefined) {
        bounds.add(String(segment.min));
        bounds.add(segment.min.toFixed(0));
        bounds.add(segment.min.toFixed(1));
      }
      if (segment.max !== undefined) {
        bounds.add(String(segment.max));
        bounds.add(segment.max.toFixed(0));
        bounds.add(segment.max.toFixed(1));
      }
    }
  }
  return bounds;
}

function narrativeText(narrative: DexaSpecNarrative): string {
  return [
    narrative.overallSummary,
    narrative.nextSteps,
    ...narrative.categories.flatMap((category) => [...category.interpretation, ...category.recommendations]),
  ].join(" ");
}

function isAllowedMetric(token: string, allowed: Set<string>): boolean {
  const normalised = normaliseNumber(token);
  if (allowed.has(normalised) || allowed.has(Number(normalised).toString())) return true;
  const value = Number(normalised);
  return [...allowed].some((item) => Math.abs(Number(item) - value) < 0.051);
}

function nearbyText(text: string, start: number, end: number, radius = 36): string {
  return text.slice(Math.max(0, start - radius), Math.min(text.length, end + radius));
}

function isRecommendationNumber(text: string, start: number, end: number): boolean {
  return RECOMMENDATION_CONTEXT.test(nearbyText(text, start, end));
}

function isMemberAge(token: string, text: string, start: number, end: number, ageYears: number | null | undefined): boolean {
  if (typeof ageYears !== "number" || !Number.isFinite(ageYears)) return false;
  if (Number(normaliseNumber(token)) !== ageYears) return false;
  if (AGE_CONTEXT.test(nearbyText(text, start, end))) return true;
  const before = text.slice(Math.max(0, start - 10), start);
  return /\b(?:at|aged?|you are)\s+$/i.test(before);
}

function isDecadeLabel(text: string, end: number): boolean {
  return /^s\b/.test(text.slice(end, end + 2));
}

function isPriorityNumber(token: string, text: string, end: number): boolean {
  const value = Number(normaliseNumber(token));
  return (value === 1 || value === 2 || value === 3) && /^\)/.test(text.slice(end, end + 1));
}

function isConditionType(text: string, start: number): boolean {
  return /\btype\s+$/i.test(text.slice(Math.max(0, start - 6), start));
}

function sentenceAround(text: string, start: number, end: number): string {
  const left = Math.max(text.lastIndexOf(".", start - 1), text.lastIndexOf("!", start - 1), text.lastIndexOf("?", start - 1));
  const stops = [text.indexOf(".", end), text.indexOf("!", end), text.indexOf("?", end)].filter((index) => index >= 0);
  const right = stops.length ? Math.min(...stops) : text.length;
  return text.slice(left + 1, right);
}

function metricHasBound(metric: DexaSpecMetric, token: string): boolean {
  const bounds = new Set<string>();
  for (const segment of metric.segments) {
    if (segment.min !== undefined) {
      bounds.add(String(segment.min));
      bounds.add(segment.min.toFixed(0));
      bounds.add(segment.min.toFixed(1));
    }
    if (segment.max !== undefined) {
      bounds.add(String(segment.max));
      bounds.add(segment.max.toFixed(0));
      bounds.add(segment.max.toFixed(1));
    }
  }
  return isAllowedMetric(token, bounds);
}

function isRangeBound(
  token: string,
  text: string,
  start: number,
  end: number,
  bounds: Set<string>,
  metrics: readonly DexaSpecMetric[]
): boolean {
  if (!isAllowedMetric(token, bounds)) return false;
  const nearby = nearbyText(text, start, end);
  if (RANGE_CONTEXT.test(nearby)) return true;
  const context = `${sentenceAround(text, start, end)} ${nearbyText(text, start, end, 80)}`;
  return metrics.some((metric) => {
    const hint = METRIC_HINTS[metric.key];
    return Boolean(hint?.test(context) && metricHasBound(metric, token));
  });
}

function isPeakBoneAge(token: string, text: string, start: number, end: number): boolean {
  const value = Number(normaliseNumber(token));
  if (value !== 30 && value !== 25 && value !== 20) return false;
  return /\b(?:peak bone|late twenties|twenties|around thirty|bone mass)\b/i.test(nearbyText(text, start, end));
}

function isVitaminDAssay(token: string, text: string, start: number, end: number): boolean {
  if (Number(normaliseNumber(token)) !== 25) return false;
  return /^[\s-]*(?:hydroxy|\(?\s*oh\s*\)?\s*d?)/i.test(text.slice(end, end + 16));
}

/** Block a save when the draft states a number that is not a stored metric. */
export function unmatchedNarrativeNumbers(
  narrative: DexaSpecNarrative,
  metrics: readonly DexaSpecMetric[],
  extra: readonly number[] = [],
  check: NarrativeNumberCheck = {}
): string[] {
  const allowed = allowedNumbers(metrics);
  const bounds = rangeBounds(metrics);
  for (const value of extra) {
    allowed.add(String(value));
    allowed.add(value.toFixed(1));
    if (Number.isInteger(value)) allowed.add(value.toFixed(0));
  }
  const text = narrativeText(narrative).replace(/\u2212/g, "-").replace(/[\u2013\u2014]/g, "-");
  const unmatched: string[] = [];
  for (const match of text.matchAll(NUMBER)) {
    const token = match[0];
    const start = match.index ?? 0;
    const end = start + token.length;
    if (isAllowedMetric(token, allowed)) continue;
    if (isRangeBound(token, text, start, end, bounds, metrics)) continue;
    if (isRecommendationNumber(text, start, end)) continue;
    if (isMemberAge(token, text, start, end, check.ageYears)) continue;
    if (isDecadeLabel(text, end)) continue;
    if (isPriorityNumber(token, text, end)) continue;
    if (isConditionType(text, start)) continue;
    if (isPeakBoneAge(token, text, start, end)) continue;
    if (isVitaminDAssay(token, text, start, end)) continue;
    const shown = normaliseNumber(token);
    if (!unmatched.includes(shown)) unmatched.push(shown);
  }
  return unmatched;
}

export function narrativeShapeError(narrative: DexaSpecNarrative): string | null {
  if (!narrative.overallSummary.trim() || !narrative.nextSteps.trim()) return "The draft is missing the summary or next steps.";
  if (narrative.categories.length !== 3) return "The draft needs all three categories.";
  for (const category of narrative.categories) {
    if (category.interpretation.length !== 2) return `${category.label} needs two interpretation paragraphs.`;
    if (category.recommendations.length < 4 || category.recommendations.length > 5) {
      return `${category.label} needs four or five recommendations.`;
    }
  }
  return null;
}

const HISTORY_STOP = new Set([
  "about",
  "after",
  "check",
  "family",
  "follow",
  "history",
  "known",
  "monitoring",
  "runs",
  "some",
  "their",
  "there",
  "these",
  "those",
  "which",
  "with",
]);

const LIMB_KEYS = ["left_arm_lean", "right_arm_lean", "left_leg_lean", "right_leg_lean"] as const;

function foldText(text: string): string {
  return text.replace(/\u2212/g, "-").replace(/[\u2013\u2014]/g, "-").replace(/_/g, " ").toLowerCase();
}

function categoryText(narrative: DexaSpecNarrative, key: DexaSpecNarrative["categories"][number]["key"]): string {
  const category = narrative.categories.find((entry) => entry.key === key);
  if (!category) return "";
  return [...category.interpretation, ...category.recommendations].join(" ");
}

function citesMetric(text: string, metric: DexaSpecMetric): boolean {
  const folded = foldText(text);
  const display = foldText(metric.display);
  if (folded.includes(display)) return true;
  const abs = display.replace(/^-/, "");
  if (metric.value < 0) {
    return new RegExp(`-\\s*${abs.replace(".", "\\.")}`).test(folded);
  }
  return folded.includes(abs);
}

function mentionsProteinGrams(text: string, grams: number): boolean {
  return new RegExp(`\\b${grams}\\s*g\\b`, "i").test(text);
}

function historyTokens(value: string): string[] {
  return foldText(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 5 && !HISTORY_STOP.has(token));
}

function mentionsHistoryItem(text: string, value: string): boolean {
  const tokens = historyTokens(value);
  if (tokens.length === 0) return foldText(text).includes(foldText(value));
  return tokens.every((token) => foldText(text).includes(token));
}

function mentionsHistory(text: string, value: string | null): boolean {
  if (!value) return true;
  const items = historyItems(value);
  if (items.length === 0) return mentionsHistoryItem(text, value);
  return items.every((item) => mentionsHistoryItem(text, item));
}

function metricByKey(metrics: readonly DexaSpecMetric[], key: string): DexaSpecMetric | undefined {
  return metrics.find((metric) => metric.key === key);
}

/** Left-right gaps and percents derived from stored limb masses, so a draft may quote them. */
export function limbDifferenceNumbers(metrics: readonly DexaSpecMetric[]): number[] {
  const extras: number[] = [];
  for (const [leftKey, rightKey] of [
    ["left_arm_lean", "right_arm_lean"],
    ["left_leg_lean", "right_leg_lean"],
  ] as const) {
    const left = metricByKey(metrics, leftKey);
    const right = metricByKey(metrics, rightKey);
    if (!left || !right) continue;
    const gap = Math.abs(left.value - right.value);
    extras.push(Number(gap.toFixed(2)));
    const heavier = Math.max(left.value, right.value);
    if (heavier > 0) {
      const percent = (gap / heavier) * 100;
      extras.push(Number(percent.toFixed(1)));
      extras.push(Number(percent.toFixed(0)));
    }
  }
  return extras;
}

export function narrativeExtraNumbers(
  metrics: readonly DexaSpecMetric[],
  targets: Pick<DexaSpecTargets, "proteinG" | "proteinGPerKg" | "cardioMinPerWeek" | "calciumMgPerDay" | "vitaminDIuPerDay" | "limbAsymmetryNormalPct">
): number[] {
  return [
    targets.proteinG,
    targets.proteinGPerKg,
    targets.cardioMinPerWeek,
    targets.calciumMgPerDay,
    targets.vitaminDIuPerDay,
    targets.limbAsymmetryNormalPct,
    ...limbDifferenceNumbers(metrics),
    ...limbFactNumbers(metrics, targets.limbAsymmetryNormalPct),
  ].filter((value): value is number => typeof value === "number");
}

function mentionsMetric(text: string, metric: DexaSpecMetric): boolean {
  if (citesMetric(text, metric)) return true;
  const folded = foldText(text);
  const aliases: Record<string, RegExp> = {
    ffmi: /\bffmi\b|fat[- ]free mass index/i,
    rsmi: /\brsmi\b|muscle index/i,
    bmi: /\bbmi\b|body mass index/i,
    body_fat_pct: /\bbody fat\b/i,
    vat_mass: /\bvat\b|visceral fat/i,
    fmi: /\bfmi\b|fat mass index/i,
    android_gynoid: /\bandroid\b|\bgynoid\b/i,
    spine_t: /\bspine\b.*\bt-?scores?\b|\bt-?scores?\b.*\bspine\b/i,
    spine_z: /\bspine\b.*\bz-?scores?\b|\bz-?scores?\b.*\bspine\b/i,
    hip_t_left: /\bhip\b.*\bt-?scores?\b|\bt-?scores?\b.*\bhip\b/i,
    hip_z_left: /\bhip\b.*\bz-?scores?\b|\bz-?scores?\b.*\bhip\b/i,
    hip_t_right: /\bhip\b.*\bt-?scores?\b|\bt-?scores?\b.*\bhip\b/i,
    hip_z_right: /\bhip\b.*\bz-?scores?\b|\bz-?scores?\b.*\bhip\b/i,
    left_arm_lean: /\bleft arm\b/i,
    right_arm_lean: /\bright arm\b/i,
    left_leg_lean: /\bleft leg\b/i,
    right_leg_lean: /\bright leg\b/i,
  };
  return Boolean(aliases[metric.key]?.test(folded) || folded.includes(foldText(metric.label)));
}

export function mustCiteMetrics(metrics: readonly DexaSpecMetric[]): DexaSpecMetric[] {
  return metrics.filter(
    (metric) =>
      metric.status !== null ||
      LIMB_KEYS.includes(metric.key as (typeof LIMB_KEYS)[number]) ||
      metric.key.startsWith("spine_") ||
      metric.key.startsWith("hip_")
  );
}

/** Block a draft that leaves out scan values, limb figures, or history that is on file. */
export function narrativeCoverageError(
  narrative: DexaSpecNarrative,
  metrics: readonly DexaSpecMetric[],
  context: DexaSpecMemberContext,
  targets: DexaSpecTargets,
  options?: { ignoreQuality?: boolean; ignoreMissingHistory?: boolean }
): string | null {
  const full = narrativeText(narrative);
  const muscle = categoryText(narrative, "muscle_longevity");
  const bone = categoryText(narrative, "bone_health");
  const boneMetrics = metrics.filter((metric) => metric.key.startsWith("spine_") || metric.key.startsWith("hip_"));
  const limbMetrics = LIMB_KEYS.flatMap((key) => metrics.filter((metric) => metric.key === key));

  for (const metric of mustCiteMetrics(metrics)) {
    if (!mentionsMetric(full, metric)) {
      return `The draft left out ${metric.label}.`;
    }
  }
  for (const metric of boneMetrics) {
    if (!mentionsMetric(bone, metric)) {
      return `The bone section left out ${metric.label}.`;
    }
  }

  if (boneMetrics.length > 0 && /\b(?:not reported|not printed|were not reported|scores? (?:were|was) missing|full bone density assessment)\b/i.test(bone)) {
    return "The draft says spine or hip scores were not reported, but those scores are on the scan.";
  }
  if (boneMetrics.length > 0 && !/\b(?:late twenties|around thirty)\b/i.test(bone)) {
    return "The draft needs to say peak bone mass is usually reached in the late twenties to around thirty.";
  }
  if (/\bmid-?thirties\b/i.test(full)) {
    return "The draft still places peak bone mass in the mid-thirties.";
  }

  if (limbMetrics.length > 0) {
    for (const metric of limbMetrics) {
      if (!mentionsMetric(muscle, metric)) return `The draft left out ${metric.label}.`;
    }
    if (/\b(?:if you notice|watch for a difference|if one arm or leg)\b/i.test(muscle)) {
      return "The draft asks the member to watch for a limb difference the scan has already measured.";
    }
    const sideError = limbSideError(narrative, metrics, targets.limbAsymmetryNormalPct);
    if (sideError) return sideError;
  }

  const countError = statedMarkerCountError(narrative, metrics);
  if (countError) return countError;
  const testError = duplicateBloodTestError(narrative);
  if (testError) return testError;
  const qualityError = options?.ignoreQuality ? null : narrativeQualityError(narrative, metrics);
  if (qualityError) return qualityError;
  if (context.sex === "male" && !/\btestosterone\b/i.test(muscle)) {
    return "The muscle section needs to include testosterone for a male member.";
  }
  if (isLegacyNextSteps(narrative.nextSteps)) {
    return "The next steps need to be personal advice, not a numbered list of clinical findings.";
  }
  if (!/\bcare partner\b/i.test(narrative.nextSteps)) {
    return "The next steps need the care partner follow-up.";
  }
  const lead = flaggedPriorities(metrics)[0];
  if (lead && !mentionsMetric(narrative.nextSteps, lead)) {
    return "The next steps need the highest priority from the flagged results.";
  }
  if (!options?.ignoreMissingHistory && context.healthGoals && !mentionsHistory(narrative.nextSteps, context.healthGoals)) {
    return "The next steps need the member's goals on file.";
  }
  const missingFamily = !options?.ignoreMissingHistory && context.familyHistory
    ? familyConditionFacts(context.familyHistory).find((condition) => !new RegExp(`\\b${condition.label}\\b`, "i").test(narrative.nextSteps))
    : null;
  if (missingFamily) {
    return `The next steps need the family history of ${missingFamily.label}.`;
  }

  if (/\blean mass (?:over|divided by) height/i.test(full)) {
    return "The draft defines FFMI as lean mass over height squared. FFMI uses fat-free mass.";
  }

  if (targets.proteinG && targets.proteinGPerKg) {
    const muscleRecs = narrative.categories.find((entry) => entry.key === "muscle_longevity")?.recommendations.join(" ") ?? "";
    if (!mentionsProteinGrams(muscleRecs, targets.proteinG) || !foldText(muscleRecs).includes(String(targets.proteinGPerKg))) {
      return "The muscle recommendations need the protein target in grams and in grams per kg.";
    }
    const later = `${narrative.categories.find((entry) => entry.key === "metabolic_health")?.recommendations.join(" ") ?? ""} ${
      narrative.categories.find((entry) => entry.key === "bone_health")?.recommendations.join(" ") ?? ""
    }`;
    if (mentionsProteinGrams(later, targets.proteinG)) {
      return "The protein gram target should be stated once, in the muscle recommendations.";
    }
  }

  if (!options?.ignoreMissingHistory) {
    const historyFields: Array<[string, string | null]> = [
      ["goals", context.healthGoals],
      ["health concerns", context.healthConcerns],
      ["conditions", context.conditions],
      ["medications", context.medications],
      ["specialist care", context.specialistCare],
    ];
    for (const [label, value] of historyFields) {
      if (value && !mentionsHistory(full, value)) {
        return `The draft left out the member's ${label} on file.`;
      }
    }
    for (const condition of familyConditionFacts(context.familyHistory)) {
      if (!new RegExp(`\\b${condition.label}\\b`, "i").test(full)) {
        return `The draft left out the family history of ${condition.label}.`;
      }
      for (const section of condition.sections) {
        if (!new RegExp(`\\b${condition.label}\\b`, "i").test(categoryText(narrative, section))) {
          return `The ${section.replace("_", " ")} section left out the family history of ${condition.label}.`;
        }
      }
    }
  }
  if (/\byour physiotherapist\b/i.test(full) && !/\bphysio(?:therapist)?\b/i.test(context.specialistCare ?? "")) {
    return "The draft names your physiotherapist, but no physiotherapist is recorded on the profile.";
  }

  const limbHistory = [context.conditions, context.specialistCare, context.healthConcerns].filter(Boolean).join(" ");
  if (/\b(leg|knee|hip|ankle|neuropathy|compartment|nerve)\b/i.test(limbHistory) && !/\b(?:pt|physio|clinician|supervised)\b/i.test(muscle)) {
    return "The draft needs a training caveat for the limb history on file.";
  }

  return null;
}

function citationSentence(metric: DexaSpecMetric): string {
  const status = metric.status ? ` (${statusWording(metric.status, metric.value, metric.segments)})` : "";
  const range = metric.status ? optimalRangeLabel(metric.segments, metric.unit, metric.key) : null;
  const target = range ? `, ${range.toLowerCase()}` : "";
  return `**${metric.label} ${metric.display} ${metric.unit}**${status}${target}.`;
}

function sectionFor(metric: DexaSpecMetric): DexaSpecCategory {
  if (metric.key.startsWith("spine_") || metric.key.startsWith("hip_")) return "bone_health";
  if (LIMB_KEYS.includes(metric.key as (typeof LIMB_KEYS)[number])) return "muscle_longevity";
  const categories = DEXA_SPEC_METRIC_BY_KEY[metric.key]?.categories ?? [];
  if (categories.includes("metabolic_health") && !categories.includes("muscle_longevity")) return "metabolic_health";
  return categories[0] ?? "muscle_longevity";
}

function appendInterpretation(narrative: DexaSpecNarrative, key: DexaSpecCategory, index: 0 | 1, sentence: string): void {
  const category = narrative.categories.find((entry) => entry.key === key);
  if (!category || !sentence.trim()) return;
  const interpretation: [string, string] = [category.interpretation[0], category.interpretation[1]];
  interpretation[index] = `${interpretation[index]} ${sentence}`.replace(/\s+/g, " ").trim();
  category.interpretation = interpretation;
}

/**
 * Add any scan value, limb figure or on-file history that the draft left out,
 * so a usable draft is not discarded for one missing citation.
 */
export function supplyMissingFacts(
  narrative: DexaSpecNarrative,
  metrics: readonly DexaSpecMetric[],
  context: DexaSpecMemberContext,
  targets: DexaSpecTargets
): DexaSpecNarrative {
  const next: DexaSpecNarrative = {
    ...narrative,
    categories: narrative.categories.map((category) => ({
      ...category,
      interpretation: [category.interpretation[0], category.interpretation[1]],
      recommendations: [...category.recommendations],
    })),
  };
  const boneMetrics = metrics.filter((metric) => metric.key.startsWith("spine_") || metric.key.startsWith("hip_"));
  const limbMetrics = LIMB_KEYS.flatMap((key) => metrics.filter((metric) => metric.key === key));

  for (const metric of mustCiteMetrics(metrics)) {
    const key = sectionFor(metric);
    const section = categoryText(next, key);
    const needsSection = key === "bone_health" || LIMB_KEYS.includes(metric.key as (typeof LIMB_KEYS)[number]);
    if (!mentionsMetric(narrativeText(next), metric) || (needsSection && !mentionsMetric(section, metric))) {
      const status = metric.status ? statusWording(metric.status, metric.value, metric.segments) : null;
      appendInterpretation(
        next,
        key,
        needsSection ? 1 : 0,
        status
          ? `${metric.label} is ${status} on this scan.`
          : `${metric.label} is one of the measured results on this scan.`
      );
    }
  }

  const bone = next.categories.find((entry) => entry.key === "bone_health");
  if (bone && boneMetrics.length > 0 && /\b(?:not reported|not printed|were not reported|scores? (?:were|was) missing|full bone density assessment)\b/i.test(categoryText(next, "bone_health"))) {
    bone.interpretation = [
      bone.interpretation[0],
      `${boneMetrics.map(citationSentence).join(" ")} These scores are used to judge whether bone is in the usual range.`,
    ];
  }
  if (bone && boneMetrics.length > 0 && !/\b(?:late twenties|around thirty)\b/i.test(categoryText(next, "bone_health"))) {
    appendInterpretation(next, "bone_health", 0, "Peak bone mass is usually reached in the late twenties to around thirty.");
  }
  if (bone) {
    bone.interpretation = [
      bone.interpretation[0].replace(/\bmid-?thirties\b/gi, "late twenties to around thirty"),
      bone.interpretation[1].replace(/\bmid-?thirties\b/gi, "late twenties to around thirty"),
    ];
    bone.recommendations = bone.recommendations.map((item) => item.replace(/\bmid-?thirties\b/gi, "late twenties to around thirty"));
  }

  const muscle = next.categories.find((entry) => entry.key === "muscle_longevity");
  if (muscle && limbMetrics.length > 0) {
    muscle.recommendations = muscle.recommendations.map((item) =>
      /\b(?:if you notice|watch for a difference|if one arm or leg)\b/i.test(item)
        ? `Use the measured left-right results when the training plan is set, so the side carrying less lean mass is trained directly.`
        : item
    );
  }

  const ffmi = metricByKey(metrics, "ffmi");
  if (ffmi && /\bffmi\b|fat[- ]free mass index/i.test(narrativeText(next)) && !/\bfat[- ]free mass\b/i.test(narrativeText(next))) {
    appendInterpretation(next, "muscle_longevity", 0, "FFMI is fat-free mass, which is lean mass plus bone mineral, divided by height squared.");
  }

  if (muscle && targets.proteinG && targets.proteinGPerKg) {
    const muscleRecs = muscle.recommendations.join(" ");
    if (!mentionsProteinGrams(muscleRecs, targets.proteinG) || !foldText(muscleRecs).includes(String(targets.proteinGPerKg))) {
      muscle.recommendations[0] = `${muscle.recommendations[0].replace(/\.$/, "")}, aiming for ${targets.proteinG} g of protein a day, which is ${targets.proteinGPerKg} g per kg of body weight.`.replace(/\s+/g, " ").trim();
    }
    for (const key of ["metabolic_health", "bone_health"] as const) {
      const category = next.categories.find((entry) => entry.key === key);
      if (!category) continue;
      category.recommendations = category.recommendations.map((item) =>
        item.replace(new RegExp(`\\b${targets.proteinG}\\s*g\\b`, "gi"), "the protein target from the muscle section")
      );
    }
  }

  const historyBits = [context.healthGoals, context.healthConcerns, context.conditions, context.medications, context.specialistCare].filter(
    (value): value is string => Boolean(value)
  );
  const missingHistory = historyBits.filter((value) => !mentionsHistory(narrativeText(next), value));
  if (missingHistory.length > 0) {
    appendInterpretation(
      next,
      "metabolic_health",
      1,
      `Your history on file includes ${[...new Set(missingHistory)].join("; ")}.`
    );
  }
  for (const condition of familyConditionFacts(context.familyHistory)) {
    for (const section of condition.sections) {
      if (!new RegExp(`\\b${condition.label}\\b`, "i").test(categoryText(next, section))) {
        appendInterpretation(
          next,
          section,
          1,
          `Your family history of ${condition.label} is part of the context for these findings.`
        );
      }
    }
  }

  const limbHistory = [context.conditions, context.specialistCare, context.healthConcerns].filter(Boolean).join(" ");
  if (muscle && /\b(leg|knee|hip|ankle|neuropathy|compartment|nerve)\b/i.test(limbHistory) && !/\b(?:pt|physio|clinician|supervised)\b/i.test(categoryText(next, "muscle_longevity"))) {
    appendInterpretation(
      next,
      "muscle_longevity",
      1,
      `Ask ${practitionerRole(context)} to set the squat, hinge and single-leg work around the limb history on your file, rather than starting heavy unsupervised loading.`
    );
  }

  return next;
}
