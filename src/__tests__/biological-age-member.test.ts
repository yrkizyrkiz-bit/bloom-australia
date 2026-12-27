import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { calculateBiologicalAge, mapBiomarkerResultsToInput } from "@/lib/biological-age";
import {
  biologicalAgeForOverview,
  chronologicalAgeFrom,
  computeMemberBiologicalAge,
  latestValuePerBiomarker,
} from "@/lib/biological-age-member";
import { biologicalAgeCardState } from "@/lib/membership/health-score-display";

/**
 * Overview and the Biological Age page must show the same age. Overview used
 * to read a saved snapshot that only existed after the member had opened the
 * Biological Age page, so a new member saw an empty card reading
 * "0 years older than your chronological age of".
 */

const NOW = new Date("2026-12-11T12:00:00.000Z");
const DOB = "1986-04-12T00:00:00.000Z";

const PANEL = [
  { biomarkerId: "albumin", value: 41.1 },
  { biomarkerId: "creatinine", value: 69.3 },
  { biomarkerId: "glucose", value: 6.31 },
  { biomarkerId: "crp", value: 1.62 },
  { biomarkerId: "lymphocyte_percent", value: 37.7 },
  { biomarkerId: "mcv", value: 90.8 },
  { biomarkerId: "rdw", value: 12.8 },
  { biomarkerId: "alp", value: 73.2 },
  { biomarkerId: "wbc", value: 7.55 },
];
const rows = (testedAt: string, panel = PANEL) => panel.map((row) => ({ ...row, testedAt }));

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

