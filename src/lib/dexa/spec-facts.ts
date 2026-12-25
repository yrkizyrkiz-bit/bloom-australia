import { statusWording } from "./spec-ranges";
import type {
  DexaSpecCategory,
  DexaSpecMemberContext,
  DexaSpecMetric,
  DexaSpecNarrative,
  DexaSpecTargets,
} from "./spec-types";

export const LIMB_ASYMMETRY_NORMAL_PCT = 10;

export const CARE_PARTNER_NEXT_STEP =
  "Your dedicated Sanative care partner will arrange a follow-up session to tackle these priorities, follow up with your training plan, and then arrange retesting.";

const UNITLESS = new Set(["ratio", "z-score", "t-score"]);

const BLOOD_TESTS = [
  { id: "vitamin_d", label: "vitamin D", pattern: /\b(?:serum |blood )(?:25-oh )?vitamin d\b|\b25-oh vitamin d\b|\bvitamin d\b[^.]{0,24}\b(?:blood|test|panel)\b|\b(?:blood|test|panel|arrange)[^.]{0,40}\bvitamin d\b/i, section: "muscle_longevity" as const },
  { id: "full_blood_count", label: "full blood count", pattern: /\bfull blood count\b|\bfbc\b/i, section: "muscle_longevity" as const },
  { id: "thyroid", label: "thyroid function", pattern: /\bthyroid\b|\btsh\b|\bfree t4\b/i, section: "muscle_longevity" as const },
  { id: "testosterone", label: "testosterone", pattern: /\btestosterone\b/i, section: "muscle_longevity" as const },
  { id: "glucose", label: "fasting glucose", pattern: /\bfasting glucose\b|\bglucose\b/i, section: "metabolic_health" as const },
  { id: "hba1c", label: "HbA1c", pattern: /\bhba1c\b/i, section: "metabolic_health" as const },
  { id: "insulin", label: "fasting insulin", pattern: /\bfasting insulin\b|\binsulin markers?\b|\binsulin\b(?! resistance)/i, section: "metabolic_health" as const },
  { id: "lipids", label: "lipid panel", pattern: /\blipid/i, section: "metabolic_health" as const },
  { id: "liver", label: "liver function", pattern: /\bliver function\b/i, section: "metabolic_health" as const },
] as const;

const FAMILY_MAP: Array<{ match: RegExp; label: string; sections: DexaSpecCategory[] }> = [
  { match: /\bdiabetes\b/i, label: "diabetes", sections: ["metabolic_health"] },
  { match: /\bhypertension\b|\bhigh blood pressure\b/i, label: "hypertension", sections: ["metabolic_health"] },
  { match: /\bhypothyroid/i, label: "hypothyroidism", sections: ["muscle_longevity"] },
  { match: /\bcancer\b/i, label: "cancer", sections: ["metabolic_health"] },
  { match: /\bheart disease\b|\bcardiovascular\b|\bcoronary\b/i, label: "heart disease", sections: ["metabolic_health"] },
  { match: /\bstroke\b/i, label: "stroke", sections: ["metabolic_health"] },
  { match: /\bcholesterol\b|\bdyslipid/i, label: "high cholesterol", sections: ["metabolic_health"] },
  { match: /\bosteoporosis\b|\bfracture\b/i, label: "osteoporosis", sections: ["bone_health"] },
  { match: /\bthyroid\b/i, label: "thyroid disease", sections: ["muscle_longevity"] },
];

export const INTERPRETATION_WORD_LIMIT = 140;

const COUNT_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

export interface LimbPairFact {
  part: "arm" | "leg";
  leftKg: number;
  rightKg: number;
  lowerSide: "left" | "right" | null;
  gapKg: number;
  gapPctOfLarger: number;
  withinNormalRange: boolean;
  normalRangePct: number;
}

export interface FamilyConditionFact {
  label: string;
  sections: DexaSpecCategory[];
}

