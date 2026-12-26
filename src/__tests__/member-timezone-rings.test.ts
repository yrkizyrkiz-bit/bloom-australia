import { describe, expect, it } from "vitest";
import {
  getDateKeyInTimezone,
  resolveMemberTimeZone,
  startOfZonedWeekMonday,
  zonedDayBounds,
} from "@/lib/australia-timezone";
import { scoreRingWeek } from "@/lib/weight-management/score-ring-week";

const BEFORE_UTC_ROLLOVER = new Date("2026-12-25T23:30:00.000Z");
const MARIA_BREAKFAST = {
  loggedAt: "2026-12-26T01:00:00.000Z",
  calories: 270,
};

describe("member timezone day bounds", () => {
  it("keeps Sydney, Brisbane, and Perth on 26 Dec while UTC is still 25 Dec", () => {
    expect(getDateKeyInTimezone(BEFORE_UTC_ROLLOVER, "UTC")).toBe("2026-12-25");
    expect(getDateKeyInTimezone(BEFORE_UTC_ROLLOVER, "Australia/Sydney")).toBe("2026-12-26");
    expect(getDateKeyInTimezone(BEFORE_UTC_ROLLOVER, "Australia/Brisbane")).toBe("2026-12-26");
    expect(getDateKeyInTimezone(BEFORE_UTC_ROLLOVER, "Australia/Perth")).toBe("2026-12-26");
  });

  it("prefers the device timezone over the stored member timezone", () => {
    expect(resolveMemberTimeZone("Australia/Perth", "Australia/Sydney")).toBe("Australia/Perth");
    expect(resolveMemberTimeZone("not-a-zone", "Australia/Brisbane")).toBe("Australia/Brisbane");
    expect(resolveMemberTimeZone(null, null)).toBe("Australia/Sydney");
  });

  it("loads a Sydney calendar day from local midnight to local midnight", () => {
    const bounds = zonedDayBounds("2026-12-26", "Australia/Sydney");
    expect(bounds.start.toISOString()).toBe("2026-12-25T13:00:00.000Z");
    expect(bounds.end.toISOString()).toBe("2026-12-26T12:59:59.999Z");
    expect(MARIA_BREAKFAST.loggedAt >= bounds.start.toISOString()).toBe(true);
    expect(MARIA_BREAKFAST.loggedAt <= bounds.end.toISOString()).toBe(true);
  });

  it("starts the Sydney week on Monday 00:00 AEDT", () => {
    expect(startOfZonedWeekMonday(BEFORE_UTC_ROLLOVER, "Australia/Sydney").toISOString()).toBe(
      "2026-12-20T13:00:00.000Z"
    );
  });
});

describe("scoreRingWeek in member timezones", () => {
  it("counts a Sydney breakfast on Saturday morning before UTC rolls over", () => {
    const week = scoreRingWeek(
      { weights: [], meals: [MARIA_BREAKFAST], exercises: [], doses: [] },
      { dailyCalorieGoal: 1388, dailyExerciseMin: 30 },
      BEFORE_UTC_ROLLOVER,
      { timeZone: "Australia/Sydney" }
    );

    const today = week.days.find((day) => day.isToday);
    expect(today?.date).toBe("2026-12-26");
    expect(today?.calories).toBe(270);
    expect(today?.meals).toBe(1);
    expect(week.days.find((day) => day.date === "2026-12-25")?.isToday).toBe(false);
  });

  it("counts the same breakfast for Brisbane and Perth on their Saturday morning", () => {
    for (const timeZone of ["Australia/Brisbane", "Australia/Perth"] as const) {
      const week = scoreRingWeek(
        { weights: [], meals: [MARIA_BREAKFAST], exercises: [], doses: [] },
        { dailyCalorieGoal: 1388, dailyExerciseMin: 30 },
        BEFORE_UTC_ROLLOVER,
        { timeZone }
      );
      const today = week.days.find((day) => day.isToday);
      expect(today?.date).toBe("2026-12-26");
      expect(today?.calories).toBe(270);
    }
  });

  it("does not treat Saturday as future when scoring in UTC before midnight", () => {
    const week = scoreRingWeek(
      { weights: [], meals: [MARIA_BREAKFAST], exercises: [], doses: [] },
      { dailyCalorieGoal: 1388, dailyExerciseMin: 30 },
      BEFORE_UTC_ROLLOVER,
      { timeZone: "UTC" }
    );
    const today = week.days.find((day) => day.isToday);
    expect(today?.date).toBe("2026-12-25");
    expect(today?.calories).toBe(0);
    expect(week.days.find((day) => day.date === "2026-12-26")?.isFuture).toBe(true);
  });
});
