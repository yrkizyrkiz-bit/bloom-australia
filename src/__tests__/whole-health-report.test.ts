import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { bloodPanelConfig } from "@/data/bloodPanelConfig";
import { evaluateMarker, getMarkerRangeModel } from "@/lib/biomarkers/status/marker-status";
import { DEXA_INDICES, emptyDexaReport } from "@/lib/dexa/report";
import { emptyValdReport } from "@/lib/vald/report";
import { emptyVo2Report } from "@/lib/vo2/report";
import {
  ageOn,
  buildWholeHealthFacts,
  factsHaveResults,
  plainNumber,
  valdTileKey,
  type FactsInput,
} from "@/lib/whole-health/facts";
import {
  factsForPrompt,
  generateNarrative,
  WHOLE_HEALTH_SYSTEM,
  WHOLE_HEALTH_TOOL,
  type ModelCall,
} from "@/lib/whole-health/narrative";
import { PILLARS, pillarBloodMarkerIds, valdGroupKind } from "@/lib/whole-health/pillars";
import { readStored } from "@/lib/whole-health/store";
import { consolidateNextSteps, groupNextSteps } from "@/lib/whole-health/next-steps";
import { PILLAR_IDS, type WholeHealthNarrative } from "@/lib/whole-health/types";
import {
  allowedNumbers,
  numberIsOnFile,
  numbersIn,
  sanitizeNarrative,
  verifyNarrative,
} from "@/lib/whole-health/verify";

const NOW = new Date("2026-12-17T02:00:00.000Z");

function fixture(overrides: Partial<FactsInput> = {}): FactsInput {
  const dexaNow = emptyDexaReport("hologic");
  dexaNow.scanDate = "2026-11-20";
  dexaNow.indices.percentFat = 24.36;
  dexaNow.indices.vatMassG = 512;
  dexaNow.indices.appendicularLeanIndex = 8.412;
  dexaNow.indices.totalBmd = 1.2346;
  dexaNow.percentiles.percentFat = { youngNormal: 41, ageMatched: 33 };
  dexaNow.printed.vatRisk = "Normal";
  dexaNow.boneSummary = { tScore: 0.4, tScorePercent: 104, zScore: 0.6, zScorePercent: null };
  dexaNow.bone = [{ region: "l_spine", bmd: 1.101, bmcG: 60, areaCm2: 55 }];
  dexaNow.composition = [
    { ...blankComposition("left_arm"), leanG: 3610 },
    { ...blankComposition("right_arm"), leanG: 3795 },
  ];

  const dexaBefore = emptyDexaReport("hologic");
  dexaBefore.scanDate = "2026-05-02";
  dexaBefore.indices.percentFat = 26.1;

  const vo2 = emptyVo2Report();
  vo2.testDate = "2026-12-01";
  vo2.maximal.vo2 = 41.27;
  vo2.maximal.heartRate = 178;
  vo2.percentile = 62;
  vo2.zones.heartRate = [112, 132, 148, 165];
  vo2.workoutName = "Sample workout";

  const vald = emptyValdReport();
  vald.reportDate = "2026-12-09";
  vald.tiles = [
    {
      test: "Isometric Squat Hold",
      metric: "Max Peak Vertical Force / BM",
      unit: "N/kg",
      left: { value: 34.43, decimals: 2, percentile: 79 },
      right: { value: 31.1, decimals: 2, percentile: null },
      total: null,
      asymmetry: { percent: 9.7, decimals: 1, side: "left" },
      chart: null,
    },
    {
      test: "Single Leg Balance",
      metric: "Total Excursion",
      unit: "mm",
      left: { value: 812, decimals: 0, percentile: null },
      right: null,
      total: null,
      asymmetry: null,
      chart: null,
    },
  ];

  return {
    now: NOW,
    member: { gender: "MALE", dateOfBirth: "1984-03-10T00:00:00.000Z" },
    background: {
      ethnicity: "Not stated",
      countryOfBirth: null,
      occupation: "Teacher",
      healthGoals: "More energy",
      healthConcerns: null,
      allergies: false,
      allergiesDetails: "should be ignored",
      conditions: true,
      conditionsDetails: "Asthma",
      medications: null,
      medicationsDetails: null,
      specialistCare: null,
      specialistCareDetails: null,
      familyHistory: true,
      familyHistoryDetails: "Father, heart attack at 58",
      completedAt: null,
    },
    bloodResults: [
      { id: "a1", biomarkerId: "ldl_cholesterol", value: 4.9, testedAt: "2026-06-01T01:00:00.000Z" },
      { id: "a2", biomarkerId: "vitamin_d", value: 80, testedAt: "2026-06-01T01:00:00.000Z" },
      { id: "b1", biomarkerId: "ldl_cholesterol", value: 4.4, testedAt: "2026-12-03T01:00:00.000Z" },
      { id: "b2", biomarkerId: "hdl_cholesterol", value: 1.5, testedAt: "2026-12-03T01:00:00.000Z" },
      { id: "b3", biomarkerId: "glucose", value: 5.0, testedAt: "2026-12-03T01:00:00.000Z" },
      { id: "b4", biomarkerId: "wbc", value: 6.1, testedAt: "2026-12-03T01:00:00.000Z" },
      { id: "b5", biomarkerId: "not_a_marker", value: 1, testedAt: "2026-12-03T01:00:00.000Z" },
    ],
    dexa: [
      { scanDate: "2026-11-20", report: dexaNow },
      { scanDate: "2026-05-02", report: dexaBefore },
    ],
    vo2: [{ testDate: "2026-12-01", report: vo2 }],
    vald: [{ reportDate: "2026-12-09", report: vald }],
    ...overrides,
  };
}

function blankComposition(region: "left_arm" | "right_arm") {
  return {
    region,
    percentFat: null,
    tissueG: null,
    tissueAreaCm2: null,
    fatG: null,
    leanG: null,
    bmcG: null,
    bmcAreaCm2: null,
    leanPlusBmcG: null,
    totalMassKg: null,
    totalMassG: null,
    percentFatYoungNormal: null,
    percentFatAgeMatched: null,
  } as const;
}

function narrative(overrides: Partial<WholeHealthNarrative> = {}): WholeHealthNarrative {
  return {
    headline: "A steady picture with one clear thing to work on.",
    overview: ["Your bad cholesterol (LDL) is 4.4 mmol/L, down from 4.9 in June."],
    strengths: [],
    priorities: [],
    pillars: PILLAR_IDS.map((pillar) => ({ pillar, summary: "A short summary.", working: [], watch: [], metricIds: [] })),
    connections: [],
    nextSteps: [],
    questions: [],
    gaps: [],
    clinicianSummary: "LDL 4.4 mmol/L.",
    limitations: [],
    ...overrides,
  };
}