function metric(metrics: readonly DexaSpecMetric[], key: string): DexaSpecMetric | undefined {
  return metrics.find((entry) => entry.key === key);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function metricValueLabel(display: string, unit: string): string {
  if (!unit || UNITLESS.has(unit)) return display;
  return `${display} ${unit}`;
}

export function limbPairFacts(
  metrics: readonly DexaSpecMetric[],
  normalRangePct = LIMB_ASYMMETRY_NORMAL_PCT
): LimbPairFact[] {
  return (
    [
      ["arm", "left_arm_lean", "right_arm_lean"],
      ["leg", "left_leg_lean", "right_leg_lean"],
    ] as const
  ).flatMap(([part, leftKey, rightKey]) => {
    const left = metric(metrics, leftKey);
    const right = metric(metrics, rightKey);
    if (!left || !right) return [];
    const gapKg = round2(Math.abs(left.value - right.value));
    const larger = Math.max(left.value, right.value);
    const gapPctOfLarger = larger > 0 ? round1((gapKg / larger) * 100) : 0;
    return [
      {
        part,
        leftKg: left.value,
        rightKg: right.value,
        lowerSide: left.value === right.value ? null : left.value < right.value ? "left" : "right",
        gapKg,
        gapPctOfLarger,
        withinNormalRange: gapPctOfLarger <= normalRangePct,
        normalRangePct,
      },
    ];
  });
}

export function limbFactSentence(fact: LimbPairFact): string {
  if (!fact.lowerSide) {
    return `Left and right ${fact.part} lean mass are the same at ${fact.leftKg.toFixed(2)} kg.`;
  }
  const range = fact.withinNormalRange
    ? `This ${fact.gapPctOfLarger}% difference is within the configured normal range of ${fact.normalRangePct}% or less.`
    : `This ${fact.gapPctOfLarger}% difference is above the configured normal range of ${fact.normalRangePct}% or less.`;
  return `The ${fact.lowerSide} ${fact.part} is the side carrying less lean mass (${fact.leftKg.toFixed(2)} kg left, ${fact.rightKg.toFixed(2)} kg right; difference ${fact.gapKg.toFixed(2)} kg, ${fact.gapPctOfLarger}% of the larger side). ${range}`;
}

export function limbFactNumbers(metrics: readonly DexaSpecMetric[], normalRangePct = LIMB_ASYMMETRY_NORMAL_PCT): number[] {
  return limbPairFacts(metrics, normalRangePct).flatMap((fact) => [
    fact.gapKg,
    fact.gapPctOfLarger,
    Number(fact.gapPctOfLarger.toFixed(0)),
    fact.normalRangePct,
  ]);
}

export function metabolicMarkerGroups(metrics: readonly DexaSpecMetric[]) {
  const totalFat = metrics.filter((entry) => entry.key === "body_fat_pct" || entry.key === "fmi");
  const distribution = metrics.filter((entry) => entry.key === "vat_mass" || entry.key === "android_gynoid");
  return { totalFat, distribution, all: [...totalFat, ...distribution] };
}

export function historyItems(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(/,| and /i)
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter((item) => item.length >= 3 && !/^none(?: of these)?$/i.test(item));
}

const FAMILY_LEFTOVER_JUNK =
  /^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|yes|no|nil|n\/?a|none|test|unknown|null)$/i;

function isClinicalFamilyLeftover(item: string): boolean {
  const trimmed = item.trim();
  if (trimmed.length < 4) return false;
  if (FAMILY_LEFTOVER_JUNK.test(trimmed)) return false;
  return /[a-z]/i.test(trimmed);
}

export function familyConditionFacts(familyHistory: string | null): FamilyConditionFact[] {
  if (!familyHistory) return [];
  const mapped = FAMILY_MAP.filter((entry) => entry.match.test(familyHistory)).map((entry) => ({
    label: entry.label,
    sections: entry.sections,
  }));
  const leftovers = historyItems(familyHistory).filter(
    (item) => isClinicalFamilyLeftover(item) && !FAMILY_MAP.some((entry) => entry.match.test(item))
  );
  return [
    ...mapped,
    ...leftovers.map((label) => ({ label: label.toLowerCase(), sections: ["metabolic_health"] as DexaSpecCategory[] })),
  ];
}

