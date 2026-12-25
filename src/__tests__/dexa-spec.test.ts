import { describe, expect, it } from "vitest";
import { emptyCompositionRow, emptyDexaReport } from "@/lib/dexa/report";
import { specMetricsForCategory } from "@/lib/dexa/spec-catalogue";
import { fallbackDexaNarrative } from "@/lib/dexa/spec-copy";
import {
  duplicateBloodTestError,
  historyOnFileError,
  missingHistoryCoverageError,
  missingHistoryError,
  optionalHistoryError,
  qualityWarningError,
  withIgnoredMissingHistory,
  withIgnoredOptionalHistory,
  limbPairFacts,
  limbSideError,
  metricValueLabel,
  narrativeQualityError,
  presentDexaNarrative,
  statedMarkerCountError,
} from "@/lib/dexa/spec-facts";
import { buildSpecMetrics, categoryCounts } from "@/lib/dexa/spec-metrics";
import { DEXA_SPEC_SEED_RANGES, markerPercent, optimalRangeLabel, statusFromSegments } from "@/lib/dexa/spec-ranges";
import { presentReviewer, reviewerFromStaff } from "@/lib/dexa/spec-analysis";
import type { DexaSpecMemberContext, DexaSpecTargets } from "@/lib/dexa/spec-types";
import { narrativeCoverageError, narrativeExtraNumbers, supplyMissingFacts, unmatchedNarrativeNumbers } from "@/lib/dexa/spec-verify";

function fixtureReport() {
  const report = emptyDexaReport("hologic");
  report.scanDate = "2026-12-24";
  report.sex = "male";
  report.ageYears = 39;
  report.heightCm = 180;
  report.weightKg = 97;
  report.indices.percentFat = 28.4;
  report.indices.vatMassG = 526;
  report.indices.bmi = 29.9;
  report.indices.fatMassIndex = 8.43;
  report.indices.appendicularLeanIndex = 8.83;
  report.indices.androidGynoidRatio = 1.11;

  const total = emptyCompositionRow("total");
  total.leanG = 65468.8;
  total.fatG = 27321.4;
  total.bmcG = 4223.6;
  total.leanPlusBmcG = 69692.4;
  total.percentFat = 28.4;
  report.composition.push(total);

  for (const region of ["left_arm", "right_arm", "left_leg", "right_leg"] as const) {
    const row = emptyCompositionRow(region);
    row.leanG = 7152.3;
    report.composition.push(row);
  }
  const android = emptyCompositionRow("android");
  android.percentFat = 33.3;
  const gynoid = emptyCompositionRow("gynoid");
  gynoid.percentFat = 30;
  report.composition.push(android, gynoid);

  report.diagnosticBone = {
    spineTScore: -0.2,
    spineZScore: -0.1,
    hipLeftTScore: -0.6,
    hipLeftZScore: -0.1,
    hipRightTScore: null,
    hipRightZScore: null,
  };
  return report;
}

