import { describe, expect, it } from "vitest";
import {
  CHECKUP_TEMPLATE,
  buildCheckups,
  checkupSummaryLine,
  moveTargets,
  parseMoveTarget,
  type CheckupResult,
  type CheckupResultKind,
} from "@/lib/portal/checkups";

const START = "2027-01-01T00:00:00.000Z";
const r = (kind: CheckupResultKind, id: string, dateKey: string, boughtSeparately = false): CheckupResult => ({
  kind,
  id,
  dateKey,
  boughtSeparately,
});
const filed = (value: ReturnType<typeof buildCheckups>) =>
  value.checkups.map((checkup) => checkup.parts.map((part) => part.result?.id ?? "-").join(","));

describe("what each package includes", () => {
  it("matches the plans", () => {
    const count = (tier: keyof typeof CHECKUP_TEMPLATE, kind: CheckupResultKind) =>
      CHECKUP_TEMPLATE[tier].flat().filter((item) => item === kind).length;
    expect(CHECKUP_TEMPLATE.HEALTH_CHECK).toEqual([["BLOOD"]]);
    expect([count("SANATIVE_360", "BLOOD"), count("SANATIVE_360", "DEXA"), count("SANATIVE_360", "VO2"), count("SANATIVE_360", "VALD")]).toEqual([2, 1, 1, 1]);
    expect([
      count("SANATIVE_360_PLUS", "BLOOD"),
      count("SANATIVE_360_PLUS", "DEXA"),
      count("SANATIVE_360_PLUS", "VO2"),
      count("SANATIVE_360_PLUS", "VALD"),
    ]).toEqual([3, 3, 2, 2]);
  });
});

describe("buildCheckups", () => {
  it("Health Check: one check-up, complete once blood is in", () => {
    const empty = buildCheckups({ planTier: "HEALTH_CHECK", periodStartedAt: START, results: [] });
    expect(empty.checkups).toHaveLength(1);
    expect(empty.checkups[0]).toMatchObject({ label: "Check-up 1 of 1", state: "not_started", waitingOn: ["Blood test"] });
    expect(empty.currentNumber).toBe(1);

    const done = buildCheckups({ planTier: "HEALTH_CHECK", periodStartedAt: START, results: [r("BLOOD", "b1", "2027-01-10")] });
    expect(done.checkups[0]).toMatchObject({ state: "complete", dateKey: "2027-01-10", waitingOn: [] });
    expect(done.currentNumber).toBeNull();
  });

  it("360: files each result to the first check-up that needs it, oldest first", () => {
    const value = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [
        r("BLOOD", "b2", "2027-07-02"),
        r("VO2", "v1", "2027-02-01"),
        r("BLOOD", "b1", "2027-01-10"),
        r("DEXA", "d1", "2027-01-20"),
      ],
    });
    expect(filed(value)).toEqual(["b1,d1,v1,-", "b2"]);
    expect(value.checkups[0]).toMatchObject({ state: "in_progress", waitingOn: ["Strength and balance test"] });
    expect(value.checkups[1].state).toBe("complete");
    expect(value.currentNumber).toBe(1);
    expect(value.extras).toEqual([]);
  });

  it("360 plus: three check-ups, and the third has no VO2 or strength test", () => {
    const value = buildCheckups({
      planTier: "SANATIVE_360_PLUS",
      periodStartedAt: START,
      results: [
        r("DEXA", "d1", "2027-01-05"),
        r("DEXA", "d2", "2027-05-05"),
        r("DEXA", "d3", "2027-09-05"),
        r("VO2", "v1", "2027-01-06"),
        r("VO2", "v2", "2027-05-06"),
        r("VO2", "v3", "2027-09-06"),
      ],
    });
    expect(filed(value)).toEqual(["-,d1,v1,-", "-,d2,v2,-", "-,d3"]);
    expect(value.extras.map((extra) => `${extra.id}:${extra.label}`)).toEqual(["v3:Extra test"]);
  });

  it("a new result never moves an older one to a different check-up", () => {
    const first = buildCheckups({ planTier: "SANATIVE_360", periodStartedAt: START, results: [r("BLOOD", "b1", "2027-01-10")] });
    const later = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [r("BLOOD", "b1", "2027-01-10"), r("BLOOD", "b2", "2027-07-02"), r("BLOOD", "b3", "2027-10-02")],
    });
    expect(filed(first)[0].startsWith("b1")).toBe(true);
    expect(filed(later)).toEqual(["b1,-,-,-", "b2"]);
    expect(later.extras.map((extra) => `${extra.id}:${extra.label}`)).toEqual(["b3:Extra check-up"]);
  });

  it("a test bought separately is an extra, and leaves the plan's slot open", () => {
    const value = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [r("BLOOD", "b1", "2027-01-10"), r("BLOOD", "retest", "2027-03-01", true)],
    });
    expect(filed(value)).toEqual(["b1,-,-,-", "-"]);
    expect(value.extras.map((extra) => extra.id)).toEqual(["retest"]);
  });

  it("a doctor can move a separately bought test into the plan's open slot", () => {
    const value = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [r("BLOOD", "b1", "2027-01-10"), r("BLOOD", "retest", "2027-03-01", true)],
      overrides: [{ kind: "BLOOD", resultId: "retest", target: 2 }],
    });
    expect(filed(value)).toEqual(["b1,-,-,-", "retest"]);
    expect(value.checkups[1].parts[0].moved).toBe(true);
    expect(value.extras).toEqual([]);
  });

  it("a doctor can mark a result as an extra, which frees its slot for the next one", () => {
    const value = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [r("BLOOD", "b1", "2027-01-10"), r("BLOOD", "b2", "2027-02-10"), r("BLOOD", "b3", "2027-07-10")],
      overrides: [{ kind: "BLOOD", resultId: "b2", target: "EXTRA" }],
    });
    expect(filed(value)).toEqual(["b1,-,-,-", "b3"]);
    expect(value.extras).toMatchObject([{ id: "b2", moved: true }]);
  });

  it("ignores a move to a check-up that does not include that test, or is already filled", () => {
    const noSuchTest = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [r("DEXA", "d1", "2027-01-20")],
      overrides: [{ kind: "DEXA", resultId: "d1", target: 2 }],
    });
    expect(filed(noSuchTest)).toEqual(["-,d1,-,-", "-"]);

    const taken = buildCheckups({
      planTier: "HEALTH_CHECK",
      periodStartedAt: START,
      results: [r("BLOOD", "b1", "2027-01-10"), r("BLOOD", "b2", "2027-02-10")],
      overrides: [
        { kind: "BLOOD", resultId: "b1", target: 1 },
        { kind: "BLOOD", resultId: "b2", target: 1 },
      ],
    });
    expect(filed(taken)).toEqual(["b1"]);
    expect(taken.extras.map((extra) => extra.id)).toEqual(["b2"]);
  });

  it("counts a test from just before the plan year, and leaves older ones out", () => {
    const value = buildCheckups({
      planTier: "HEALTH_CHECK",
      periodStartedAt: "2026-09-29T01:27:25.000Z",
      results: [r("BLOOD", "leadin", "2026-09-03"), r("BLOOD", "old", "2026-03-01"), r("DEXA", "olddexa", "2025-12-01")],
    });
    expect(filed(value)).toEqual(["leadin"]);
    expect(value.earlierCount).toBe(2);
    expect(value.extras).toEqual([]);
  });

  it("no package: no check-ups, and every current result is an extra", () => {
    const value = buildCheckups({ planTier: null, periodStartedAt: null, results: [r("DEXA", "d1", "2027-01-20")] });
    expect(value.checkups).toEqual([]);
    expect(value.currentNumber).toBeNull();
    expect(value.extras.map((extra) => extra.id)).toEqual(["d1"]);
  });

  it("drops a repeated or undated result rather than filing it twice", () => {
    const value = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [r("BLOOD", "b1", "2027-01-10"), r("BLOOD", "b1", "2027-01-10"), r("BLOOD", "bad", "not a date")],
    });
    expect(filed(value)).toEqual(["b1,-,-,-", "-"]);
    expect(value.extras).toEqual([]);
  });

  it("dates a check-up by its blood test when there is one", () => {
    const value = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [r("DEXA", "d1", "2027-01-05"), r("BLOOD", "b1", "2027-01-10")],
    });
    expect(value.checkups[0].dateKey).toBe("2027-01-10");
  });
});