export function historyOnFileError(
  context: DexaSpecMemberContext,
  options?: { ignoreOptionalHistory?: boolean; ignoreMissingHistory?: boolean }
): string | null {
  if (options?.ignoreMissingHistory) return null;
  if (!context.healthGoals) return "Health goals are not on file. Complete Health background before drafting.";
  if (!context.healthConcerns) return "Health concerns are not on file. Complete Health background before drafting.";
  if (context.conditionsAnswered === null) return "Current or past medical conditions have not been answered on Health background.";
  if (context.conditionsAnswered && !context.conditions) return "Condition details are not on file.";
  if (!options?.ignoreOptionalHistory && context.medicationsAnswered === null) {
    return "Medications have not been answered on Health background.";
  }
  if (context.medicationsAnswered && !context.medications) return "Medication details are not on file.";
  if (!options?.ignoreOptionalHistory && context.specialistCareAnswered === null) {
    return "Specialist care has not been answered on Health background.";
  }
  if (context.specialistCareAnswered && !context.specialistCare) return "Specialist care details are not on file.";
  if (context.familyHistoryAnswered === null) return "Family medical history has not been answered on Health background.";
  if (context.familyHistoryAnswered && !context.familyHistory) return "Family history details are not on file.";
  return null;
}

export function optionalHistoryError(error: string | null): boolean {
  return Boolean(error && /Medications have not been answered|Specialist care has not been answered/i.test(error));
}

export function missingHistoryError(error: string | null): boolean {
  return Boolean(
    error &&
      (/Health goals are not on file/i.test(error) ||
        /Health concerns are not on file/i.test(error) ||
        /medical conditions have not been answered/i.test(error) ||
        /Condition details are not on file/i.test(error) ||
        /Medications have not been answered/i.test(error) ||
        /Medication details are not on file/i.test(error) ||
        /Specialist care has not been answered/i.test(error) ||
        /Specialist care details are not on file/i.test(error) ||
        /Family medical history has not been answered/i.test(error) ||
        /Family history details are not on file/i.test(error))
  );
}

export function missingHistoryCoverageError(error: string | null): boolean {
  return Boolean(
    error &&
      (/next steps need the member's goals on file/i.test(error) ||
        /next steps need the family history of/i.test(error) ||
        /draft left out the member's (goals|health concerns|conditions|medications|specialist care)/i.test(error) ||
        /draft left out the family history of/i.test(error) ||
        /section left out the family history of/i.test(error))
  );
}

export function operatorIgnoresMissingHistory(value: {
  ignoreMissingHistory?: unknown;
  ignoreOptionalHistory?: unknown;
}): boolean {
  return value.ignoreMissingHistory === true || value.ignoreOptionalHistory === true;
}

/** Treat unanswered medications or specialist care as none recorded for this draft only. */
export function withIgnoredOptionalHistory(context: DexaSpecMemberContext): DexaSpecMemberContext {
  return {
    ...context,
    medicationsAnswered: context.medicationsAnswered ?? false,
    specialistCareAnswered: context.specialistCareAnswered ?? false,
    medications: context.medicationsAnswered === true ? context.medications : null,
    specialistCare: context.specialistCareAnswered === true ? context.specialistCare : null,
  };
}

/** Keep any history that is on file, and treat missing answers as none recorded for this draft. */
export function withIgnoredMissingHistory(context: DexaSpecMemberContext): DexaSpecMemberContext {
  return {
    ...context,
    conditionsAnswered: context.conditionsAnswered ?? false,
    medicationsAnswered: context.medicationsAnswered ?? false,
    specialistCareAnswered: context.specialistCareAnswered ?? false,
    familyHistoryAnswered: context.familyHistoryAnswered ?? false,
    conditions: context.conditionsAnswered === true ? context.conditions : null,
    medications: context.medicationsAnswered === true ? context.medications : null,
    specialistCare: context.specialistCareAnswered === true ? context.specialistCare : null,
    familyHistory: context.familyHistoryAnswered === true ? context.familyHistory : null,
  };
}

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export function qualityWarningError(error: string | null): boolean {
  return Boolean(
    error &&
      (/longer than \d+ words/i.test(error) ||
        /restates table values/i.test(error) ||
        /recommendation without a clinical reason/i.test(error))
  );
}