describe("whole health pillars", () => {
  it("has the health areas in a fixed order", () => {
    expect(PILLARS.map((pillar) => pillar.id)).toEqual([...PILLAR_IDS]);
    expect(PILLARS.map((pillar) => pillar.label)).toEqual([
      "Cardiovascular",
      "Physical Strength + Fitness",
      "Frailty Score",
      "Liver & digestive",
      "Kidneys & urinary",
      "Metabolic Health",
      "Vitamins & minerals",
      "Cancer Screening",
      "Sanative",
    ]);
  });

  it("places every blood marker in the panel in at least one area", () => {
    const placed = pillarBloodMarkerIds();
    const missing = Object.values(bloodPanelConfig)
      .flatMap((category) => category.biomarkers.map((marker) => marker.id))
      .filter((id) => !placed.has(id));
    expect(missing).toEqual([]);
  });

  it("lists only blood markers the portal knows", () => {
    const unknown = [...pillarBloodMarkerIds()].filter((id) => getMarkerRangeModel(id, "male") === null);
    expect(unknown).toEqual([]);
  });

  it("lists only DEXA and VO2 measures the facts can produce", () => {
    const dexaIds = new Set<string>([
      ...DEXA_INDICES.map((index) => `dexa:${index.key}`),
      "dexa:tScore",
      "dexa:zScore",
    ]);
    for (const pillar of PILLARS) {
      for (const group of pillar.groups) {
        for (const id of group.ids) {
          if (group.source === "dexa" && !id.startsWith("dexa:bmd.") && !id.startsWith("dexa:lean.")) {
            expect(dexaIds.has(id), id).toBe(true);
          }
          if (group.source === "vo2") expect(id).toMatch(/^vo2:(max|maxHeartRate|maxPower|vt[12]HeartRate|zone[2-5]HeartRate)$/);
        }
      }
    }
  });

  it("warns that the cancer area is not a cancer test, and gives it no headline numbers", () => {
    const cancer = PILLARS.find((pillar) => pillar.id === "cancer");
    expect(cancer?.caution).toMatch(/not cancer tests/);
    expect(cancer?.headline).toEqual([]);
  });

  it("sorts strength and balance tests by name", () => {
    expect(valdGroupKind("Single Leg Balance")).toBe("balance");
    expect(valdGroupKind("Quiet Stance Eyes Closed")).toBe("balance");
    expect(valdGroupKind("Isometric Squat Hold")).toBe("strength");
    expect(valdGroupKind("Hand Grip Squeeze")).toBe("strength");
  });
});