let logSpy: ReturnType<typeof vi.spyOn>;
beforeAll(() => {
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(() => logSpy.mockRestore());

describe("chronological age", () => {
  it("counts whole years to today", () => {
    expect(chronologicalAgeFrom(DOB, NOW)).toBe(40);
    expect(chronologicalAgeFrom(new Date(DOB), NOW)).toBe(40);
    expect(chronologicalAgeFrom("1986-12-12T00:00:00.000Z", NOW)).toBe(39);
  });

  it("is null without a usable date of birth", () => {
    for (const value of [null, undefined, "", "not a date", "2030-01-01T00:00:00.000Z"]) {
      expect(chronologicalAgeFrom(value, NOW)).toBeNull();
    }
  });
});

describe("latest value per marker", () => {
  it("takes the newest result for each marker, whatever order rows arrive in", () => {
    const mixed = [
      { biomarkerId: "glucose", value: 4.05, testedAt: "2026-06-16T00:00:00.000Z" },
      { biomarkerId: "crp", value: 1.62, testedAt: "2026-11-24T00:00:00.000Z" },
      { biomarkerId: "glucose", value: 6.31, testedAt: "2026-11-24T00:00:00.000Z" },
      { biomarkerId: "crp", value: 5.94, testedAt: "2026-06-16T00:00:00.000Z" },
      { biomarkerId: "albumin", value: 39.3, testedAt: "2026-06-16T00:00:00.000Z" },
    ];
    const latest = Object.fromEntries(latestValuePerBiomarker(mixed).map((r) => [r.biomarkerId, r.value]));
    expect(latest).toEqual({ glucose: 6.31, crp: 1.62, albumin: 39.3 });
    const reversed = Object.fromEntries(
      latestValuePerBiomarker([...mixed].reverse()).map((r) => [r.biomarkerId, r.value])
    );
    expect(reversed).toEqual(latest);
  });

  it("keeps a marker that was only on an earlier panel", () => {
    const latest = latestValuePerBiomarker([
      ...rows("2026-11-24T00:00:00.000Z", PANEL.slice(0, 3)),
      ...rows("2026-06-16T00:00:00.000Z"),
    ]);
    expect(latest).toHaveLength(PANEL.length);
  });

  it("ignores rows without a real value or date", () => {
    expect(
      latestValuePerBiomarker([
        { biomarkerId: "glucose", value: Number.NaN, testedAt: "2026-11-24T00:00:00.000Z" },
        { biomarkerId: "crp", value: 1.6, testedAt: "nonsense" },
      ])
    ).toEqual([]);
  });
});

describe("member biological age", () => {
  it("is the library calculation on the newest value of each marker", () => {
    const computed = computeMemberBiologicalAge({
      dateOfBirth: DOB,
      gender: "FEMALE",
      results: [...rows("2026-06-16T00:00:00.000Z", PANEL.map((r) => ({ ...r, value: r.value * 0.9 }))), ...rows("2026-11-24T00:00:00.000Z")],
      now: NOW,
    });
    const direct = calculateBiologicalAge({
      chronologicalAge: 40,
      gender: "female",
      biomarkers: mapBiomarkerResultsToInput(PANEL),
    });
    expect(computed).not.toBeNull();
    expect(computed!.chronologicalAge).toBe(40);
    expect(computed!.result.biologicalAge).toBe(direct.biologicalAge);
    expect(computed!.result.phenotypicAge).toBe(direct.phenotypicAge);
  });

  it("treats anything other than FEMALE as male, as the Biological Age page always has", () => {
    const base = { dateOfBirth: DOB, results: rows("2026-11-24T00:00:00.000Z"), now: NOW };
    const male = calculateBiologicalAge({ chronologicalAge: 40, gender: "male", biomarkers: mapBiomarkerResultsToInput(PANEL) });
    const female = calculateBiologicalAge({ chronologicalAge: 40, gender: "female", biomarkers: mapBiomarkerResultsToInput(PANEL) });
    for (const gender of ["MALE", "male", "OTHER", "PREFER_NOT_TO_SAY", null, undefined]) {
      expect(computeMemberBiologicalAge({ ...base, gender })!.result.biologicalAge).toBe(male.biologicalAge);
    }
    for (const gender of ["FEMALE", "female"]) {
      expect(computeMemberBiologicalAge({ ...base, gender })!.result.biologicalAge).toBe(female.biologicalAge);
    }
  });

  it("is null without a date of birth or without results", () => {
    expect(
      computeMemberBiologicalAge({ dateOfBirth: null, gender: "FEMALE", results: rows("2026-11-24T00:00:00.000Z"), now: NOW })
    ).toBeNull();
    expect(computeMemberBiologicalAge({ dateOfBirth: DOB, gender: "FEMALE", results: [], now: NOW })).toBeNull();
  });

  it("gives Overview whole numbers, and nothing when there is no age", () => {
    const computed = computeMemberBiologicalAge({
      dateOfBirth: DOB,
      gender: "FEMALE",
      results: rows("2026-11-24T00:00:00.000Z"),
      now: NOW,
    });
    const overview = biologicalAgeForOverview(computed);
    expect(overview).toEqual({
      biologicalAge: Math.round(computed!.result.biologicalAge),
      chronologicalAge: 40,
    });
    expect(Number.isInteger(overview!.biologicalAge)).toBe(true);
    expect(biologicalAgeForOverview(null)).toBeNull();
  });
});

describe("Overview Biological Age card", () => {
  it("shows the age when there is one", () => {
    expect(biologicalAgeCardState({ biologicalAge: 36, chronologicalAge: 40 }, null)).toBeNull();
    expect(biologicalAgeCardState({ biologicalAge: 36, chronologicalAge: 40 }, "ready")).toBeNull();
    expect(biologicalAgeCardState({ biologicalAge: 36, chronologicalAge: 40 }, undefined)).toBeNull();
  });

  it("never draws the card around a missing number", () => {
    const missing = [
      { biologicalAge: null, chronologicalAge: null },
      { biologicalAge: null, chronologicalAge: 40 },
      { biologicalAge: 36, chronologicalAge: null },
      { biologicalAge: 0, chronologicalAge: 40 },
      { biologicalAge: Number.NaN, chronologicalAge: 40 },
    ] as Array<Parameters<typeof biologicalAgeCardState>[0]>;
    for (const healthScore of missing) {
      expect(biologicalAgeCardState(healthScore, null)).toBe("partial");
      expect(biologicalAgeCardState(healthScore, "ready")).toBe("partial");
    }
  });

  it("keeps the portal's own state when it has one", () => {
    for (const state of ["locked_upgrade", "inactive", "pending_results", "partial"] as const) {
      expect(biologicalAgeCardState({ biologicalAge: 36, chronologicalAge: 40 }, state)).toBe(state);
      expect(biologicalAgeCardState({ biologicalAge: null, chronologicalAge: null }, state)).toBe(state);
    }
  });
});

describe("one source for biological age", () => {
  it("Overview's API and the Biological Age API both use the shared calculation", () => {
    const stats = read("src/lib/dashboard/member-dashboard-stats.ts");
    expect(stats).toContain("computeMemberBiologicalAge(");
    expect(stats).toContain("biologicalAgeForOverview(");
    expect(read("src/app/api/dashboard/stats/route.ts")).toContain("buildMemberDashboardStats");
    expect(read("src/app/api/portal/home/route.ts")).toContain("buildMemberDashboardStats");
    // The saved snapshot is not what Overview shows any more.
    expect(stats).not.toMatch(/latestHealthScore\?\.biologicalAge/);
    expect(stats).not.toMatch(/savedBiologicalAge/);

    const page = read("src/app/api/biological-age/route.ts");
    const getHandler = page.slice(page.indexOf("export async function GET"), page.indexOf("export async function POST"));
    expect(getHandler).toContain("computeMemberBiologicalAge(");
    expect(getHandler).not.toContain("calculateBiologicalAge(");
  });

  it("the Overview page does not fall back to the saved snapshot", () => {
    const overview = read("src/app/dashboard/page.tsx");
    expect(overview).not.toMatch(/hs\.biologicalAge/);
    expect(overview).not.toMatch(/hs\.chronologicalAge/);
  });

  it("the card decides what to show through the shared state function", () => {
    const card = read("src/components/dashboard/BiologicalAgeCard.tsx");
    expect(card).toContain("biologicalAgeCardState(healthScore, portalState)");
  });

  it("the Biological Age page words the difference without a minus sign", () => {
    const page = read("src/app/dashboard/biological-age/page.tsx");
    expect(page).toContain("Math.abs(Math.round(bioAgeData.ageDifference))");
    expect(page).not.toContain('{bioAgeData.ageDifference > 0 ? "+" : ""}{Math.round(bioAgeData.ageDifference)} years');
  });
});

describe("other walkthrough fixes", () => {
  it("the Biomarkers page omits the panel count, range, and unit labels", () => {
    const page = read("src/app/dashboard/health/biomarkers/page.tsx");
    expect(page).not.toContain("Showing {shownBiomarkerCount} of {counts.totalInPanel} biomarkers");
    expect(page).not.toContain("Australian SI units");
    expect(page).not.toContain("Female'} ranges");
    expect(page).not.toContain("Male' : 'Female'} ranges");
    expect(page).toContain('data-biomarker-search="mobile"');
    expect(page).toContain('className="sm:hidden"');
    expect(page).toContain('data-biomarker-search="desktop"');
  });

  it("the liver page only says every marker is healthy when every marker is optimal", () => {
    const page = read("src/app/dashboard/health/organs/liver/page.tsx");
    expect(page).toContain("sharedLiver.normal === 0 && sharedLiver.outOfRange === 0");
    expect(page).toMatch(/everyLiverMarkerOptimal\s*\?\s*"Excellent liver function\. All markers within healthy ranges\."/);
  });
});