export function narrativeQualityError(narrative: DexaSpecNarrative, metrics: readonly DexaSpecMetric[]): string | null {
  for (const category of narrative.categories) {
    for (const [index, paragraph] of category.interpretation.entries()) {
      if (wordCount(paragraph) > INTERPRETATION_WORD_LIMIT) {
        return `${category.label} paragraph ${index + 1} is longer than ${INTERPRETATION_WORD_LIMIT} words.`;
      }
      const citedValues = metrics.filter((metric) => paragraph.includes(metric.display)).length;
      const scoreParagraph =
        (category.key === "muscle_longevity" && index === 1) || (category.key === "bone_health" && index === 1);
      if (!scoreParagraph && citedValues > 2) {
        return `${category.label} paragraph ${index + 1} restates table values. Interpret the findings instead.`;
      }
    }
    for (const item of category.recommendations) {
      if (!/\b(?:because|so|which)\b/i.test(item)) {
        return `${category.label} has a recommendation without a clinical reason.`;
      }
    }
  }
  if (wordCount(narrative.nextSteps) > INTERPRETATION_WORD_LIMIT) {
    return `Next steps are longer than ${INTERPRETATION_WORD_LIMIT} words.`;
  }
  return null;
}

export function bloodTestsForMember(sex: DexaSpecMemberContext["sex"]) {
  return BLOOD_TESTS.filter((test) => test.id !== "testosterone" || sex === "male");
}

export function flaggedPriorities(metrics: readonly DexaSpecMetric[]): DexaSpecMetric[] {
  const rank = (metric: DexaSpecMetric) => (metric.status === "out_of_range" ? 0 : metric.status === "suboptimal" ? 1 : 2);
  const seen = new Set<string>();
  return metrics
    .filter((entry) => entry.status === "out_of_range" || entry.status === "suboptimal")
    .sort((a, b) => rank(a) - rank(b))
    .filter((entry) => {
      if (seen.has(entry.key)) return false;
      seen.add(entry.key);
      return true;
    })
    .slice(0, 3);
}

export function isLegacyNextSteps(text: string): boolean {
  return /top priorities from this scan are\s*\d\)/i.test(text);
}

