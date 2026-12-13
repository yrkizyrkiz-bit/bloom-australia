import { describe, expect, it } from "vitest";
import {
  buildBiomarkerSummary,
  evaluateMarker,
  getCanonicalMarkerIds,
  getMarkerRangeModel,
  type MemberStatus,
  type RangeSegment,
  type Sex,
} from "@/lib/biomarkers/status";
import { buildHealthRecords } from "@/lib/portal/records";
import {
  MARKER_HISTORY_MAX_POINTS,
  buildHistoryChart,
  buildMarkerHistories,
  buildSparkline,
  changeSentence,
  describeChange,
  historyAsText,
  historyDomain,
  historyUpTo,
  latestResultLabel,
  parseMarkerHistories,
  type MarkerHistoryPoint,
} from "@/lib/portal/marker-history";
import { dayKeyMonthLabel } from "@/lib/portal/date-labels";

const LATEST = "2026-11-24T01:30:00.000Z";
const LATEST_LATER = "2026-11-24T09:00:00.000Z";
const OLDER = "2026-06-16T01:30:00.000Z";
const OLDEST = "2025-11-20T01:30:00.000Z";

function valueWithStatus(id: string, sex: Sex, wanted: Exclude<MemberStatus, "unclassified">): number {
  const band = getMarkerRangeModel(id, sex)!.band!;
  const candidates =
    wanted === "optimal"
      ? [(band.optimalLow + band.optimalHigh) / 2]
      : wanted === "suboptimal"
        ? [(band.optimalHigh + band.normalHigh) / 2, (band.normalLow + band.optimalLow) / 2]
        : [band.normalHigh * 1.05 + 0.01, band.normalLow - Math.abs(band.normalLow) * 0.05 - 0.01];
  const value = candidates.find((candidate) => evaluateMarker(id, candidate, sex).status === wanted);
  if (value === undefined) throw new Error(`No ${wanted} value for ${id}/${sex}`);
  return value;
}

let nextId = 0;
const row = (biomarkerId: string, value: number, testedAt = LATEST) => {
  nextId += 1;
  return { id: `r${nextId}`, biomarkerId, value, testedAt };
};

function seededMember(sex: Sex) {
  return [
    // Three tests of one marker, each with a different status.
    row("ldl_cholesterol", valueWithStatus("ldl_cholesterol", sex, "out_of_range"), OLDEST),
    row("ldl_cholesterol", valueWithStatus("ldl_cholesterol", sex, "suboptimal"), OLDER),
    row("ldl_cholesterol", valueWithStatus("ldl_cholesterol", sex, "optimal"), LATEST),
    // One test only.
    row("vitamin_d", valueWithStatus("vitamin_d", sex, "optimal"), LATEST),
    // Measured twice on one day: the later reading is the day's result.
    row("glucose", valueWithStatus("glucose", sex, "out_of_range"), LATEST),
    row("glucose", valueWithStatus("glucose", sex, "optimal"), LATEST_LATER),
    row("glucose", valueWithStatus("glucose", sex, "suboptimal"), OLDER),
    // Only on an older test.
    row("alt", valueWithStatus("alt", sex, "out_of_range"), OLDER),
    // Stored as a percentage; the range is a fraction.
    row("hematocrit", 45, LATEST),
    row("hematocrit", 0.44, OLDER),
    // Never shown to a member.
    row("apob", 1.2, LATEST),
    row("not_a_marker", 5, LATEST),
  ];
}

const point = (dateKey: string, value: number, status: MemberStatus = "optimal"): MarkerHistoryPoint => ({
  dateKey,
  value,
  status,
});

const SEGMENTS: RangeSegment[] = [
  { status: "out_of_range", max: 2 },
  { status: "suboptimal", min: 2, max: 3 },
  { status: "optimal", min: 3, max: 5 },
  { status: "suboptimal", min: 5, max: 6 },
  { status: "out_of_range", min: 6 },
];

