import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bloodPanelConfig, getEffectiveRange } from "@/data/bloodPanelConfig";
import { getBiomarkerById } from "@/data/biomarkers";
import {
  BIOMARKER_PROMPT_REVIEW_LABEL,
  biomarkerNeedsPromptReview,
  calculateBiomarkerStatus,
  getBiomarkerStatusLabel,
  resolveBiomarkerStatus,
} from "@/lib/biomarker-status";
import {
  annotateResultRow,
  annotateResultRowForStaff,
  buildBiomarkerSummary,
  evaluateMarker,
  scoringStatusForMarker,
  staffStatusForMarker,
  STATUS_LABEL,
  URGENCY_LABEL,
} from "@/lib/biomarkers/status";
import {
  calculateAllHealthTestScores,
  calculateStatusBasedScore,
  healthTestsConfig,
} from "@/lib/healthTestScoring";

/**
 * One source of truth across the member portal and the admin member record.
 *
 * The member sees four statuses plus a "Needs prompt review" line. Staff
 * tools use the stored enum (OPTIMAL, NORMAL, OUT_OF_RANGE, CRITICAL). Both
 * must come from the same ranges and the same function, for every marker,
 * at every boundary.
 */

const SEXES = ["male", "female"] as const;
const ROOT = process.cwd();

const allMarkers = Object.values(bloodPanelConfig).flatMap((category) => category.biomarkers);

function probeValues(band: ReturnType<typeof getEffectiveRange>): number[] {
  const points = [band.normalLow, band.optimalLow, band.optimalHigh, band.normalHigh];
  if (typeof band.criticalLow === "number") points.push(band.criticalLow);
  if (typeof band.criticalHigh === "number") points.push(band.criticalHigh);
  const values = new Set<number>();
  for (const point of points) {
    const step = Math.max(Math.abs(point) * 0.001, 0.0001);
    values.add(point);
    values.add(point - step);
    values.add(point + step);
  }
  values.add((band.optimalLow + band.optimalHigh) / 2);
  values.add(band.normalLow - Math.abs(band.normalLow) * 0.5 - 1);
  values.add(band.normalHigh * 1.5 + 1);
  return [...values].filter((v) => Number.isFinite(v));
}

const STAFF_TO_MEMBER = {
  OPTIMAL: "optimal",
  NORMAL: "suboptimal",
  OUT_OF_RANGE: "out_of_range",
  CRITICAL: "out_of_range",
} as const;

describe("staff status is the member status, for every marker", () => {
  it("agrees at every range boundary for both sexes", () => {
    const disagreements: string[] = [];
    let checked = 0;
    for (const marker of allMarkers) {
      for (const sex of SEXES) {
        for (const value of probeValues(getEffectiveRange(marker, sex))) {
          checked++;
          const member = evaluateMarker(marker.id, value, sex);
          const staff = staffStatusForMarker(marker.id, value, sex);
          if (member.status === "unclassified") {
            if (staff !== null) disagreements.push(`${marker.id}/${sex} @ ${value}: staff ${staff}, member unclassified`);
            continue;
          }
          if (!staff || STAFF_TO_MEMBER[staff] !== member.status) {
            disagreements.push(`${marker.id}/${sex} @ ${value}: staff ${staff}, member ${member.status}`);
          }
          const staffUrgent = staff === "CRITICAL";
          if (staffUrgent !== (member.urgency === "prompt_review")) {
            disagreements.push(`${marker.id}/${sex} @ ${value}: urgency differs`);
          }
        }
      }
    }
    expect(disagreements).toEqual([]);
    expect(checked).toBeGreaterThan(3000);
  });

  it("uses the same words for staff and member", () => {
    expect(getBiomarkerStatusLabel("OPTIMAL")).toBe(STATUS_LABEL.optimal);
    expect(getBiomarkerStatusLabel("NORMAL")).toBe(STATUS_LABEL.suboptimal);
    expect(getBiomarkerStatusLabel("OUT_OF_RANGE")).toBe(STATUS_LABEL.out_of_range);
    // A critical result is out of range, with the prompt-review flag beside it.
    expect(getBiomarkerStatusLabel("CRITICAL")).toBe(STATUS_LABEL.out_of_range);
    expect(getBiomarkerStatusLabel("critical")).toBe(STATUS_LABEL.out_of_range);
    expect(BIOMARKER_PROMPT_REVIEW_LABEL).toBe(URGENCY_LABEL);
    expect(biomarkerNeedsPromptReview("CRITICAL")).toBe(true);
    expect(biomarkerNeedsPromptReview("critical")).toBe(true);
    expect(biomarkerNeedsPromptReview("OUT_OF_RANGE")).toBe(false);
    expect(biomarkerNeedsPromptReview("OPTIMAL")).toBe(false);
  });

  it("accepts the gender values the database stores", () => {
    // Female haematocrit reference range tops out lower than male.
    expect(staffStatusForMarker("hematocrit", 0.52, "FEMALE")).not.toBe("OPTIMAL");
    expect(staffStatusForMarker("hematocrit", 0.52, "MALE")).toBe("OPTIMAL");
    expect(staffStatusForMarker("hematocrit", 0.52, "female")).toBe(
      staffStatusForMarker("hematocrit", 0.52, "FEMALE")
    );
    // Anything that is not female is scored on the male range, as the portal does.
    expect(staffStatusForMarker("hematocrit", 0.52, "OTHER")).toBe("OPTIMAL");
    expect(staffStatusForMarker("hematocrit", 0.52, null)).toBe("OPTIMAL");
    expect(staffStatusForMarker("hematocrit", 0.52, undefined)).toBe("OPTIMAL");
  });
});