function clipHistory(value: string, max = 160): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1).trim()}…`;
}

function readableHistoryPhrase(value: string): string {
  const items = value
    .split(/;|,| and /i)
    .map((item) => item.replace(/_/g, " ").replace(/\s+/g, " ").trim())
    .filter((item) => item.length >= 3 && !FAMILY_LEFTOVER_JUNK.test(item));
  if (items.length === 0) return value.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return joinLabels(items);
}

function plainPriorityName(metric: DexaSpecMetric): string {
  const names: Record<string, string> = {
    ffmi: "fat-free mass index",
    rsmi: "limb muscle index",
    body_fat_pct: "total body fat",
    vat_mass: "visceral fat",
    fmi: "fat mass index",
    android_gynoid: "android to gynoid fat distribution",
    bmi: "body mass index",
  };
  return names[metric.key] ?? metric.label.toLowerCase();
}

function priorityAction(metric: DexaSpecMetric): string {
  if (["vat_mass", "body_fat_pct", "fmi", "android_gynoid"].includes(metric.key)) {
    return "reduce visceral fat and total body fat through a structured combination of resistance training and nutrition";
  }
  if (["ffmi", "rsmi", "total_lean_mass"].includes(metric.key)) {
    return "build lean mass through resistance training and a steady daily protein intake";
  }
  if (metric.key.startsWith("spine_") || metric.key.startsWith("hip_") || /bone/i.test(metric.key)) {
    return "protect bone density through weight-bearing and resistance exercise";
  }
  return `improve ${plainPriorityName(metric)}`;
}

function priorityWording(metric: DexaSpecMetric): string {
  return metric.status ? statusWording(metric.status, metric.value, metric.segments) : "needs review";
}

/** Personal What's Next copy used when Claude has not written a usable paragraph. */
export function buildNextSteps(
  metrics: readonly DexaSpecMetric[],
  context?: DexaSpecMemberContext | null
): string {
  const priorities = flaggedPriorities(metrics);
  const goals = context?.healthGoals ? clipHistory(readableHistoryPhrase(context.healthGoals)) : null;
  const familyLabels = familyConditionFacts(context?.familyHistory ?? null).map((entry) => entry.label);
  const family = familyLabels.length > 0 ? joinLabels(familyLabels) : null;

  if (priorities.length === 0) {
    const goalLine = goals ? ` This continues to support your goals of ${goals}.` : "";
    return `Keep the habits that support the results already in range.${goalLine} ${CARE_PARTNER_NEXT_STEP}`;
  }

  const lead = priorities[0];
  const goalLine = goals ? `, as this directly supports your goals of ${goals}` : "";
  const familyLine = family ? ` while also taking account of your family history of ${family}` : "";
  const first = `Our highest priority is to ${priorityAction(lead)}, because your ${plainPriorityName(lead)} is ${priorityWording(lead)}${goalLine}${familyLine}.`;
  const second = priorities[1];
  const reinforce = second
    ? ` Addressing this will also create favourable conditions for improving your ${plainPriorityName(second)}, which is currently ${priorityWording(second)}, so these priorities reinforce each other.`
    : "";
  return `${first}${reinforce} ${CARE_PARTNER_NEXT_STEP}`;
}

export function presentNextSteps(
  text: string,
  metrics: readonly DexaSpecMetric[],
  context: DexaSpecMemberContext
): string {
  if (!text.trim() || isLegacyNextSteps(text)) return buildNextSteps(metrics, context);
  if (!/\bcare partner\b/i.test(text)) return `${text.trim()} ${CARE_PARTNER_NEXT_STEP}`;
  return text;
}

export function practitionerRole(context: DexaSpecMemberContext): string {
  if (context.specialistCare && /\bphysio(?:therapist)?\b/i.test(context.specialistCare)) {
    return "your physiotherapist";
  }
  return "an accredited exercise physiologist or physiotherapist";
}

function cloneNarrative(narrative: DexaSpecNarrative): DexaSpecNarrative {
  return {
    ...narrative,
    categories: narrative.categories.map((category) => ({
      ...category,
      interpretation: [category.interpretation[0], category.interpretation[1]],
      recommendations: [...category.recommendations],
    })),
  };
}

function mapNarrativeText(narrative: DexaSpecNarrative, edit: (text: string, key: DexaSpecCategory | "summary" | "next") => string): void {
  narrative.overallSummary = edit(narrative.overallSummary, "summary");
  narrative.nextSteps = edit(narrative.nextSteps, "next");
  for (const category of narrative.categories) {
    category.interpretation = [
      edit(category.interpretation[0], category.key),
      edit(category.interpretation[1], category.key),
    ];
    category.recommendations = category.recommendations.map((item) => edit(item, category.key));
  }
}

function tidyNarrativeText(text: string): string {
  return text
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;])/g, "$1")
    .replace(/,(\s*,)+/g, ",")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+,/g, ",")
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, lead: string, letter: string) => `${lead}${letter.toUpperCase()}`)
    .trim();
}

function joinLabels(labels: readonly string[]): string {
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

function correctLimbWording(text: string, facts: readonly LimbPairFact[]): string {
  let next = text.replace(/\bleaner side\b/gi, "side carrying less lean mass");
  for (const fact of facts) {
    if (!fact.lowerSide) continue;
    const wrong = fact.lowerSide === "left" ? "right" : "left";
    next = next.replace(
      new RegExp(`\\bthe ${wrong} ${fact.part} is the (?:leaner side|side carrying less lean mass)(?: for the ${fact.part}s)?`, "gi"),
      `the ${fact.lowerSide} ${fact.part} is the side carrying less lean mass`
    );
    next = next.replace(
      new RegExp(`\\bthe ${fact.lowerSide} ${fact.part} is the side carrying less lean mass for the ${fact.part}s`, "gi"),
      `the ${fact.lowerSide} ${fact.part} is the side carrying less lean mass`
    );
    next = next.replace(
      new RegExp(`\\b${wrong} ${fact.part} is the (?:leaner|lower) side\\b`, "gi"),
      `${fact.lowerSide} ${fact.part} is the side carrying less lean mass`
    );
  }
  return tidyNarrativeText(next);
}

function limbSidesNamed(text: string, facts: readonly LimbPairFact[]): boolean {
  return facts.every((fact) => {
    if (!fact.lowerSide) return /\bsame\b/i.test(text);
    return new RegExp(`${fact.lowerSide} ${fact.part}[^.]{0,80}(?:less lean mass|side carrying less lean mass)`, "i").test(text);
  });
}

function ensureLimbFacts(narrative: DexaSpecNarrative, facts: readonly LimbPairFact[]): void {
  const muscle = narrative.categories.find((entry) => entry.key === "muscle_longevity");
  if (!muscle || facts.length === 0) return;
  const text = [...muscle.interpretation, ...muscle.recommendations].join(" ");
  if (limbSidesNamed(text, facts) && !/\bleaner side\b/i.test(text)) return;
  muscle.interpretation[1] = tidyNarrativeText(`${facts.map(limbFactSentence).join(" ")} ${muscle.interpretation[1]}`);
}

function correctMarkerCounts(narrative: DexaSpecNarrative, metrics: readonly DexaSpecMetric[]): void {
  const metabolic = narrative.categories.find((entry) => entry.key === "metabolic_health");
  if (!metabolic) return;
  const groups = metabolicMarkerGroups(metrics);
  const totalCount = groups.totalFat.length;
  const distCount = groups.distribution.length;
  const allCount = groups.all.length;
  const rewrite = (text: string) =>
    text
      .replace(/\b(?:one|two|three|four|five|six|\d+)\s+fat distribution markers\b/gi, `${distCount === 1 ? "one" : distCount === 2 ? "two" : String(distCount)} fat distribution ${distCount === 1 ? "marker" : "markers"}`)
      .replace(/\bthese (?:one|two|three|four|five|six|\d+) findings\b/gi, `these ${allCount === 1 ? "one" : allCount === 2 ? "two" : allCount === 3 ? "three" : allCount === 4 ? "four" : String(allCount)} findings`);
  metabolic.interpretation = [rewrite(metabolic.interpretation[0]), rewrite(metabolic.interpretation[1])];
  if (totalCount > 0 && distCount > 0) {
    metabolic.interpretation[0] = metabolic.interpretation[0].replace(
      /\b(?:one|two|three|four|\d+) fat distribution markers all point in the same direction\./i,
      `Your total fat and fat distribution results point the same way.`
    );
  }
}

function relevantFamilyLine(conditions: readonly FamilyConditionFact[], section: DexaSpecCategory): string | null {
  const labels = conditions.filter((entry) => entry.sections.includes(section)).map((entry) => entry.label);
  if (labels.length === 0) return null;
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

function applyFamilyHistory(narrative: DexaSpecNarrative, context: DexaSpecMemberContext): void {
  const conditions = familyConditionFacts(context.familyHistory);
  if (conditions.length === 0) return;
  const full = context.familyHistory ?? "";
  mapNarrativeText(narrative, (text, key) => {
    if (!full || !text.toLowerCase().includes(full.toLowerCase())) return text;
    if (key === "summary" || key === "next") {
      return text.replace(new RegExp(full.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), conditions.map((entry) => entry.label).join(", "));
    }
    const relevant = relevantFamilyLine(conditions, key);
    return relevant
      ? text.replace(new RegExp(full.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), relevant)
      : text.replace(new RegExp(`(?:your )?family history of ${full.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "ig"), "your family history");
  });
}