describe("marker histories", () => {
  for (const sex of ["male", "female"] as const) {
    it(`lists each marker's results oldest first, one per test day (${sex})`, () => {
      const histories = buildMarkerHistories(seededMember(sex), sex);

      expect(histories.ldl_cholesterol.map((p) => p.dateKey)).toEqual([
        "2025-11-20",
        "2026-06-16",
        "2026-11-24",
      ]);
      expect(histories.ldl_cholesterol.map((p) => p.status)).toEqual([
        "out_of_range",
        "suboptimal",
        "optimal",
      ]);
      expect(histories.vitamin_d).toHaveLength(1);
      expect(histories.alt.map((p) => p.dateKey)).toEqual(["2026-06-16"]);

      // The later reading of the day wins, as it does everywhere else.
      expect(histories.glucose).toHaveLength(2);
      expect(histories.glucose[1].status).toBe("optimal");
    });

    it(`agrees with the summary and with Records on every result (${sex})`, () => {
      const rows = seededMember(sex);
      const histories = buildMarkerHistories(rows, sex);
      const summary = buildBiomarkerSummary(
        rows.map((r) => ({ ...r, labReportId: null })),
        sex
      );
      const records = buildHealthRecords(rows, sex);

      // The newest point of a marker on the current panel is the summary's result.
      for (const marker of Object.values(summary.markers)) {
        const history = histories[marker.biomarkerId];
        const latest = history[history.length - 1];
        expect(latest.status).toBe(marker.status);
        expect(latest.value).toBeCloseTo(marker.value, 10);
      }

      // Every point is a row of the record for that day, with the same status.
      let checked = 0;
      for (const [id, history] of Object.entries(histories)) {
        for (const p of history) {
          const record = records.find((candidate) => candidate.id === p.dateKey);
          expect(record, `${id} ${p.dateKey}`).toBeTruthy();
          const match = record!.groups
            .flatMap((group) => group.rows)
            .find((candidate) => candidate.biomarkerId === id);
          expect(match, `${id} ${p.dateKey}`).toBeTruthy();
          expect(match!.status).toBe(p.status);
          checked += 1;
        }
      }
      expect(checked).toBeGreaterThan(8);
    });
  }

  it("scores each point with the single status function, in the canonical unit", () => {
    const histories = buildMarkerHistories(seededMember("female"), "FEMALE");
    for (const [id, history] of Object.entries(histories)) {
      for (const p of history) {
        const again = evaluateMarker(id, p.value, "female");
        expect(again.status).toBe(p.status);
      }
    }
    // 45 (%) and 0.44 (fraction) are the same kind of number once normalised.
    const [older, latest] = histories.hematocrit;
    expect(older.value).toBeCloseTo(0.44, 6);
    expect(latest.value).toBeCloseTo(0.45, 6);
  });

  it("leaves out retired, unknown and unreadable results", () => {
    const histories = buildMarkerHistories(
      [...seededMember("male"), row("tsh", Number.NaN, LATEST)],
      "male"
    );
    expect(histories.apob).toBeUndefined();
    expect(histories.not_a_marker).toBeUndefined();
    expect(histories.tsh).toBeUndefined();
    const catalogue = new Set(getCanonicalMarkerIds());
    for (const id of Object.keys(histories)) expect(catalogue.has(id)).toBe(true);
  });

  it("is empty for a member with no results and never throws on bad input", () => {
    expect(buildMarkerHistories([], "male")).toEqual({});
    const bad = [null, undefined, {}, { biomarkerId: 5 }, { biomarkerId: "tsh", value: "2", testedAt: LATEST }];
    expect(() => buildMarkerHistories(bad as never, null)).not.toThrow();
    expect(buildMarkerHistories(bad as never, null)).toEqual({});
  });

  it("keeps the most recent results when a marker has a very long history", () => {
    const rows = Array.from({ length: MARKER_HISTORY_MAX_POINTS + 12 }, (_, index) => {
      const day = new Date(Date.UTC(2015, 0, 1 + index * 30)).toISOString();
      return row("tsh", 1.5 + (index % 5) * 0.1, day);
    });
    const history = buildMarkerHistories(rows, "male").tsh;
    expect(history).toHaveLength(MARKER_HISTORY_MAX_POINTS);
    const newest = [...rows].sort((a, b) => (a.testedAt < b.testedAt ? 1 : -1))[0];
    expect(history[history.length - 1].dateKey).toBe(newest.testedAt.slice(0, 10));
  });
});

describe("history read from the network", () => {
  it("accepts what the server builds", () => {
    const histories = buildMarkerHistories(seededMember("male"), "male");
    expect(parseMarkerHistories(JSON.parse(JSON.stringify(histories)))).toEqual(histories);
  });

  it("sorts points oldest first", () => {
    const parsed = parseMarkerHistories({
      tsh: [point("2026-11-24", 2), point("2025-01-02", 1)],
    });
    expect(parsed!.tsh.map((p) => p.dateKey)).toEqual(["2025-01-02", "2026-11-24"]);
  });

  it("rejects anything malformed rather than drawing it", () => {
    expect(parseMarkerHistories(null)).toBeNull();
    expect(parseMarkerHistories([])).toBeNull();
    expect(parseMarkerHistories("x")).toBeNull();
    expect(parseMarkerHistories({ tsh: "nope" })).toBeNull();
    expect(parseMarkerHistories({ tsh: [null] })).toBeNull();
    expect(parseMarkerHistories({ tsh: [{ dateKey: "2026-13-40", value: 1, status: "optimal" }] })).toBeNull();
    expect(parseMarkerHistories({ tsh: [{ dateKey: "2026-11-24", value: "1", status: "optimal" }] })).toBeNull();
    expect(parseMarkerHistories({ tsh: [{ dateKey: "2026-11-24", value: 1, status: "normal" }] })).toBeNull();
    expect(parseMarkerHistories({ tsh: [{ dateKey: "2026-11-24", value: Infinity, status: "optimal" }] })).toBeNull();
    expect(parseMarkerHistories({})).toEqual({});
  });
});