describe("resolveBiomarkerStatus: what uploads store", () => {
  // A database definition that deliberately disagrees with the shared table.
  const wrongDef = {
    maleRanges: { low: 0, optimal_low: 0, optimal_high: 1000, high: 1000 },
    femaleRanges: { low: 0, optimal_low: 0, optimal_high: 1000, high: 1000 },
  };

  it("uses the shared table, not the marker's database ranges", () => {
    expect(calculateBiomarkerStatus(8, wrongDef, "MALE")).toBe("OPTIMAL");
    expect(resolveBiomarkerStatus("ferritin", 8, wrongDef, "MALE")).toBe("CRITICAL");
    expect(resolveBiomarkerStatus("ferritin", 120, wrongDef, "MALE")).toBe("OPTIMAL");
  });

  it("matches the member status for the same value", () => {
    for (const [id, value] of [
      ["ferritin", 8],
      ["ferritin", 18],
      ["ldl_cholesterol", 3.2],
      ["tsh", 2],
      ["crp", 21.1],
      ["hematocrit", 35],
    ] as const) {
      for (const gender of ["MALE", "FEMALE"]) {
        const stored = resolveBiomarkerStatus(id, value, wrongDef, gender);
        const member = evaluateMarker(id, value, gender);
        expect(STAFF_TO_MEMBER[stored], `${id} ${value} ${gender}`).toBe(member.status);
        expect(stored === "CRITICAL").toBe(member.urgency === "prompt_review");
      }
    }
  });

  it("reads a haematocrit percentage as L/L before scoring it", () => {
    expect(resolveBiomarkerStatus("hematocrit", 45, null, "MALE")).toBe("OPTIMAL");
    expect(resolveBiomarkerStatus("hematocrit", 0.45, null, "MALE")).toBe("OPTIMAL");
  });

  it("falls back to the marker's own definition outside the catalogue", () => {
    const def = {
      maleRanges: { low: 10, optimal_low: 20, optimal_high: 30, high: 40 },
      femaleRanges: { low: 10, optimal_low: 20, optimal_high: 30, high: 40 },
    };
    expect(resolveBiomarkerStatus("not_in_catalogue", 25, def, "MALE")).toBe("OPTIMAL");
    expect(resolveBiomarkerStatus("not_in_catalogue", 35, def, "MALE")).toBe("NORMAL");
    expect(resolveBiomarkerStatus("not_in_catalogue", 45, def, "FEMALE")).toBe("OUT_OF_RANGE");
    expect(resolveBiomarkerStatus("not_in_catalogue", 100, def, "male")).toBe("CRITICAL");
    // No definition at all keeps the long-standing default.
    expect(resolveBiomarkerStatus("not_in_catalogue", 25, null, "MALE")).toBe("NORMAL");
    expect(resolveBiomarkerStatus("not_in_catalogue", 25, undefined, null)).toBe("NORMAL");
  });
});

