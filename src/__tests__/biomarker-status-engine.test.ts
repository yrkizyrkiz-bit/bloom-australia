import { describe, expect, it } from "vitest";
import {
  bloodPanelConfig,
  getBiomarkerStatus,
  getEffectiveRange,
  type BloodPanelBiomarker,
} from "@/data/bloodPanelConfig";
import {
  classifyValue,
  evaluateMarker,
  getCanonicalMarkerIds,
  getMarkerDisplayName,
  getMarkerRangeModel,
  hasUsableCriticalHigh,
  hasUsableCriticalLow,
  isBeyondUrgencyMargin,
  isUsableBand,
  MEMBER_STATUSES,
  normaliseMarkerValue,
  normaliseSex,
  segmentsFromBand,
  segmentThresholds,
  STATUS_LABEL,
  toMemberStatus,
  URGENCY_MARGIN,
  urgencyFromBand,
  urgencyMarginSide,
  type MemberStatus,
  type RangeSegment,
} from "@/lib/biomarkers/status";

const SEXES = ["male", "female"] as const;

const allPanelMarkers: BloodPanelBiomarker[] = Object.values(bloodPanelConfig).flatMap(
  (category) => category.biomarkers
);

/** The panel's own six-word status, folded onto the four-status enum. */
function foldPanelStatus(word: string): MemberStatus {
  if (word === "Optimal") return "optimal";
  if (word === "Normal") return "suboptimal";
  return "out_of_range";
}

/** Values on, just inside and just outside every boundary of a band. */
function probeValues(band: ReturnType<typeof getEffectiveRange>): number[] {
  const bounds = [
    band.criticalLow,
    band.normalLow,
    band.optimalLow,
    band.optimalHigh,
    band.normalHigh,
    band.criticalHigh,
  ].filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  const span = Math.max(Math.abs(band.normalHigh - band.normalLow), 1);
  const step = span / 1000;
  const values = new Set<number>();
  for (const bound of bounds) {
    values.add(bound);
    values.add(bound - step);
    values.add(bound + step);
  }
  values.add((band.optimalLow + band.optimalHigh) / 2);
  values.add(band.normalHigh * 3 + 1);
  values.add(band.normalLow - span);
  return [...values];
}

describe("status vocabulary", () => {
  it("has exactly four statuses, each with a label", () => {
    expect([...MEMBER_STATUSES]).toEqual(["optimal", "suboptimal", "out_of_range", "unclassified"]);
    expect(Object.keys(STATUS_LABEL).sort()).toEqual([...MEMBER_STATUSES].sort());
    expect(STATUS_LABEL.out_of_range).toBe("Out of range");
  });

  it.each([
    ["OPTIMAL", "optimal"],
    ["optimal", "optimal"],
    ["Looking good", "optimal"],
    ["Still optimal", "optimal"],
    ["NORMAL", "suboptimal"],
    ["normal", "suboptimal"],
    ["In range", "suboptimal"],
    ["Still normal", "suboptimal"],
    ["Look out", "suboptimal"],
    ["OUT_OF_RANGE", "out_of_range"],
    ["out_of_range", "out_of_range"],
    ["Out of Range", "out_of_range"],
    ["Attention", "out_of_range"],
    ["Flagged", "out_of_range"],
    ["CRITICAL", "out_of_range"],
    ["Critical Low", "out_of_range"],
    ["Critical High", "out_of_range"],
    ["Low", "out_of_range"],
    ["High", "out_of_range"],
    ["  attention  ", "out_of_range"],
  ] as const)("maps legacy %s to %s", (legacy, expected) => {
    expect(toMemberStatus(legacy)).toBe(expected);
  });

  it("treats unknown, empty and missing status words as unclassified", () => {
    expect(toMemberStatus("something else")).toBe("unclassified");
    expect(toMemberStatus("")).toBe("unclassified");
    expect(toMemberStatus(null)).toBe("unclassified");
    expect(toMemberStatus(undefined)).toBe("unclassified");
  });

  it("normalises sex the way the portal always has", () => {
    expect(normaliseSex("FEMALE")).toBe("female");
    expect(normaliseSex("female")).toBe("female");
    expect(normaliseSex(" F ")).toBe("female");
    expect(normaliseSex("MALE")).toBe("male");
    expect(normaliseSex("OTHER")).toBe("male");
    expect(normaliseSex(null)).toBe("male");
    expect(normaliseSex(undefined)).toBe("male");
  });
});

