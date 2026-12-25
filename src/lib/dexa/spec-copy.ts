import { DEXA_SPEC_CATEGORY_LABEL } from "./spec-catalogue";
import {
  CARE_PARTNER_NEXT_STEP,
  buildNextSteps,
  limbFactSentence,
  limbPairFacts,
  practitionerRole,
} from "./spec-facts";
import { optimalRangeLabel, statusWording } from "./spec-ranges";
import type {
  DexaSpecMemberContext,
  DexaSpecMetric,
  DexaSpecNarrative,
  DexaSpecTargets,
} from "./spec-types";

function metric(metrics: readonly DexaSpecMetric[], key: string): DexaSpecMetric | null {
  return metrics.find((entry) => entry.key === key) ?? null;
}

function named(entry: DexaSpecMetric | null): string | null {
  if (!entry) return null;
  const status = entry.status ? ` (${statusWording(entry.status, entry.value, entry.segments)})` : "";
  const range = entry.status ? optimalRangeLabel(entry.segments, entry.unit, entry.key) : null;
  const target = range ? `, ${range.toLowerCase()}` : "";
  return `**${entry.label} ${entry.display} ${entry.unit}**${status}${target}`;
}

function goalLine(context: DexaSpecMemberContext): string {
  return context.healthGoals ? ` You have said your goals include ${context.healthGoals}.` : "";
}

function historyLine(context: DexaSpecMemberContext): string {
  const bits = [context.conditions, context.specialistCare, context.medications, context.familyHistory, context.healthConcerns].filter(Boolean);
  return bits.length ? ` This sits alongside ${bits.join("; ")}.` : "";
}

function proteinLine(targets: DexaSpecTargets): string {
  if (!targets.proteinG) return "a protein target set with your clinician";
  return `${targets.proteinG} g of protein a day, which is ${targets.proteinGPerKg} g per kg of body weight`;
}

function limbLine(metrics: readonly DexaSpecMetric[], normalRangePct: number): string | null {
  const facts = limbPairFacts(metrics, normalRangePct);
  return facts.length ? facts.map(limbFactSentence).join(" ") : null;
}

function cited(metrics: readonly DexaSpecMetric[], keys: readonly string[]): string {
  return keys
    .map((key) => named(metric(metrics, key)))
    .filter(Boolean)
    .join(", ");
}

function trainingCaveat(context: DexaSpecMemberContext): string {
  const history = [context.conditions, context.specialistCare, context.healthConcerns].filter(Boolean).join(" ");
  const role = practitionerRole(context);
  if (/\b(leg|knee|hip|ankle|neuropathy|compartment|nerve)\b/i.test(history)) {
    return `Ask ${role} to set the squat, hinge and single-leg work around the limb history on your file, rather than starting heavy unsupervised loading, because those tissues need a planned progression.`;
  }
  return "Do resistance training two or three times a week, adding load when the last set still feels controlled, so limb muscle gets a clear training signal.";
}