function sectionHasTest(text: string, pattern: RegExp): boolean {
  return pattern.test(text);
}

function rewriteOffSectionTest(text: string, test: { id: string; label: string; pattern: RegExp; section: DexaSpecCategory }): string {
  if (!test.pattern.test(text)) return text;
  if (test.id === "vitamin_d" && /\b(?:supplement|intake|iu|food|sun)\b/i.test(text)) {
    return tidyNarrativeText(
      text
        .replace(/\bconfirm your (?:serum )?(?:25-oh )?vitamin d(?: level)? and advise on\b/gi, "advise on vitamin D intake, including ")
        .replace(/\bserum (?:25-oh )?vitamin d(?: level)?\b/gi, "vitamin D")
        .replace(/\b25-oh vitamin d(?: level)?\b/gi, "vitamin D")
        .replace(/\bconfirm your vitamin D(?: level)?\b/gi, "advise on vitamin D intake")
    );
  }
  const label = test.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let next = text
    .replace(new RegExp(`,\\s*and\\s+${label}(?: markers?)?\\b`, "ig"), "")
    .replace(new RegExp(`\\band\\s+${label}(?: markers?)?\\b`, "ig"), "")
    .replace(new RegExp(`${label}(?: markers?)?\\s*,\\s*`, "ig"), "")
    .replace(new RegExp(`\\b${label}(?: markers?)?\\b`, "ig"), "");
  next = next.replace(new RegExp(test.pattern.source, "gi"), "");
  next = tidyNarrativeText(
    next
      .replace(/\bincluding\s+,/gi, "including ")
      .replace(/\bincludes\s+,/gi, "includes ")
      .replace(/\band\s+particularly\b/gi, "particularly")
      .replace(/\bthyroid and particularly\b/gi, "thyroid particularly")
      .replace(/\band\s+and\b/gi, "and")
  );
  if (!next || next.length < 24) {
    return test.section === "muscle_longevity"
      ? "Keep the muscle blood tests in the muscle recommendations, because those results belong with training recovery."
      : "Keep the metabolic blood tests in the metabolic recommendations, because those results belong with the fat findings.";
  }
  return next;
}

