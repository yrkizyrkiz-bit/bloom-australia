import { describe, expect, it } from "vitest";
import type { DexaFacts } from "@/lib/dexa/interpret-types";
import { sanitizeDexaNarrative, verifyDexaNarrative } from "@/lib/dexa/interpret-verify";

const facts: DexaFacts = {
  scanDate: "2024-12-10",
  ageYears: 73,
  sex: "female",
  ethnicity: "White",
  ethnicityNote: null,
  measures: [
    {
      id: "dexa:fatMassIndex",
      category: "metabolic",
      label: "Fat mass / height² (FMI)",
      display: "7.31",
      unit: "kg/m²",
      status: "suboptimal",
      badge: "Suboptimal",
      percentile: 8.6,
      zScore: -1.366,
      concern: "Fat for your age, sex and ethnicity sits below the published NHANES middle.",
    },
    {
      id: "dexa:totalBmd",
      category: "bone",
      label: "Total body bone mineral density",
      display: "0.995",
      unit: "g/cm²",
      status: "optimal",
      badge: "Optimal",
      percentile: 52.5,
      zScore: 0.063,
      concern: null,
    },
  ],
  background: { healthGoals: null, healthConcerns: null, conditions: null },
  blood: [],
  vald: [],
  vo2: [],
};

describe("DEXA narrative verify", () => {
  it("accepts a facts-only reading", () => {
    const { narrative, flags: sanitizeFlags } = sanitizeDexaNarrative(
      {
        headline: "Fat mass sits below the NHANES middle for your age; bone density on this pass is typical.",
        sections: [
          {
            category: "metabolic",
            title: "Fat mass",
            body: "Fat mass / height² (FMI) was 7.31 kg/m², marked Suboptimal on the NHANES curve (about the 9th percentile).",
            metricIds: ["dexa:fatMassIndex"],
          },
          {
            category: "bone",
            title: "Bone",
            body: "Total body bone mineral density was 0.995 g/cm², Optimal for age on NHANES. This whole-body figure is not a diagnosis of osteoporosis.",
            metricIds: ["dexa:totalBmd"],
          },
        ],
        raise: ["Ask your practitioner about fat mass sitting below the NHANES middle for your age."],
        limitations: ["A whole-body bone figure cannot diagnose or clear osteoporosis at the hip or spine."],
      },
      facts
    );
    const flags = [...sanitizeFlags, ...verifyDexaNarrative(narrative, facts)];
    expect(flags.filter((f) => f.kind === "diagnosis" || f.kind === "number")).toEqual([]);
  });

  it("rejects diagnosis language and invented numbers", () => {
    const { narrative } = sanitizeDexaNarrative(
      {
        headline: "Overview",
        sections: [
          {
            category: "bone",
            title: "Bone",
            body: "You have osteoporosis. Density was 1.55 g/cm².",
            metricIds: ["dexa:totalBmd"],
          },
        ],
        raise: [],
        limitations: [],
      },
      facts
    );
    const flags = verifyDexaNarrative(narrative, facts);
    expect(flags.some((f) => f.kind === "diagnosis")).toBe(true);
    expect(flags.some((f) => f.kind === "number")).toBe(true);
  });

  it("rejects citing a missing blood source", () => {
    const { narrative } = sanitizeDexaNarrative(
      {
        headline: "Overview",
        sections: [
          {
            category: "metabolic",
            title: "Metabolic",
            body: "Your blood lipids sit next to visceral fat on this scan.",
            metricIds: ["dexa:fatMassIndex"],
          },
        ],
        raise: [],
        limitations: [],
      },
      facts
    );
    expect(verifyDexaNarrative(narrative, facts).some((f) => f.kind === "missing_source")).toBe(true);
  });

  it("rejects treating Optimal low fat as a concern", () => {
    const optimalFat: typeof facts = {
      ...facts,
      measures: [
        {
          ...facts.measures[0],
          status: "optimal",
          badge: "Optimal",
          percentile: 8.6,
          zScore: -1.366,
          concern: null,
        },
        facts.measures[1],
      ],
    };
    const { narrative } = sanitizeDexaNarrative(
      {
        headline: "Overview",
        sections: [
          {
            category: "metabolic",
            title: "Fat",
            body: "Fat mass / height² (FMI) was 7.31 kg/m² and is too low for your age; this deficiency needs raising.",
            metricIds: ["dexa:fatMassIndex"],
          },
        ],
        raise: [],
        limitations: [],
      },
      optimalFat
    );
    expect(verifyDexaNarrative(narrative, optimalFat).some((f) => f.kind === "status")).toBe(true);
  });
});
