import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deriveMembershipEntitlements, type EntitlementRecord } from "@/lib/membership/entitlements";
import { resolveHealthScoreDisplayState } from "@/lib/membership/health-score-display";
import { resolveInsightDisplayState } from "@/lib/membership/insight-display";
import {
  isScopeIncludedForEveryMember,
  SCOPE_KEYS,
  SCOPES_INCLUDED_FOR_EVERY_MEMBER,
} from "@/lib/membership/keys";
import { deriveAccessMembership } from "@/lib/membership/subscription-access";
import type { HealthScore } from "@/types";

/**
 * Health Score is free for every member (owner decision, 11 Dec 2026).
 * Overview used to show it locked while the AI health report quoted an
 * overall score to everyone. These tests pin the single rule both follow.
 */

const WIDE_PANEL = [
  "alt", "ast", "ggt", "alp", "albumin", "bilirubin_total",
  "egfr", "creatinine", "sodium", "potassium",
  "ldl_cholesterol", "hdl_cholesterol", "total_cholesterol", "triglycerides", "crp",
  "glucose", "hba1c", "insulin",
  "tsh", "free_t4",
  "wbc", "hemoglobin", "platelets", "mcv",
].map((biomarkerId) => ({ biomarkerId }));

const NOT_LOCKED = ["ready", "partial", "pending_results"];

function score(overrides: Partial<HealthScore> = {}): HealthScore {
  return {
    overall: 82,
    biologicalAge: null,
    chronologicalAge: null,
    categories: [{ category: "heart", score: 82, optimal: 6, normal: 2, outOfRange: 1 }],
    lastUpdated: "2026-12-01T00:00:00.000Z",
    ...overrides,
  } as HealthScore;
}

describe("Health Score is included for every member", () => {
  it("is the only scope given to everyone", () => {
    expect(SCOPES_INCLUDED_FOR_EVERY_MEMBER).toEqual(["HEALTH_SCORE"]);
    for (const key of SCOPE_KEYS) {
      expect(isScopeIncludedForEveryMember(key)).toBe(key === "HEALTH_SCORE");
    }
  });

  it("is entitled and ready for a member who bought nothing but has results", () => {
    const derived = deriveMembershipEntitlements({ entitlements: [], biomarkerResults: WIDE_PANEL });
    expect(derived.scopes.HEALTH_SCORE.hasEntitlement).toBe(true);
    expect(derived.scopes.HEALTH_SCORE.state).toBe("ready");
    expect(derived.healthScore.readyCategoryCount).toBeGreaterThanOrEqual(4);
  });

  it("is never locked or inactive, whatever the stored purchase says", () => {
    const cases: EntitlementRecord[][] = [
      [],
      [{ type: "SCOPE", key: "HEALTH_SCORE", status: "INACTIVE" }],
      [{ type: "SCOPE", key: "HEALTH_SCORE", status: "PENDING" }],
      [{ type: "SCOPE", key: "HEALTH_SCORE", status: "ACTIVE" }],
      [{ type: "PROGRAM", key: "WEIGHT_MANAGEMENT", status: "ACTIVE" }],
    ];
    for (const entitlements of cases) {
      for (const biomarkerResults of [[], WIDE_PANEL.slice(0, 3), WIDE_PANEL]) {
        const withReadiness = deriveMembershipEntitlements({ entitlements, biomarkerResults });
        expect(withReadiness.scopes.HEALTH_SCORE.hasEntitlement).toBe(true);
        expect(NOT_LOCKED).toContain(withReadiness.scopes.HEALTH_SCORE.state);
      }
      const access = deriveAccessMembership(entitlements);
      expect(access.scopes.HEALTH_SCORE.hasEntitlement).toBe(true);
      expect(access.scopes.HEALTH_SCORE.state).toBe("ready");
    }
  });

  it("is not offered as an upgrade", () => {
    const access = deriveAccessMembership([]);
    expect(access.upgradeOpportunities.map((item) => item.key)).not.toContain("HEALTH_SCORE");
    const withReadiness = deriveMembershipEntitlements({ entitlements: [], biomarkerResults: WIDE_PANEL });
    expect(withReadiness.upgradeOpportunities.map((item) => item.key)).not.toContain("HEALTH_SCORE");
  });

  it("leaves the paid scopes locked for a member who bought nothing", () => {
    const access = deriveAccessMembership([]);
    const withReadiness = deriveMembershipEntitlements({ entitlements: [], biomarkerResults: WIDE_PANEL });
    for (const key of ["ORGAN_CARE", "BIOLOGICAL_CLOCK", "PROGRAM_ESSENTIAL", "COMPLETE_HEALTH", "MEMBERSHIP"] as const) {
      expect(access.scopes[key].hasEntitlement).toBe(false);
      expect(access.scopes[key].state).toBe("locked_upgrade");
      expect(withReadiness.scopes[key].hasEntitlement).toBe(false);
      expect(withReadiness.scopes[key].state).toBe("locked_upgrade");
    }
    for (const area of Object.values(withReadiness.organCare)) {
      expect(area.state).toBe("locked_upgrade");
    }
  });

  it("still honours a lapsed purchase for the scopes that are paid", () => {
    const entitlements: EntitlementRecord[] = [
      { type: "SCOPE", key: "BIOLOGICAL_CLOCK", status: "INACTIVE" },
      { type: "SCOPE", key: "HEALTH_SCORE", status: "INACTIVE" },
    ];
    const access = deriveAccessMembership(entitlements);
    expect(access.scopes.BIOLOGICAL_CLOCK.state).toBe("inactive");
    expect(access.scopes.BIOLOGICAL_CLOCK.hasEntitlement).toBe(false);
    expect(access.scopes.HEALTH_SCORE.state).toBe("ready");
  });
});

