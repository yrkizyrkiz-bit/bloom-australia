/**
 * Health background prefill and save rules.
 * Quiz snapshots are copied once. They are not the record Settings edits.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildHealthBackgroundPrefill,
  declarationProgress,
  healthBackgroundChanged,
  parseHealthBackgroundPatch,
  parseHealthBackgroundTab,
} from "@/lib/portal/health-background";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("settings tabs", () => {
  it("only accepts the six settings tabs", () => {
    expect(parseHealthBackgroundTab("health")).toBe("health");
    expect(parseHealthBackgroundTab("wearables")).toBe("wearables");
    expect(parseHealthBackgroundTab("billing")).toBe("billing");
    expect(parseHealthBackgroundTab(null)).toBe("general");
    expect(parseHealthBackgroundTab("admin")).toBe("general");
    expect(parseHealthBackgroundTab("../health")).toBe("general");
  });
});

describe("prefill from quiz snapshots", () => {
  it("copies ethnicity, conditions, medications and goals, and leaves the gaps empty", () => {
    const prefill = buildHealthBackgroundPrefill([
      {
        label: "weight management quiz",
        data: {
          ethnicity: "East Asian",
          metabolicConditions: ["Type 2 diabetes"],
          seriousConditions: ["None of these apply"],
          currentMedications: ["Metformin or other diabetes medications", "None of the above"],
          motivations: ["health", "energy"],
          otherGoals: ["Sleep better"],
        },
      },
    ]);

    expect(prefill.sources).toEqual(["weight management quiz"]);
    expect(prefill.record.ethnicity).toBe("East Asian");
    expect(prefill.record.conditions).toBe(true);
    expect(prefill.record.conditionsDetails).toBe("Type 2 diabetes");
    expect(prefill.record.medications).toBe(true);
    expect(prefill.record.medicationsDetails).toContain("Metformin");
    expect(prefill.record.medicationsDetails).not.toContain("None of the above");
    expect(prefill.record.healthGoals).toBe("Improve overall health; Have more energy; Sleep better");
    expect(prefill.record.countryOfBirth).toBeNull();
    expect(prefill.record.occupation).toBeNull();
    expect(prefill.record.allergies).toBeNull();
    expect(prefill.record.specialistCare).toBeNull();
    expect(prefill.record.otherNames).toBeNull();
    expect(prefill.record.emergencyName).toBeNull();
  });

  it("records a no when the quiz only says none", () => {
    const prefill = buildHealthBackgroundPrefill([
      {
        label: "weight management quiz",
        data: { currentMedications: ["None of the above"] },
      },
    ]);
    expect(prefill.record.medications).toBe(false);
    expect(prefill.record.medicationsDetails).toBeNull();
  });

  it("uses a later quiz only for fields the first one did not answer", () => {
    const prefill = buildHealthBackgroundPrefill([
      {
        label: "weight management quiz",
        data: { ethnicity: "European", medicalConditions: ["Asthma"] },
      },
      {
        label: "womens quiz",
        data: {
          ethnicity: "Should not replace",
          familyHistory: ["Mother: type 2 diabetes"],
          primaryGoal: ["Fatigue", "Weight issues"],
        },
      },
    ]);
    expect(prefill.record.ethnicity).toBe("European");
    expect(prefill.record.conditionsDetails).toBe("Asthma");
    expect(prefill.record.familyHistory).toBe(true);
    expect(prefill.record.familyHistoryDetails).toBe("Mother: type 2 diabetes");
    expect(prefill.record.healthConcerns).toBe("Fatigue; Weight issues");
    expect(prefill.sources).toEqual(["weight management quiz", "womens quiz"]);
  });

  it("treats a plain yes or no family-history answer as the declaration, not the details", () => {
    expect(
      buildHealthBackgroundPrefill([{ label: "hair quiz", data: { familyHistory: "Yes" } }]).record
        .familyHistory
    ).toBe(true);
    expect(
      buildHealthBackgroundPrefill([{ label: "hair quiz", data: { familyHistory: "Yes" } }]).record
        .familyHistoryDetails
    ).toBeNull();
    expect(
      buildHealthBackgroundPrefill([{ label: "hair quiz", data: { familyHistory: "No" } }]).record
        .familyHistory
    ).toBe(false);
  });

  it("is empty when the quizzes have nothing usable", () => {
    const prefill = buildHealthBackgroundPrefill([
      { label: "weight management quiz", data: { height: "170" } },
      { label: "broken", data: "not-an-object" },
    ]);
    expect(prefill.sources).toEqual([]);
    expect(prefill.record.prefilledFrom).toBeNull();
    expect(declarationProgress(prefill.record)).toEqual({ answered: 0, total: 6, complete: false });
  });
});

describe("saving", () => {
  it("accepts a declaration and clears details when the answer is no", () => {
    const parsed = parseHealthBackgroundPatch({
      ethnicity: "  East Asian  ",
      allergies: false,
      allergiesDetails: "Should be dropped",
      conditions: true,
      conditionsDetails: "Asthma",
      medications: false,
      specialistCare: false,
      familyHistory: false,
      otherNames: true,
      otherNamesDetails: "Former name",
      emergencyPhone: "0412 000 000",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.record.ethnicity).toBe("East Asian");
    expect(parsed.record.allergiesDetails).toBeNull();
    expect(parsed.record.conditionsDetails).toBe("Asthma");
    expect(parsed.record.otherNamesDetails).toBe("Former name");
    expect(declarationProgress(parsed.record).complete).toBe(true);
  });

  it("rejects a non-boolean answer and ignores unchanged bookkeeping", () => {
    expect(parseHealthBackgroundPatch({ allergies: "yes" })).toEqual({
      ok: false,
      error: "allergies must be yes or no",
    });
    expect(parseHealthBackgroundPatch("nope")).toEqual({ ok: false, error: "Nothing to save" });
    const parsed = parseHealthBackgroundPatch({ ethnicity: "European" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(healthBackgroundChanged(parsed.record, { ...parsed.record, prefilledFrom: "quiz" })).toBe(
      false
    );
    expect(healthBackgroundChanged(parsed.record, { ...parsed.record, occupation: "Teacher" })).toBe(
      true
    );
  });
});

describe("quiz tables stay read-only", () => {
  it("the background service never updates a quiz, an intake or the heart-risk profile", () => {
    const service = read("src/lib/portal/health-background-service.ts");
    expect(service).toContain("weightManagementIntake.findFirst");
    expect(service).toContain("portalQuizSubmission.findMany");
    expect(service).not.toMatch(/weightManagementIntake\.(update|create|delete|upsert)/);
    expect(service).not.toMatch(/portalQuizSubmission\.(update|create|delete|upsert)/);
    expect(service).not.toMatch(/programMember\.(update|create|delete|upsert)/);
    expect(service).not.toMatch(/healthProfile\.(update|create|delete|upsert)/);
    expect(service).toContain("memberHealthBackground");
  });
});