describe("whole health facts", () => {
  const facts = buildWholeHealthFacts(fixture());

  it("takes blood results from the newest panel with the portal's own status", () => {
    const ldl = facts.metrics["blood:ldl_cholesterol"];
    const expected = evaluateMarker("ldl_cholesterol", 4.4, "MALE");
    expect(ldl.value).toBe(4.4);
    expect(ldl.display).toBe("4.4");
    expect(ldl.unit).toBe(expected.unit);
    expect(ldl.date).toBe("2026-12-03");
    expect(ldl.status).toBe(expected.status);
    expect(ldl.direction).toBe(expected.direction);
    expect(ldl.segments).toEqual(expected.segments);
    expect(ldl.printed).toBeNull();
  });

  it("carries the result before it, and the history in date order", () => {
    const ldl = facts.metrics["blood:ldl_cholesterol"];
    expect(ldl.previous).toEqual({ value: 4.9, display: "4.9", date: "2026-06-01" });
    expect(ldl.history.map((point) => [point.dateKey, point.value])).toEqual([
      ["2026-06-01", 4.9],
      ["2026-12-03", 4.4],
    ]);
    expect(facts.metrics["blood:hdl_cholesterol"].previous).toBeNull();
  });

  it("does not carry an older result forward as if it were current", () => {
    // Vitamin D was only on the June panel, so it is not a current result.
    expect(facts.metrics["blood:vitamin_d"]).toBeUndefined();
    expect(facts.metrics["blood:not_a_marker"]).toBeUndefined();
  });

  it("counts blood statuses once across the report", () => {
    const statuses = ["ldl_cholesterol", "hdl_cholesterol", "glucose", "wbc"].map(
      (id) => facts.metrics[`blood:${id}`].status
    );
    expect(facts.counts.tested).toBe(4);
    expect(facts.counts.optimal).toBe(statuses.filter((status) => status === "optimal").length);
    expect(facts.counts.outOfRange).toBe(statuses.filter((status) => status === "out_of_range").length);
    expect(facts.counts.suboptimal).toBe(statuses.filter((status) => status === "suboptimal").length);
  });

  it("shows scan numbers as printed, with no Sanative status", () => {
    const fat = facts.metrics["dexa:percentFat"];
    expect(fat.display).toBe("24.4");
    expect(fat.unit).toBe("%");
    expect(fat.date).toBe("2026-11-20");
    expect(fat.status).toBeNull();
    expect(fat.segments).toEqual([]);
    expect(fat.printed).toBe(
      "On the scan provider's report: 41st percentile against young adults; 33rd percentile against people your age."
    );
    expect(fat.previous).toEqual({ value: 26.1, display: "26.1", date: "2026-05-02" });
    expect(facts.metrics["dexa:vatMassG"].printed).toBe(
      'On the scan provider\'s report: visceral fat labelled "Normal".'
    );
    expect(facts.metrics["dexa:totalBmd"].display).toBe("1.235");
    expect(facts.metrics["dexa:tScore"].printed).toMatch(/104%/);
    expect(facts.metrics["dexa:zScore"].printed).toBeNull();
    expect(facts.metrics["dexa:bmd.l_spine"].label).toBe("Lumbar spine bone density");
    expect(facts.metrics["dexa:lean.left_arm"].display).toBe("3.61");
    expect(facts.metrics["dexa:lean.right_arm"].unit).toBe("kg");
  });

  it("leaves out scan numbers the report did not print", () => {
    expect(facts.metrics["dexa:bmi"]).toBeUndefined();
    expect(facts.metrics["dexa:lean.left_leg"]).toBeUndefined();
  });

  it("reads the VO2 max test, its percentile as the analyser's, and the zones", () => {
    const max = facts.metrics["vo2:max"];
    expect(max.display).toBe("41.3");
    expect(max.status).toBeNull();
    expect(max.printed).toBe('On the analyser\'s report: 62nd percentile, in the band it labels "Good".');
    expect(facts.metrics["vo2:zone2HeartRate"].display).toBe("112 to 132");
    expect(facts.metrics["vo2:zone5HeartRate"].display).toBe("165 and over");
    expect(facts.metrics["vo2:zone2HeartRate"].printed).toBe('The analyser names this zone "Fat burning".');
    expect(facts.metrics["vo2:maxPower"]).toBeUndefined();
  });

  it("reads strength results with the decimals printed, each side on its own", () => {
    const key = valdTileKey({ test: "Isometric Squat Hold", metric: "Max Peak Vertical Force / BM" });
    expect(key).toBe("isometric-squat-hold.max-peak-vertical-force-bm");
    const left = facts.metrics[`vald:${key}:left`];
    expect(left.display).toBe("34.43");
    expect(left.unit).toBe("N/kg");
    expect(left.printed).toBe("On the testing provider's report: 79th percentile.");
    expect(facts.metrics[`vald:${key}:right`].display).toBe("31.10");
    expect(facts.metrics[`vald:${key}:right`].printed).toBeNull();
    const gap = facts.metrics[`vald:${key}:asymmetry`];
    expect(gap.display).toBe("9.7");
    expect(gap.unit).toBe("%");
    expect(gap.printed).toBe("On the testing provider's report: higher on the left side.");
  });

  it("puts each measure in its area and group", () => {
    const pillar = (id: string) => facts.pillars.find((entry) => entry.id === id)!;
    const group = (pillarId: string, groupId: string) =>
      pillar(pillarId).groups.find((entry) => entry.id === groupId)!;
    expect(group("strength", "strength.fitness").metricIds).toEqual([
      "vo2:max",
      "vo2:maxHeartRate",
      "vo2:zone2HeartRate",
      "vo2:zone3HeartRate",
      "vo2:zone4HeartRate",
      "vo2:zone5HeartRate",
    ]);
    expect(group("cardiovascular", "cardiovascular.lipids").metricIds.sort()).toEqual([
      "blood:hdl_cholesterol",
      "blood:ldl_cholesterol",
    ]);
    expect(group("metabolic", "metabolic.fat").metricIds).toEqual(["dexa:vatMassG", "dexa:percentFat"]);
    expect(group("strength", "strength.power").metricIds).toHaveLength(3);
    expect(group("frailty", "frailty.balance").metricIds).toEqual([
      "vald:single-leg-balance.total-excursion:left",
    ]);
    expect(group("cancer", "cancer.blood").metricIds).toEqual(["blood:wbc"]);
    expect(group("sanative", "sanative.blood").metricIds).toEqual([]);
  });

  it("leads each area with flagged blood markers, then its headline measures", () => {
    const cardio = facts.pillars.find((pillar) => pillar.id === "cardiovascular")!;
    const flagged = cardio.focus.filter((id) => {
      const status = facts.metrics[id].status;
      return status === "out_of_range" || status === "suboptimal";
    });
    expect(cardio.focus.slice(0, flagged.length)).toEqual(flagged);
    expect(facts.pillars.find((pillar) => pillar.id === "strength")!.focus).toContain("vo2:max");
    expect(new Set(cardio.focus).size).toBe(cardio.focus.length);
    for (const id of cardio.focus) expect(facts.metrics[id]).toBeDefined();
  });

  it("names blood markers in the member's panel that were not tested", () => {
    const lipids = facts.pillars[0].groups.find((group) => group.id === "cardiovascular.lipids")!;
    expect(lipids.notTested).toContain(getMarkerRangeModel("triglycerides", "male")!.name);
    expect(lipids.notTested).not.toContain(getMarkerRangeModel("ldl_cholesterol", "male")!.name);
  });

  it("describes each source with its dates and counts", () => {
    expect(facts.sources).toEqual([
      { kind: "blood", label: "Blood tests", onFile: true, count: 2, latestDate: "2026-12-03", earliestDate: "2026-06-01", readings: 4 },
      { kind: "dexa", label: "DEXA scan", onFile: true, count: 2, latestDate: "2026-11-20", earliestDate: "2026-05-02", readings: facts.sources[1].readings },
      { kind: "vo2", label: "VO2 max test", onFile: true, count: 1, latestDate: "2026-12-01", earliestDate: "2026-12-01", readings: 6 },
      { kind: "vald", label: "Strength and balance testing", onFile: true, count: 1, latestDate: "2026-12-09", earliestDate: "2026-12-09", readings: 4 },
    ]);
    expect(facts.sources[1].readings).toBe(
      Object.keys(facts.metrics).filter((id) => id.startsWith("dexa:")).length
    );
  });

  it("builds the profile from the health background, ignoring details of a 'no'", () => {
    expect(facts.profile).toMatchObject({
      ageYears: 42,
      sex: "male",
      backgroundOnFile: true,
      backgroundCompleted: false,
      occupation: "Teacher",
      goals: "More energy",
      concerns: null,
      conditions: { answer: "yes", details: "Asthma" },
      allergies: { answer: "no", details: null },
      medications: { answer: "unanswered", details: null },
      familyHistory: { answer: "yes", details: "Father, heart attack at 58" },
    });
  });

  it("holds nothing that names the member", () => {
    const text = JSON.stringify(facts);
    expect(text).not.toMatch(/firstName|lastName|email|dateOfBirth|1984|Sample workout/);
  });

  it("names every missing source, and still builds with nothing on file", () => {
    const empty = buildWholeHealthFacts(
      fixture({ bloodResults: [], dexa: [], vo2: [], vald: [], background: null })
    );
    expect(factsHaveResults(empty)).toBe(false);
    expect(empty.sources.every((source) => !source.onFile && source.latestDate === null)).toBe(true);
    expect(empty.profile.backgroundOnFile).toBe(false);
    const missing = (id: string) => empty.pillars.find((pillar) => pillar.id === id)!.missing;
    expect(missing("cardiovascular")).toEqual(["No blood test results on file"]);
    expect(missing("strength")).toEqual([
      "No DEXA scan on file",
      "No VO2 max test on file",
      "No strength and balance testing on file",
    ]);
    expect(missing("frailty")).toEqual([
      "No blood test results on file",
      "No DEXA scan on file",
      "No strength and balance testing on file",
    ]);
    expect(missing("cancer")).toEqual([
      "No blood test results on file",
      "Family history is not filled in on your health background",
    ]);
    // With no blood test there is no panel to be "not tested" on.
    expect(empty.pillars.every((pillar) => pillar.groups.every((group) => group.notTested.length === 0))).toBe(true);
    expect(empty.pillars.every((pillar) => pillar.focus.length === 0)).toBe(true);
  });

  it("works from a scan alone", () => {
    const scanOnly = buildWholeHealthFacts(fixture({ bloodResults: [], vo2: [], vald: [] }));
    expect(factsHaveResults(scanOnly)).toBe(true);
    expect(scanOnly.counts.tested).toBe(0);
    expect(scanOnly.metrics["dexa:percentFat"].display).toBe("24.4");
  });

  it("changes its fingerprint when a result changes, and not on a birthday", () => {
    const same = buildWholeHealthFacts(fixture());
    expect(same.hash).toBe(facts.hash);

    const changed = fixture();
    changed.bloodResults = changed.bloodResults.map((result) =>
      result.id === "b1" ? { ...result, value: 4.5 } : result
    );
    expect(buildWholeHealthFacts(changed).hash).not.toBe(facts.hash);

    const older = buildWholeHealthFacts(fixture({ now: new Date("2027-03-11T02:00:00.000Z") }));
    expect(older.profile.ageYears).toBe(43);
    expect(older.hash).toBe(facts.hash);

    const newBackground = fixture();
    newBackground.background = { ...newBackground.background!, medications: true, medicationsDetails: "Salbutamol" };
    expect(buildWholeHealthFacts(newBackground).hash).not.toBe(facts.hash);
  });

  it("formats numbers plainly and works out age to the day", () => {
    expect(plainNumber(1234.5, 0)).toBe("1235");
    expect(plainNumber(1.2, 3)).toBe("1.2");
    expect(ageOn("1984-12-17T00:00:00.000Z", NOW)).toBe(42);
    expect(ageOn("1984-12-18T00:00:00.000Z", NOW)).toBe(41);
    expect(ageOn(null, NOW)).toBeNull();
    expect(ageOn("not a date", NOW)).toBeNull();
  });
});

