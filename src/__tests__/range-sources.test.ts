import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getBiomarkerById } from "@/data/biomarkers";
import {
  ADOPTED_REFERENCE_RANGES,
  evaluateMarker,
  getAdoptedRange,
  getCanonicalMarkerIds,
  getMarkerRangeModel,
  getRangeOrigin,
  getRangesAwaitingSignOff,
  staffStatusForMarker,
} from "@/lib/biomarkers/status";

const SEXES = ["male", "female"] as const;

describe("ranges adopted from the reference product", () => {
  it("covers fasting glucose and TSH, and nothing else", () => {
    expect(ADOPTED_REFERENCE_RANGES.map((r) => r.biomarkerId).sort()).toEqual(["glucose", "tsh"]);
  });

  it("only lists markers that exist in the canonical table, once each", () => {
    const canonical = new Set(getCanonicalMarkerIds());
    const seen = new Set<string>();
    for (const range of ADOPTED_REFERENCE_RANGES) {
      expect(canonical.has(range.biomarkerId)).toBe(true);
      expect(seen.has(range.biomarkerId)).toBe(false);
      seen.add(range.biomarkerId);
    }
  });

  it("records a coherent band and the band it replaced", () => {
    for (const range of ADOPTED_REFERENCE_RANGES) {
      for (const band of [range.band, range.previousBand]) {
        expect(band.normalLow).toBeLessThanOrEqual(band.optimalLow);
        expect(band.optimalLow).toBeLessThan(band.optimalHigh);
        expect(band.optimalHigh).toBeLessThanOrEqual(band.normalHigh);
      }
      expect(range.band).not.toEqual(range.previousBand);
      expect(range.adoptedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(range.transcribedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("the canonical table carries exactly the recorded band, for both sexes", () => {
    for (const range of ADOPTED_REFERENCE_RANGES) {
      for (const sex of SEXES) {
        const model = getMarkerRangeModel(range.biomarkerId, sex);
        expect(model?.band).toMatchObject(range.band);
        expect(model?.rangeOrigin).toBe("reference-product");
        expect(model?.sexSpecific).toBe(false);
      }
    }
  });

  it("the member catalogue shows the same band as the canonical table", () => {
    for (const range of ADOPTED_REFERENCE_RANGES) {
      const entry = getBiomarkerById(range.biomarkerId);
      expect(entry).toBeDefined();
      for (const sex of SEXES) {
        const shown = entry!.ranges[sex];
        expect(shown.low).toBe(range.band.normalLow);
        expect(shown.optimal_low).toBe(range.band.optimalLow);
        expect(shown.optimal_high).toBe(range.band.optimalHigh);
        expect(shown.high).toBe(range.band.normalHigh);
      }
    }
  });

  it("keeps the urgency thresholds the markers already had", () => {
    expect(getMarkerRangeModel("glucose", "male")?.band).toMatchObject({
      criticalLow: 1.6,
      criticalHigh: 8.6,
    });
    expect(getMarkerRangeModel("tsh", "male")?.band).toMatchObject({ criticalHigh: 13.892 });
  });

  it("reports the origin of every other marker as Sanative's own, or none without a range", () => {
    for (const id of getCanonicalMarkerIds()) {
      const model = getMarkerRangeModel(id, "female");
      if (getAdoptedRange(id)) continue;
      expect(model?.rangeOrigin).toBe(model && model.segments.length > 0 ? "sanative" : "none");
    }
    expect(getRangeOrigin("glucose", false)).toBe("none");
    expect(getRangeOrigin("not_a_marker", true)).toBe("sanative");
    expect(getAdoptedRange("not_a_marker")).toBeNull();
  });

  it("lists adopted ranges that still need clinical sign-off", () => {
    const waiting = getRangesAwaitingSignOff().map((r) => r.biomarkerId);
    const unsigned = ADOPTED_REFERENCE_RANGES.filter((r) => r.clinicalSignOff === null).map(
      (r) => r.biomarkerId
    );
    expect(waiting).toEqual(unsigned);
  });
});

describe("fasting glucose against the adopted range", () => {
  const cases: Array<[number, string, string]> = [
    [1.5, "out_of_range", "prompt_review"],
    [1.6, "out_of_range", "none"],
    [3.5, "out_of_range", "none"],
    [3.99, "out_of_range", "none"],
    [4, "optimal", "none"],
    [5.5, "optimal", "none"],
    [5.6, "optimal", "none"],
    [5.61, "suboptimal", "none"],
    [6.31, "suboptimal", "none"],
    [7, "suboptimal", "none"],
    [7.01, "out_of_range", "none"],
    [8.6, "out_of_range", "none"],
    [8.61, "out_of_range", "prompt_review"],
  ];

  it.each(cases)("%s mmol/L is %s (%s)", (value, status, urgency) => {
    for (const sex of SEXES) {
      const result = evaluateMarker("glucose", value, sex);
      expect(result.status).toBe(status);
      expect(result.urgency).toBe(urgency);
    }
  });

  it("has no suboptimal-low zone, matching the reference product", () => {
    const segments = getMarkerRangeModel("glucose", "female")!.segments;
    const firstInRange = segments.find((s) => s.status !== "out_of_range");
    expect(firstInRange?.status).toBe("optimal");
  });
});

describe("TSH against the adopted range", () => {
  const cases: Array<[number, string]> = [
    [0.1, "out_of_range"],
    [0.39, "out_of_range"],
    [0.4, "suboptimal"],
    [0.45, "suboptimal"],
    [0.5, "optimal"],
    [0.67, "optimal"],
    [2.5, "optimal"],
    [2.51, "suboptimal"],
    [4, "suboptimal"],
    [4.01, "out_of_range"],
    [6.64, "out_of_range"],
    [10, "out_of_range"],
  ];

  it.each(cases)("%s mIU/L is %s", (value, status) => {
    for (const sex of SEXES) {
      expect(evaluateMarker("tsh", value, sex).status).toBe(status);
    }
  });

  it("asks for prompt review only well outside the range", () => {
    // High side: the marker's own critical threshold decides.
    expect(evaluateMarker("tsh", 13.892, "female").urgency).toBe("none");
    expect(evaluateMarker("tsh", 13.9, "female").urgency).toBe("prompt_review");
    // Low side: the stored critical threshold of zero is unusable, so the
    // margin rule applies: 20% below the reference limit of 0.4.
    expect(evaluateMarker("tsh", 0.33, "female").urgency).toBe("none");
    expect(evaluateMarker("tsh", 0.31, "female").urgency).toBe("prompt_review");
  });
});

describe("staff and member views agree on the adopted ranges", () => {
  it("gives the stored-status word that matches the member status", () => {
    const expected: Record<string, string> = {
      optimal: "OPTIMAL",
      suboptimal: "NORMAL",
      out_of_range: "OUT_OF_RANGE",
    };
    const samples: Array<[string, number]> = [
      ["glucose", 3.5],
      ["glucose", 5.6],
      ["glucose", 6.3],
      ["tsh", 0.45],
      ["tsh", 2],
      ["tsh", 6.64],
    ];
    for (const [id, value] of samples) {
      const member = evaluateMarker(id, value, "female");
      expect(member.urgency).toBe("none");
      expect(String(staffStatusForMarker(id, value, "female")).toUpperCase()).toBe(
        expected[member.status]
      );
    }
  });
});

describe("the reference product is never named in the product", () => {
  it("keeps its name out of the range tables and the status engine", () => {
    const files = [
      "src/data/bloodPanelConfig.ts",
      "src/data/biomarkers.ts",
      "src/lib/biomarkers/status/range-sources.ts",
      "src/lib/biomarkers/status/marker-status.ts",
    ];
    for (const file of files) {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      expect(source.toLowerCase()).not.toContain("everlab");
    }
  });
});