describe("range segments", () => {
  const band = { normalLow: 2, optimalLow: 4, optimalHigh: 6, normalHigh: 8 };

  it("turns a band into five ordered segments", () => {
    expect(segmentsFromBand(band)).toEqual<RangeSegment[]>([
      { status: "out_of_range", max: 2 },
      { status: "suboptimal", min: 2, max: 4 },
      { status: "optimal", min: 4, max: 6 },
      { status: "suboptimal", min: 6, max: 8 },
      { status: "out_of_range", min: 8 },
    ]);
    expect(segmentThresholds(segmentsFromBand(band))).toEqual([2, 4, 6, 8]);
  });

  it("drops zero-width and below-zero segments", () => {
    const lowerIsBetter = { normalLow: 0, optimalLow: 0, optimalHigh: 2.5, normalHigh: 4 };
    expect(segmentsFromBand(lowerIsBetter)).toEqual<RangeSegment[]>([
      { status: "optimal", min: 0, max: 2.5 },
      { status: "suboptimal", min: 2.5, max: 4 },
      { status: "out_of_range", min: 4 },
    ]);
  });

  it("gives the better status on a shared boundary", () => {
    const segments = segmentsFromBand(band);
    expect(classifyValue(4, segments)).toBe("optimal");
    expect(classifyValue(6, segments)).toBe("optimal");
    expect(classifyValue(2, segments)).toBe("suboptimal");
    expect(classifyValue(8, segments)).toBe("suboptimal");
    expect(classifyValue(1.999, segments)).toBe("out_of_range");
    expect(classifyValue(8.001, segments)).toBe("out_of_range");
    expect(classifyValue(5, segments)).toBe("optimal");
    expect(classifyValue(3, segments)).toBe("suboptimal");
    expect(classifyValue(7, segments)).toBe("suboptimal");
  });

  it("is unclassified without segments or without a real number", () => {
    expect(classifyValue(5, [])).toBe("unclassified");
    expect(classifyValue(Number.NaN, segmentsFromBand(band))).toBe("unclassified");
    expect(classifyValue(Number.POSITIVE_INFINITY, segmentsFromBand(band))).toBe("unclassified");
    expect(classifyValue(null, segmentsFromBand(band))).toBe("unclassified");
    expect(classifyValue(undefined, segmentsFromBand(band))).toBe("unclassified");
  });

  it("rejects malformed bands instead of guessing", () => {
    expect(isUsableBand(null)).toBe(false);
    expect(isUsableBand({ normalLow: 5, optimalLow: 4, optimalHigh: 6, normalHigh: 8 })).toBe(false);
    expect(isUsableBand({ normalLow: 2, optimalLow: 7, optimalHigh: 6, normalHigh: 8 })).toBe(false);
    expect(
      isUsableBand({ normalLow: 2, optimalLow: 4, optimalHigh: Number.NaN, normalHigh: 8 })
    ).toBe(false);
    expect(segmentsFromBand({ normalLow: 5, optimalLow: 4, optimalHigh: 6, normalHigh: 8 })).toEqual([]);
  });

  it("raises urgency past a marker's own critical threshold", () => {
    // Critical thresholds tighter than the 20% margin.
    const withCritical = { ...band, criticalLow: 1.9, criticalHigh: 8.5 };
    expect(urgencyFromBand(1.8, withCritical)).toBe("prompt_review");
    expect(urgencyFromBand(8.6, withCritical)).toBe("prompt_review");
    expect(urgencyFromBand(1.9, withCritical)).toBe("none");
    expect(urgencyFromBand(8.5, withCritical)).toBe("none");
    expect(urgencyFromBand(5, withCritical)).toBe("none");
    expect(urgencyFromBand(Number.NaN, withCritical)).toBe("none");
  });

  it("lets a marker's own critical threshold decide alone, even when it is wider than 20%", () => {
    // Reference range 2–8. The margin would fire at 1.6 and 9.6, but this
    // marker sets its own thresholds further out, and those are the rule.
    const wide = { ...band, criticalLow: 1, criticalHigh: 12 };
    expect(urgencyFromBand(1.5, wide)).toBe("none");
    expect(urgencyFromBand(10, wide)).toBe("none");
    expect(urgencyFromBand(1, wide)).toBe("none");
    expect(urgencyFromBand(12, wide)).toBe("none");
    expect(urgencyFromBand(0.9, wide)).toBe("prompt_review");
    expect(urgencyFromBand(12.1, wide)).toBe("prompt_review");
  });

  it("applies each side's rule separately", () => {
    // Explicit threshold on the high side only; the low side uses the margin.
    const highOnly = { ...band, criticalHigh: 12 };
    expect(urgencyFromBand(10, highOnly)).toBe("none");
    expect(urgencyFromBand(12.5, highOnly)).toBe("prompt_review");
    expect(urgencyFromBand(1.5, highOnly)).toBe("prompt_review");
    expect(urgencyFromBand(1.7, highOnly)).toBe("none");
  });

  it("knows which critical thresholds can actually be crossed", () => {
    expect(hasUsableCriticalLow({ ...band, criticalLow: 1 })).toBe(true);
    expect(hasUsableCriticalLow({ ...band })).toBe(false);
    // 0 against a range that starts above 0 can never be crossed.
    expect(hasUsableCriticalLow({ ...band, criticalLow: 0 })).toBe(false);
    // A threshold inside the reference range is a data error, not a rule.
    expect(hasUsableCriticalLow({ ...band, criticalLow: 3 })).toBe(false);
    // A range that includes negative values can have a real threshold at or below 0.
    expect(
      hasUsableCriticalLow({ normalLow: -5, optimalLow: -2, optimalHigh: 2, normalHigh: 5, criticalLow: -8 })
    ).toBe(true);
    expect(hasUsableCriticalHigh({ ...band, criticalHigh: 12 })).toBe(true);
    expect(hasUsableCriticalHigh({ ...band })).toBe(false);
    expect(hasUsableCriticalHigh({ ...band, criticalHigh: 7 })).toBe(false);
  });

  it("raises urgency when a result is more than 20% past the reference range", () => {
    // Reference range 2–8: the margin puts the limits at 1.6 and 9.6.
    expect(urgencyFromBand(1.6, band)).toBe("none");
    expect(urgencyFromBand(1.59, band)).toBe("prompt_review");
    expect(urgencyFromBand(9.6, band)).toBe("none");
    expect(urgencyFromBand(9.61, band)).toBe("prompt_review");
    expect(urgencyFromBand(100, band)).toBe("prompt_review");
    expect(urgencyFromBand(5, band)).toBe("none");
  });

  it("still raises urgency when a critical-low threshold of 0 can never be crossed", () => {
    // Ferritin-shaped band: critical low is 0, so only the margin can fire.
    const ferritinLike = {
      normalLow: 20,
      optimalLow: 20,
      optimalHigh: 300,
      normalHigh: 400,
      criticalLow: 0,
      criticalHigh: 552,
    };
    expect(urgencyFromBand(8, ferritinLike)).toBe("prompt_review");
    expect(urgencyFromBand(16, ferritinLike)).toBe("none");
    expect(urgencyFromBand(18, ferritinLike)).toBe("none");
    // The high side has a real threshold (552), so it decides there.
    expect(urgencyFromBand(500, ferritinLike)).toBe("none");
    expect(urgencyFromBand(553, ferritinLike)).toBe("prompt_review");
  });

  it("measures the margin outward for a range that starts below zero", () => {
    const signed = { normalLow: -5, optimalLow: -2, optimalHigh: 2, normalHigh: 5 };
    expect(isBeyondUrgencyMargin(-5.5, signed)).toBe(false);
    expect(isBeyondUrgencyMargin(-6, signed)).toBe(false);
    expect(isBeyondUrgencyMargin(-6.01, signed)).toBe(true);
    // Inside the range is never beyond the margin.
    expect(isBeyondUrgencyMargin(-4.5, signed)).toBe(false);
    expect(URGENCY_MARGIN).toBe(0.2);
  });

  it("gives no urgency for a band that is not usable", () => {
    expect(urgencyFromBand(100, null)).toBe("none");
    expect(urgencyFromBand(100, { normalLow: 5, optimalLow: 4, optimalHigh: 6, normalHigh: 8 })).toBe(
      "none"
    );
  });
});