/** Deterministic copy used when a published scan has no stored AI draft yet. */
export function fallbackDexaNarrative(
  metrics: readonly DexaSpecMetric[],
  context: DexaSpecMemberContext,
  targets: DexaSpecTargets
): DexaSpecNarrative {
  const ffmi = named(metric(metrics, "ffmi"));
  const rsmi = named(metric(metrics, "rsmi"));
  const fat = named(metric(metrics, "body_fat_pct"));
  const vat = named(metric(metrics, "vat_mass"));
  const fmi = named(metric(metrics, "fmi"));
  const boneScores = cited(metrics, ["spine_t", "spine_z", "hip_t_left", "hip_z_left", "hip_t_right", "hip_z_right"]);
  const bmi = named(metric(metrics, "bmi"));
  const android = named(metric(metrics, "android_gynoid"));
  const protein = proteinLine(targets);
  const limbs = limbLine(metrics, targets.limbAsymmetryNormalPct);

  const ranked = metrics.filter((entry) => entry.status === "out_of_range" || entry.status === "suboptimal");
  const lead = ranked.find((entry) => entry.status === "out_of_range") ?? ranked[0] ?? null;
  const top = named(lead) ?? rsmi ?? ffmi ?? fat ?? "your scan findings";

  return {
    overallSummary: [
      `Your DEXA scan shows ${top} as the finding to review first.`,
      rsmi || ffmi ? `Muscle measures include ${[rsmi, ffmi].filter(Boolean).join(" and ")}.` : "",
      vat || fmi ? `Metabolic fat measures include ${[vat, fmi].filter(Boolean).join(" and ")}.` : "",
      boneScores
        ? `Bone density scores include ${boneScores}.`
        : "This whole-body scan does not print diagnostic spine or hip scores, so bone density is read with that limit in mind.",
    ]
      .filter(Boolean)
      .join(" "),
    nextSteps: buildNextSteps(metrics, context),
    categories: [
      {
        key: "muscle_longevity",
        label: DEXA_SPEC_CATEGORY_LABEL.muscle_longevity,
        metricKeys: metrics.filter((entry) => ["ffmi", "total_lean_mass", "total_fat_mass", "left_arm_lean", "right_arm_lean", "left_leg_lean", "right_leg_lean", "body_fat_pct", "rsmi", "bmi", "height", "weight"].includes(entry.key)).map((entry) => entry.key),
        interpretation: [
          "RSMI shows whether limb muscle is enough for your height. FFMI is fat-free mass, which is lean mass plus bone mineral, divided by height squared. If FFMI is stronger than RSMI, limb muscle is the area to build. BMI is read with those muscle measures, because weight alone does not separate muscle from fat.",
          `${limbs ? `${limbs} ` : ""}Limb muscle supports strength, balance and independence as you age.${context.conditions ? ` Your conditions on file include ${context.conditions}.` : ""}`,
        ],
        recommendations: [
          `Aim for ${protein}, spread across the day, because this scan's muscle findings depend on a steady protein intake to support repair and growth.`,
          trainingCaveat(context),
          metric(metrics, "rsmi")?.status && metric(metrics, "rsmi")?.status !== "optimal"
            ? "Ask for a PT or exercise physiology referral so the programme matches the current muscle index on this scan."
            : "Keep the same resistance sessions going so the current muscle index is maintained.",
          context.sex === "male"
            ? "Ask your clinician to arrange vitamin D, a full blood count, thyroid function and testosterone, because these results can affect muscle recovery and training gains."
            : "Ask your clinician to arrange vitamin D, a full blood count and thyroid function, because these results can affect muscle recovery and training gains.",
          limbs
            ? `Use the measured left-right figures when the training plan is set, so the side carrying less lean mass is not left to chance. ${limbs}`
            : "If one arm or leg looks leaner than the other on the scan, raise that asymmetry at the consultation so the training plan can address it.",
        ],
      },
      {
        key: "metabolic_health",
        label: DEXA_SPEC_CATEGORY_LABEL.metabolic_health,
        metricKeys: metrics.filter((entry) => ["vat_mass", "fmi", "body_fat_pct", "android_gynoid", "rsmi"].includes(entry.key)).map((entry) => entry.key),
        interpretation: [
          "Body fat percentage and FMI describe how much fat you carry. VAT and the android/gynoid ratio describe where that fat sits. Together they show whether total fat and central fat are putting metabolic health under pressure.",
          `Visceral fat sits around the organs. Over years, higher levels are linked with blood sugar and heart risk.${context.familyHistory ? ` Your family history includes ${context.familyHistory}.` : ""}${goalLine(context)}`,
        ],
        recommendations: [
          "Follow a Mediterranean-style eating pattern built around vegetables, legumes, lean protein and healthy fats, and ask for a dietitian referral if you want a structured plan, because the fat findings on this scan need a sustainable eating pattern.",
          "Keep the daily protein target from the muscle section so any fat loss does not come at the expense of the lean mass measured here.",
          `Build towards ${targets.cardioMinPerWeek} minutes of moderate cardio each week, such as brisk walking, cycling or swimming, because that volume helps reduce visceral and total body fat.`,
          "Aim for 7 to 9 hours of sleep and a regular wind-down, because short sleep makes fat loss and appetite control harder.",
          "Ask your clinician to arrange baseline metabolic blood tests, including glucose, HbA1c, insulin, lipids and liver function, so the effect of these changes can be tracked against this scan.",
        ],
      },
      {
        key: "bone_health",
        label: DEXA_SPEC_CATEGORY_LABEL.bone_health,
        metricKeys: metrics.filter((entry) => entry.key.startsWith("spine_") || entry.key.startsWith("hip_")).map((entry) => entry.key),
        interpretation: [
          "Bone density matters across adult life because bone is living tissue that responds to load, food and hormones. Peak bone mass is usually reached in the late twenties to around thirty.",
          boneScores
            ? "The spine and hip t-scores and z-scores on this scan are the scores used to judge whether bone is in the usual range. Z-scores above -2 sit within the expected range for age. The aim is to preserve or improve those scores."
            : "This report does not print spine or hip t-scores. A whole-body bone reading is not the scan used to diagnose osteoporosis.",
        ],
        recommendations: [
          "Include weight-bearing and resistance exercise most days so bone receives the regular load it needs to stay strong.",
          `Aim for about ${targets.calciumMgPerDay} mg of calcium a day from food first, because calcium is the main mineral in bone.`,
          `Aim for vitamin D intake around ${targets.vitaminDIuPerDay} IU a day from sun, food and clinician advice, because vitamin D helps the body absorb calcium.`,
          "Keep the daily protein target from the muscle section, because bone tissue also needs protein to remodel.",
        ],
      },
    ],
  };
}

/** Member-facing care-partner close after the top priorities. */
export const DEXA_SPEC_NEXT_STEPS = CARE_PARTNER_NEXT_STEP;
