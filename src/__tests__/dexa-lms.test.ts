import { describe, expect, it } from "vitest";
import {
  interpolateLms,
  lookupLms,
  lmsRangeSegments,
  lmsValueAtZ,
  lmsZScore,
  mapNhanesEthnicity,
  percentileFromZ,
  statusFromZ,
} from "@/lib/dexa/lms";

describe("NHANES LMS engine", () => {
  it("maps ethnicity with a White fallback", () => {
    expect(mapNhanesEthnicity("Black / African American").ethnicity).toBe("black");
    expect(mapNhanesEthnicity("Mexican-American").ethnicity).toBe("mexican_american");
    expect(mapNhanesEthnicity("White").matched).toBe(true);
    expect(mapNhanesEthnicity("East Asian")).toEqual({
      ethnicity: "white",
      matched: false,
      label: "White",
    });
    expect(mapNhanesEthnicity(null).matched).toBe(false);
  });

  it("gives z ≈ 0 at the published median", () => {
    const params = interpolateLms("fatMassIndex", "female", "white", 70);
    expect(params).not.toBeNull();
    const z = lmsZScore(params!.M, params!.L, params!.M, params!.sigma);
    expect(z).toBeCloseTo(0, 10);
    expect(percentileFromZ(z!)).toBeCloseTo(50, 5);
  });

  it("interpolates between age knots", () => {
    const at70 = interpolateLms("percentFat", "female", "white", 70)!;
    const at75 = interpolateLms("percentFat", "female", "white", 75)!;
    const at72 = interpolateLms("percentFat", "female", "white", 72.5)!;
    expect(at72.M).toBeCloseTo((at70.M + at75.M) / 2, 6);
  });

  it("bands status with direction (low fat good; low lean bad)", () => {
    expect(statusFromZ(-1.5, "adiposity")).toBe("optimal");
    expect(statusFromZ(0.5, "adiposity")).toBe("optimal");
    expect(statusFromZ(1.1, "adiposity")).toBe("suboptimal");
    expect(statusFromZ(1.646, "adiposity")).toBe("out_of_range");
    expect(statusFromZ(1.5, "lean")).toBe("optimal");
    expect(statusFromZ(-1.1, "lean")).toBe("suboptimal");
    expect(statusFromZ(-1.646, "lean")).toBe("out_of_range");
  });

  it("grades a female age-73 White sample on FMI and ALMI", () => {
    const fmi = lookupLms({
      measureId: "fatMassIndex",
      value: 7.31,
      sex: "female",
      ageYears: 73,
      ethnicityText: "White",
    });
    // Below the NHANES middle for fat → Optimal (higher fat is what flags).
    expect(fmi?.status).toBe("optimal");
    expect(fmi?.zScore).toBeLessThan(-1);
    expect(fmi?.ethnicityMatched).toBe(true);

    const almi = lookupLms({
      measureId: "appendicularLeanIndex",
      value: 6.6,
      sex: "female",
      ageYears: 73,
      ethnicityText: "Caucasian",
    });
    expect(almi?.status).toBe("optimal");
    expect(almi?.percentile).toBeGreaterThan(40);
    expect(almi?.percentile).toBeLessThan(65);
  });

  it("builds ordered range-bar segments from |z| cut-offs", () => {
    const params = interpolateLms("fatMassIndex", "female", "white", 70)!;
    const atNeg1 = lmsValueAtZ(-1, params.L, params.M, params.sigma)!;
    expect(lmsZScore(atNeg1, params.L, params.M, params.sigma)).toBeCloseTo(-1, 5);
    const adiposity = lmsRangeSegments(params.L, params.M, params.sigma, "adiposity");
    expect(adiposity.map((s) => s.status)).toEqual(["optimal", "suboptimal", "out_of_range"]);
    const lean = lmsRangeSegments(params.L, params.M, params.sigma, "lean");
    expect(lean.map((s) => s.status)).toEqual(["out_of_range", "suboptimal", "optimal"]);
    expect(lookupLms({
      measureId: "percentFat",
      value: 32.7,
      sex: "female",
      ageYears: 73,
      ethnicityText: "White",
    })?.segments.length).toBeGreaterThan(0);
  });

  it("notes when ethnicity is unmatched", () => {
    const result = lookupLms({
      measureId: "totalBmd",
      value: 0.995,
      sex: "female",
      ageYears: 73,
      ethnicityText: "South Asian",
    });
    expect(result?.ethnicityMatched).toBe(false);
    expect(result?.note).toMatch(/not matched/);
    expect(result?.note).toMatch(/diagnose osteoporosis/i);
  });
});