describe("whole health number check", () => {
  const facts = buildWholeHealthFacts(fixture());
  const allowed = allowedNumbers(facts);
  const ok = (text: string) => numbersIn(text).every((found) => numberIsOnFile(found, allowed));

  it("reads numerals and leaves names alone", () => {
    expect(numbersIn("VO2 max, vitamin B12, HbA1c, T4 and omega-3").map((found) => found.raw)).toEqual(["3"]);
    expect(numbersIn("It fell from 4.9 to 4.4 mmol/L").map((found) => found.value)).toEqual([4.9, 4.4]);
    expect(numbersIn("1,235 g and \u22122.5").map((found) => found.value)).toEqual([1235, 2.5]);
    expect(numbersIn("the 62nd percentile")[0]).toMatchObject({ value: 62, decimals: 0 });
    expect(numbersIn("on 2026-12-03").map((found) => found.value)).toEqual([2026, 12, 3]);
  });

  it("accepts a number on file, exactly or rounded", () => {
    expect(ok("Your LDL is 4.4 mmol/L, down from 4.9.")).toBe(true);
    expect(ok("Your VO2 max is 41.3, or about 41.")).toBe(true);
    expect(ok("That is a drop of 0.5 since June 2026.")).toBe(true);
    expect(ok("Body fat is 24.4%, at the 41st percentile on the scan provider's report.")).toBe(true);
    expect(ok("Zone 2 is 112 to 132 beats a minute.")).toBe(true);
    expect(ok("You are 42.")).toBe(true);
    expect(ok("Retest in 3 months, and aim for 2 strength sessions a week.")).toBe(true);
  });

  it("rejects a number that is not on file", () => {
    expect(ok("Your LDL is 4.6 mmol/L.")).toBe(false);
    expect(ok("Aim for an LDL under 2.6.")).toBe(false);
    expect(ok("That is a 10.2% improvement.")).toBe(false);
    expect(ok("Aim for 150 minutes of exercise a week.")).toBe(false);
    expect(ok("Your VO2 max of 41.27 rounds to 45.")).toBe(false);
    // A decimal is only ever a measurement: 2 blood tests on file does not make "2.0" a result.
    expect(ok("Aim to get under 2.0.")).toBe(false);
  });
});

