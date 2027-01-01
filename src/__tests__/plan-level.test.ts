import { describe, expect, it } from "vitest";
import {
  PLAN_TIERS,
  higherPlanTier,
  isPlanTier,
  isPlanUpgrade,
  minimumTierForStage,
  planIncludesStage,
  planStages,
  planStartFor,
  planTierFromServiceIds,
  planTierFromText,
  planTierRank,
  resolvePlanLevel,
  type PlanRow,
} from "@/lib/portal/plan-level";

const NOW = new Date("2027-01-15T00:00:00.000Z");
const date = (iso: string) => new Date(iso);

function row(tier: string, startedAt: string, accessEndsAt: string | null, supersededAt: string | null = null): PlanRow {
  return {
    tier,
    startedAt: date(startedAt),
    accessEndsAt: accessEndsAt ? date(accessEndsAt) : null,
    supersededAt: supersededAt ? date(supersededAt) : null,
  };
}

describe("plan tiers", () => {
  it("ranks Health Check, 360, 360 plus in that order", () => {
    expect(PLAN_TIERS).toEqual(["HEALTH_CHECK", "SANATIVE_360", "SANATIVE_360_PLUS"]);
    expect(planTierRank("HEALTH_CHECK")).toBeLessThan(planTierRank("SANATIVE_360"));
    expect(planTierRank("SANATIVE_360")).toBeLessThan(planTierRank("SANATIVE_360_PLUS"));
    expect(higherPlanTier("SANATIVE_360", "HEALTH_CHECK")).toBe("SANATIVE_360");
    expect(higherPlanTier(null, "HEALTH_CHECK")).toBe("HEALTH_CHECK");
    expect(higherPlanTier(null, null)).toBeNull();
  });

  it("only accepts the three stored tier values", () => {
    expect(isPlanTier("SANATIVE_360")).toBe(true);
    expect(isPlanTier("sanative-360")).toBe(false);
    expect(isPlanTier(null)).toBe(false);
  });

  it("treats a move to a higher tier as an upgrade, and a first plan as not one", () => {
    expect(isPlanUpgrade("HEALTH_CHECK", "SANATIVE_360")).toBe(true);
    expect(isPlanUpgrade("SANATIVE_360", "SANATIVE_360_PLUS")).toBe(true);
    expect(isPlanUpgrade("SANATIVE_360", "SANATIVE_360")).toBe(false);
    expect(isPlanUpgrade("SANATIVE_360_PLUS", "HEALTH_CHECK")).toBe(false);
    expect(isPlanUpgrade(null, "SANATIVE_360")).toBe(false);
  });
});

describe("plan tier from a purchase", () => {
  it("reads the package from catalogue ids", () => {
    expect(planTierFromServiceIds(["health-check"])).toBe("HEALTH_CHECK");
    expect(planTierFromServiceIds(["sanative-360"])).toBe("SANATIVE_360");
    expect(planTierFromServiceIds(["sanative-360-plus"])).toBe("SANATIVE_360_PLUS");
  });

  it("takes the highest package and ignores single services", () => {
    expect(planTierFromServiceIds(["dexa-scan", "health-check", "sanative-360"])).toBe("SANATIVE_360");
    expect(planTierFromServiceIds(["dexa-scan", "vo2-max", "doctor-consult"])).toBeNull();
    expect(planTierFromServiceIds([])).toBeNull();
  });
});

describe("plan tier from text", () => {
  it("reads invoice descriptions, testing 360 plus before 360", () => {
    expect(planTierFromText("Sanative 360 plus")).toBe("SANATIVE_360_PLUS");
    expect(planTierFromText("Sanative 360")).toBe("SANATIVE_360");
    expect(planTierFromText("Sanative 360, Nutrition Consult")).toBe("SANATIVE_360");
    expect(planTierFromText("Sanative Health Check")).toBe("HEALTH_CHECK");
    expect(planTierFromText("Sanative Health Check retest")).toBe("HEALTH_CHECK");
    expect(planTierFromText("Sanative Membership renewal")).toBe("HEALTH_CHECK");
  });

  it("reads the COMPLETE_HEALTH entitlement notes", () => {
    expect(planTierFromText("Sanative 360 plus: complete health and performance")).toBe("SANATIVE_360_PLUS");
    expect(planTierFromText("Sanative 360: complete health and performance")).toBe("SANATIVE_360");
  });

  it("returns null for anything that names no package", () => {
    expect(planTierFromText("DEXA Body Composition & Bone Density Scan")).toBeNull();
    expect(planTierFromText("Doctor Consult")).toBeNull();
    expect(planTierFromText("Weight Management membership")).toBeNull();
    expect(planTierFromText("")).toBeNull();
    expect(planTierFromText(null)).toBeNull();
  });
});

describe("stages a plan covers", () => {
  it("adds one stage per tier", () => {
    expect(planStages("HEALTH_CHECK")).toEqual(["discover", "restore"]);
    expect(planStages("SANATIVE_360")).toEqual(["discover", "restore", "optimise"]);
    expect(planStages("SANATIVE_360_PLUS")).toEqual(["discover", "restore", "optimise", "prevent"]);
  });

  it("keeps Prevent for 360 plus alone", () => {
    expect(planIncludesStage("SANATIVE_360", "prevent")).toBe(false);
    expect(planIncludesStage("SANATIVE_360_PLUS", "prevent")).toBe(true);
    expect(planIncludesStage(null, "discover")).toBe(false);
  });

  it("names the lowest plan that unlocks a stage", () => {
    expect(minimumTierForStage("discover")).toBe("HEALTH_CHECK");
    expect(minimumTierForStage("restore")).toBe("HEALTH_CHECK");
    expect(minimumTierForStage("optimise")).toBe("SANATIVE_360");
    expect(minimumTierForStage("prevent")).toBe("SANATIVE_360_PLUS");
  });
});