describe("history up to a test day", () => {
  const history = [point("2025-11-20", 1), point("2026-06-16", 2), point("2026-11-24", 3)];

  it("stops at the day asked for", () => {
    expect(historyUpTo(history, "2026-06-16").map((p) => p.value)).toEqual([1, 2]);
    expect(historyUpTo(history, "2026-11-24")).toHaveLength(3);
    expect(historyUpTo(history, "2020-01-01")).toEqual([]);
  });

  it("returns everything when the day is unknown, and nothing with no history", () => {
    expect(historyUpTo(history, "")).toHaveLength(3);
    expect(historyUpTo(history, "not-a-day")).toHaveLength(3);
    expect(historyUpTo(null, "2026-06-16")).toEqual([]);
    expect(historyUpTo([], "2026-06-16")).toEqual([]);
  });
});

describe("history in words", () => {
  it("labels the latest result by month and year, the same on server and browser", () => {
    expect(latestResultLabel([point("2026-06-16", 1), point("2026-11-24", 2)])).toBe("Nov 2026");
    expect(latestResultLabel([point("2026-09-03", 1)])).toBe("Sep 2026");
    expect(latestResultLabel([])).toBe("");
    expect(latestResultLabel(null)).toBe("");
    expect(dayKeyMonthLabel("2026-06-16")).toBe("Jun 2026");
    expect(dayKeyMonthLabel("nope")).toBe("");
  });

  it("calls a single result the baseline", () => {
    expect(changeSentence([point("2026-11-24", 2)], "mmol/L")).toMatch(/^Your baseline\./);
    expect(describeChange([point("2026-11-24", 2)])).toBeNull();
    expect(changeSentence([], "mmol/L")).toBe("");
    expect(changeSentence(null, "mmol/L")).toBe("");
  });

  it("states the direction and size of the latest move, and nothing more", () => {
    const up = [point("2026-06-16", 4.8), point("2026-11-24", 5.4, "suboptimal")];
    expect(changeSentence(up, "mmol/L")).toBe("Up 0.6 mmol/L since Jun 2026.");
    expect(describeChange(up)).toMatchObject({ direction: "up", amountLabel: "0.6", statusChanged: true });

    const down = [point("2025-11-20", 9), point("2026-06-16", 120), point("2026-11-24", 95.5)];
    expect(changeSentence(down, "nmol/L")).toBe("Down 24.5 nmol/L since Jun 2026.");

    expect(changeSentence(up, "")).toBe("Up 0.6 since Jun 2026.");
    for (const sentence of [changeSentence(up, "mmol/L"), changeSentence(down, "nmol/L")]) {
      expect(sentence).not.toMatch(/better|worse|improv|good|bad|declin/i);
    }
  });

  it("never prints a move of zero", () => {
    const flat = [point("2026-06-16", 5.2), point("2026-11-24", 5.2)];
    expect(changeSentence(flat, "mmol/L")).toBe("Unchanged since Jun 2026.");
    // A difference too small to print is not called a rise.
    const tiny = [point("2026-06-16", 150.01), point("2026-11-24", 150.02)];
    expect(describeChange(tiny)!.direction).toBe("same");
    expect(changeSentence(tiny, "U/L")).toBe("Unchanged since Jun 2026.");
  });

  it("lists every result as text, newest first", () => {
    const lines = historyAsText(
      [point("2026-06-16", 4.8), point("2026-11-24", 5.4, "suboptimal")],
      "mmol/L"
    );
    expect(lines).toEqual([
      "24 Nov 2026: 5.4 mmol/L, Suboptimal",
      "16 Jun 2026: 4.8 mmol/L, Optimal",
    ]);
  });
});