describe("whole health narrative check", () => {
  const facts = buildWholeHealthFacts(fixture());

  it("passes a narrative that only restates what is on file", () => {
    expect(verifyNarrative(narrative(), facts)).toEqual([]);
  });

  it("flags a number that is not on file, and says where", () => {
    const flags = verifyNarrative(
      narrative({ overview: ["Your bad cholesterol (LDL) is 4.6 mmol/L. Aim to get under 2.0."] }),
      facts
    );
    expect(flags).toEqual([
      {
        kind: "number_not_on_file",
        where: "Overview, paragraph 1",
        detail: "States 4.6, 2.0, which are not a result, date or count on file.",
      },
    ]);
  });

  it("checks the clinician summary for numbers too", () => {
    const flags = verifyNarrative(narrative({ clinicianSummary: "LDL 5.2 mmol/L." }), facts);
    expect(flags.map((flag) => [flag.kind, flag.where])).toEqual([["number_not_on_file", "Clinician summary"]]);
  });

  it("flags a source being described that is not on file, but not a gap that names it", () => {
    const noScan = buildWholeHealthFacts(fixture({ dexa: [] }));
    const flags = verifyNarrative(
      narrative({
        overview: ["Your DEXA scan shows your muscle is well spread."],
        gaps: [{ title: "No DEXA scan", detail: "A DEXA scan would show where fat sits." }],
        nextSteps: [{ goal: "Complete the missing tests", action: "Consider adding a DEXA scan", why: "You do not have one on file yet.", kind: "discuss", metricIds: [] }],
      }),
      noScan
    );
    expect(flags).toEqual([
      { kind: "source_not_on_file", where: "Overview, paragraph 1", detail: "Describes a DEXA scan result, but none is on file." },
    ]);
  });

  it("lets George suggest a test that is not on file without calling it a result", () => {
    const scanOnly = buildWholeHealthFacts(fixture({ bloodResults: [], vo2: [], vald: [] }));
    const kinds = (text: string) =>
      verifyNarrative(narrative({ overview: [text], clinicianSummary: "Scan only." }), scanOnly).map((entry) => entry.kind);
    // Suggestions, gaps and general statements, as a real draft wrote them.
    expect(kinds("Getting a blood panel will be an important next step alongside your fitness work.")).toEqual([]);
    expect(kinds("A blood test is a high-priority next step.")).toEqual([]);
    expect(kinds("Arrange a blood panel through your Sanative practitioner to cover cholesterol and iron.")).toContain("wording");
    expect(kinds("Book a VO2 max test to get a direct measure of your aerobic fitness.")).toEqual([]);
    expect(kinds("Strength testing fills that gap.")).toEqual([]);
    expect(kinds("This type of fat is typically assessed alongside blood markers such as blood sugar and cholesterol.")).toEqual([]);
    expect(kinds("Are there any blood markers I should prioritise?")).toEqual([]);
    expect(kinds("Your cholesterol, blood sugar, iron and thyroid are unknown.")).toEqual([]);
    // Statements about what a test found.
    expect(kinds("Your VO2 max is excellent for your age.")).toContain("source_not_on_file");
    expect(kinds("Your cholesterol looks healthy.")).toContain("source_not_on_file");
    expect(kinds("Your blood results show nothing of concern.")).toContain("source_not_on_file");
    expect(kinds("Your grip strength was well above average.")).toContain("source_not_on_file");
  });

  it("lets George grade a scan, fitness or strength result", () => {
    const grades = (text: string) =>
      verifyNarrative(narrative({ overview: [text] }), facts)
        .filter((entry) => entry.detail.startsWith("Grades a scan or fitness result"))
        .map((entry) => entry.detail);
    expect(grades("Your bones are notably dense for your age.")).toEqual([]);
    expect(grades("Your VO2 max is good for your age.")).toEqual([]);
    expect(grades("Your grip strength is a strength to build on.")).toEqual([]);
    expect(grades('The analyser placed your VO2 max in the band it labels "Good".')).toEqual([]);
  });

  it("keeps DEXA advice in line with the report attached to the same scan", () => {
    const withReport = fixture();
    const dexaNow = withReport.dexa[0];
    const reportFacts = buildWholeHealthFacts({
      ...withReport,
      dexa: [
        {
          ...dexaNow,
          analysis: {
            narrative: {
              overallSummary: "Build lean muscle.",
              nextSteps: "Aim for 90 g of protein a day.",
              categories: [
                {
                  key: "muscle_longevity",
                  label: "Muscle Mass & Longevity",
                  metricKeys: [],
                  interpretation: ["Your muscle index is slightly below optimal.", "Limb balance is even."],
                  recommendations: ["Aim for 90 g of protein a day.", "Start resistance training.", "Keep sides even.", "Review iron."],
                },
                {
                  key: "metabolic_health",
                  label: "Metabolic Health",
                  metricKeys: [],
                  interpretation: ["Body fat is slightly high.", "Visceral fat is optimal."],
                  recommendations: ["Walk most days.", "See a dietitian.", "Sleep well.", "Review sugar markers."],
                },
                {
                  key: "bone_health",
                  label: "Bone Health",
                  metricKeys: [],
                  interpretation: ["Bone density is optimal.", "Keep loading the bones."],
                  recommendations: [
                    "Keep walking.",
                    "Resistance train.",
                    "Aim for 1,000 mg of calcium a day.",
                    "Aim for 1,000 IU of vitamin D a day.",
                  ],
                },
              ],
            },
            metrics: [
              {
                key: "body_fat_pct",
                label: "Total body fat %",
                value: 24.4,
                display: "24.4",
                unit: "%",
                status: "suboptimal",
                source: "extracted",
                extractionConfidence: null,
                printedValue: 24.4,
                mismatch: false,
                segments: [],
                scanMonth: "Nov 2026",
              },
            ],
          },
        },
        ...withReport.dexa.slice(1),
      ],
    });
    expect(reportFacts.metrics["dexa:percentFat"]?.status).toBe("suboptimal");
    expect(factsForPrompt(reportFacts)).toContain("DEXA REPORTS");
    expect(factsForPrompt(reportFacts)).toContain("Aim for 90 g of protein a day.");
    expect(
      verifyNarrative(narrative({ overview: ["Aim for 90 g of protein a day, as your DEXA report advises."] }), reportFacts)
    ).toEqual([]);
    expect(
      verifyNarrative(narrative({ overview: ["Aim for 1,000 IU of vitamin D a day, as your DEXA report advises."] }), reportFacts)
    ).toEqual([]);
    expect(
      verifyNarrative(narrative({ overview: ["Aim for 140 g of protein a day."] }), reportFacts).map((entry) => entry.detail)
    ).toContain("States a protein amount (140) that is not on the DEXA report attached to the 2026-11-20 scan.");
  });

  it("flags diagnosis, dose, medicine, promise and hand-off wording for the member", () => {
    const flag = (text: string) => verifyNarrative(narrative({ overview: [text] }), facts).map((entry) => entry.kind);
    expect(flag("These results indicate type 2 diabetes.")).toEqual(["wording"]);
    expect(flag("You are pre-diabetic.")).toEqual(["wording"]);
    expect(flag("This rules out cancer.")).toEqual(["wording"]);
    expect(flag("Stop taking your statin for a while.")).toEqual(["wording"]);
    expect(flag("This will cure the problem.")).toEqual(["wording"]);
    expect(flag("Your LDL is worsening.")).toEqual(["wording"]);
    expect(flag("Talk to your GP about this.")).toEqual(["wording"]);
    expect(flag("This is covered by Medicare.")).toEqual(["wording"]);
    expect(flag("This is not a diagnosis.")).toEqual([]);
    expect(flag("Nothing in it should be taken as advice to start, stop or change any medicine.")).toEqual([]);
    expect(flag("Your results are steady.")).toEqual([]);
  });

  it("flags a dose even when the number is small", () => {
    const flags = verifyNarrative(narrative({ overview: ["Take 5 mg of zinc a day."] }), facts);
    expect(flags.map((entry) => entry.detail)).toContain("States a dose. The report must not give doses.");
  });

  it("flags a number borrowed from a result the point does not cite", () => {
    const priority = (metricIds: string[]) =>
      verifyNarrative(
        narrative({
          priorities: [{ title: "Good cholesterol", detail: "Your HDL is 1.5 mmol/L.", pillar: "cardiovascular", metricIds }],
        }),
        facts
      );
    expect(priority(["blood:hdl_cholesterol"])).toEqual([]);
    const flags = priority(["blood:ldl_cholesterol"]);
    expect(flags.map((entry) => entry.kind)).toEqual(["number_not_cited"]);
    expect(flags[0].where).toBe("Priorities: Good cholesterol");
    expect(flags[0].detail).toContain("1.5");
    // A point that states a result and cites nothing is flagged the same way.
    expect(priority([]).map((entry) => entry.kind)).toEqual(["number_not_cited"]);
  });

  it("lets an area summary use that area's own results, and no other area's", () => {
    const summary = (pillar: "cardiovascular" | "strength") =>
      verifyNarrative(
        narrative({
          pillars: PILLAR_IDS.map((id) => ({
            pillar: id,
            summary: id === pillar ? "Your left side produced 34.43 N/kg." : "A short summary.",
            working: [],
            watch: [],
            metricIds: [],
          })),
        }),
        facts
      ).map((entry) => `${entry.kind} @ ${entry.where}`);
    expect(summary("strength")).toEqual([]);
    expect(summary("cardiovascular")).toEqual(["number_not_cited @ Cardiovascular: summary"]);
  });

  it("allows a number the member wrote in their own health background", () => {
    const text = "Your father had a heart attack at 58, which is worth raising.";
    expect(verifyNarrative(narrative({ overview: [text] }), facts)).toEqual([]);
    expect(
      verifyNarrative(narrative({ overview: [text.replace("58", "57")] }), facts).map((entry) => entry.kind)
    ).toEqual(["number_not_on_file"]);
  });

  it("does not read a result's concentration as a dose", () => {
    const details = (text: string) =>
      verifyNarrative(narrative({ overview: [text] }), facts).map((entry) => entry.detail);
    const dose = "States a dose. The report must not give doses.";
    expect(details("A reading of 6.1 mg/L is optimal.")).not.toContain(dose);
    expect(details("A reading of 6.1 mcg / L is optimal.")).not.toContain(dose);
    expect(details("A reading of 6.1 IU/L is optimal.")).not.toContain(dose);
    expect(details("Take 1000 IU of vitamin D.")).toContain(dose);
  });

  it("lets the clinician summary use clinical terms", () => {
    expect(
      verifyNarrative(narrative({ clinicianSummary: "Query familial hypercholesterolaemia; diagnosis not established." }), facts)
    ).toEqual([]);
  });

  it("flags an area with results that got no summary", () => {
    const flags = verifyNarrative(
      narrative({ pillars: [{ pillar: "metabolic", summary: "A summary.", working: [], watch: [], metricIds: [] }] }),
      facts
    );
    expect(flags.map((entry) => entry.where)).toEqual([
      "Cardiovascular: summary",
      "Physical Strength + Fitness: summary",
      "Frailty Score: summary",
      "Cancer Screening: summary",
    ]);
  });
});

