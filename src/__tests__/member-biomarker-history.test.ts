/**
 * Biomarker history, sparklines, trend charts and deep links (G8).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildEvaluatedHistory,
  buildHistoryChart,
  buildSparkline,
  formatDayMonthYear,
  formatMonthYearShort,
} from "@/lib/biomarkers/history";
import { getMarkerRangeModel } from "@/lib/biomarkers/status";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("date formatting", () => {
  it("uses the fixed three-letter month table", () => {
    expect(formatMonthYearShort("2026-06-16T00:00:00.000Z")).toBe("Jun 2026");
    expect(formatMonthYearShort("2026-09-16T00:00:00.000Z")).toBe("Sep 2026");
    expect(formatMonthYearShort("2026-11-24T00:00:00.000Z")).toBe("Nov 2026");
    expect(formatDayMonthYear("2026-11-24T00:00:00.000Z")).toBe("24 Nov 2026");
    expect(formatMonthYearShort("not-a-date")).toBe("");
    expect(formatMonthYearShort(null)).toBe("");
  });
});

describe("buildEvaluatedHistory", () => {
  it("sorts oldest-first, deduplicates same-day readings, and evaluates with the single engine", () => {
    const points = buildEvaluatedHistory(
      "tsh",
      [
        { id: "new", value: 7.33, testedAt: "2026-11-24T10:00:00.000Z" },
        { id: "old", value: 1.8, testedAt: "2026-06-16T08:00:00.000Z" },
        { id: "same-day-early", value: 5.0, testedAt: "2026-11-24T02:00:00.000Z" },
        { id: "bad", value: Number.NaN, testedAt: "2026-10-01T00:00:00.000Z" },
      ],
      "female"
    );

    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({
      id: "old",
      dateKey: "2026-06-16",
      monthYear: "Jun 2026",
      value: 1.8,
      status: "optimal",
    });
    expect(points[1]).toMatchObject({
      id: "new",
      dateKey: "2026-11-24",
      monthYear: "Nov 2026",
      value: 7.33,
      status: "out_of_range",
    });
  });
});

describe("buildSparkline", () => {
  it("returns null for empty input and handles single-point baseline cleanly", () => {
    expect(buildSparkline([])).toBeNull();
    const single = buildSparkline([{ value: 4.5, status: "optimal" }], 72, 24);
    expect(single).not.toBeNull();
    expect(single?.hasLine).toBe(false);
    expect(single?.latestStatus).toBe("optimal");
    expect(single?.points).toHaveLength(1);
    expect(single?.points[0]).toMatchObject({ x: 36, y: 12 });
  });

  it("maps multiple points into the SVG box and handles flat values", () => {
    const flat = buildSparkline(
      [
        { value: 5, status: "optimal" },
        { value: 5, status: "optimal" },
      ],
      72,
      24
    );
    expect(flat?.hasLine).toBe(true);
    expect(flat?.points[0].y).toBe(12);
    expect(flat?.points[1].y).toBe(12);

    const rising = buildSparkline(
      [
        { value: 2, status: "optimal" },
        { value: 6, status: "out_of_range" },
      ],
      72,
      24
    );
    expect(rising?.latestStatus).toBe("out_of_range");
    // Higher value sits nearer the top (smaller y).
    expect(rising!.points[1].y).toBeLessThan(rising!.points[0].y);
  });
});

describe("buildHistoryChart", () => {
  it("marks a single reading as baseline and includes range bands and thresholds", () => {
    const segments = getMarkerRangeModel("tsh", "female")?.segments ?? [];
    const points = buildEvaluatedHistory(
      "tsh",
      [{ id: "one", value: 1.9, testedAt: "2026-11-24T00:00:00.000Z" }],
      "female"
    );
    const chart = buildHistoryChart(points, segments);
    expect(chart).not.toBeNull();
    expect(chart?.isBaseline).toBe(true);
    expect(chart?.points).toHaveLength(1);
    expect(chart?.bands.length).toBeGreaterThan(0);
    expect(chart?.thresholds.length).toBeGreaterThan(0);
  });

  it("plots multi-point history within the chart bounds, including negative ranges", () => {
    const segments = getMarkerRangeModel("atherogenic_index_of_plasma", "female")?.segments ?? [];
    const points = buildEvaluatedHistory(
      "atherogenic_index_of_plasma",
      [
        { id: "a", value: -0.2, testedAt: "2026-06-16T00:00:00.000Z" },
        { id: "b", value: 0.33, testedAt: "2026-11-24T00:00:00.000Z" },
      ],
      "female"
    );
    const chart = buildHistoryChart(points, segments, 480, 176);
    expect(chart?.isBaseline).toBe(false);
    expect(chart?.points).toHaveLength(2);
    for (const pt of chart!.points) {
      expect(pt.x).toBeGreaterThanOrEqual(chart!.padX);
      expect(pt.x).toBeLessThanOrEqual(chart!.width - chart!.padX);
      expect(pt.y).toBeGreaterThanOrEqual(chart!.padY);
      expect(pt.y).toBeLessThanOrEqual(chart!.height - chart!.padY);
    }
  });
});

describe("G8 wiring", () => {
  it("Biomarkers page loads real history and passes it to the detail dialog", () => {
    const page = read("src/app/dashboard/health/biomarkers/page.tsx");
    expect(page).toContain("/api/biomarkers/history");
    expect(page).not.toContain("history={[]}");
    expect(page).toContain("BiomarkerListRow");
    expect(page).toContain("IntersectionObserver");
  });

  it("BiomarkerDetailDialog renders HistoryChart and HealthGoalCard deep-links to biomarkers", () => {
    expect(read("src/components/dashboard/BiomarkerDetailDialog.tsx")).toContain("<HistoryChart");
    expect(read("src/components/dashboard/HealthGoalCard.tsx")).toContain("biomarkerRoute(");
  });
});