describe("chart scale", () => {
  it("reaches to the nearest threshold on each side of the results", () => {
    const domain = historyDomain([3.4, 4.2], SEGMENTS)!;
    expect(domain.min).toBeLessThan(3);
    expect(domain.min).toBeGreaterThan(2);
    expect(domain.max).toBeGreaterThan(5);
    expect(domain.max).toBeLessThan(6);
  });

  it("keeps a result beyond the last threshold in view", () => {
    const domain = historyDomain([9.5], SEGMENTS)!;
    expect(domain.min).toBeLessThan(6);
    expect(domain.max).toBeGreaterThan(9.5);
  });

  it("does not dip below zero for a marker that cannot be negative", () => {
    expect(historyDomain([0.1, 0.4], SEGMENTS)!.min).toBe(0);
    expect(historyDomain([0.2], [])!.min).toBe(0);
  });

  it("allows negative values where the range has them", () => {
    const negative: RangeSegment[] = [
      { status: "out_of_range", max: -0.5 },
      { status: "optimal", min: -0.5, max: 0.21 },
      { status: "out_of_range", min: 0.21 },
    ];
    expect(historyDomain([-0.3, 0.1], negative)!.min).toBeLessThan(-0.5);
  });

  it("has a real height for one result with no range, and none with no results", () => {
    const domain = historyDomain([7], [])!;
    expect(domain.max).toBeGreaterThan(domain.min);
    expect(historyDomain([], SEGMENTS)).toBeNull();
    expect(historyDomain([Number.NaN], SEGMENTS)).toBeNull();
  });
});

describe("history chart", () => {
  const history = [
    point("2025-11-20", 6.4, "out_of_range"),
    point("2026-06-16", 5.5, "suboptimal"),
    point("2026-11-24", 4.1, "optimal"),
  ];

  it("places every result inside the plot, left to right in date order", () => {
    const chart = buildHistoryChart(history, SEGMENTS)!;
    expect(chart.points).toHaveLength(3);
    for (const p of chart.points) {
      expect(p.x).toBeGreaterThanOrEqual(chart.plot.left);
      expect(p.x).toBeLessThanOrEqual(chart.plot.right);
      expect(p.y).toBeGreaterThanOrEqual(chart.plot.top);
      expect(p.y).toBeLessThanOrEqual(chart.plot.bottom);
    }
    expect(chart.points[0].x).toBeLessThan(chart.points[1].x);
    expect(chart.points[1].x).toBeLessThan(chart.points[2].x);
    // Higher values are drawn higher up.
    expect(chart.points[0].y).toBeLessThan(chart.points[2].y);
    expect(chart.path.startsWith("M")).toBe(true);
    expect(chart.path.split("L")).toHaveLength(3);
  });

  it("spaces results by time, not by count", () => {
    const chart = buildHistoryChart(history, SEGMENTS)!;
    const first = chart.points[1].x - chart.points[0].x; // about seven months
    const second = chart.points[2].x - chart.points[1].x; // about five months
    expect(first).toBeGreaterThan(second);
  });

  it("draws each result in the band of its own status", () => {
    const chart = buildHistoryChart(history, SEGMENTS)!;
    for (const p of chart.points) {
      const band = chart.bands.find((b) => p.y >= b.y - 0.01 && p.y <= b.y + b.height + 0.01 && b.status === p.status);
      expect(band, `${p.dateKey}`).toBeTruthy();
    }
  });

  it("fills the plot with bands that do not overlap", () => {
    const chart = buildHistoryChart(history, SEGMENTS)!;
    const total = chart.bands.reduce((sum, band) => sum + band.height, 0);
    expect(total).toBeCloseTo(chart.plot.bottom - chart.plot.top, 0);
    for (let index = 1; index < chart.bands.length; index++) {
      const previous = chart.bands[index - 1];
      expect(chart.bands[index].y).toBeCloseTo(previous.y + previous.height, 0);
    }
  });

  it("labels the thresholds in view, without two labels on top of each other", () => {
    const chart = buildHistoryChart(history, SEGMENTS)!;
    expect(chart.ticks.map((tick) => tick.label)).toEqual(["6", "5", "3"]);
    for (let index = 1; index < chart.ticks.length; index++) {
      expect(chart.ticks[index].labelY - chart.ticks[index - 1].labelY).toBeGreaterThanOrEqual(8);
    }
  });

  it("gives colour stops in order from the top of the plot to the bottom", () => {
    const chart = buildHistoryChart(history, SEGMENTS)!;
    const offsets = chart.stops.map((stop) => stop.offset);
    expect(offsets[0]).toBe(0);
    expect(offsets[offsets.length - 1]).toBe(1);
    expect([...offsets].sort((a, b) => a - b)).toEqual(offsets);
  });

  it("shows one centred point and no line for a single result", () => {
    const chart = buildHistoryChart([point("2026-11-24", 4.1)], SEGMENTS)!;
    expect(chart.points).toHaveLength(1);
    expect(chart.path).toBe("");
    expect(chart.points[0].x).toBeCloseTo((chart.plot.left + chart.plot.right) / 2, 0);
    expect(chart.dates).toEqual([{ x: chart.points[0].x, label: "Nov 2026", anchor: "middle" }]);
  });

  it("dates the first and last results and never repeats a label", () => {
    const chart = buildHistoryChart(history, SEGMENTS)!;
    expect(chart.dates[0]).toMatchObject({ label: "Nov 2025", anchor: "start" });
    expect(chart.dates[chart.dates.length - 1]).toMatchObject({ label: "Nov 2026", anchor: "end" });
    const labels = chart.dates.map((d) => d.label);
    expect(new Set(labels).size).toBe(labels.length);

    const sameMonth = buildHistoryChart([point("2026-11-02", 4), point("2026-11-24", 4.1)], SEGMENTS)!;
    expect(sameMonth.dates.map((d) => d.label)).toEqual(["Nov 2026"]);
  });

  it("draws a marker with no range, and nothing when there are no results", () => {
    const chart = buildHistoryChart([point("2026-06-16", 4, "unclassified"), point("2026-11-24", 5, "unclassified")], [])!;
    expect(chart.bands).toEqual([]);
    expect(chart.ticks).toEqual([]);
    expect(chart.stops).toEqual([]);
    expect(chart.points).toHaveLength(2);
    expect(buildHistoryChart([], SEGMENTS)).toBeNull();
    expect(buildHistoryChart(null, SEGMENTS)).toBeNull();
  });

  it("produces finite coordinates for every marker in the catalogue", () => {
    for (const sex of ["male", "female"] as const) {
      for (const id of getCanonicalMarkerIds()) {
        const model = getMarkerRangeModel(id, sex);
        if (!model?.band) continue;
        const { band } = model;
        const values = [band.normalLow, (band.optimalLow + band.optimalHigh) / 2, band.normalHigh * 1.2];
        const history = values.map((value, index) => {
          const evaluation = evaluateMarker(id, value, sex);
          return point(`2026-0${index + 1}-10`, evaluation.value, evaluation.status);
        });
        const chart = buildHistoryChart(history, model.segments)!;
        const numbers = [
          ...chart.points.flatMap((p) => [p.x, p.y]),
          ...chart.bands.flatMap((b) => [b.y, b.height]),
          ...chart.ticks.flatMap((t) => [t.y, t.labelY]),
          ...chart.stops.map((s) => s.offset),
        ];
        expect(numbers.every(Number.isFinite), `${id}/${sex}`).toBe(true);
        expect(chart.bands.every((b) => b.height > 0), `${id}/${sex}`).toBe(true);
        const spark = buildSparkline(history, { segments: model.segments })!;
        expect(spark.points.flatMap((p) => [p.x, p.y]).every(Number.isFinite), `${id}/${sex}`).toBe(true);
      }
    }
  });
});