function foldTestsIntoRecommendation(item: string, labels: readonly string[], reason: string): string {
  const list = joinLabels(labels);
  const sentences = item.split(/(?<=\.)\s+/).filter(Boolean);
  const panelIndex = sentences.findIndex((sentence) => /\b(?:blood|panel|test)\b/i.test(sentence));
  if (panelIndex >= 0) {
    const panel = sentences[panelIndex];
    if (/\bincludes\b/i.test(panel) && /\bwith your GP\b/i.test(panel)) {
      sentences[panelIndex] = panel.replace(/\s+with your GP/i, ` and ${list} with your GP`);
    } else if (/\bincludes\b/i.test(panel)) {
      sentences[panelIndex] = panel.replace(/\bincludes\b([^,.]*)/i, `includes$1 and ${list}`);
    } else if (/\b(?:because|so|which)\b/i.test(panel)) {
      sentences[panelIndex] = panel.replace(/\b(because|so|which)\b/i, `and ${list}, $1`);
    } else {
      sentences[panelIndex] = `${panel.replace(/\.$/, "")}, including ${list}.`;
    }
    return tidyNarrativeText(sentences.join(" "));
  }
  return tidyNarrativeText(`${item.replace(/\.$/, "")}. Ask your clinician to arrange ${list}, ${reason}`);
}

function applyBloodTests(narrative: DexaSpecNarrative, context: DexaSpecMemberContext): void {
  const tests = bloodTestsForMember(context.sex);
  for (const test of tests) {
    for (const category of narrative.categories) {
      if (category.key === test.section) continue;
      category.interpretation = [
        rewriteOffSectionTest(category.interpretation[0], test),
        rewriteOffSectionTest(category.interpretation[1], test),
      ];
      category.recommendations = category.recommendations.map((item) => rewriteOffSectionTest(item, test));
    }
  }
  const muscle = narrative.categories.find((entry) => entry.key === "muscle_longevity");
  const metabolic = narrative.categories.find((entry) => entry.key === "metabolic_health");
  if (muscle) {
    const muscleText = muscle.recommendations.join(" ");
    const needed = tests.filter((test) => test.section === "muscle_longevity" && !sectionHasTest(muscleText, test.pattern));
    if (needed.length > 0) {
      const index = muscle.recommendations.findIndex((item) => /\b(?:blood|panel|test)\b/i.test(item));
      const target = index >= 0 ? index : Math.min(3, muscle.recommendations.length - 1);
      muscle.recommendations[target] = foldTestsIntoRecommendation(
        muscle.recommendations[target],
        needed.map((test) => test.label),
        "because these results can affect training recovery and progress"
      );
    }
  }
  if (metabolic) {
    const metabolicText = metabolic.recommendations.join(" ");
    const needed = tests.filter((test) => test.section === "metabolic_health" && !sectionHasTest(metabolicText, test.pattern));
    if (needed.length > 0) {
      const index = metabolic.recommendations.findIndex((item) => /\b(?:blood|panel|test)\b/i.test(item));
      const target = index >= 0 ? index : Math.min(4, metabolic.recommendations.length - 1);
      metabolic.recommendations[target] = foldTestsIntoRecommendation(
        metabolic.recommendations[target],
        needed.map((test) => test.label),
        "so the metabolic findings on this scan can be tracked with blood results"
      );
    }
  }
}