describe("whole health narrative rebuild", () => {
  const facts = buildWholeHealthFacts(fixture());

  it("keeps known fields, drops the rest, and removes citations that do not exist", () => {
    const { narrative: built, flags } = sanitizeNarrative(
      {
        headline: "  A steady picture.  ",
        overview: ["One.", 7, "", "Two."],
        strengths: [
          { title: "Good cholesterol", detail: "It is in the optimal range.", metricIds: ["blood:hdl_cholesterol", "blood:made_up", "blood:hdl_cholesterol"] },
          { title: "No detail" },
        ],
        priorities: [
          { title: "Bad cholesterol", detail: "It is the main thing.", pillar: "cardiovascular", metricIds: ["blood:ldl_cholesterol"] },
          { title: "Wrong area", detail: "Dropped.", pillar: "lungs", metricIds: [] },
        ],
        pillars: [
          { pillar: "metabolic", summary: "Sugar.", working: ["a"], watch: [], metricIds: [] },
          { pillar: "cardiovascular", summary: "Heart.", working: [], watch: ["b"], metricIds: ["vo2:max"] },
          { pillar: "cardiovascular", summary: "Again.", working: [], watch: [], metricIds: [] },
          { pillar: "sanative", summary: "", working: [], watch: [], metricIds: [] },
        ],
        connections: [
          { title: "Fitness and fats", detail: "They move together.", pillars: ["cardiovascular", "metabolic"], metricIds: [] },
          { title: "One area only", detail: "Dropped.", pillars: ["cardiovascular"], metricIds: [] },
        ],
        nextSteps: [{ action: "Walk daily", why: "It helps.", kind: "sprint", metricIds: [] }],
        questions: ["What next?"],
        gaps: [{ title: "No blood pressure", detail: "It would help." }, { title: "No detail" }],
        clinicianSummary: "LDL 4.4.",
        limitations: ["Not a diagnosis."],
        injected: "<script>",
        approvalStatus: "approved",
      },
      facts
    );
    expect(built.headline).toBe("A steady picture.");
    expect(built.overview).toEqual(["One.", "Two."]);
    expect(built.strengths).toEqual([
      { title: "Good cholesterol", detail: "It is in the optimal range.", metricIds: ["blood:hdl_cholesterol"] },
    ]);
    expect(built.priorities.map((entry) => entry.pillar)).toEqual(["cardiovascular"]);
    expect(built.pillars.map((entry) => [entry.pillar, entry.summary])).toEqual([
      ["cardiovascular", "Heart."],
      ["metabolic", "Sugar."],
    ]);
    expect(built.connections.map((entry) => entry.title)).toEqual(["Fitness and fats"]);
    expect(built.nextSteps[0].kind).toBe("discuss");
    expect(built.gaps).toEqual([{ title: "No blood pressure", detail: "It would help." }]);
    expect(Object.keys(built).sort()).toEqual(
      ["clinicianSummary", "connections", "gaps", "headline", "limitations", "nextSteps", "overview", "pillars", "priorities", "questions", "strengths"]
    );
    expect(flags).toEqual([
      {
        kind: "unknown_metric",
        where: "Strengths: Good cholesterol",
        detail: 'Cited "blood:made_up", which is not a result on file. The citation was removed.',
      },
    ]);
  });

  it("survives output that is not an object", () => {
    expect(sanitizeNarrative("nonsense", facts).narrative.headline).toBe("");
    expect(sanitizeNarrative(null, facts).narrative.pillars).toEqual([]);
  });

  it("turns three Doctor Consult bookings into one visit, and names a retest month", () => {
    const steps = consolidateNextSteps(
      [
        {
          action: "Book a Doctor Consult to address low iron stores.",
          why: "Iron stores are out of range.",
          kind: "discuss",
          metricIds: ["blood:ldl_cholesterol"],
        },
        {
          action: "Book a Nutrition Consult for a dietary plan.",
          why: "Food can help.",
          kind: "habit",
          metricIds: [],
        },
        {
          action: "Book a Doctor Consult to review raised inflammation.",
          why: "Inflammation markers are out of range.",
          kind: "discuss",
          metricIds: ["blood:hdl_cholesterol"],
        },
        {
          action: "Retest cholesterol at your next Sanative Health Check.",
          why: "The plan needs time to work.",
          kind: "retest",
          metricIds: ["blood:ldl_cholesterol"],
        },
        {
          action: "Book a Doctor Consult to review family history.",
          why: "Family history is on file.",
          kind: "discuss",
          metricIds: [],
        },
      ],
      facts
    );
    const consults = steps.filter((step) => /doctor consult/i.test(step.action));
    expect(consults).toHaveLength(3);
    expect(consults[0].action).toMatch(/^In your next Doctor Consult, your Sanative doctor will cover /);
    expect(consults[0].goal).toBe("Restore your iron stores");
    expect(consults[1].action).toMatch(/^The same Doctor Consult will also cover /);
    expect(consults[1].goal).toBe("Reduce your inflammation markers");
    expect(consults[2].goal).toBe("Complete cancer screening that fits your age and background");
    expect(consults.map((step) => step.action).join(" ")).not.toMatch(/cover address|cover review/i);
    expect(steps.find((step) => step.kind === "retest")?.action).toMatch(/in 6 months/);
    expect(steps.find((step) => step.kind === "retest")?.goal).toBe("Keep track of the numbers");
    expect(steps.some((step) => /care partner can arrange an in-club clinical referral/.test(step.action))).toBe(true);
    expect(steps.some((step) => /Book a Nutrition Consult/i.test(step.action))).toBe(false);
    expect(steps.every((step) => step.goal.length > 0)).toBe(true);
    expect(steps.at(-1)?.kind).toBe("retest");
    const grouped = groupNextSteps(steps);
    expect(grouped.clinical.issues.map((group) => group.goal)).toEqual([
      "Restore your iron stores",
      "Reduce your inflammation markers",
    ]);
    expect(grouped.clinical.preventative.map((group) => group.goal)).toEqual([
      "Complete cancer screening that fits your age and background",
    ]);
    expect(grouped.lifestyle.issues.map((group) => group.goal)).toEqual(["Improve the results that food can change"]);
    expect(grouped.retest).toHaveLength(1);
    expect(consolidateNextSteps(steps, facts).map((step) => step.goal)).toEqual(steps.map((step) => step.goal));
  });

  it("keeps a Nutrition Consult as one lifestyle goal", () => {
    const steps = consolidateNextSteps(
      [
        {
          action: "Book a Nutrition Consult to lower blood sugar and improve cholesterol through food.",
          why: "Your average blood sugar (HbA1c) is Suboptimal. Your LDL cholesterol is also Suboptimal.",
          kind: "habit",
          metricIds: ["blood:glucose", "blood:ldl_cholesterol"],
        },
      ],
      facts
    );
    const grouped = groupNextSteps(steps);
    expect(steps).toHaveLength(1);
    expect(steps[0].action).toBe(
      "Your Sanative care partner can arrange an in-club clinical referral for lower blood sugar and improve cholesterol through food."
    );
    expect(steps[0].action).not.toMatch(/Book a Nutrition Consult/i);
    expect(grouped.lifestyle.issues.map((group) => group.goal)).toEqual(["Lower blood sugar and improve cholesterol"]);
    expect(grouped.clinical.issues).toEqual([]);
  });

  it("drops wording that sounds unsure of the retest plan", () => {
    const steps = consolidateNextSteps(
      [
        {
          goal: "See whether the plan is working",
          action: "Retest your iron markers, full blood count, HbA1c and CRP in 3 months to see whether the plan is working.",
          why: "These markers need to be tracked.",
          kind: "retest",
          metricIds: ["blood:glucose"],
        },
      ],
      facts
    );
    expect(steps).toHaveLength(1);
    expect(steps[0].goal).toBe("Keep track of the numbers");
    expect(steps[0].action).toBe("Retest your iron markers, full blood count, HbA1c and CRP in 3 months.");
    expect(steps[0].action).not.toMatch(/whether the plan is working/i);
  });
});