describe("the admin member record shows what the member sees", () => {
  // The same stored rows, loaded by both sides.
  const stored = [
    { id: "a", biomarkerId: "ferritin", value: 8, status: "NORMAL", testedAt: "2026-09-03T00:00:00.000Z" },
    { id: "b", biomarkerId: "ldl_cholesterol", value: 3.2, status: "OPTIMAL", testedAt: "2026-09-03T00:00:00.000Z" },
    { id: "c", biomarkerId: "hematocrit", value: 35, status: "CRITICAL", testedAt: "2026-09-03T00:00:00.000Z" },
    { id: "d", biomarkerId: "tsh", value: 2, status: "OUT_OF_RANGE", testedAt: "2026-09-03T00:00:00.000Z" },
    { id: "e", biomarkerId: "crp", value: 21.1, status: "NORMAL", testedAt: "2026-09-03T00:00:00.000Z" },
    { id: "f", biomarkerId: "not_in_catalogue", value: 5, status: "NORMAL", testedAt: "2026-09-03T00:00:00.000Z" },
  ];

  it.each(["MALE", "FEMALE"])("row by row, for a %s member", (gender) => {
    for (const row of stored) {
      const forStaff = annotateResultRowForStaff(row, gender, "OUT_OF_RANGE");
      const forMember = annotateResultRow(row, gender);

      if (row.biomarkerId === "not_in_catalogue") {
        // Outside the catalogue staff see the fallback and the value untouched.
        expect(forStaff.status).toBe("OUT_OF_RANGE");
        expect(forStaff.memberStatus).toBeNull();
        expect(forStaff.value).toBe(5);
        continue;
      }

      expect(forStaff.memberStatus, row.biomarkerId).toBe(forMember.memberStatus);
      expect(forStaff.value, row.biomarkerId).toBe(forMember.value);
      expect(forStaff.rawValue).toBe(row.value);
      expect(forStaff.urgency).toBe(forMember.urgency);
      expect(getBiomarkerStatusLabel(forStaff.status)).toBe(STATUS_LABEL[forMember.memberStatus]);
      expect(biomarkerNeedsPromptReview(forStaff.status)).toBe(forMember.urgency === "prompt_review");
    }
  });

  it("ignores a wrong stored status on both sides", () => {
    const staff = annotateResultRowForStaff(stored[0], "MALE", "NORMAL");
    expect(staff.status).toBe("CRITICAL");
    expect(annotateResultRow(stored[0], "MALE").memberStatus).toBe("out_of_range");
    expect(annotateResultRowForStaff(stored[3], "MALE", "OUT_OF_RANGE").status).toBe("OPTIMAL");
  });

  it("shows haematocrit in L/L and keeps what the lab recorded", () => {
    const staff = annotateResultRowForStaff(stored[2], "FEMALE", "CRITICAL");
    expect(staff.value).toBe(0.35);
    expect(staff.rawValue).toBe(35);
    expect(staff.unitConverted).toBe(true);
    expect(staff.status).toBe("OUT_OF_RANGE");
    expect(staff.direction).toBe("low");
  });

  it("staff counts add up to the member's summary counts", () => {
    for (const gender of ["MALE", "FEMALE"]) {
      const summary = buildBiomarkerSummary(stored, gender);
      const staffRows = stored
        .map((row) => annotateResultRowForStaff(row, gender, "NORMAL"))
        .filter((row) => row.memberStatus !== null);
      const count = (status: string[]) => staffRows.filter((r) => status.includes(r.status)).length;

      expect(count(["OPTIMAL"])).toBe(summary.counts.optimal);
      expect(count(["NORMAL"])).toBe(summary.counts.suboptimal);
      expect(count(["OUT_OF_RANGE", "CRITICAL"])).toBe(summary.counts.outOfRange);
      expect(count(["CRITICAL"])).toBe(summary.counts.promptReview);
      expect(staffRows.length).toBe(summary.counts.tested);
    }
  });
});