describe("canonical range table", () => {
  it("covers every marker in the blood panel", () => {
    const ids = new Set(allPanelMarkers.map((marker) => marker.id));
    expect(new Set(getCanonicalMarkerIds())).toEqual(ids);
    expect(ids.size).toBeGreaterThan(90);
  });

  it("has a well-formed band for every marker and sex", () => {
    const malformed: string[] = [];
    for (const marker of allPanelMarkers) {
      for (const sex of SEXES) {
        const band = getEffectiveRange(marker, sex);
        if (!isUsableBand(band)) malformed.push(`${marker.id}/${sex}: band order`);
        if (typeof band.criticalLow === "number" && band.criticalLow > band.normalLow) {
          malformed.push(`${marker.id}/${sex}: criticalLow above reference low`);
        }
        if (typeof band.criticalHigh === "number" && band.criticalHigh < band.normalHigh) {
          malformed.push(`${marker.id}/${sex}: criticalHigh below reference high`);
        }
      }
    }
    expect(malformed).toEqual([]);
  });

  it("classifies every marker, so none falls back to unclassified", () => {
    for (const id of getCanonicalMarkerIds()) {
      for (const sex of SEXES) {
        const model = getMarkerRangeModel(id, sex);
        expect(model, id).not.toBeNull();
        expect(model!.segments.length, `${id}/${sex}`).toBeGreaterThan(0);
        expect(model!.source).toBe("sanative-blood-panel");
      }
    }
  });

  it("agrees with the Biomarkers page's existing classification at every boundary", () => {
    const disagreements: string[] = [];
    let checked = 0;
    for (const marker of allPanelMarkers) {
      if (marker.id === "hematocrit") continue; // unit-normalised; covered separately
      for (const sex of SEXES) {
        const band = getEffectiveRange(marker, sex);
        for (const value of probeValues(band)) {
          const before = foldPanelStatus(getBiomarkerStatus(value, marker, sex).status);
          const after = evaluateMarker(marker.id, value, sex).status;
          checked += 1;
          if (before !== after) {
            disagreements.push(`${marker.id}/${sex} @ ${value}: was ${before}, now ${after}`);
          }
        }
      }
    }
    expect(disagreements).toEqual([]);
    expect(checked).toBeGreaterThan(2000);
  });

  it("raises everything the range table calls Critical, plus the safety net, and nothing else", () => {
    // - Whatever the range table itself marks Critical is always raised.
    // - On a side with no usable critical threshold, a result more than 20%
    //   past the range is raised (the safety net).
    // - Nothing else is raised, and only out-of-range results can be.
    const disagreements: string[] = [];
    let urgentProbes = 0;
    let safetyNetProbes = 0;
    for (const marker of allPanelMarkers) {
      if (marker.id === "hematocrit") continue;
      for (const sex of SEXES) {
        const band = getEffectiveRange(marker, sex);
        const extremes = [band.normalLow - Math.abs(band.normalLow) * 0.5 - 1, band.normalHigh * 1.5 + 1];
        for (const value of [...probeValues(band), ...extremes]) {
          const panelCritical = getBiomarkerStatus(value, marker, sex).status.startsWith("Critical");
          const side = urgencyMarginSide(value, band);
          const safetyNet =
            (side === "low" && !hasUsableCriticalLow(band)) ||
            (side === "high" && !hasUsableCriticalHigh(band));
          const evaluation = evaluateMarker(marker.id, value, sex);
          const urgent = evaluation.urgency === "prompt_review";
          if (urgent) urgentProbes++;

          if (urgent && evaluation.status !== "out_of_range") {
            disagreements.push(`${marker.id}/${sex} @ ${value}: urgent but ${evaluation.status}`);
          }
          if (evaluation.status !== "out_of_range") continue;
          if (safetyNet) safetyNetProbes++;
          if (panelCritical && !urgent) {
            disagreements.push(`${marker.id}/${sex} @ ${value}: table says critical, not raised`);
          }
          if (safetyNet && !urgent) {
            disagreements.push(`${marker.id}/${sex} @ ${value}: safety net did not fire`);
          }
          if (urgent && !panelCritical && !safetyNet) {
            disagreements.push(`${marker.id}/${sex} @ ${value}: raised with no rule firing`);
          }
        }
      }
    }
    expect(disagreements).toEqual([]);
    expect(urgentProbes).toBeGreaterThan(200);
    expect(safetyNetProbes).toBeGreaterThan(50);
  });

  it("does not raise a result the range table deliberately leaves below critical", () => {
    // Estimated average glucose: reference to 6.0, critical above 7.8.
    const eag = evaluateMarker("estimated_average_glucose", 7.4, "female");
    expect(eag.status).toBe("out_of_range");
    expect(eag.urgency).toBe("none");
    expect(evaluateMarker("estimated_average_glucose", 7.9, "female").urgency).toBe("prompt_review");
  });

  it("raises severe iron deficiency results for prompt review", () => {
    // These lost their urgent marking on the Biomarkers page because the
    // panel's critical-low threshold for iron studies is 0.
    for (const sex of SEXES) {
      const ferritin = evaluateMarker("ferritin", 8, sex);
      expect(ferritin.status).toBe("out_of_range");
      expect(ferritin.urgency).toBe("prompt_review");

      const iron = evaluateMarker("iron", 2, sex);
      expect(iron.status).toBe("out_of_range");
      expect(iron.urgency).toBe("prompt_review");
    }
    // Just under the reference range is out of range, not urgent.
    expect(evaluateMarker("ferritin", 18, "male").urgency).toBe("none");
    expect(evaluateMarker("ferritin", 18, "male").status).toBe("out_of_range");
    // Optimal results are never urgent.
    expect(evaluateMarker("ferritin", 120, "male").urgency).toBe("none");
  });

  it("uses sex-specific ranges where they exist", () => {
    // Female reference range for haematocrit tops out lower than male.
    expect(evaluateMarker("hematocrit", 0.52, "male").status).toBe("optimal");
    expect(evaluateMarker("hematocrit", 0.52, "female").status).toBe("out_of_range");
    expect(getMarkerRangeModel("hematocrit", "female")!.sexSpecific).toBe(true);
  });

  it("returns unclassified for a marker outside the catalogue", () => {
    const evaluation = evaluateMarker("not_a_marker", 5, "male");
    expect(evaluation.status).toBe("unclassified");
    expect(evaluation.inCatalogue).toBe(false);
    expect(evaluation.urgency).toBe("none");
    expect(evaluation.direction).toBeNull();
    expect(getMarkerRangeModel("not_a_marker", "male")).toBeNull();
  });

  it("reports which side of optimal a value sits on", () => {
    const band = getMarkerRangeModel("vitamin_d", "male")!.band!;
    expect(evaluateMarker("vitamin_d", band.optimalLow - 1, "male").direction).toBe("low");
    expect(evaluateMarker("vitamin_d", band.optimalHigh + 1, "male").direction).toBe("high");
    expect(evaluateMarker("vitamin_d", band.optimalLow, "male").direction).toBeNull();
  });
});