describe("member wording and staff moves", () => {
  it("says what the current check-up is waiting on", () => {
    const value = buildCheckups({
      planTier: "SANATIVE_360",
      periodStartedAt: START,
      results: [r("BLOOD", "b1", "2027-01-10"), r("DEXA", "d1", "2027-01-20")],
    });
    expect(checkupSummaryLine(value)).toBe("Check-up 1 of 2: waiting on vo2 max test and strength and balance test.");
  });

  it("covers not started, all complete, and no package", () => {
    expect(checkupSummaryLine(buildCheckups({ planTier: "SANATIVE_360", periodStartedAt: START, results: [] }))).toBe(
      "Check-up 1 of 2: not started yet."
    );
    expect(
      checkupSummaryLine(buildCheckups({ planTier: "HEALTH_CHECK", periodStartedAt: START, results: [r("BLOOD", "b1", "2027-01-10")] }))
    ).toBe("Your check-up is complete.");
    expect(checkupSummaryLine(buildCheckups({ planTier: null, periodStartedAt: null, results: [] }))).toBeNull();
    expect(checkupSummaryLine(null)).toBeNull();
  });

  it("offers only check-ups that include the test, plus the extras", () => {
    const value = buildCheckups({ planTier: "SANATIVE_360_PLUS", periodStartedAt: START, results: [] });
    expect(moveTargets(value, "BLOOD")).toEqual([1, 2, 3, "EXTRA"]);
    expect(moveTargets(value, "VO2")).toEqual([1, 2, "EXTRA"]);
  });

  it("reads a move target from a request", () => {
    expect(parseMoveTarget("EXTRA")).toBe("EXTRA");
    expect(parseMoveTarget(2)).toBe(2);
    expect(parseMoveTarget("3")).toBe(3);
    for (const bad of [0, 4, 1.5, "one", null, undefined, {}]) expect(parseMoveTarget(bad)).toBeNull();
  });
});