describe("when a bought plan starts", () => {
  it("starts now for a first purchase", () => {
    expect(planStartFor(date("2028-01-15T00:00:00.000Z"), NOW)).toEqual(NOW);
    expect(planStartFor(null, NOW)).toEqual(NOW);
  });

  it("starts when the current period ends for a renewal bought early", () => {
    // Current period ends 1 Feb 2027; the renewal runs to 1 Feb 2028.
    expect(planStartFor(date("2028-02-01T00:00:00.000Z"), NOW)).toEqual(date("2027-02-01T00:00:00.000Z"));
  });
});

describe("resolvePlanLevel", () => {
  it("returns no plan without an active membership, even with a plan row", () => {
    const level = resolvePlanLevel({
      rows: [row("SANATIVE_360", "2026-06-01T00:00:00.000Z", "2027-06-01T00:00:00.000Z")],
      membershipOwned: false,
      membershipPeriodEnd: date("2027-06-01T00:00:00.000Z"),
      now: NOW,
    });
    expect(level).toEqual({
      tier: null,
      active: false,
      inferred: false,
      startedAt: null,
      endsAt: "2027-06-01T00:00:00.000Z",
    });
  });

  it("infers Health Check for an active member with no plan row", () => {
    const level = resolvePlanLevel({
      rows: [],
      membershipOwned: true,
      membershipPeriodEnd: date("2027-09-03T00:00:00.000Z"),
      now: NOW,
    });
    expect(level.tier).toBe("HEALTH_CHECK");
    expect(level.inferred).toBe(true);
    expect(level.active).toBe(true);
    expect(level.startedAt).toBe("2026-09-03T00:00:00.000Z");
    expect(level.endsAt).toBe("2027-09-03T00:00:00.000Z");
  });

  it("uses the plan row that covers today", () => {
    const level = resolvePlanLevel({
      rows: [row("SANATIVE_360", "2026-09-03T00:00:00.000Z", "2027-09-03T00:00:00.000Z")],
      membershipOwned: true,
      membershipPeriodEnd: date("2027-09-03T00:00:00.000Z"),
      now: NOW,
    });
    expect(level).toEqual({
      tier: "SANATIVE_360",
      active: true,
      inferred: false,
      startedAt: "2026-09-03T00:00:00.000Z",
      endsAt: "2027-09-03T00:00:00.000Z",
    });
  });

  it("takes the highest live row and the earliest start", () => {
    const level = resolvePlanLevel({
      rows: [
        row("HEALTH_CHECK", "2026-09-03T00:00:00.000Z", "2027-09-03T00:00:00.000Z"),
        row("SANATIVE_360", "2026-12-01T00:00:00.000Z", "2027-12-01T00:00:00.000Z"),
      ],
      membershipOwned: true,
      membershipPeriodEnd: date("2027-12-01T00:00:00.000Z"),
      now: NOW,
    });
    expect(level.tier).toBe("SANATIVE_360");
    expect(level.startedAt).toBe("2026-09-03T00:00:00.000Z");
  });

  it("ignores superseded rows, rows not yet started, rows already ended and unknown tiers", () => {
    const level = resolvePlanLevel({
      rows: [
        row("SANATIVE_360_PLUS", "2026-09-03T00:00:00.000Z", "2027-09-03T00:00:00.000Z", "2026-10-01T00:00:00.000Z"),
        row("SANATIVE_360_PLUS", "2027-09-03T00:00:00.000Z", "2028-09-03T00:00:00.000Z"),
        row("SANATIVE_360_PLUS", "2025-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z"),
        row("GOLD", "2026-09-03T00:00:00.000Z", "2027-09-03T00:00:00.000Z"),
        row("HEALTH_CHECK", "2026-09-03T00:00:00.000Z", "2027-09-03T00:00:00.000Z"),
      ],
      membershipOwned: true,
      membershipPeriodEnd: date("2028-09-03T00:00:00.000Z"),
      now: NOW,
    });
    expect(level.tier).toBe("HEALTH_CHECK");
    expect(level.inferred).toBe(false);
  });

  it("keeps a 360 member on 360 after renewing as Health Check before the period ends", () => {
    const level = resolvePlanLevel({
      rows: [
        row("SANATIVE_360", "2026-02-01T00:00:00.000Z", "2027-02-01T00:00:00.000Z"),
        row("HEALTH_CHECK", "2027-02-01T00:00:00.000Z", "2028-02-01T00:00:00.000Z"),
      ],
      membershipOwned: true,
      membershipPeriodEnd: date("2028-02-01T00:00:00.000Z"),
      now: NOW,
    });
    expect(level.tier).toBe("SANATIVE_360");
    const later = resolvePlanLevel({
      rows: [
        row("SANATIVE_360", "2026-02-01T00:00:00.000Z", "2027-02-01T00:00:00.000Z"),
        row("HEALTH_CHECK", "2027-02-01T00:00:00.000Z", "2028-02-01T00:00:00.000Z"),
      ],
      membershipOwned: true,
      membershipPeriodEnd: date("2028-02-01T00:00:00.000Z"),
      now: date("2027-03-01T00:00:00.000Z"),
    });
    expect(later.tier).toBe("HEALTH_CHECK");
  });
});