describe("DEXA spec fixture", () => {
  const built = buildSpecMetrics(fixtureReport(), DEXA_SPEC_SEED_RANGES);
  const byKey = Object.fromEntries(built.metrics.map((metric) => [metric.key, metric]));

  it("derives the reference scan values and statuses", () => {
    expect(byKey.ffmi.value).toBeCloseTo(21.51, 2);
    expect(byKey.ffmi.status).toBe("optimal");
    expect(byKey.total_lean_mass.value).toBeCloseTo(65.4688, 3);
    expect(byKey.total_lean_mass.unit).toBe("kg");
    expect(byKey.left_leg_lean.value).toBeCloseTo(7.1523, 3);
    expect(byKey.right_leg_lean.unit).toBe("kg");
    expect(byKey.total_lean_mass.status).toBeNull();
    expect(byKey.body_fat_pct.status).toBe("out_of_range");
    expect(byKey.rsmi.value).toBeCloseTo(8.83, 2);
    expect(byKey.rsmi.status).toBe("suboptimal");
    expect(byKey.bmi.value).toBeCloseTo(29.9, 1);
    expect(byKey.bmi.status).toBe("suboptimal");
    expect(byKey.vat_mass.status).toBe("suboptimal");
    expect(byKey.fmi.value).toBeCloseTo(8.43, 2);
    expect(byKey.fmi.status).toBe("suboptimal");
    expect(byKey.android_gynoid.value).toBeCloseTo(1.11, 2);
    expect(byKey.android_gynoid.status).toBe("suboptimal");
    expect(byKey.spine_z.status).toBe("optimal");
    expect(byKey.hip_z_left.status).toBe("optimal");
    expect(byKey.spine_t.status).toBe("optimal");
    expect(byKey.hip_t_left.status).toBe("optimal");
  });

  it("counts header statuses in the spec order", () => {
    const muscle = categoryCounts(built.metrics, specMetricsForCategory("muscle_longevity").map((metric) => metric.key));
    const metabolic = categoryCounts(built.metrics, specMetricsForCategory("metabolic_health").map((metric) => metric.key));
    const bone = categoryCounts(built.metrics, specMetricsForCategory("bone_health").map((metric) => metric.key));
    expect(muscle).toEqual({ optimal: 1, suboptimal: 2, outOfRange: 1 });
    expect(metabolic).toEqual({ optimal: 0, suboptimal: 4, outOfRange: 1 });
    expect(bone).toEqual({ optimal: 4, suboptimal: 0, outOfRange: 0 });
  });

  it("places the marker in the segment that matches the status", () => {
    const fat = byKey.body_fat_pct;
    const marker = markerPercent(fat.value, fat.segments);
    expect(fat.status).toBe("out_of_range");
    expect(marker).toBeGreaterThan(75);
    const t = statusFromSegments(-2.5, DEXA_SPEC_SEED_RANGES.find((row) => row.metricKey === "spine_t")!.segments);
    expect(t).toBe("out_of_range");
  });

  it("omits missing diagnostic bone rows", () => {
    const report = fixtureReport();
    report.diagnosticBone = {
      spineTScore: null,
      spineZScore: null,
      hipLeftTScore: null,
      hipLeftZScore: null,
      hipRightTScore: null,
      hipRightZScore: null,
    };
    const metrics = buildSpecMetrics(report, DEXA_SPEC_SEED_RANGES).metrics;
    expect(metrics.some((metric) => metric.key.startsWith("spine_") || metric.key.startsWith("hip_"))).toBe(false);
  });

  const member: DexaSpecMemberContext = {
    firstName: "Test",
    lastName: "Member",
    ageYears: 39,
    sex: "male",
    heightCm: 180,
    weightKg: 97,
    healthGoals: null,
    healthConcerns: null,
    conditions: null,
    medications: null,
    specialistCare: null,
    familyHistory: null,
    conditionsAnswered: null,
    medicationsAnswered: null,
    specialistCareAnswered: null,
    familyHistoryAnswered: null,
    historyComplete: false,
    limbs: { leftArmLeanKg: 7.15, rightArmLeanKg: 7.15, leftLegLeanKg: 7.15, rightLegLeanKg: 7.15 },
  };
  const targets: DexaSpecTargets = {
    proteinG: 155,
    proteinGPerKg: 1.6,
    cardioMinPerWeek: 150,
    calciumMgPerDay: 1000,
    vitaminDIuPerDay: 1000,
    limbAsymmetryNormalPct: 10,
  };

  const presented = () => presentDexaNarrative(fallbackDexaNarrative(built.metrics, member, targets), built.metrics, member, targets);

  it("keeps fallback copy aligned with stored numbers", () => {
    const narrative = presented();
    expect(narrative.categories).toHaveLength(3);
    expect(narrative.nextSteps).toMatch(/highest priority/i);
    expect(narrative.nextSteps).toMatch(/care partner/i);
    expect(narrative.nextSteps).not.toMatch(/\d\)/);
    expect(narrative.categories.every((category) => category.recommendations.length >= 4 && category.recommendations.length <= 5)).toBe(true);
    expect(narrative.categories[0].recommendations[0]).toContain("1.6 g per kg");
    expect(narrative.categories[1].recommendations.join(" ")).not.toContain("155 g");
    expect(narrative.categories[2].interpretation[0]).toContain("late twenties");
    expect(narrative.categories[0].interpretation[0]).toContain("fat-free mass");
    expect(narrativeCoverageError(narrative, built.metrics, member, targets)).toBeNull();
    expect(unmatchedNarrativeNumbers(narrative, built.metrics, narrativeExtraNumbers(built.metrics, targets), { ageYears: 39 })).toEqual([]);
  });

  it("rejects a draft that leaves out bone scores or measured limbs", () => {
    const narrative = presented();
    narrative.categories[2].interpretation[1] = "Spine and hip t-scores were not reported in this scan.";
    expect(narrativeCoverageError(narrative, built.metrics, member, targets)).toMatch(/bone|reported/i);
    const missingLimb = presented();
    missingLimb.categories[0].interpretation[1] = "Limb muscle supports strength as you age.";
    missingLimb.categories[0].recommendations[4] = "If you notice a difference between sides, raise it at the consultation.";
    expect(narrativeCoverageError(missingLimb, built.metrics, member, targets)).toMatch(/limb|difference|left/i);
  });

  it("adds a missing BMI citation so the draft can continue", () => {
    const narrative = presented();
    const strip = (text: string) => text.replace(/BMI|body mass index|29\.9/gi, "the recorded figure");
    narrative.overallSummary = strip(narrative.overallSummary);
    narrative.nextSteps = strip(narrative.nextSteps);
    for (const category of narrative.categories) {
      category.interpretation = [strip(category.interpretation[0]), strip(category.interpretation[1])];
      category.recommendations = category.recommendations.map(strip);
    }
    expect(narrativeCoverageError(narrative, built.metrics, member, targets)).toMatch(/BMI|body mass index/i);
    const filled = presentDexaNarrative(supplyMissingFacts(narrative, built.metrics, member, targets), built.metrics, member, targets);
    expect(filled.categories[0].interpretation.join(" ")).toMatch(/BMI|body mass index/i);
    expect(narrativeCoverageError(filled, built.metrics, member, targets)).toBeNull();
    expect(unmatchedNarrativeNumbers(filled, built.metrics, narrativeExtraNumbers(built.metrics, targets), { ageYears: 39 })).toEqual([]);
  });

  it("requires history that is on file", () => {
    const narrative = presented();
    expect(
      narrativeCoverageError(
        narrative,
        built.metrics,
        { ...member, familyHistory: "Diabetes runs in my family", conditions: "Right-leg compartment syndrome" },
        targets
      )
    ).toMatch(/family history|conditions|diabetes/i);
  });

  it("reads thousands separators and allows recommendation numbers in context", () => {
    const narrative = presented();
    narrative.overallSummary = "At 39, total lean mass is 65.5 kg. Bone habits in your 30s and 40s still matter.";
    narrative.categories[1].interpretation[1] = "Higher visceral fat is linked with type 2 diabetes over time.";
    narrative.categories[0].recommendations[1] = "Do resistance training 2 to 3 sessions per week.";
    narrative.categories[1].recommendations[3] = "Prioritise 7 to 9 hours of sleep per night.";
    narrative.categories[2].recommendations[1] = "Aim for about 1,000 mg of calcium a day from food first.";
    expect(unmatchedNarrativeNumbers(narrative, built.metrics, narrativeExtraNumbers(built.metrics, targets), { ageYears: 39 })).toEqual([]);
  });

  it("still blocks invented scan values and a different age", () => {
    const narrative = presented();
    narrative.overallSummary = "Body fat is 39% and VAT is 800 g. Spine t-score is 2. Age 40 years.";
    expect(unmatchedNarrativeNumbers(narrative, built.metrics, narrativeExtraNumbers(built.metrics, targets), { ageYears: 39 })).toEqual(
      expect.arrayContaining(["39", "800", "2", "40"])
    );
  });

  it("allows z-score, BMI and peak-bone reference wording", () => {
    const narrative = presented();
    narrative.categories[0].interpretation[0] =
      "BMI is 29.9. The usual adult band is 18.5 to 25. A BMI of 25 or higher is overweight.";
    narrative.categories[1].interpretation[0] = "Total body fat is 28.4%. A figure of 25% or more is high for men.";
    narrative.categories[2].interpretation[0] =
      "Peak bone mass is usually reached in the late twenties to around thirty, often between 25 and 30.";
    narrative.categories[2].interpretation[1] =
      "Spine z-score is -0.1. The usual z-score cut-off is -2.0. A z-score of -2.0 or greater is usual for age.";
    narrative.categories[2].recommendations[2] = "Ask your clinician about a 25-hydroxy vitamin D blood test.";
    expect(unmatchedNarrativeNumbers(narrative, built.metrics, narrativeExtraNumbers(built.metrics, targets), { ageYears: 39 })).toEqual([]);
  });

  it("states the optimal range for a scored metric", () => {
    expect(optimalRangeLabel(byKey.rsmi.segments, byKey.rsmi.unit)).toBe("Optimal 9 kg/m² or above");
    expect(optimalRangeLabel(byKey.body_fat_pct.segments, byKey.body_fat_pct.unit)).toBe("Optimal 8–20 %");
    expect(optimalRangeLabel(byKey.spine_z.segments, byKey.spine_z.unit, "spine_z")).toBe(
      "Within expected range for age: -2 or above"
    );
    expect(optimalRangeLabel(byKey.android_gynoid.segments, byKey.android_gynoid.unit, "android_gynoid")).toBe("Optimal 1 or below");
    expect(metricValueLabel(byKey.android_gynoid.display, byKey.android_gynoid.unit)).toBe("1.11");
    expect(metricValueLabel(byKey.spine_z.display, byKey.spine_z.unit)).toBe("-0.1");
    expect(metricValueLabel(byKey.ffmi.display, byKey.ffmi.unit)).toBe("21.51 kg/m²");
    expect(byKey.spine_t.display).toBe("-0.2");
  });

  it("names the side carrying less lean mass from the table", () => {
    const report = fixtureReport();
    report.composition.find((row) => row.region === "left_arm")!.leanG = 4240;
    report.composition.find((row) => row.region === "right_arm")!.leanG = 4650;
    report.composition.find((row) => row.region === "left_leg")!.leanG = 10280;
    report.composition.find((row) => row.region === "right_leg")!.leanG = 9430;
    const metrics = buildSpecMetrics(report, DEXA_SPEC_SEED_RANGES).metrics;
    const facts = limbPairFacts(metrics, 10);
    expect(facts.find((fact) => fact.part === "arm")?.lowerSide).toBe("left");
    expect(facts.find((fact) => fact.part === "leg")?.lowerSide).toBe("right");
    const narrative = presentDexaNarrative(fallbackDexaNarrative(metrics, member, targets), metrics, member, targets);
    narrative.categories[0].interpretation[1] =
      "The right arm is the leaner side for the arms. The left leg is the leaner side for the legs.";
    expect(limbSideError(narrative, metrics, 10)).toMatch(/right arm|leaner/i);
    const corrected = presentDexaNarrative(narrative, metrics, member, targets);
    expect(limbSideError(corrected, metrics, 10)).toBeNull();
    expect(corrected.categories[0].interpretation.join(" ")).toMatch(/left arm is the side carrying less lean mass/i);
    expect(corrected.categories[0].interpretation.join(" ")).toMatch(/right leg is the side carrying less lean mass/i);
  });

  it("rejects a marker count that does not match the listed findings", () => {
    const narrative = presented();
    narrative.categories[1].interpretation[0] = "Three fat distribution markers all point in the same direction. These four findings matter.";
    expect(statedMarkerCountError(narrative, built.metrics)).toMatch(/three fat distribution markers|four findings/i);
  });

  it("keeps each blood test in only one section", () => {
    const narrative = presented();
    expect(duplicateBloodTestError(narrative)).toBeNull();
    narrative.categories[1].recommendations[4] = "Ask for fasting insulin and a vitamin D blood test with the metabolic panel.";
    expect(duplicateBloodTestError(narrative)).toMatch(/insulin|vitamin D/i);
    expect(narrative.categories[0].recommendations.join(" ")).toMatch(/testosterone/i);
  });

  it("does not present an admin publisher as the clinical reviewer", () => {
    expect(reviewerFromStaff({ id: "a1", firstName: "Admin", lastName: "User", role: "ADMIN" })).toEqual({
      id: "a1",
      name: "Sanative clinician",
      credentials: "Sanative clinical reviewer",
    });
    expect(reviewerFromStaff({ id: "d1", firstName: "Philip", lastName: "Seeley", role: "DOCTOR" }).name).toBe("Dr Philip Seeley");
    expect(presentReviewer({ id: "a1", name: "Admin User", credentials: "Sanative clinical reviewer" })?.name).toBe(
      "Sanative clinician"
    );
  });

  it("blocks a draft when Health background is incomplete", () => {
    expect(historyOnFileError(member)).toMatch(/Health goals/i);
    expect(
      historyOnFileError({
        ...member,
        healthGoals: "Weight loss",
        healthConcerns: "Strength",
        conditionsAnswered: false,
        medicationsAnswered: false,
        specialistCareAnswered: false,
        familyHistoryAnswered: false,
        historyComplete: true,
      })
    ).toBeNull();
    const unansweredOptional = {
      ...member,
      healthGoals: "Weight loss",
      healthConcerns: "Strength",
      conditionsAnswered: false,
      familyHistoryAnswered: false,
    };
    expect(historyOnFileError(unansweredOptional)).toMatch(/Medications/i);
    expect(optionalHistoryError(historyOnFileError(unansweredOptional))).toBe(true);
    expect(historyOnFileError(unansweredOptional, { ignoreOptionalHistory: true })).toBeNull();
    expect(withIgnoredOptionalHistory(unansweredOptional).medicationsAnswered).toBe(false);
    expect(historyOnFileError({ ...unansweredOptional, healthGoals: null }, { ignoreOptionalHistory: true })).toMatch(/Health goals/i);
    expect(missingHistoryError("Health goals are not on file. Complete Health background before drafting.")).toBe(true);
    expect(historyOnFileError({ ...unansweredOptional, healthGoals: null }, { ignoreMissingHistory: true })).toBeNull();
    expect(withIgnoredMissingHistory({ ...unansweredOptional, healthGoals: null }).medicationsAnswered).toBe(false);
  });

  it("requires every on-file goal and rejects thin clinical writing", () => {
    const withGoals = {
      ...member,
      healthGoals: "Weight loss, strength gain and stress management",
      healthConcerns: "Weight loss, strength gain and stress management",
    };
    const narrative = presentDexaNarrative(fallbackDexaNarrative(built.metrics, withGoals, targets), built.metrics, withGoals, targets);
    expect(narrativeCoverageError(narrative, built.metrics, withGoals, targets)).toBeNull();
    const withoutGoalNextSteps = {
      ...narrative,
      nextSteps: narrative.nextSteps
        .replace(/, as this directly supports your goals of [^.]+/i, "")
        .replace(/weight loss, strength gain and stress management/gi, "the plan ahead"),
    };
    expect(narrativeCoverageError(withoutGoalNextSteps, built.metrics, withGoals, targets)).toMatch(/goals on file/i);
    expect(missingHistoryCoverageError(narrativeCoverageError(withoutGoalNextSteps, built.metrics, withGoals, targets))).toBe(true);
    expect(
      narrativeCoverageError(withoutGoalNextSteps, built.metrics, withGoals, targets, { ignoreMissingHistory: true })
    ).toBeNull();
    narrative.categories[1].interpretation[1] = "Visceral fat matters over time.";
    narrative.overallSummary = "Your scan is ready.";
    narrative.nextSteps = `${narrative.nextSteps.replace(/, as this directly supports your goals of [^.]+/i, "")}`;
    narrative.nextSteps = narrative.nextSteps.replace(/weight loss, strength gain and stress management/gi, "the plan ahead");
    expect(narrativeCoverageError(narrative, built.metrics, withGoals, targets)).toMatch(/goal|concern|weight|strength|stress/i);
    const wordy = presented();
    wordy.categories[1].interpretation[0] = Array.from({ length: 150 }, () => "word").join(" ");
    expect(narrativeQualityError(wordy, built.metrics)).toMatch(/longer than 140 words/i);
    expect(qualityWarningError(narrativeQualityError(wordy, built.metrics))).toBe(true);
    expect(narrativeCoverageError(wordy, built.metrics, member, targets, { ignoreQuality: true })).not.toMatch(/longer than 140 words/i);
    const thin = presented();
    thin.categories[2].recommendations[0] = "Walk more.";
    expect(narrativeQualityError(thin, built.metrics)).toMatch(/clinical reason/i);
    const boneScores = presented();
    boneScores.categories[2].interpretation[1] =
      "Spine t-score -0.2 and z-score -0.1, with left hip t-score -0.6 and z-score -0.1, are the scores used to judge bone.";
    expect(narrativeQualityError(boneScores, built.metrics)).toBeNull();
  });

  it("requires an unmapped family-history item in the metabolic section", () => {
    const narrative = presented();
    expect(
      narrativeCoverageError(narrative, built.metrics, { ...member, familyHistory: "Asthma" }, targets)
    ).toMatch(/asthma/i);
  });

  it("ignores leftover family-history fragments that are not clinical facts", () => {
    const narrative = presented();
    expect(
      narrativeCoverageError(narrative, built.metrics, { ...member, familyHistory: "Mon" }, targets)
    ).toBeNull();
  });

  it("does not treat calcium 1000 mg as a repeated 100 g protein target", () => {
    const narrative = presented();
    const mariaTargets = { ...targets, proteinG: 100 };
    narrative.categories[0].recommendations[0] =
      "Aim for 100 g of protein a day, which is 1.6 g per kg of body weight, because this scan's muscle findings depend on a steady protein intake.";
    narrative.categories[2].recommendations[1] =
      "Aim for about 1000 mg of calcium a day from food first, because calcium is the main mineral in bone.";
    narrative.categories[2].recommendations[2] =
      "Aim for vitamin D intake around 1000 IU a day from sun, food and clinician advice, because vitamin D helps the body absorb calcium.";
    expect(narrativeCoverageError(narrative, built.metrics, member, mariaTargets)).toBeNull();
  });

  it("corrects limb wording in place without repeating the limb facts", () => {
    const report = fixtureReport();
    report.composition.find((row) => row.region === "left_arm")!.leanG = 4240;
    report.composition.find((row) => row.region === "right_arm")!.leanG = 4650;
    report.composition.find((row) => row.region === "left_leg")!.leanG = 10280;
    report.composition.find((row) => row.region === "right_leg")!.leanG = 9430;
    const metrics = buildSpecMetrics(report, DEXA_SPEC_SEED_RANGES).metrics;
    const narrative = fallbackDexaNarrative(metrics, member, targets);
    narrative.categories[0].interpretation[1] =
      "The right arm is the leaner side for the arms, and the right leg is the leaner side for the legs. Building limb muscle supports your strength goal.";
    const corrected = presentDexaNarrative(narrative, metrics, member, targets);
    const muscle = corrected.categories[0].interpretation[1];
    expect(muscle).toMatch(/^The left arm is the side carrying less lean mass/);
    expect(muscle).toMatch(/right leg is the side carrying less lean mass/);
    expect(muscle).not.toMatch(/8\.8% difference/);
    expect(muscle.match(/side carrying less lean mass/gi)?.length).toBe(2);
  });

  it("keeps bone vitamin D advice grammatical and folds missing tests into the existing panel", () => {
    const narrative = fallbackDexaNarrative(built.metrics, member, targets);
    narrative.categories[0].recommendations[3] =
      "Arrange a blood test panel that includes serum vitamin D, full blood count and thyroid function with your GP, because these results can affect muscle recovery. Your family history of hypothyroidism makes thyroid and insulin markers particularly relevant to monitor.";
    narrative.categories[2].recommendations[2] =
      "Discuss vitamin D supplementation of 1,000 IU per day with your GP, because vitamin D helps calcium absorption. Your GP can confirm your serum 25-OH vitamin D level and advise on timing.";
    const corrected = presentDexaNarrative(narrative, built.metrics, member, targets);
    expect(corrected.categories[2].recommendations[2]).toMatch(/vitamin D/i);
    expect(corrected.categories[2].recommendations[2]).not.toMatch(/blood tests listed in the matching section/i);
    expect(corrected.categories[2].recommendations[2]).not.toMatch(/your the /i);
    expect(corrected.categories[2].recommendations[2]).toMatch(/advise on vitamin D intake, including timing/i);
    expect(corrected.categories[2].recommendations[2]).not.toMatch(/confirm your vitamin D and advise/i);
    expect(corrected.categories[0].recommendations.join(" ")).toMatch(/testosterone/i);
    expect(corrected.categories[0].recommendations[3]).toMatch(/includes serum vitamin D, full blood count and thyroid function and testosterone/i);
    expect(corrected.categories[0].recommendations[3]).toMatch(/makes thyroid particularly relevant/i);
    expect(corrected.categories[0].recommendations[3]).not.toMatch(/insulin/i);
    expect(corrected.categories[0].recommendations[3]).not.toMatch(/Ask your clinician to arrange testosterone with the muscle blood panel/);
  });

  it("does not turn a physiotherapist mention into a doubled role", () => {
    const narrative = fallbackDexaNarrative(built.metrics, member, targets);
    narrative.categories[0].recommendations[1] =
      "Ask your physiotherapist or clinician to design lower-body loading, because the limb history on file needs a planned progression.";
    const corrected = presentDexaNarrative(narrative, built.metrics, member, targets);
    expect(corrected.categories[0].recommendations[1]).toMatch(/accredited exercise physiologist or physiotherapist/);
    expect(corrected.categories[0].recommendations[1]).not.toMatch(/physiotherapist or physiotherapist/);
    expect(corrected.categories[0].recommendations[1]).not.toMatch(/physiotherapist or clinician/);
  });

  it("rewrites numbered next steps into personal advice and keeps a personal draft", () => {
    const withGoals = {
      ...member,
      healthGoals: "Weight loss, strength gain and stress management",
      healthConcerns: "Weight loss, strength gain and stress management",
      familyHistory: "Diabetes",
      familyHistoryAnswered: true,
    };
    const rewritten = presentDexaNarrative(
      {
        ...fallbackDexaNarrative(built.metrics, withGoals, targets),
        nextSteps:
          "Your top priorities from this scan are 1) Fat free mass index (FFMI) is low; 2) Total body fat % is slightly high. Your dedicated Sanative care partner will arrange a follow-up session to tackle these priorities, follow up with your training plan, and then arrange retesting.",
      },
      built.metrics,
      withGoals,
      targets
    );
    expect(rewritten.nextSteps).toMatch(/highest priority/i);
    expect(rewritten.nextSteps).toMatch(/weight loss/i);
    expect(rewritten.nextSteps).toMatch(/diabetes/i);
    expect(rewritten.nextSteps).not.toMatch(/1\)/);
    expect(narrativeCoverageError(rewritten, built.metrics, withGoals, targets)).toBeNull();

    const personal =
      "Our highest priority is to build lean mass through resistance training and a steady daily protein intake, because your fat-free mass index is low, as this directly supports your goals of weight loss, strength gain and stress management while also taking account of your family history of diabetes. Addressing this will also create favourable conditions for improving your total body fat, which is currently slightly high, so these priorities reinforce each other. Your dedicated Sanative care partner will arrange a follow-up session to tackle these priorities, follow up with your training plan, and then arrange retesting.";
    const kept = presentDexaNarrative(
      { ...fallbackDexaNarrative(built.metrics, withGoals, targets), nextSteps: personal },
      built.metrics,
      withGoals,
      targets
    );
    expect(kept.nextSteps).toContain("Our highest priority is to build lean mass");
  });
});
