import { describe, expect, it } from "vitest";
import type { PlanTask } from "@/lib/portal/care-journey";
import { orderNextSteps, type NextStepInput } from "@/lib/portal/next-step";
import {
  LEAD_KEYS,
  LEAD_KEY_LABEL,
  OVERRIDE_NOTE_MAX,
  applyLeadOverride,
  cleanOverrideNote,
  matchesLeadKey,
  parseLeadKey,
} from "@/lib/portal/next-step-override";

const task = (id: string, extra: Partial<PlanTask> = {}): PlanTask => ({
  id,
  title: id,
  detail: "",
  href: "/dashboard",
  actionLabel: "Open",
  ...extra,
});

const STEP_TYPES = { "step-insights": "BIOMARKER_INSIGHTS", "step-consult": "DOCTOR_CONSULT" };

const steps = (over: Partial<NextStepInput> = {}) =>
  orderNextSteps({
    journeyTasks: [task("step-insights"), task("step-consult")],
    journeyStepTypes: STEP_TYPES,
    clinicTasks: [task("dexa-book"), task("vo2-review"), task("nutrition-consult-arrange")],
    renewTask: null,
    currentStage: "restore",
    promptReviewCount: 0,
    ...over,
  });

const ids = (value: { lead: { id: string } | null; others: Array<{ id: string }> }) => [
  value.lead?.id ?? null,
  ...value.others.map((item) => item.id),
];

describe("lead keys", () => {
  it("has a staff label for every choice", () => {
    for (const key of LEAD_KEYS) expect(LEAD_KEY_LABEL[key]).toBeTruthy();
  });

  it("parses only the known choices", () => {
    expect(parseLeadKey("DEXA")).toBe("DEXA");
    expect(parseLeadKey(" doctor ")).toBe("DOCTOR");
    expect(parseLeadKey("SUPPLEMENTS")).toBeNull();
    expect(parseLeadKey("")).toBeNull();
    expect(parseLeadKey(42)).toBeNull();
    expect(parseLeadKey(null)).toBeNull();
  });

  it("trims the staff note, cuts it to the limit, and drops an empty one", () => {
    expect(cleanOverrideNote("  Scan before the consult  ")).toBe("Scan before the consult");
    expect(cleanOverrideNote("   ")).toBeNull();
    expect(cleanOverrideNote(undefined)).toBeNull();
    expect(cleanOverrideNote("x".repeat(OVERRIDE_NOTE_MAX + 50))).toHaveLength(OVERRIDE_NOTE_MAX);
  });
});

describe("matchesLeadKey", () => {
  const all = steps();
  const find = (id: string) => [all.lead!, ...all.others].find((item) => item.id === id)!;

  it("matches each choice to the tasks it means", () => {
    expect(matchesLeadKey(find("step-consult"), "DOCTOR")).toBe(true);
    expect(matchesLeadKey(find("step-insights"), "JOURNEY")).toBe(true);
    expect(matchesLeadKey(find("dexa-book"), "DEXA")).toBe(true);
    expect(matchesLeadKey(find("nutrition-consult-arrange"), "NUTRITION")).toBe(true);
    expect(matchesLeadKey(find("dexa-book"), "DOCTOR")).toBe(false);
    expect(matchesLeadKey(find("step-consult"), "DEXA")).toBe(false);
  });

  it("never matches a report that is in review", () => {
    expect(matchesLeadKey(find("vo2-review"), "PHYSICAL")).toBe(false);
  });
});

describe("applyLeadOverride", () => {
  it("changes nothing without an override", () => {
    const base = steps();
    const result = applyLeadOverride(base, null);
    expect(ids(result)).toEqual(ids(base));
    expect(result.overridden).toBe(false);
  });

  it("moves the doctor's choice to the front and keeps every other task in order", () => {
    const base = steps();
    expect(ids(base)).toEqual(["step-consult", "step-insights", "dexa-book", "nutrition-consult-arrange", "vo2-review"]);
    const result = applyLeadOverride(base, "DEXA");
    expect(ids(result)).toEqual(["dexa-book", "step-consult", "step-insights", "nutrition-consult-arrange", "vo2-review"]);
    expect(result.overridden).toBe(true);
  });

  it("marks the lead as the doctor's choice when it already leads", () => {
    const result = applyLeadOverride(steps(), "DOCTOR");
    expect(result.lead?.id).toBe("step-consult");
    expect(result.overridden).toBe(true);
  });

  it("has no effect when the member has no matching task", () => {
    const base = steps();
    const result = applyLeadOverride(base, "RESULTS");
    expect(ids(result)).toEqual(ids(base));
    expect(result.overridden).toBe(false);
  });

  it("does not promote a report in review", () => {
    const result = applyLeadOverride(steps(), "PHYSICAL");
    expect(result.lead?.id).toBe("step-consult");
    expect(result.overridden).toBe(false);
  });

  it("leaves a consultation that can be joined now in front", () => {
    const base = steps({
      journeyTasks: [task("step-insights"), task("step-consult", { bookingId: "b1", video: "ready" })],
    });
    expect(base.lead?.kind).toBe("join");
    const result = applyLeadOverride(base, "DEXA");
    expect(result.lead?.id).toBe("step-consult");
    expect(result.overridden).toBe(false);
  });

  it("never adds or drops a task", () => {
    const base = steps();
    for (const key of LEAD_KEYS) {
      const result = applyLeadOverride(base, key);
      expect([...ids(result)].sort(), key).toEqual([...ids(base)].sort());
    }
  });

  it("copes with an empty list", () => {
    const empty = steps({ journeyTasks: [], clinicTasks: [] });
    expect(applyLeadOverride(empty, "DOCTOR")).toEqual({ lead: null, others: [], overridden: false });
  });
});