describe("Overview Health Score card", () => {
  it("shows the score to a member who bought nothing", () => {
    const scope = deriveAccessMembership([]).scopes.HEALTH_SCORE;
    const insight = resolveInsightDisplayState(scope, true);
    expect(insight).toBeNull();
    expect(resolveHealthScoreDisplayState(score(), insight)).toBeNull();
  });

  it("never renders a locked or inactive state, even if one is passed in", () => {
    expect(resolveHealthScoreDisplayState(score(), "locked_upgrade")).toBeNull();
    expect(resolveHealthScoreDisplayState(score(), "inactive")).toBeNull();
    expect(resolveHealthScoreDisplayState(score(), "ready")).toBeNull();
    expect(resolveHealthScoreDisplayState(score(), null)).toBeNull();
    expect(resolveHealthScoreDisplayState(score(), undefined)).toBeNull();
  });

  it("waits for results instead of showing a zero", () => {
    const empty = score({ overall: 0, categories: [] });
    for (const state of ["locked_upgrade", "inactive", "ready", "partial", "pending_results", null] as const) {
      expect(resolveHealthScoreDisplayState(empty, state)).toBe("pending_results");
    }
  });

  it("holds the number back only when coverage is too thin or results are pending", () => {
    expect(resolveHealthScoreDisplayState(score(), "partial")).toBe("partial");
    expect(resolveHealthScoreDisplayState(score(), "pending_results")).toBe("pending_results");
  });

  it("has no unlock or upgrade wording left in the card", () => {
    const source = readFileSync(
      join(process.cwd(), "src/components/dashboard/HealthScoreCard.tsx"),
      "utf8"
    );
    expect(source).toContain("resolveHealthScoreDisplayState(healthScore, insightState)");
    expect(source).not.toMatch(/locked_upgrade/);
    expect(source).not.toMatch(/unlock/i);
    expect(source).not.toMatch(/\bLock\b/);
    expect(source).not.toMatch(/View options/);
    expect(source).not.toMatch(/Complete Health plan/);
  });
});
