/**
 * Date wording in the member portal.
 *
 * The names come from one fixed table, never from the runtime: Node writes
 * "16 June" and "16 Sept" for Australian dates where browsers write "16 Jun"
 * and "16 Sep". These tests pin the wording so a day reads the same whether
 * the label was made on the server or in the browser.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LONG_MONTHS,
  SHORT_MONTHS,
  SHORT_WEEKDAYS,
  dayKeyLabel,
  monthYearLabel,
  parseDayKey,
} from "@/lib/portal/date-labels";
import { resolveBreadcrumb } from "@/lib/portal/navigation";
import { buildReferralSummary } from "@/lib/portal/referral";
import { formatDateKey, formatMonthKey, isDateKey } from "@/lib/portal/timeline";
import { buildWearableSummary } from "@/lib/wearables/summary";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("the tables", () => {
  it("has twelve three-letter months, twelve full months and seven weekdays", () => {
    expect(SHORT_MONTHS).toHaveLength(12);
    expect(LONG_MONTHS).toHaveLength(12);
    expect(SHORT_WEEKDAYS).toHaveLength(7);
    for (const month of SHORT_MONTHS) expect(month).toMatch(/^[A-Z][a-z]{2}$/);
    for (const day of SHORT_WEEKDAYS) expect(day).toMatch(/^[A-Z][a-z]{2}$/);
    SHORT_MONTHS.forEach((month, index) => expect(LONG_MONTHS[index].startsWith(month)).toBe(true));
  });
});

describe("parseDayKey", () => {
  it("reads a real day", () => {
    expect(parseDayKey("2026-11-24")).toEqual({ year: 2026, month: 11, day: 24, weekday: 2 });
    expect(parseDayKey("2028-02-29")).toMatchObject({ month: 2, day: 29 });
  });

  it("refuses anything that is not a real day", () => {
    for (const bad of ["", null, undefined, "2026-02-30", "2026-13-01", "2026-00-10", "2027-02-29",
      "2026-1-5", "20261124", "2026-11-24T00:00:00Z", " 2026-11-24", "../admin", "not-a-date"]) {
      expect(parseDayKey(bad)).toBeNull();
      expect(isDateKey(bad)).toBe(false);
    }
  });
});

describe("dayKeyLabel", () => {
  it("writes every month the same short way", () => {
    const labels = SHORT_MONTHS.map((_, index) =>
      dayKeyLabel(`2026-${String(index + 1).padStart(2, "0")}-16`)
    );
    expect(labels).toEqual([
      "16 Jan 2026", "16 Feb 2026", "16 Mar 2026", "16 Apr 2026", "16 May 2026", "16 Jun 2026",
      "16 Jul 2026", "16 Aug 2026", "16 Sep 2026", "16 Oct 2026", "16 Nov 2026", "16 Dec 2026",
    ]);
  });

  it("can lead with the weekday and can leave the year off", () => {
    expect(dayKeyLabel("2026-06-16", { weekday: true })).toBe("Tue 16 Jun 2026");
    expect(dayKeyLabel("2026-09-06", { weekday: true })).toBe("Sun 6 Sep 2026");
    expect(dayKeyLabel("2026-12-12", { weekday: true, year: false })).toBe("Sat 12 Dec");
    expect(dayKeyLabel("2026-12-12", { year: false })).toBe("12 Dec");
  });

  it("gets the weekday right across a leap day and a year end", () => {
    expect(dayKeyLabel("2028-02-29", { weekday: true })).toBe("Tue 29 Feb 2028");
    expect(dayKeyLabel("2026-12-31", { weekday: true })).toBe("Thu 31 Dec 2026");
    expect(dayKeyLabel("2027-01-01", { weekday: true })).toBe("Fri 1 Jan 2027");
  });

  it("is empty for a day that is not real", () => {
    expect(dayKeyLabel("2026-02-30")).toBe("");
    expect(dayKeyLabel(null)).toBe("");
  });
});

describe("monthYearLabel", () => {
  it("writes the full month", () => {
    expect(monthYearLabel(2026, 6)).toBe("June 2026");
    expect(monthYearLabel(2026, 9)).toBe("September 2026");
  });

  it("is empty out of range", () => {
    expect(monthYearLabel(2026, 0)).toBe("");
    expect(monthYearLabel(2026, 13)).toBe("");
    expect(monthYearLabel(2026, 1.5)).toBe("");
    expect(monthYearLabel(Number.NaN, 3)).toBe("");
  });
});

describe("every new area words a day the same way", () => {
  it("timeline, record breadcrumb, referral months and wearable days agree", () => {
    expect(formatDateKey("2026-06-16")).toBe("Tue 16 Jun 2026");
    expect(formatDateKey("2026-09-16")).toBe("Wed 16 Sep 2026");
    expect(formatMonthKey("2026-06")).toBe("June 2026");
    expect(formatMonthKey("2026-13")).toBe("");
    expect(formatMonthKey("June")).toBe("");

    expect(resolveBreadcrumb("/dashboard/health/records/2026-06-16")?.current).toBe("16 Jun 2026");
    expect(resolveBreadcrumb("/dashboard/health/records/2026-09-16")?.current).toBe("16 Sep 2026");
    expect(resolveBreadcrumb("/dashboard/health/records/2026-02-30")?.current).toBe("Record");

    const referral = buildReferralSummary("ABCDEFGH", [
      { referredAt: "2026-06-10T02:00:00.000Z" },
      { referredAt: "2026-09-10T02:00:00.000Z" },
    ]);
    expect(referral.joined.map((month) => month.monthLabel)).toEqual(["September 2026", "June 2026"]);

    const wearables = buildWearableSummary({ endDate: "2026-09-06", activity: [], sleep: [] });
    expect(wearables.days.at(-1)).toMatchObject({ weekday: "Sun", label: "Sun 6 Sep" });
    expect(wearables.days[0]).toMatchObject({ date: "2026-08-31", weekday: "Mon", label: "Mon 31 Aug" });
  });

  it("no new area asks the runtime for a month or weekday name", () => {
    const files = [
      "src/lib/portal/timeline.ts",
      "src/lib/portal/records.ts",
      "src/lib/portal/referral.ts",
      "src/lib/portal/navigation.ts",
      "src/lib/wearables/summary.ts",
      "src/components/portal/timeline/TimelineView.tsx",
      "src/components/portal/records/RecordsList.tsx",
      "src/components/portal/records/RecordDetail.tsx",
      "src/components/portal/referral/ReferView.tsx",
      "src/components/portal/wearables/WearablesView.tsx",
    ];
    for (const file of files) {
      const source = read(file);
      expect(source, file).not.toMatch(/month:\s*"(short|long)"/);
      expect(source, file).not.toMatch(/weekday:\s*"(short|long)"/);
      expect(source, file).not.toMatch(/toLocaleDateString/);
    }
  });
});