describe("sparkline", () => {
  it("is a single centred dot for one result", () => {
    const spark = buildSparkline([point("2026-11-24", 4.1)], { width: 72, height: 24 })!;
    expect(spark.points).toEqual([{ x: 36, y: 12, status: "optimal" }]);
    expect(spark.steps).toEqual([]);
  });

  it("colours each step by the status of the result it arrives at", () => {
    const spark = buildSparkline(
      [point("2025-11-20", 6.4, "out_of_range"), point("2026-06-16", 5.5, "suboptimal"), point("2026-11-24", 4.1, "optimal")],
      { segments: SEGMENTS }
    )!;
    expect(spark.steps.map((step) => step.status)).toEqual(["suboptimal", "optimal"]);
    expect(spark.points[0].y).toBeLessThan(spark.points[2].y);
    for (const p of spark.points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(spark.width);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(spark.height);
    }
  });

  it("draws a small move inside a wide range as a small move", () => {
    const wide = buildSparkline([point("2026-06-16", 4.0), point("2026-11-24", 4.05)], { segments: SEGMENTS })!;
    expect(Math.abs(wide.points[0].y - wide.points[1].y)).toBeLessThan(2);
  });

  it("draws a flat line for unchanged results and nothing for no results", () => {
    const flat = buildSparkline([point("2026-06-16", 4), point("2026-11-24", 4)], { segments: SEGMENTS })!;
    expect(flat.points[0].y).toBe(flat.points[1].y);
    expect(buildSparkline([])).toBeNull();
    expect(buildSparkline(undefined)).toBeNull();
  });
});
