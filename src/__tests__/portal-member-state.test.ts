import { describe, expect, it } from "vitest";
import {
  effectiveGoalStartValue,
  findBaselineResult,
  resolveGoalBaseline,
} from "@/lib/goals/start-value";
import { formatMemberSince } from "@/lib/portal/member-since";

describe("goal start value (D8)", () => {
  describe("resolveGoalBaseline: creating a goal", () => {
    it("starts from the latest result when the page sends nothing", () => {
      expect(resolveGoalBaseline({ latestResultValue: 8 })).toEqual({
        startValue: 8,
        currentValue: 8,
      });
    });

    it("treats a 0 from the page as unknown, never as a result", () => {
      expect(
        resolveGoalBaseline({ startValue: 0, currentValue: 0, latestResultValue: 8 })
      ).toEqual({ startValue: 8, currentValue: 8 });
    });

    it("keeps measured values sent by the caller", () => {
      expect(
        resolveGoalBaseline({ startValue: 41.2, currentValue: 41.2, latestResultValue: 39 })
      ).toEqual({ startValue: 41.2, currentValue: 41.2 });
    });

    it("uses a supplied current value as the start when no start is sent", () => {
      expect(resolveGoalBaseline({ currentValue: 5.4, latestResultValue: 6 })).toEqual({
        startValue: 5.4,
        currentValue: 5.4,
      });
    });

    it("stores 0 only when nothing is known", () => {
      expect(resolveGoalBaseline({})).toEqual({ startValue: 0, currentValue: 0 });
      expect(
        resolveGoalBaseline({ startValue: null, currentValue: null, latestResultValue: null })
      ).toEqual({ startValue: 0, currentValue: 0 });
    });

    it("ignores values that are not real numbers", () => {
      expect(
        resolveGoalBaseline({
          startValue: Number.NaN,
          currentValue: Number.POSITIVE_INFINITY,
          latestResultValue: 12,
        })
      ).toEqual({ startValue: 12, currentValue: 12 });
    });
  });

  describe("findBaselineResult", () => {
    const results = [
      { value: 30, testedAt: "2026-12-08T00:00:00.000Z" },
      { value: 8, testedAt: "2026-09-03T00:00:00.000Z" },
      { value: 12, testedAt: "2026-06-01T00:00:00.000Z" },
    ];

    it("picks the latest result on or before the day the goal was set", () => {
      expect(findBaselineResult(results, "2026-10-01T09:00:00.000Z")?.value).toBe(8);
    });

    it("counts a result taken on the start day itself", () => {
      expect(findBaselineResult(results, "2026-09-03T00:00:00.000Z")?.value).toBe(8);
      expect(findBaselineResult(results, "2026-12-08T03:00:00.000Z")?.value).toBe(30);
    });

    it("falls back to the earliest result when the goal predates every test", () => {
      expect(findBaselineResult(results, "2026-01-01T00:00:00.000Z")?.value).toBe(12);
    });

    it("returns null with no usable results", () => {
      expect(findBaselineResult([], "2026-10-01")).toBeNull();
      expect(
        findBaselineResult([{ value: Number.NaN, testedAt: "2026-09-03" }], "2026-10-01")
      ).toBeNull();
      expect(findBaselineResult([{ value: 5, testedAt: "not a date" }], "2026-10-01")).toBeNull();
    });

    it("copes with an unreadable goal start date", () => {
      expect(findBaselineResult(results, "not a date")?.value).toBe(12);
    });

    it("accepts Date objects", () => {
      expect(
        findBaselineResult(
          [{ value: 8, testedAt: new Date("2026-09-03T00:00:00.000Z") }],
          new Date("2026-10-01T00:00:00.000Z")
        )?.value
      ).toBe(8);
    });
  });

  describe("effectiveGoalStartValue: showing an older goal", () => {
    const results = [{ value: 8, testedAt: "2026-09-03T00:00:00.000Z" }];

    it("replaces a stored 0 with the result the goal started from", () => {
      expect(effectiveGoalStartValue(0, results, "2026-12-11T00:00:00.000Z")).toBe(8);
    });

    it("never changes a real stored start value", () => {
      expect(effectiveGoalStartValue(15, results, "2026-12-11T00:00:00.000Z")).toBe(15);
    });

    it("leaves 0 in place when the member has no result for the marker", () => {
      expect(effectiveGoalStartValue(0, [], "2026-12-11T00:00:00.000Z")).toBe(0);
    });

    it("returns 0 for a corrupt stored value with no results", () => {
      expect(effectiveGoalStartValue(Number.NaN, [], "2026-12-11T00:00:00.000Z")).toBe(0);
    });
  });
});

describe("member since (D8)", () => {
  it("formats the account's creation date", () => {
    expect(formatMemberSince("2026-03-14T02:00:00.000Z")).toBe("14 March 2026");
    expect(formatMemberSince(new Date("2025-11-02T02:00:00.000Z"))).toBe("2 November 2025");
  });

  it("uses the Australian calendar day, not UTC", () => {
    // 11pm UTC on 13 March is already 14 March in Sydney.
    expect(formatMemberSince("2026-03-13T23:00:00.000Z")).toBe("14 March 2026");
  });

  it("returns null when the date is missing or unreadable, never today", () => {
    expect(formatMemberSince(undefined)).toBeNull();
    expect(formatMemberSince(null)).toBeNull();
    expect(formatMemberSince("")).toBeNull();
    expect(formatMemberSince("not a date")).toBeNull();
    expect(formatMemberSince({})).toBeNull();
    expect(formatMemberSince(true)).toBeNull();
  });
});
