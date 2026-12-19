import { describe, expect, it } from "vitest";
import { emptyCompositionRow, emptyDexaReport, type DexaReportData } from "@/lib/dexa/report";
import {
  appendicularLeanKg,
  buildDexaReference,
  classifyFatMassIndex,
  DEXA_REFERENCE_SIGNED_OFF,
  skeletalMuscleKg,
} from "@/lib/dexa/reference";

function scan(sex: "female" | "male" | null, indices: Partial<DexaReportData["indices"]> = {}): DexaReportData {
  const report = emptyDexaReport("medix-dr");
  report.scanDate = "2024-12-10";
  report.sex = sex;
  report.ageYears = sex === "female" ? 73 : 42;
  report.indices = { ...report.indices, ...indices };
  return report;
}

function badge(report: DexaReportData, id: string): string {
  const measure = buildDexaReference(report).categories.flatMap((category) => category.measures).find((entry) => entry.id === id);
  if (!measure) throw new Error(`missing ${id}`);
  return measure.badge;
}

describe("DEXA fat mass index", () => {
  it("uses the published female and male bands with adiposity direction (low stays Optimal)", () => {
    expect(classifyFatMassIndex(7.31, "female")).toMatchObject({ badge: "Optimal", tone: "steady" });
    expect(classifyFatMassIndex(7.31, "female").reference).toContain("5–9");
    expect(classifyFatMassIndex(5, "female").badge).toBe("Optimal");
    expect(classifyFatMassIndex(9, "female").badge).toBe("Optimal");
    // Below the published middle is Optimal — not Suboptimal (matches LMS adiposity).
    expect(classifyFatMassIndex(4.99, "female")).toMatchObject({ badge: "Optimal", tone: "steady", concern: null });
    expect(classifyFatMassIndex(9.01, "female").badge).toBe("Suboptimal");
    expect(classifyFatMassIndex(13, "female").badge).toBe("Suboptimal");
    expect(classifyFatMassIndex(13.01, "female").badge).toBe("Out of range");
    expect(classifyFatMassIndex(21, "female").badge).toBe("Out of range");

    expect(classifyFatMassIndex(7.31, "male").badge).toBe("Suboptimal");
    expect(classifyFatMassIndex(3, "male").badge).toBe("Optimal");
    expect(classifyFatMassIndex(6, "male").badge).toBe("Optimal");
    expect(classifyFatMassIndex(2.99, "male").badge).toBe("Optimal");
    expect(classifyFatMassIndex(9, "male").badge).toBe("Suboptimal");
    expect(classifyFatMassIndex(9.01, "male").badge).toBe("Out of range");
  });

  it("does not name an obesity class or a fat deficit", () => {
    const words = [1, 7.31, 14, 22].map((value) => JSON.stringify(classifyFatMassIndex(value, "female")));
    for (const text of words) {
      expect(text.toLowerCase()).not.toContain("obesity");
      expect(text.toLowerCase()).not.toContain("deficit");
    }
  });
});