describe("unit normalisation (D4)", () => {
  it("converts a percentage haematocrit to a volume fraction", () => {
    expect(normaliseMarkerValue("hematocrit", 45)).toMatchObject({
      value: 0.45,
      rawValue: 45,
      converted: true,
      fromUnit: "%",
      canonicalUnit: "L/L",
    });
    expect(normaliseMarkerValue("hematocrit", 35).value).toBe(0.35);
    expect(normaliseMarkerValue("hematocrit", 46).value).toBe(0.46);
  });

  it("leaves a fraction haematocrit alone", () => {
    expect(normaliseMarkerValue("hematocrit", 0.45)).toMatchObject({
      value: 0.45,
      converted: false,
      fromUnit: null,
    });
  });

  it("does not guess when the value fits neither unit", () => {
    expect(normaliseMarkerValue("hematocrit", 4.5).converted).toBe(false);
    expect(normaliseMarkerValue("hematocrit", 450).converted).toBe(false);
    expect(normaliseMarkerValue("hematocrit", Number.NaN).converted).toBe(false);
    expect(normaliseMarkerValue("hematocrit", -45).converted).toBe(false);
  });

  it("never touches markers without a unit rule", () => {
    expect(normaliseMarkerValue("ldl_cholesterol", 45)).toMatchObject({
      value: 45,
      converted: false,
      canonicalUnit: null,
    });
  });

  it("gives the same status for the same blood whichever unit the lab used", () => {
    for (const sex of SEXES) {
      for (const fraction of [0.3, 0.36, 0.4, 0.45, 0.5, 0.55, 0.6]) {
        const asFraction = evaluateMarker("hematocrit", fraction, sex);
        const asPercent = evaluateMarker("hematocrit", fraction * 100, sex);
        expect(asPercent.status, `${sex} ${fraction}`).toBe(asFraction.status);
        expect(asPercent.urgency).toBe(asFraction.urgency);
        expect(asPercent.value).toBeCloseTo(fraction, 4);
        expect(asPercent.unitConverted).toBe(true);
        expect(asFraction.unitConverted).toBe(false);
      }
    }
  });

  it("no longer flags a healthy percentage haematocrit", () => {
    const evaluation = evaluateMarker("hematocrit", 45, "male");
    expect(evaluation.status).toBe("optimal");
    expect(evaluation.urgency).toBe("none");
    expect(evaluation.unit).toBe("L/L");
  });
});

describe("marker display names (D10)", () => {
  it("puts the plain name first and the code second", () => {
    expect(getMarkerDisplayName("siri")).toEqual({
      name: expect.stringMatching(/inflammation/i),
      code: "SIRI",
    });
    const ldl = getMarkerDisplayName("ldl_cholesterol");
    expect(ldl.name).toBe("LDL Cholesterol");
    expect(ldl.code).toBe("LDL");
  });

  it("gives every catalogue marker a non-empty plain name", () => {
    for (const id of getCanonicalMarkerIds()) {
      const { name, code } = getMarkerDisplayName(id);
      expect(name.length, id).toBeGreaterThan(0);
      if (code) expect(code.toLowerCase()).not.toBe(name.toLowerCase());
    }
  });

  it("falls back cleanly for an unknown marker", () => {
    expect(getMarkerDisplayName("mystery")).toEqual({ name: "mystery", code: null });
    expect(getMarkerDisplayName("mystery", { name: "Mystery", shortName: "MYS" })).toEqual({
      name: "Mystery",
      code: "MYS",
    });
  });
});
