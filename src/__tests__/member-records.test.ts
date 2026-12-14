import { describe, expect, it } from "vitest";
import {
  buildBiomarkerSummary,
  evaluateMarker,
  getMarkerRangeModel,
  type MemberStatus,
  type Sex,
} from "@/lib/biomarkers/status";
import {
  buildHealthRecords,
  csvCell,
  csvReferenceLabel,
  filterRecordGroups,
  filterRecords,
  formatResultValue,
  groupResultsByTestDay,
  parseRecordId,
  RECORD_CSV_HEADER,
  recordFileName,
  recordRows,
  recordToCsv,
  recordYears,
  referenceRangeLabel,
  toRecordSummary,
} from "@/lib/portal/records";

const LATEST = "2026-12-01T01:30:00.000Z";
const LATEST_LATER = "2026-12-01T09:00:00.000Z";
const OLDER = "2026-06-01T01:30:00.000Z";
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
    row("ldl_cholesterol", valueWithStatus("ldl_cholesterol", sex, "suboptimal")),
    row("hdl_cholesterol", valueWithStatus("hdl_cholesterol", sex, "optimal")),
    row("triglycerides", valueWithStatus("triglycerides", sex, "out_of_range")),
    row("vitamin_d", valueWithStatus("vitamin_d", sex, "out_of_range")),
    row("tsh", valueWithStatus("tsh", sex, "optimal")),
    row("crp", valueWithStatus("crp", sex, "optimal")),
    row("hematocrit", 45),
    row("glucose", valueWithStatus("glucose", sex, "out_of_range"), LATEST),
    row("glucose", valueWithStatus("glucose", sex, "optimal"), LATEST_LATER),
    row("alt", valueWithStatus("alt", sex, "out_of_range"), OLDER),
    row("ldl_cholesterol", valueWithStatus("ldl_cholesterol", sex, "out_of_range"), OLDER),
    row("tsh", valueWithStatus("tsh", sex, "suboptimal"), OLDEST),
    row("apob", 1.2),
    row("not_a_marker", 5),
    row("tsh", Number.NaN, OLDER),
  ];
}

