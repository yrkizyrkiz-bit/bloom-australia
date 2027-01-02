import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCheckups, type CheckupResult } from "@/lib/portal/checkups";
import { addMonthsToDayKey, optimisePanel, preventPanel } from "@/lib/portal/journey-panels";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const START = "2026-09-01T00:00:00.000Z";
const blood = (id: string, dateKey: string): CheckupResult => ({ kind: "BLOOD", id, dateKey });

describe("addMonthsToDayKey", () => {
  it("adds whole months and keeps the day", () => {
    expect(addMonthsToDayKey("2026-09-03", 6)).toBe("2027-03-03");
    expect(addMonthsToDayKey("2026-12-15", 6)).toBe("2027-06-15");
  });

  it("uses the last day when the month is shorter", () => {
    expect(addMonthsToDayKey("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonthsToDayKey("2027-08-31", 6)).toBe("2028-02-29");
  });

  it("returns nothing for a value that is not a day", () => {
    expect(addMonthsToDayKey("soon", 6)).toBeNull();
  });
});

describe("optimisePanel", () => {
  it("Health Check: locked, names what 360 adds, and links to it", () => {
    const panel = optimisePanel({ planTier: "HEALTH_CHECK", actionPlanServices: ["Doctor Consult"] })!;
    expect(panel.locked).toBe(true);
    expect(panel.eyebrow).toBe("03 · Optimise · In 360");
    expect(panel.body).toContain("your Restore action plan");
    expect(panel.bullets).toEqual(["Body composition", "Cardio fitness", "Strength and balance"]);
    expect(panel.actions).toEqual([{ label: "See what Sanative 360 adds", href: "/dashboard/services/sanative-360" }]);
  });

  it("360: open, named for the package, and lists what the doctor recommended", () => {
    const panel = optimisePanel({ planTier: "SANATIVE_360", actionPlanServices: ["Nutrition Consult", "Doctor Consult"] })!;
    expect(panel.locked).toBe(false);
    expect(panel.title).toBe("Restore and Optimise action plan");
    expect(panel.bullets).toEqual(["Nutrition Consult", "Doctor Consult"]);
    expect(panel.actions.map((action) => action.label)).toEqual(["Open action plan", "Open goals"]);
  });

  it("360 plus with nothing recommended yet: says the doctor sets it out", () => {
    const panel = optimisePanel({ planTier: "SANATIVE_360_PLUS", actionPlanServices: [] })!;
    expect(panel.title).toBe("Restore, Optimise and Prevent action plan");
    expect(panel.body).toContain("Your doctor sets this out at your consult");
    expect(panel.bullets).toEqual([]);
  });

  it("no package: no panel", () => {
    expect(optimisePanel({ planTier: null, actionPlanServices: [] })).toBeNull();
  });
});

describe("preventPanel", () => {
  it("Health Check: locked, and names the test a recheck would be compared with", () => {
    const checkups = buildCheckups({ planTier: "HEALTH_CHECK", periodStartedAt: START, results: [blood("b1", "2026-09-03")] });
    const panel = preventPanel({ planTier: "HEALTH_CHECK", checkups })!;
    expect(panel.locked).toBe(true);
    expect(panel.title).toBe("See whether it worked");
    expect(panel.body).toMatch(/^A recheck compares new results against .*3 Sept? 2026\. Your Health Check does not include one\./);
    expect(panel.actions).toEqual([{ label: "See your options", href: "/dashboard/services" }]);
  });

  it("Health Check with no blood test yet: does not invent a date", () => {
    const panel = preventPanel({ planTier: "HEALTH_CHECK", checkups: null })!;
    expect(panel.body).toContain("against your first.");
  });

  it("360: the second blood test is around six months after the first", () => {
    const checkups = buildCheckups({ planTier: "SANATIVE_360", periodStartedAt: START, results: [blood("b1", "2026-09-03")] });
    const panel = preventPanel({ planTier: "SANATIVE_360", checkups })!;
    expect(panel.title).toMatch(/^Your second blood test: around .*3 Mar 2027$/);
    expect(panel.body).toContain("your doctor can move the date");
    expect(panel.locked).toBe(true);
    expect(panel.actions).toEqual([{ label: "Compare Sanative 360 plus", href: "/dashboard/services/sanative-360-plus" }]);
  });

  it("360 once the second test is in: shows its real date, without 'around'", () => {
    const checkups = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [blood("b1", "2026-09-03"), blood("b2", "2027-03-20")],
    });
    const panel = preventPanel({ planTier: "SANATIVE_360", checkups })!;
    expect(panel.title).toMatch(/^Your second blood test: .*20 Mar 2027$/);
    expect(panel.title).not.toContain("around");
    expect(panel.body).toContain("Done, and compared with your first");
  });

  it("360 before any blood test: gives no date", () => {
    const panel = preventPanel({ planTier: "SANATIVE_360", checkups: null })!;
    expect(panel.title).toBe("Your second blood test");
  });

  it("360 plus: included, and says what the current check-up is waiting on", () => {
    const checkups = buildCheckups({ planTier: "SANATIVE_360_PLUS", periodStartedAt: START, results: [blood("b1", "2026-09-03")] });
    const panel = preventPanel({ planTier: "SANATIVE_360_PLUS", checkups })!;
    expect(panel.locked).toBe(false);
    expect(panel.eyebrow).toBe("04 · Prevent");
    expect(panel.title).toBe("Next: check-up 1 of 3");
    expect(panel.body).toContain("Still to come: dexa scan, vo2 max test and strength and balance test.");
    expect(panel.body).toContain("Your doctor sets each date.");
    expect(panel.actions).toEqual([{ label: "Trends and compare", href: "/dashboard/reports/trends" }]);
  });

  it("no package: no panel", () => {
    expect(preventPanel({ planTier: null, checkups: null })).toBeNull();
  });
});

describe("Journey concept wiring", () => {
  it("draws care plan steps as plain cards in theme colours, with no coloured fills", () => {
    const frame = read("src/components/portal/journey/JourneyStepFrame.tsx");
    const plain = frame.slice(frame.indexOf("export function plainJourneyCardStyle"), frame.indexOf("export function journeyFieldClass"));
    expect(plain).not.toMatch(/gradient|#[0-9a-fA-F]{3,6}/);
    expect(plain).toContain("border border-foreground bg-card text-foreground");
    expect(plain).toContain("border border-border bg-card text-foreground");
  });

  it("keeps the coloured cards where the loop layout is off", () => {
    const frame = read("src/components/portal/journey/JourneyStepFrame.tsx");
    expect(frame).toContain("plain ? plainJourneyCardStyle(state) : journeyCardStyle(index, state, stepType)");
    expect(frame).toContain("journey-step-card--current");
    const rail = read("src/components/portal/journey/JourneyRail.tsx");
    expect(rail).toContain('{plain ? "Your care plan" : "Your Journey"}');
  });

  it("puts the check-ups inside Prevent, and keeps the goals link for members without an open Optimise panel", () => {
    const journey = read("src/components/portal/timeline/TimelineView.tsx");
    expect(journey).toContain("{showLoop ? <JourneyStagePanels /> : null}");
    expect(journey).toContain('showLoop && (!loop?.planTier || loop.planTier === "HEALTH_CHECK")');
    expect(journey).not.toContain("JourneyCheckups");
    const panels = read("src/components/portal/journey/JourneyStagePanels.tsx");
    expect(panels).toContain('useApi<{ checkups: Checkups }>("/api/portal/checkups")');
    expect(panels).not.toContain("bg-white");
  });
});