describe("DEXA reference report", () => {
  const sample = scan("female", {
    totalMassKg: 57.86,
    bmi: 21.99,
    metabolicRateKcal: 1163,
    percentFat: 32.7,
    fatMassIndex: 7.31,
    androidGynoidRatio: 0.92,
    trunkLegsFatRatio: 1.21,
    trunkLimbFatMassRatio: 0.98,
    vatAreaCm2: 66.4,
    vatMassG: 217.8,
    vatVolumeCm3: 229.2,
    satAreaCm2: 114,
    percentLean: 63.5,
    leanMassIndex: 14.2,
    appendicularLeanIndex: 6.6,
    percentBone: 3.7,
    bmcHeightIndex: 0.8,
    totalBmd: 0.995,
  });
  sample.boneSummary = { tScore: 2.1, tScorePercent: 131, zScore: 1.8, zScorePercent: 127 };
  sample.composition = [
    { ...emptyCompositionRow("total"), percentFat: 34 },
    { ...emptyCompositionRow("left_arm"), leanG: 1890 },
    { ...emptyCompositionRow("right_arm"), leanG: 1900 },
    { ...emptyCompositionRow("left_leg"), leanG: 6650 },
    { ...emptyCompositionRow("right_leg"), leanG: 6600 },
  ];

  it("classifies the sample with NHANES LMS where age and sex allow", () => {
    const report = buildDexaReference(sample);
    const byId = Object.fromEntries(report.categories.flatMap((category) => category.measures).map((measure) => [measure.id, measure]));

    // Age 73 female: FMI 7.31 is below the NHANES age median — Optimal (only high fat flags).
    expect(byId.fatMassIndex.badge).toBe("Optimal");
    expect(byId.fatMassIndex.status).toBe("optimal");
    expect(byId.fatMassIndex.usesLmsStatus).toBe(true);
    expect(byId.fatMassIndex.segments.length).toBeGreaterThan(0);
    expect(byId.fatMassIndex.percentileLabel).toMatch(/NHANES/);
    expect(byId.fatMassIndex.reference).toMatch(/percentile/);
    expect(byId.bmi.badge).toBe("Optimal");
    expect(byId.bmi.status).toBe("optimal");
    expect(byId.bmi.display).toBe("21.99");
    expect(byId.bmi.note).toMatch(/two-sided/);
    expect(byId.vatAreaCm2.badge).toBe("Optimal");
    expect(byId.vatAreaCm2.note).toMatch(/does not rule out/);
    expect(byId.appendicularLeanIndex.badge).toBe("Optimal");
    expect(byId.appendicularLeanIndex.reference).toContain("5.5");
    expect(byId.appendicularLeanIndex.percentileLabel).toMatch(/NHANES/);
    expect(byId.appendicularLeanKg.display).toBe("17.0");
    expect(byId.appendicularLeanKg.badge).toBe("Optimal");

    // Weight uses the adult BMI bands at this height (from printed height or weight ÷ BMI).
    expect(byId.totalMassKg.badge).toBe("Optimal");
    expect(byId.totalMassKg.status).toBe("optimal");
    expect(byId.totalMassKg.segments.length).toBeGreaterThan(0);
    expect(byId.totalMassKg.reference).toMatch(/BMI bands/);
    expect(byId.percentFat.status).toBe("optimal");
    expect(byId.percentFat.usesLmsStatus).toBe(true);
    expect(byId.totalBmd.status).toBe("optimal");
    expect(byId.totalBmd.usesLmsStatus).toBe(true);
    expect(byId.metabolicRateKcal.badge).toBe("Tracking");
    expect(byId.vatMassG.badge).toBe("Tracking");
    expect(byId.vatVolumeCm3.badge).toBe("Tracking");
    expect(byId.satAreaCm2.badge).toBe("Tracking");
    expect(byId.percentFat.note).toContain("34.0% tissue fat");
    expect(byId.leanMassIndex.status).toBe("optimal");
    expect(byId.androidGynoidRatio.badge).toBe("Suboptimal");
    expect(byId.androidGynoidRatio.status).toBe("suboptimal");
    expect(byId.androidGynoidRatio.reference).toContain("below 0.8");
    expect(byId.trunkLegsFatRatio.status).toBe("out_of_range");
    expect(byId.totalBmd.note).toMatch(/cannot clear you of osteoporosis/);
    expect(byId.tScore.badge).toBe("Not for diagnosis");
    expect(byId.tScore.providerPrinted).toContain("131%");
    expect(byId.bmcHeightIndex.note).toMatch(/unit/i);
  });

  it("keeps the six areas in order and says the ranges are not signed off", () => {
    const report = buildDexaReference(sample);
    expect(report.categories.map((category) => category.label)).toEqual([
      "Body composition",
      "Metabolic health",
      "Muscle health",
      "Fat distribution",
      "Bone health",
      "Energy metabolism",
    ]);
    expect(DEXA_REFERENCE_SIGNED_OFF).toBe(false);
    expect(report.notice).toMatch(/not been signed off/);
    expect(JSON.stringify(report).toLowerCase()).not.toContain("osteoporosis diagnosis");
    expect(JSON.stringify(report.categories).toLowerCase()).not.toContain("obesity");
  });

  it("flags a very low whole-body T-score for follow-up without turning it into a bone diagnosis", () => {
    const report = scan("female", { totalBmd: 0.8 });
    report.boneSummary = { tScore: -2.6, tScorePercent: 70, zScore: -2.1, zScorePercent: null };
    const built = buildDexaReference(report);
    const bone = built.categories.find((category) => category.id === "bone");
    // NHANES LMS grades whole-body BMD; T-score still drives follow-up without naming a diagnosis.
    expect(bone?.measures.map((measure) => measure.id)).toEqual(["totalBmd", "tScore", "zScore"]);
    expect(bone?.measures.find((measure) => measure.id === "totalBmd")?.status).toBe("out_of_range");
    expect(bone?.measures.find((measure) => measure.id === "tScore")).toMatchObject({
      badge: "Out of range",
      status: "out_of_range",
    });
    expect(bone?.measures.find((measure) => measure.id === "zScore")?.badge).toBe("Not for diagnosis");
    expect(JSON.stringify(bone)).toMatch(/does not diagnose brittle bones, low bone mass or osteoporosis/);
    expect(JSON.stringify(bone).toLowerCase()).not.toMatch(/osteopenia|you have osteoporosis/);
    expect(built.summary.concerns.map((item) => item.id)).toContain("tScore");
    expect(built.summary.concerns.find((item) => item.id === "tScore")?.text).toMatch(/dedicated hip and spine/);
    expect(built.summary.readings.find((reading) => reading.title === "Bone health")?.body).toMatch(
      /higher chance of osteoporosis/
    );
  });

  it("grades the whole-body T-score in one direction only", () => {
    const tScore = (value: number) => {
      const report = scan("female");
      report.boneSummary = { tScore: value, tScorePercent: null, zScore: null, zScorePercent: null };
      return buildDexaReference(report).categories.flatMap((category) => category.measures).find((measure) => measure.id === "tScore");
    };
    // A high score is never marked as favourable: the scan can miss low density at the hip or spine.
    expect(tScore(2.1)?.status).toBe("unclassified");
    expect(tScore(-0.9)?.status).toBe("unclassified");
    expect(tScore(-1)?.status).toBe("suboptimal");
    expect(tScore(-2.5)?.status).toBe("suboptimal");
    expect(tScore(-2.6)?.status).toBe("out_of_range");
    expect(tScore(2.1)?.segments).toEqual([]);
  });

  it("uses the guide value for the android / gynoid ratio by sex", () => {
    const status = (sex: "female" | "male" | null, value: number) =>
      buildDexaReference(scan(sex, { androidGynoidRatio: value }))
        .categories.flatMap((category) => category.measures)
        .find((measure) => measure.id === "androidGynoidRatio")?.status;
    expect(status("female", 0.79)).toBe("optimal");
    expect(status("female", 0.8)).toBe("suboptimal");
    expect(status("male", 0.99)).toBe("optimal");
    expect(status("male", 1)).toBe("suboptimal");
    expect(status(null, 0.92)).toBe("unclassified");
  });

  it("builds an overall summary with a reading of each area and flags of concern", () => {
    sample.heightCm = 161;
    sample.weightKg = 57.86;
    sample.notes = ["Bone density from a whole body scan is not for diagnostic use."];
    const report = buildDexaReference(sample);
    expect(report.heightCm).toBe(161);
    expect(report.weightKg).toBe(57.86);
    expect(report.notes[0]).toMatch(/not for diagnostic use/);
    expect(report.glance.map((card) => card.id)).toEqual(["fat", "visceral", "bone"]);
    expect(report.summary.concerns.map((item) => item.id)).toEqual(["trunkLegsFatRatio", "androidGynoidRatio"]);
    expect(report.summary.readings.map((reading) => reading.title)).toEqual([
      "Body composition",
      "Metabolic health",
      "Muscle health",
      "Fat distribution",
      "Bone health",
      "Energy metabolism",
    ]);
    expect(report.summary.readings.find((reading) => reading.title === "Metabolic health")?.body).toMatch(/66\.4/);
    expect(report.summary.readings.find((reading) => reading.title === "Fat distribution")?.body).toMatch(/0\.92/);
    expect(report.guides.map((guide) => guide.id)).toEqual(["scan", "visceral", "numbers", "bone", "prepare"]);
    expect(JSON.stringify(report.guides)).toMatch(/Visceral fat is metabolically active/);
    expect(JSON.stringify(report.guides)).toMatch(/Android \/ gynoid ratio/);
    const boneReading = report.summary.readings.find((reading) => reading.title === "Bone health")?.body ?? "";
    expect(boneReading).toMatch(/T-score was 2\.1/);
    expect(boneReading).toMatch(/does not mean fracture risk is zero/);
    expect(boneReading).toMatch(/cannot do: clear you of osteoporosis/);
    expect(boneReading.toLowerCase()).not.toMatch(/you have osteoporosis|bones are fine|no risk/);
  });

  it("adds the measures worked out from the regional tables", () => {
    const report = scan("female", { totalMassKg: 57.86, bmi: 21.99 });
    report.heightCm = 161;
    report.composition = [
      { ...emptyCompositionRow("left_arm"), fatG: 1000, leanG: 1890, tissueG: 2890, percentFat: 34.6 },
      { ...emptyCompositionRow("right_arm"), fatG: 1100, leanG: 1900, tissueG: 3000, percentFat: 36.7 },
      { ...emptyCompositionRow("left_ribs"), fatG: 500, leanG: 2000, tissueG: 2500, percentFat: 20 },
      { ...emptyCompositionRow("right_ribs"), fatG: 500, leanG: 2000, tissueG: 2500, percentFat: 20 },
      { ...emptyCompositionRow("t_spine"), fatG: 200, leanG: 800, tissueG: 1000, percentFat: 20 },
      { ...emptyCompositionRow("l_spine"), fatG: 300, leanG: 700, tissueG: 1000, percentFat: 30 },
      { ...emptyCompositionRow("pelvis"), fatG: 2500, leanG: 5500, tissueG: 8000, percentFat: 31.3 },
      { ...emptyCompositionRow("left_leg"), fatG: 3350, leanG: 6650, tissueG: 10000, percentFat: 33.5 },
      { ...emptyCompositionRow("right_leg"), fatG: 3500, leanG: 6600, tissueG: 10100, percentFat: 34.7 },
      { ...emptyCompositionRow("total"), fatG: 18900, leanG: 36800, bmcG: 2140, percentFat: 34 },
      { ...emptyCompositionRow("android"), fatG: 1200, leanG: 2800, tissueG: 4000, percentFat: 30 },
    ];
    report.bone = [
      { region: "l_spine", bmd: 0.912, bmcG: 40, areaCm2: 43.86 },
      { region: "head", bmd: 2.1, bmcG: 400, areaCm2: 190.48 },
      { region: "total", bmd: 0.995, bmcG: 2140, areaCm2: 2150.75 },
    ];
    const built = buildDexaReference(report);
    const byId = Object.fromEntries(built.categories.flatMap((category) => category.measures).map((measure) => [measure.id, measure]));

    // Appendicular lean 17.04 kg over a BMI of 21.99.
    expect(byId.almBmi.display).toBe("0.775");
    expect(byId.almBmi.status).toBe("optimal");
    expect(byId.almBmi.reference).toContain("0.512");
    // Kim et al. 2002: 1.13 × 17.04 − 0.02 × 73 + 0.97.
    expect(byId.skeletalMuscleKg.display).toBe("18.8");
    expect(byId.skeletalMuscleKg.status).toBe("unclassified");
    expect(byId.skeletalMusclePercent.display).toBe("32.4");
    expect(byId.fatMassKg.display).toBe("18.9");
    expect(byId.leanMassKg.display).toBe("36.8");
    expect(byId.fatFreeMassKg.display).toBe("38.9");
    // 38.94 kg over 1.61 m squared.
    expect(byId.fatFreeMassIndex.display).toBe("15.0");
    // The trunk is added from the ribs, spine and pelvis when the report has no trunk line.
    expect(byId["lean.trunk"].display).toBe("11.0");
    expect(byId["fat.trunk"].display).toBe("26.7");
    expect(byId["fat.trunk"].note).toContain("4.00 kg of fat");
    expect(byId["fat.android"].display).toBe("30.0");
    expect(byId["fat.arms"].display).toBe("35.7");
    expect(byId["fat.legs"].display).toBe("34.1");
    expect(byId["symmetry.arms"].display).toBe("0.5");
    expect(byId["symmetry.arms"].note).toContain("Left 1.89 kg, right 1.90 kg");
    expect(byId.bmcTotal.display).toBe("2,140");
    expect(byId["bmd.l_spine"].display).toBe("0.912");
    expect(byId["bmd.l_spine"].status).toBe("unclassified");
    expect(byId["bmd.head"]).toBeUndefined();
    // Nothing worked out from a regional table is graded, apart from lean mass over BMI.
    const regional = Object.values(byId).filter((measure) => /^(fat|lean|bmd|symmetry)\./.test(measure.id));
    expect(regional.every((measure) => measure.status === "unclassified")).toBe(true);
  });

  it("leaves out an estimate when what it needs is missing", () => {
    const ids = (report: DexaReportData) =>
      buildDexaReference(report).categories.flatMap((category) => category.measures).map((measure) => measure.id);
    const noAge = scan("female", { bmi: 22 });
    noAge.ageYears = null;
    noAge.composition = sample.composition;
    expect(ids(noAge)).not.toContain("skeletalMuscleKg");
    expect(ids(noAge)).toContain("almBmi");
    const heavy = scan("male", { bmi: 36 });
    heavy.composition = sample.composition;
    expect(ids(heavy)).not.toContain("skeletalMuscleKg");
    expect(ids(scan("female", { bmi: 22 }))).not.toContain("almBmi");
    expect(ids(scan("female", { bmi: 22 }))).not.toContain("fatFreeMassIndex");
  });

  it("sums up what is flagged and what is not", () => {
    const built = buildDexaReference(sample);
    expect(built.summary.concerns.map((item) => item.id)).toEqual(["trunkLegsFatRatio", "androidGynoidRatio"]);
    expect(built.summary.headline).toBe("2 results are worth raising with your practitioner.");
    expect(built.summary.favourable.map((item) => item.id)).toEqual([
      "totalMassKg",
      "bmi",
      "percentFat",
      "fatMassIndex",
      "vatAreaCm2",
      "appendicularLeanIndex",
      "appendicularLeanKg",
      "almBmi",
      "leanMassIndex",
      "trunkLimbFatMassRatio",
      "totalBmd",
    ]);
    expect(built.summary.statement).toContain("11 in the favourable range and 2 outside it");
    expect(built.summary.limits.join(" ")).toMatch(/cannot diagnose or rule out low bone density/);
    expect(JSON.stringify(built.summary)).not.toMatch(/better|worse|osteopenia|obes/i);

    const clear = buildDexaReference(scan("female", { bmi: 22, vatAreaCm2: 60 }));
    expect(clear.summary.headline).toBe("No areas of concern were flagged on this scan.");
    expect(clear.summary.concerns).toEqual([]);

    const marked = buildDexaReference(scan("male", { bmi: 31, vatAreaCm2: 120, fatMassIndex: 7 }));
    // The most marked result comes first. FMI 7 at age 42 male is near the NHANES median (Optimal).
    expect(marked.summary.concerns.map((item) => item.id)).toEqual(["bmi", "vatAreaCm2"]);
    expect(marked.summary.concerns[0].status).toBe("out_of_range");
    expect(marked.summary.headline).toBe("2 results are worth raising with your practitioner.");

    const empty = buildDexaReference(scan(null, { totalMassKg: 70 }));
    expect(empty.summary.headline).toBe("Nothing on this scan could be compared with a published guide value.");
  });

  it("explains visceral fat and scan preparation in general terms", () => {
    const built = buildDexaReference(sample);
    expect(built.guides.map((guide) => guide.id)).toEqual(["scan", "visceral", "numbers", "bone", "prepare"]);
    const visceral = built.guides.find((guide) => guide.id === "visceral");
    expect(visceral?.paragraphs[0]).toMatch(/visceral fat area was 66\.4 cm²: optimal/);
    expect(visceral?.paragraphs[0]).toMatch(/Subcutaneous fat area was 114\.0 cm²/);
    expect(visceral?.paragraphs.join(" ")).toMatch(/general information/i);
    expect(JSON.stringify(built.guides)).not.toMatch(/obes|you should|you must/i);
    // Every measure says what it is when it is opened.
    expect(built.categories.flatMap((category) => category.measures).every((measure) => measure.about)).toBe(true);
  });

  it("uses the male thresholds for a male scan", () => {
    const report = scan("male", { fatMassIndex: 7.31, appendicularLeanIndex: 6.6, vatAreaCm2: 100 });
    // FMI uses NHANES LMS when age is on the scan (male sample age 42 → near median → Optimal).
    expect(badge(report, "fatMassIndex")).toBe("Optimal");
    expect(badge(report, "appendicularLeanIndex")).toBe("Suboptimal");
    expect(badge(report, "vatAreaCm2")).toBe("Suboptimal");
    const high = scan("male", { vatAreaCm2: 160.1, bmi: 30, appendicularLeanIndex: 7 });
    expect(badge(high, "vatAreaCm2")).toBe("Out of range");
    expect(badge(high, "bmi")).toBe("Out of range");
    expect(badge(high, "appendicularLeanIndex")).toBe("Optimal");
  });

  it("falls back to sex-only FMI bands when age is missing", () => {
    const report = scan("male", { fatMassIndex: 7.31 });
    report.ageYears = null;
    expect(badge(report, "fatMassIndex")).toBe("Suboptimal");
    expect(
      buildDexaReference(report).categories.flatMap((c) => c.measures).find((m) => m.id === "fatMassIndex")?.usesLmsStatus
    ).toBe(false);
    const lowFat = scan("female", { fatMassIndex: 4 });
    lowFat.ageYears = null;
    expect(badge(lowFat, "fatMassIndex")).toBe("Optimal");
  });

  it("grades total body weight from the BMI bands at height", () => {
    const report = scan("female", { totalMassKg: 57.86, bmi: 21.99 });
    report.heightCm = 161;
    expect(badge(report, "totalMassKg")).toBe("Optimal");
    const heavy = scan("male", { totalMassKg: 100, bmi: 31 });
    heavy.heightCm = 180;
    expect(badge(heavy, "totalMassKg")).toBe("Out of range");
    const noHeight = scan("female", { totalMassKg: 57.86 });
    noHeight.heightCm = null;
    expect(badge(noHeight, "totalMassKg")).toBe("Tracking");
  });

  it("does not classify a sex-specific result when the scan has no sex", () => {
    const report = scan(null, { fatMassIndex: 7.31, appendicularLeanIndex: 6.6, bmi: 22 });
    expect(badge(report, "fatMassIndex")).toBe("Reference not on file");
    expect(badge(report, "appendicularLeanIndex")).toBe("Reference not on file");
    expect(badge(report, "bmi")).toBe("Optimal");
  });

  it("shows a change against the previous scan without judging it", () => {
    const earlier = scan("female", { fatMassIndex: 8.2, vatAreaCm2: 80 });
    earlier.scanDate = "2024-05-02";
    const report = buildDexaReference(sample, { scanDate: earlier.scanDate, report: earlier });
    const fmi = report.categories.flatMap((category) => category.measures).find((measure) => measure.id === "fatMassIndex");
    expect(fmi?.previous).toEqual({ display: "8.20", value: 8.2, status: "optimal", date: "2024-05-02" });
    expect(JSON.stringify(fmi?.previous)).not.toMatch(/better|worse|improved/i);
  });

  it("uses member ethnicity for NHANES when provided", () => {
    const white = buildDexaReference(sample, { demographics: { ethnicity: "White" } });
    const unmatched = buildDexaReference(sample, { demographics: { ethnicity: "East Asian" } });
    const fmiWhite = white.categories.flatMap((c) => c.measures).find((m) => m.id === "fatMassIndex");
    const fmiFallback = unmatched.categories.flatMap((c) => c.measures).find((m) => m.id === "fatMassIndex");
    expect(fmiWhite?.reference).toMatch(/White/);
    expect(fmiFallback?.note).toMatch(/not matched to the NHANES/);
    expect(fmiFallback?.reference).toMatch(/White/);
  });

  it("adds limb lean only when all four limbs are present", () => {
    expect(appendicularLeanKg(sample)).toBeCloseTo(17.04, 2);
    const partial = scan("female");
    partial.composition = [{ ...emptyCompositionRow("left_arm"), leanG: 1800 }];
    expect(appendicularLeanKg(partial)).toBeNull();
    expect(skeletalMuscleKg(partial)).toBeNull();
    // The published equation adds 0.61 kg for men.
    const man = scan("male");
    man.composition = sample.composition;
    expect(skeletalMuscleKg(man)).toBeCloseTo(1.13 * 17.04 - 0.02 * 42 + 0.61 + 0.97, 6);
  });
});