describe("health scores use the same status", () => {
  it("scoring status is the staff status in lower case", () => {
    for (const marker of allMarkers) {
      for (const sex of SEXES) {
        for (const value of probeValues(getEffectiveRange(marker, sex))) {
          const staff = staffStatusForMarker(marker.id, value, sex);
          expect(scoringStatusForMarker(marker.id, value, sex)).toBe(staff ? staff.toLowerCase() : null);
        }
      }
    }
    expect(scoringStatusForMarker("not_in_catalogue", 5, "male")).toBeNull();
  });

  it("gives the member and staff the same score whatever status is written on the row", () => {
    const ids = healthTestsConfig.flatMap((test) => test.biomarkerIds);
    const rows = (rowStatus: string) =>
      [...new Set(ids)]
        .map((biomarkerId, index) => {
          const definition = getBiomarkerById(biomarkerId);
          if (!definition) return null;
          const range = definition.ranges.male;
          // A spread of optimal, borderline and out-of-range values.
          const value = [
            (range.optimal_low + range.optimal_high) / 2,
            range.high,
            range.high * 1.6 + 1,
          ][index % 3];
          return { id: biomarkerId, biomarkerId, value, status: rowStatus, testedAt: "2026-09-03T00:00:00.000Z" };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

    for (const sex of SEXES) {
      // Member rows arrive stamped; staff rows arrive with the stored enum.
      const asMember = calculateAllHealthTestScores(sex, rows("optimal"));
      const asStaff = calculateAllHealthTestScores(sex, rows("CRITICAL"));
      expect(asStaff.overall).toBe(asMember.overall);
      expect(asStaff.categories.map((c) => [c.id, c.score, c.optimal, c.normal, c.outOfRange])).toEqual(
        asMember.categories.map((c) => [c.id, c.score, c.optimal, c.normal, c.outOfRange])
      );

      const inflammation = ["crp", "homocysteine"];
      expect(calculateStatusBasedScore(inflammation, sex, rows("optimal")).score).toBe(
        calculateStatusBasedScore(inflammation, sex, rows("critical")).score
      );
    }
  });

  it("counts a category's markers with the shared status function", () => {
    const rows = [
      { id: "1", biomarkerId: "crp", value: 1, status: "critical", testedAt: "2026-09-03T00:00:00.000Z" },
      { id: "2", biomarkerId: "homocysteine", value: 40, status: "optimal", testedAt: "2026-09-03T00:00:00.000Z" },
    ];
    const result = calculateStatusBasedScore(["crp", "homocysteine"], "male", rows);
    expect(evaluateMarker("crp", 1, "male").status).toBe("optimal");
    expect(evaluateMarker("homocysteine", 40, "male").status).toBe("out_of_range");
    expect(result.optimal).toBe(1);
    expect(result.outOfRange).toBe(1);
    expect(result.normal).toBe(0);
  });
});

describe("no second range table can creep back in", () => {
  const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

  it("every place that stores a status goes through resolveBiomarkerStatus", () => {
    for (const path of [
      "src/app/api/biomarkers/results/route.ts",
      "src/lib/persist-derived-biomarkers.ts",
      "src/lib/biomarker-status-persist.ts",
    ]) {
      const source = read(path);
      expect(source, path).toMatch(/resolveBiomarkerStatus\s*\(/);
      expect(source, path).not.toMatch(/calculateBiomarkerStatus\s*\(/);
    }
  });

  it("the admin member record API stamps results with the shared status", () => {
    const source = read("src/app/api/admin/customer-assessment/route.ts");
    expect(source).toMatch(/annotateResultRowForStaff\s*\(/);
  });

  it("the health score maths does not read the status written on a row", () => {
    const source = read("src/lib/healthTestScoring.ts");
    expect(source).not.toMatch(/result\.status/);
    // getStatusForValue survives only as the fallback inside scoringStatus.
    expect(source.match(/getStatusForValue\s*\(/g)?.length).toBe(1);
  });
});