describe("whole health narrative writing", () => {
  const facts = buildWholeHealthFacts(fixture());

  it("gives George the facts without anything that names the member", () => {
    const prompt = factsForPrompt(facts);
    expect(prompt).toContain("blood:ldl_cholesterol | ");
    expect(prompt).toContain("4.4 mmol/L");
    expect(prompt).toContain("previous: 4.9 on 2026-06-01");
    expect(prompt).toContain("status: none on the range table; grade from the printed report, percentile or band");
    expect(prompt).toContain('printed: On the analyser\'s report: 62nd percentile, in the band it labels "Good".');
    expect(prompt).toContain("Current conditions: yes (Asthma)");
    expect(prompt).toContain("Allergies: none reported");
    expect(prompt).toContain("Medicines: not answered");
    expect(prompt).not.toMatch(/1984|Sample workout|should be ignored/);
    // Each result is listed once, even when it sits in two areas.
    expect(prompt.match(/^blood:wbc \| /gm)).toHaveLength(1);
  });

  it("says plainly when a source is not on file", () => {
    const prompt = factsForPrompt(buildWholeHealthFacts(fixture({ vo2: [], background: null })));
    expect(prompt).toContain("VO2 max test: NOT ON FILE.");
    expect(prompt).toContain("Health background: not filled in");
    expect(prompt).toContain("Missing: No VO2 max test on file");
    expect(prompt).toContain("SERVICES");
    expect(prompt).toContain("Nutrition Consult: a Nutritional advisor");
    expect(prompt).toContain("Your Sanative care partner can arrange an in-club clinical referral");
    expect(prompt).toContain("Virgin Active Personal trainer");
  });

  it("holds George to the rules that matter", () => {
    expect(WHOLE_HEALTH_SYSTEM).toContain("Use only what is in FACTS");
    expect(WHOLE_HEALTH_SYSTEM).toContain("You may grade DEXA, VO2 max and strength and balance results");
    expect(WHOLE_HEALTH_SYSTEM).toContain("DEXA advice must stay in line with the DEXA report attached to the same test");
    expect(WHOLE_HEALTH_SYSTEM).not.toContain("Never grade them");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Do not diagnose");
    expect(WHOLE_HEALTH_SYSTEM).toContain("not cancer tests");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Never tell the member to discuss");
    expect(WHOLE_HEALTH_SYSTEM).toContain("1 or 2 short sentences");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Identifying a problem is not enough");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Nutritional advisor");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Your Sanative care partner can arrange an in-club clinical referral");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Do not ask the member to book, arrange or organise a consult");
    expect(WHOLE_HEALTH_SYSTEM).toContain('Do not write "Book a Nutrition Consult"');
    expect(WHOLE_HEALTH_SYSTEM).toContain("Virgin Active Personal trainer");
    expect(WHOLE_HEALTH_SYSTEM).toContain("precision physical wellness program");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Sanative weight loss");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Book only one Doctor Consult");
    expect(WHOLE_HEALTH_SYSTEM).toContain("your Sanative doctor will cover");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Retest in 3 months");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Set clinical goals, then lifestyle goals, then retest");
    expect(WHOLE_HEALTH_SYSTEM).toContain("preventative clinical goals");
    expect(WHOLE_HEALTH_SYSTEM).toContain("preventative lifestyle goals");
    expect(WHOLE_HEALTH_SYSTEM).toContain("The same Doctor Consult will also cover");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Cover blood results, the DEXA scan, physical assessment and frailty");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Friendly, calm, neutral and specific");
    expect(WHOLE_HEALTH_SYSTEM).toContain("whether the plan is working");
    expect(WHOLE_HEALTH_SYSTEM).toContain("Do not hedge the recommendations");
    expect(WHOLE_HEALTH_SYSTEM).not.toContain("See whether the plan is working");
    expect(WHOLE_HEALTH_TOOL.input_schema.required).toContain("clinicianSummary");
  });

  it("shows the member report with Next steps, Profile and Sources tabs", () => {
    const view = readFileSync(join(process.cwd(), "src/components/whole-health/WholeHealthReportView.tsx"), "utf8");
    expect(view).toContain('label: "Next steps"');
    expect(view).toContain('label: "Profile"');
    expect(view).toContain('label: "Sources"');
    expect(view).toContain('aria-label="Report categories"');
    expect(view).toContain("Clinical goals, then lifestyle goals, then retesting to keep track of the numbers.");
    expect(view).toContain("Clinical goals");
    expect(view).toContain("Lifestyle goals");
    expect(view).toContain("Addressing issues");
    expect(view).toContain("Preventative");
    expect(view).toContain("Retest to keep track of the numbers");
    expect(view).not.toContain("What we found");
    expect(view).not.toContain("Your Sanative team has not set goals from this report yet.");
    expect(view).not.toContain("Questions to bring to your practitioner");
    expect(view).not.toContain("To go through with your practitioner");
    expect(view).not.toContain("What this report can and cannot tell you");
    expect(view).not.toContain("How it connects");
    const review = readFileSync(join(process.cwd(), "src/components/admin/WholeHealthReviewDialog.tsx"), "utf8");
    expect(review).not.toContain("How it connects");
  });

  it("keeps Ask George off the member report and on the staff member profile", () => {
    const member = readFileSync(join(process.cwd(), "src/components/whole-health/WholeHealthReportPanel.tsx"), "utf8");
    const staff = readFileSync(join(process.cwd(), "src/components/admin/WholeHealthMemberPanel.tsx"), "utf8");
    const memberRoute = readFileSync(join(process.cwd(), "src/app/api/whole-health-report/route.ts"), "utf8");
    const profile = readFileSync(join(process.cwd(), "src/app/admin/crm/customers/[id]/page.tsx"), "utf8");
    expect(member).not.toContain("Ask George");
    expect(member).toContain("Your report is under review");
    expect(staff).toContain("Ask George to read your results together");
    expect(memberRoute).toContain("status: 403");
    expect(profile).toContain("<WholeHealthMemberPanel");
  });

  it("reads only published DEXA, VO2 and VALD results into the Whole health facts", () => {
    const context = readFileSync(join(process.cwd(), "src/lib/whole-health/context.ts"), "utf8");
    expect(context).toContain('where: { userId, state: "published" }');
    expect(context.match(/state: "published"/g)?.length).toBe(3);
    expect(context).toContain("analysis: true");
    expect(context).toContain("readAnalysis");
  });

  it("keeps a clean first draft and asks only once", async () => {
    const calls: ModelCall[] = [];
    const result = await generateNarrative(facts, async (call) => {
      calls.push(call);
      return narrative();
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].user).toContain("FACTS");
    expect(calls[0].user).toContain("set clinical goals that address issues and preventative clinical goals, then lifestyle goals");
    expect(calls[0].user).toContain("Keep the language friendly and neutral, and state the recommendations as the plan");
    expect(calls[0].user).toContain("the Sanative care partner can arrange an in-club clinical referral");
    expect(calls[0].user).toContain("Do not ask the member to book a Nutrition Consult");
    expect(calls[0].user).toContain("Keep any DEXA advice in line with the DEXA report attached to that same scan");
    expect(result.repaired).toBe(false);
    expect(result.flags).toEqual([]);
  });

  it("sends a draft with a wrong number back once, naming the problem, and keeps the better one", async () => {
    const calls: ModelCall[] = [];
    const result = await generateNarrative(facts, async (call) => {
      calls.push(call);
      return calls.length === 1
        ? narrative({ overview: ["Your bad cholesterol (LDL) is 4.6 mmol/L."] })
        : narrative();
    });
    expect(calls).toHaveLength(2);
    expect(calls[1].user).toContain("Overview, paragraph 1: States 4.6");
    expect(calls[1].user).toContain("YOUR DRAFT");
    expect(result.repaired).toBe(true);
    expect(result.flags).toEqual([]);
  });

  it("keeps the first draft, with its flags, when the correction is no better or fails", async () => {
    const wrong = narrative({ overview: ["Your bad cholesterol (LDL) is 4.6 mmol/L."] });
    const noBetter = await generateNarrative(facts, async () => wrong);
    expect(noBetter.repaired).toBe(false);
    expect(noBetter.flags.map((flag) => flag.kind)).toEqual(["number_not_on_file"]);

    let count = 0;
    const failed = await generateNarrative(facts, async () => {
      count += 1;
      if (count === 2) throw new Error("timeout");
      return wrong;
    });
    expect(failed.repaired).toBe(false);
    expect(failed.flags).toHaveLength(1);
  });

  it("refuses a draft with no headline, overview or area summaries", async () => {
    await expect(generateNarrative(facts, async () => ({ headline: "Only this" }))).rejects.toThrow(/incomplete/);
  });
});

describe("whole health stored report", () => {
  const facts = buildWholeHealthFacts(fixture());

  it("reads the three stored shapes and nothing else", () => {
    expect(readStored({ kind: "generating", startedAt: "2026-12-17T00:00:00.000Z", hash: "abc" })).toEqual({
      kind: "generating",
      startedAt: "2026-12-17T00:00:00.000Z",
      hash: "abc",
    });
    expect(readStored({ kind: "error", message: "Failed" })).toMatchObject({ kind: "error", message: "Failed" });
    expect(readStored(null)).toBeNull();
    expect(readStored({ status: "generating" })).toBeNull();
    expect(readStored({ kind: "report", version: 99, facts, narrative: narrative() })).toBeNull();
  });

  it("treats a report with an unknown approval status as not released", () => {
    const stored = readStored({
      kind: "report",
      version: 1,
      facts,
      narrative: narrative(),
      approvalStatus: "released-by-magic",
    });
    expect(stored?.kind).toBe("report");
    if (stored?.kind === "report") expect(stored.approvalStatus).toBe("pending_approval");
  });
});