function applyPractitionerNaming(narrative: DexaSpecNarrative, context: DexaSpecMemberContext): void {
  const role = practitionerRole(context);
  mapNarrativeText(narrative, (text) =>
    text
      .replace(/\byour physiotherapist or clinician\b/gi, role)
      .replace(/\ban accredited exercise physiologist or physiotherapist or clinician\b/gi, role)
      .replace(/\byour physiotherapist\b/gi, role)
      .replace(/\byour PT\b/g, role)
      .replace(/\ban accredited exercise physiologist or strength and conditioning coach\b/gi, role)
  );
}

/** Enforce computed facts so the narrative cannot contradict the tables. */
export function presentDexaNarrative(
  narrative: DexaSpecNarrative,
  metrics: readonly DexaSpecMetric[],
  context: DexaSpecMemberContext,
  targets: DexaSpecTargets
): DexaSpecNarrative {
  const next = cloneNarrative(narrative);
  const facts = limbPairFacts(metrics, targets.limbAsymmetryNormalPct ?? LIMB_ASYMMETRY_NORMAL_PCT);
  mapNarrativeText(next, (text) => correctLimbWording(text, facts));
  ensureLimbFacts(next, facts);
  correctMarkerCounts(next, metrics);
  applyBloodTests(next, context);
  applyFamilyHistory(next, context);
  applyPractitionerNaming(next, context);
  mapNarrativeText(next, (text) => tidyNarrativeText(text));
  next.nextSteps = presentNextSteps(next.nextSteps, metrics, context);
  return next;
}

export function statedMarkerCountError(narrative: DexaSpecNarrative, metrics: readonly DexaSpecMetric[]): string | null {
  const groups = metabolicMarkerGroups(metrics);
  const text = narrative.categories.find((entry) => entry.key === "metabolic_health")?.interpretation.join(" ") ?? "";
  const matches = [...text.matchAll(/\b(one|two|three|four|five|six|\d+)\s+(?:fat distribution markers|total fat measures|findings|markers)\b/gi)];
  for (const match of matches) {
    const raw = match[1].toLowerCase();
    const stated = COUNT_WORDS[raw] ?? Number(raw);
    const noun = match[0].toLowerCase();
    const expected = noun.includes("distribution")
      ? groups.distribution.length
      : noun.includes("total fat")
        ? groups.totalFat.length
        : groups.all.length;
    if (stated !== expected) {
      return `The draft says ${match[0]}, but ${expected} markers are listed.`;
    }
  }
  return null;
}

export function limbSideError(narrative: DexaSpecNarrative, metrics: readonly DexaSpecMetric[], normalRangePct = LIMB_ASYMMETRY_NORMAL_PCT): string | null {
  const text = narrative.categories.find((entry) => entry.key === "muscle_longevity")
    ? [
        ...(narrative.categories.find((entry) => entry.key === "muscle_longevity")?.interpretation ?? []),
        ...(narrative.categories.find((entry) => entry.key === "muscle_longevity")?.recommendations ?? []),
      ].join(" ")
    : "";
  if (/\bleaner side\b/i.test(text)) return "The draft still uses the ambiguous phrase leaner side.";
  for (const fact of limbPairFacts(metrics, normalRangePct)) {
    if (!fact.lowerSide) continue;
    const wrong = fact.lowerSide === "left" ? "right" : "left";
    if (new RegExp(`${wrong} ${fact.part}[^.]{0,60}(?:less lean mass|leaner|lower side|side carrying less)`, "i").test(text)) {
      return `The draft names the ${wrong} ${fact.part} as the side carrying less lean mass.`;
    }
    if (!new RegExp(`${fact.lowerSide} ${fact.part}[^.]{0,80}(?:less lean mass|side carrying less lean mass)`, "i").test(text)) {
      return `The draft does not name the ${fact.lowerSide} ${fact.part} as the side carrying less lean mass.`;
    }
  }
  return null;
}

export function duplicateBloodTestError(narrative: DexaSpecNarrative): string | null {
  for (const test of BLOOD_TESTS) {
    const sections = narrative.categories.filter((category) =>
      [...category.interpretation, ...category.recommendations].some((text) => test.pattern.test(text))
    );
    if (sections.length > 1) return `${test.label} is requested in more than one section.`;
  }
  return null;
}