describe("records from stored results", () => {
  it("makes one record per test day, newest first, and marks the latest", () => {
    const records = buildHealthRecords(seededMember("female"), "FEMALE");
    expect(records.map((record) => record.id)).toEqual(["2026-12-01", "2026-06-01", "2025-11-20"]);
    expect(records.map((record) => record.latest)).toEqual([true, false, false]);
    expect(records[0]).toMatchObject({
      title: "Blood test",
      dateLabel: "Tue 1 Dec 2026",
      href: "/dashboard/health/records/2026-12-01",
    });
  });

  it("keeps the later reading when a marker was measured twice in a day", () => {
    const [latest] = buildHealthRecords(seededMember("male"), "MALE");
    const glucose = recordRows(latest).filter((entry) => entry.biomarkerId === "glucose");
    expect(glucose).toHaveLength(1);
    expect(glucose[0].status).toBe("optimal");
  });

  it("leaves out results the portal cannot interpret", () => {
    const ids = buildHealthRecords(seededMember("male"), "MALE").flatMap((record) =>
      recordRows(record).map((entry) => entry.biomarkerId)
    );
    expect(ids).not.toContain("apob");
    expect(ids).not.toContain("not_a_marker");
    // The broken reading on the older day is skipped, the day's good results stay.
    const older = buildHealthRecords(seededMember("male"), "MALE")[1];
    expect(recordRows(older).map((entry) => entry.biomarkerId).sort()).toEqual(["alt", "ldl_cholesterol"]);
  });

  it("counts add up, and each marker appears once", () => {
    for (const sex of ["male", "female"] as const) {
      for (const record of buildHealthRecords(seededMember(sex), sex)) {
        const rows = recordRows(record);
        const { counts } = record;
        expect(counts.tested).toBe(rows.length);
        expect(counts.optimal + counts.suboptimal + counts.outOfRange + counts.unclassified).toBe(counts.tested);
        expect(new Set(rows.map((entry) => entry.biomarkerId)).size).toBe(rows.length);
        expect(counts.outOfRange).toBe(rows.filter((entry) => entry.outOfReference).length);
      }
    }
  });

  it("agrees with the Biomarkers page on the latest test, marker for marker", () => {
    for (const sex of ["male", "female"] as const) {
      const stored = seededMember(sex);
      const summary = buildBiomarkerSummary(stored, sex);
      const [latest] = buildHealthRecords(stored, sex);

      expect(latest.id).toBe(summary.panelDate);
      expect(latest.counts).toEqual({
        tested: summary.counts.tested,
        optimal: summary.counts.optimal,
        suboptimal: summary.counts.suboptimal,
        outOfRange: summary.counts.outOfRange,
        unclassified: summary.counts.unclassified,
      });
      const rows = recordRows(latest);
      expect(rows.map((entry) => entry.biomarkerId).sort()).toEqual(Object.keys(summary.markers).sort());
      for (const entry of rows) {
        const marker = summary.markers[entry.biomarkerId];
        expect(entry.status, entry.biomarkerId).toBe(marker.status);
        expect(entry.value, entry.biomarkerId).toBe(marker.value);
        expect(entry.unit, entry.biomarkerId).toBe(marker.unit);
        expect(entry.name, entry.biomarkerId).toBe(marker.name);
        expect(entry.urgency, entry.biomarkerId).toBe(marker.urgency);
      }
    }
  });

  it("shows a converted value in the portal's unit, as every other page does", () => {
    const [latest] = buildHealthRecords(seededMember("male"), "MALE");
    const hematocrit = recordRows(latest).find((entry) => entry.biomarkerId === "hematocrit")!;
    const evaluation = evaluateMarker("hematocrit", 45, "male");
    expect(hematocrit.value).toBe(evaluation.value);
    expect(hematocrit.value).not.toBe(45);
    expect(hematocrit.unit).toBe(evaluation.unit);
  });

  it("uses sex-specific ranges", () => {
    const stored = [row("ferritin", 20)];
    const male = recordRows(buildHealthRecords(stored, "MALE")[0])[0];
    const female = recordRows(buildHealthRecords(stored, "FEMALE")[0])[0];
    expect(male.status).toBe(evaluateMarker("ferritin", 20, "male").status);
    expect(female.status).toBe(evaluateMarker("ferritin", 20, "female").status);
    expect(male.referenceLabel).not.toBe("");
    expect(female.referenceLabel).not.toBe("");
  });

  it("groups rows by body system, each row in one group", () => {
    const [latest] = buildHealthRecords(seededMember("male"), "MALE");
    expect(latest.groups.length).toBeGreaterThan(1);
    for (const group of latest.groups) {
      expect(group.name).toBeTruthy();
      expect(group.rows.length).toBeGreaterThan(0);
      const names = group.rows.map((entry) => entry.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en-AU")));
    }
  });

  it("is empty for a member with no results", () => {
    expect(buildHealthRecords([], "FEMALE")).toEqual([]);
    expect(groupResultsByTestDay([], null)).toEqual([]);
  });

  it("the list view carries no results, only the summary", () => {
    const summary = toRecordSummary(buildHealthRecords(seededMember("male"), "MALE")[0]);
    expect(summary).not.toHaveProperty("groups");
    expect(summary.counts.tested).toBeGreaterThan(0);
    expect(summary.panels.length).toBeGreaterThan(0);
    expect(summary.panels.every((panel) => panel.name && panel.key)).toBe(true);
    expect(JSON.stringify(summary.panels)).not.toMatch(/"value"/);
  });
});

describe("reference ranges and values", () => {
  it("reads the reference range off the marker's own segments", () => {
    expect(
      referenceRangeLabel([
        { status: "out_of_range", max: 0.4 },
        { status: "suboptimal", min: 0.4, max: 0.5 },
        { status: "optimal", min: 0.5, max: 2.5 },
        { status: "suboptimal", min: 2.5, max: 4 },
        { status: "out_of_range", min: 4 },
      ])
    ).toBe("0.4 to 4");
    expect(
      referenceRangeLabel([
        { status: "optimal", max: 2 },
        { status: "suboptimal", min: 2, max: 3 },
        { status: "out_of_range", min: 3 },
      ])
    ).toBe("Up to 3");
    expect(
      referenceRangeLabel([
        { status: "out_of_range", max: 1 },
        { status: "optimal", min: 1 },
      ])
    ).toBe("1 or more");
    expect(referenceRangeLabel([])).toBe("");
    expect(referenceRangeLabel([{ status: "out_of_range", max: 1 }])).toBe("");
    expect(referenceRangeLabel([{ status: "optimal" }])).toBe("");
  });

  it("a result outside the printed reference range is always flagged, and never otherwise", () => {
    for (const sex of ["male", "female"] as const) {
      for (const record of buildHealthRecords(seededMember(sex), sex)) {
        for (const entry of recordRows(record)) {
          expect(entry.outOfReference, entry.biomarkerId).toBe(entry.status === "out_of_range");
          expect(entry.statusLabel).toBeTruthy();
        }
      }
    }
  });

  it("prints values without float noise", () => {
    expect(formatResultValue(5.6000000001)).toBe("5.6");
    expect(formatResultValue(0.45)).toBe("0.45");
    expect(formatResultValue(0.1234567)).toBe("0.123");
    expect(formatResultValue(12.3456)).toBe("12.35");
    expect(formatResultValue(245.678)).toBe("245.7");
    expect(formatResultValue(100)).toBe("100");
    expect(formatResultValue(0)).toBe("0");
    expect(formatResultValue(Number.NaN)).toBe("");
    expect(formatResultValue(Number.POSITIVE_INFINITY)).toBe("");
  });
});

describe("record addresses", () => {
  it("accepts a real date and nothing else", () => {
    expect(parseRecordId("2026-12-01")).toBe("2026-12-01");
    expect(parseRecordId(" 2026-12-01 ")).toBe("2026-12-01");
    expect(parseRecordId("2026%2D12%2D01")).toBe("2026-12-01");
    for (const bad of [null, undefined, "", "2026-02-30", "latest", "../admin", "2026-12-01/extra", "%E0%A4%A", "2026-12-01' OR 1=1"]) {
      expect(parseRecordId(bad)).toBeNull();
    }
  });
});

describe("finding a record", () => {
  const records = () => buildHealthRecords(seededMember("male"), "MALE").map(toRecordSummary);

  it("filters by year and by words in the date", () => {
    expect(recordYears(records())).toEqual(["2026", "2025"]);
    expect(filterRecords(records(), { year: "2025" }).map((r) => r.id)).toEqual(["2025-11-20"]);
    expect(filterRecords(records(), { query: "dec" }).map((r) => r.id)).toEqual(["2026-12-01"]);
    expect(filterRecords(records(), { query: "heart" }).map((r) => r.id)).toContain("2026-12-01");
    expect(filterRecords(records(), { query: "JUN 2026" }).map((r) => r.id)).toEqual(["2026-06-01"]);
    // Full month names work as well as the short ones on screen.
    expect(filterRecords(records(), { query: "june" }).map((r) => r.id)).toEqual(["2026-06-01"]);
    expect(filterRecords(records(), { query: "December 2026" }).map((r) => r.id)).toEqual(["2026-12-01"]);
    expect(filterRecords(records(), { query: "november" }).map((r) => r.id)).toEqual(["2025-11-20"]);
    expect(filterRecords(records(), { query: "2026", year: "2025" })).toEqual([]);
    expect(filterRecords(records(), { query: "   " })).toHaveLength(3);
    expect(filterRecords(records(), { year: "20x6" })).toHaveLength(3);
    expect(filterRecords(records(), {})).toHaveLength(3);
  });

  it("searches inside a record by name or lab code, and can show only out-of-range rows", () => {
    const [latest] = buildHealthRecords(seededMember("male"), "MALE");
    const tsh = filterRecordGroups(latest.groups, "tsh").flatMap((group) => group.rows);
    expect(tsh.map((entry) => entry.biomarkerId)).toEqual(["tsh"]);
    const flagged = filterRecordGroups(latest.groups, "", true).flatMap((group) => group.rows);
    expect(flagged.length).toBe(latest.counts.outOfRange);
    expect(flagged.every((entry) => entry.outOfReference)).toBe(true);
    expect(filterRecordGroups(latest.groups, "zzzz")).toEqual([]);
    // A group name finds everything in that group.
    for (const group of latest.groups) {
      const found = filterRecordGroups(latest.groups, group.name.toLowerCase());
      expect(found.find((entry) => entry.key === group.key)?.rows).toHaveLength(group.rows.length);
    }
    // Filtering never changes the record itself.
    expect(recordRows(latest)).toHaveLength(latest.counts.tested);
  });
});

describe("download", () => {
  it("makes dangerous spreadsheet text inert", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tcmd")).toBe("'\tcmd");
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe("\"a,b\"");
    expect(csvCell("line\r\nbreak")).toBe("\"line\nbreak\"");
    expect(csvCell("say \"hi\"")).toBe("\"say \"\"hi\"\"\"");
  });

  it("writes numbers as numbers, including negatives, and blanks for nothing", () => {
    expect(csvCell(5.6)).toBe("5.6");
    expect(csvCell(-1.5)).toBe("-1.5");
    expect(csvCell(Number.NaN)).toBe("");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("words a range that starts below zero so no cell begins with a minus sign", () => {
    expect(csvReferenceLabel("-0.5 to 0.21")).toBe("From -0.5 to 0.21");
    expect(csvReferenceLabel("0.4 to 4")).toBe("0.4 to 4");
    expect(csvReferenceLabel("Up to 3")).toBe("Up to 3");
    expect(csvReferenceLabel("")).toBe("");
    for (const sex of ["male", "female"] as const) {
      const [latest] = buildHealthRecords(seededMember(sex), sex === "male" ? "MALE" : "FEMALE");
      const cells = recordToCsv(latest).slice(1).trimEnd().split("\r\n").flatMap((line) => line.split(","));
      // No apostrophe-guarded cells in a real record, and none that a spreadsheet would run.
      expect(cells.filter((cell) => /^"?'/.test(cell))).toEqual([]);
      expect(cells.filter((cell) => /^"?[=+@\t]/.test(cell))).toEqual([]);
      expect(cells.filter((cell) => /^"?-/.test(cell) && !/^-?\d+(\.\d+)?$/.test(cell))).toEqual([]);
    }
  });

  it("has one line per result under a fixed header", () => {
    const [latest] = buildHealthRecords(seededMember("female"), "FEMALE");
    const csv = recordToCsv(latest);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines[0]).toBe(RECORD_CSV_HEADER.join(","));
    expect(lines).toHaveLength(latest.counts.tested + 1);
    for (const line of lines.slice(1)) expect(line.endsWith(",2026-12-01")).toBe(true);
    const flagged = lines.filter((line) => line.includes("Out of range"));
    expect(flagged).toHaveLength(latest.counts.outOfRange);
  });

  it("the downloaded numbers are the ones on screen", () => {
    const [latest] = buildHealthRecords(seededMember("male"), "MALE");
    const csv = recordToCsv(latest);
    for (const entry of recordRows(latest)) {
      expect(csv).toContain(`,${entry.value},`);
      expect(csv).toContain(entry.statusLabel);
    }
  });

  it("names the file after the test date", () => {
    expect(recordFileName({ id: "2026-12-01" })).toBe("sanative-blood-test-2026-12-01.csv");
  });
});
