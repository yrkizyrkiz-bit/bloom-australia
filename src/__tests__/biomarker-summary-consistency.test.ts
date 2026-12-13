import { describe, expect, it } from "vitest";
import { filterToLatestPanelDate } from "@/lib/biomarkers/panel-scoped";
import { isCatalogBiomarker } from "@/lib/catalog-biomarkers";
import {
  annotateResultRow,
  annotateResultRows,
  buildBiomarkerSummary,
  buildRangeBarLayout,
  categoryStatusScore,
  evaluateMarker,
  formatThreshold,
  getCanonicalMarkerIds,
  getMarkerRangeModel,
  LABEL_EDGE,
  LABEL_MIN_GAP,
  memberResultHeadline,
  MEMBER_STATUSES,
  segmentsFromBand,
  sortMarkersByPriority,
  spreadLabelPositions,
  toLegacyBiomarkerStats,
  toLegacyStatusEnum,
  toMemberStatus,
  type MemberStatus,
  type Sex,
  type SummaryInputResult,
} from "@/lib/biomarkers/status";

const LATEST = "2026-12-01T01:30:00.000Z";
const LATEST_LATER_SAME_DAY = "2026-12-01T09:00:00.000Z";
const OLDER = "2026-06-01T01:30:00.000Z";

/** A value that lands in the wanted status for this marker and sex, read from the range table. */
function valueWithStatus(biomarkerId: string, sex: Sex, wanted: Exclude<MemberStatus, "unclassified">): number {
  const band = getMarkerRangeModel(biomarkerId, sex)!.band!;
  const candidates =
    wanted === "optimal"
      ? [(band.optimalLow + band.optimalHigh) / 2]
      : wanted === "suboptimal"
        ? [(band.optimalHigh + band.normalHigh) / 2, (band.normalLow + band.optimalLow) / 2]
        : [band.normalHigh * 1.05 + 0.01, band.normalLow - Math.abs(band.normalLow) * 0.05 - 0.01];
  const value = candidates.find((candidate) => evaluateMarker(biomarkerId, candidate, sex).status === wanted);
  if (value === undefined) throw new Error(`No ${wanted} value for ${biomarkerId}/${sex}`);
  return value;
}

let nextId = 0;
function row(biomarkerId: string, value: number, testedAt = LATEST): SummaryInputResult & { status: string } {
  nextId += 1;
  return { id: `r${nextId}`, biomarkerId, value, testedAt, status: "NORMAL", labReportId: null };
}

/** A seeded member: one current panel, one older panel, and the awkward cases. */
function seededMember(sex: Sex) {
  return [
    row("ldl_cholesterol", valueWithStatus("ldl_cholesterol", sex, "suboptimal")),
    row("hdl_cholesterol", valueWithStatus("hdl_cholesterol", sex, "optimal")),
    row("triglycerides", valueWithStatus("triglycerides", sex, "out_of_range")),
    row("vitamin_d", valueWithStatus("vitamin_d", sex, "out_of_range")),
    row("tsh", valueWithStatus("tsh", sex, "optimal")),
    row("ferritin", valueWithStatus("ferritin", sex, "suboptimal")),
    // Shown under both Heart and Inflammation; must be counted once.
    row("crp", valueWithStatus("crp", sex, "optimal")),
    // Lab reported a percentage; the range is a volume fraction.
    row("hematocrit", 45),
    // Same marker twice on the panel day: the later reading wins.
    row("glucose", valueWithStatus("glucose", sex, "out_of_range"), LATEST),
    row("glucose", valueWithStatus("glucose", sex, "optimal"), LATEST_LATER_SAME_DAY),
    // Not on the current panel: must not be backfilled from the older draw.
    row("alt", valueWithStatus("alt", sex, "out_of_range"), OLDER),
    row("ldl_cholesterol", valueWithStatus("ldl_cholesterol", sex, "out_of_range"), OLDER),
    // Retired and unknown markers never reach a member.
    row("apob", 1.2),
    row("not_a_marker", 5),
  ];
}

const EXPECTED_ON_PANEL = [
  "ldl_cholesterol",
  "hdl_cholesterol",
  "triglycerides",
  "vitamin_d",
  "tsh",
  "ferritin",
  "crp",
  "hematocrit",
  "glucose",
];

describe("biomarker summary", () => {
  it("describes only the newest panel, one result per catalogue marker", () => {
    const summary = buildBiomarkerSummary(seededMember("male"), "MALE");
    expect(Object.keys(summary.markers).sort()).toEqual([...EXPECTED_ON_PANEL].sort());
    expect(summary.panelDate).toBe("2026-12-01");
    expect(summary.counts.tested).toBe(EXPECTED_ON_PANEL.length);
    expect(summary.markers.alt).toBeUndefined();
    expect(summary.markers.apob).toBeUndefined();
    expect(summary.markers.not_a_marker).toBeUndefined();
  });

  it("classifies each seeded result as intended", () => {
    const { markers } = buildBiomarkerSummary(seededMember("male"), "MALE");
    expect(markers.ldl_cholesterol.status).toBe("suboptimal");
    expect(markers.hdl_cholesterol.status).toBe("optimal");
    expect(markers.triglycerides.status).toBe("out_of_range");
    expect(markers.vitamin_d.status).toBe("out_of_range");
    expect(markers.tsh.status).toBe("optimal");
    expect(markers.ferritin.status).toBe("suboptimal");
    expect(markers.crp.status).toBe("optimal");
    // Later same-day reading wins.
    expect(markers.glucose.status).toBe("optimal");
  });

  it("normalises a percentage haematocrit before classifying it (D4)", () => {
    const { markers } = buildBiomarkerSummary(seededMember("male"), "MALE");
    expect(markers.hematocrit).toMatchObject({
      value: 0.45,
      rawValue: 45,
      unitConverted: true,
      status: "optimal",
      urgency: "none",
      unit: "L/L",
    });
  });

  it("makes the status counts add up to the tested total", () => {
    for (const sex of ["male", "female"] as const) {
      const { counts } = buildBiomarkerSummary(seededMember(sex), sex);
      expect(counts.optimal + counts.suboptimal + counts.outOfRange + counts.unclassified).toBe(counts.tested);
      expect(counts.tested + counts.notTested).toBe(counts.inPanel);
      expect(counts.notTested).toBeGreaterThanOrEqual(0);
    }
  });

  it("counts a marker shown under two categories once in the totals (D1)", () => {
    const summary = buildBiomarkerSummary(seededMember("male"), "MALE");
    expect(summary.markers.crp.categories.sort()).toEqual(["heart", "inflammation"]);

    const heart = summary.categories.find((category) => category.key === "heart")!;
    const inflammation = summary.categories.find((category) => category.key === "inflammation")!;
    expect(heart.tested).toBeGreaterThanOrEqual(1);
    expect(inflammation.tested).toBeGreaterThanOrEqual(1);

    const testedAcrossCategories = summary.categories.reduce((sum, category) => sum + category.tested, 0);
    // crp appears in two categories, so the category sum is exactly one more than the total.
    expect(testedAcrossCategories).toBe(summary.counts.tested + 1);
  });

  it("keeps each category's own numbers consistent", () => {
    const summary = buildBiomarkerSummary(seededMember("female"), "FEMALE");
    for (const category of summary.categories) {
      expect(
        category.optimal + category.suboptimal + category.outOfRange + category.unclassified,
        category.key
      ).toBe(category.tested);
      expect(category.tested + category.notTested).toBe(category.inPanel);
      expect(category.score).toBe(categoryStatusScore(category));
      if (category.tested === 0) expect(category.score).toBeNull();
    }
  });

  it("lists out-of-range markers for attention, and only those", () => {
    const summary = buildBiomarkerSummary(seededMember("male"), "MALE");
    const outOfRange = Object.values(summary.markers)
      .filter((marker) => marker.status === "out_of_range")
      .map((marker) => marker.biomarkerId)
      .sort();
    expect([...summary.attention].sort()).toEqual(outOfRange);
    expect(summary.attention).toHaveLength(summary.counts.outOfRange);
    expect(outOfRange).toEqual(["triglycerides", "vitamin_d"]);
  });

  it("puts results needing prompt review first, without changing their status", () => {
    const band = getMarkerRangeModel("vitamin_d", "male")!.band!;
    expect(band.criticalLow).toBeDefined();
    const summary = buildBiomarkerSummary(
      [
        row("triglycerides", valueWithStatus("triglycerides", "male", "out_of_range")),
        row("vitamin_d", band.criticalLow! - 1),
      ],
      "MALE"
    );
    expect(summary.attention[0]).toBe("vitamin_d");
    expect(summary.markers.vitamin_d.urgency).toBe("prompt_review");
    expect(summary.markers.vitamin_d.status).toBe("out_of_range");
    expect(summary.counts.promptReview).toBe(1);
  });

  it("does not depend on the order results arrive in", () => {
    const rows = seededMember("male");
    const forward = buildBiomarkerSummary(rows, "MALE");
    const reversed = buildBiomarkerSummary([...rows].reverse(), "MALE");
    expect(reversed.counts).toEqual(forward.counts);
    expect(reversed.categories).toEqual(forward.categories);
    expect(reversed.attention).toEqual(forward.attention);
  });

  it("uses the member's sex to choose ranges", () => {
    const value = 0.52; // optimal for men, above the reference range for women
    const male = buildBiomarkerSummary([row("hematocrit", value)], "MALE");
    const female = buildBiomarkerSummary([row("hematocrit", value)], "FEMALE");
    expect(male.markers.hematocrit.status).toBe("optimal");
    expect(female.markers.hematocrit.status).toBe("out_of_range");
    expect(male.sex).toBe("male");
    expect(female.sex).toBe("female");
  });

  it("returns a complete, empty summary for a member with no results", () => {
    const summary = buildBiomarkerSummary([], "FEMALE");
    expect(summary.panelDate).toBeNull();
    expect(summary.counts).toMatchObject({
      tested: 0,
      optimal: 0,
      suboptimal: 0,
      outOfRange: 0,
      unclassified: 0,
      promptReview: 0,
    });
    expect(summary.counts.notTested).toBe(summary.counts.inPanel);
    expect(summary.attention).toEqual([]);
    expect(summary.markers).toEqual({});
    for (const category of summary.categories) {
      expect(category.tested).toBe(0);
      expect(category.score).toBeNull();
    }
  });

  it("survives malformed rows instead of throwing", () => {
    const messy = [
      row("ldl_cholesterol", Number.NaN),
      row("tsh", valueWithStatus("tsh", "male", "optimal"), "not a date"),
      { id: "x", biomarkerId: undefined as unknown as string, value: 1, testedAt: LATEST },
      null as unknown as SummaryInputResult,
      row("hdl_cholesterol", valueWithStatus("hdl_cholesterol", "male", "optimal")),
    ];
    const summary = buildBiomarkerSummary(messy, undefined);
    // A value that is not a number is a result we cannot classify, never a healthy one.
    expect(summary.markers.ldl_cholesterol.status).toBe("unclassified");
    expect(summary.markers.hdl_cholesterol.status).toBe("optimal");
    // A result with no usable date cannot be placed on a panel.
    expect(summary.markers.tsh).toBeUndefined();
    expect(summary.counts.tested).toBe(2);
    expect(summary.counts.unclassified).toBe(1);
  });

  it("orders markers out of range first for display", () => {
    const summary = buildBiomarkerSummary(seededMember("male"), "MALE");
    const ordered = sortMarkersByPriority(Object.values(summary.markers)).map((marker) => marker.status);
    const rank = { out_of_range: 0, suboptimal: 1, optimal: 2, unclassified: 3 } as const;
    for (let index = 1; index < ordered.length; index += 1) {
      expect(rank[ordered[index]]).toBeGreaterThanOrEqual(rank[ordered[index - 1]]);
    }
  });
});

/**
 * Regression guard for D1 to D3: every surface must show the same numbers.
 * Each block below reproduces how one page arrives at its counts.
 */
describe("cross-page consistency for a seeded member", () => {
  for (const sex of ["male", "female"] as const) {
    describe(`${sex} member`, () => {
      const stored = seededMember(sex);
      const summary = buildBiomarkerSummary(stored, sex);

      it("Overview's legacy stats equal the summary", () => {
        const legacy = toLegacyBiomarkerStats(summary);
        expect(legacy.total).toBe(summary.counts.tested);
        expect(legacy.optimal).toBe(summary.counts.optimal);
        expect(legacy.normal).toBe(summary.counts.suboptimal);
        expect(legacy.outOfRange).toBe(summary.counts.outOfRange);
        expect(legacy.critical).toBe(0);
      });

      it("counting the stamped result rows gives the same numbers (organ pages, history)", () => {
        const panel = filterToLatestPanelDate(
          annotateResultRows(stored.filter((result) => isCatalogBiomarker(result.biomarkerId)), sex)
        );
        const tally = { optimal: 0, suboptimal: 0, out_of_range: 0, unclassified: 0 };
        for (const result of panel) tally[toMemberStatus(result.status)] += 1;

        expect(panel).toHaveLength(summary.counts.tested);
        expect(tally.optimal).toBe(summary.counts.optimal);
        expect(tally.suboptimal).toBe(summary.counts.suboptimal);
        expect(tally.out_of_range).toBe(summary.counts.outOfRange);
      });

      it("a card computing status from the value agrees with the summary for every marker", () => {
        for (const marker of Object.values(summary.markers)) {
          const fromCard = evaluateMarker(marker.biomarkerId, marker.rawValue, sex);
          expect(fromCard.status, marker.biomarkerId).toBe(marker.status);
          expect(fromCard.value).toBe(marker.value);
          // A page handed the already-normalised value must reach the same answer.
          expect(evaluateMarker(marker.biomarkerId, marker.value, sex).status).toBe(marker.status);
        }
      });

      it("the Biomarkers page's status filters partition the tested markers", () => {
        const byStatus = (wanted: MemberStatus) =>
          Object.values(summary.markers).filter(
            (marker) => evaluateMarker(marker.biomarkerId, marker.value, sex).status === wanted
          ).length;
        expect(byStatus("optimal")).toBe(summary.counts.optimal);
        expect(byStatus("suboptimal")).toBe(summary.counts.suboptimal);
        expect(byStatus("out_of_range")).toBe(summary.counts.outOfRange);
        expect(byStatus("unclassified")).toBe(summary.counts.unclassified);
      });

      it("the detail headline agrees with the badge for every marker", () => {
        for (const marker of Object.values(summary.markers)) {
          const headline = memberResultHeadline(marker.name, marker.status, marker.direction);
          if (marker.status === "optimal") expect(headline).toMatch(/optimal range/);
          if (marker.status === "suboptimal") expect(headline).toMatch(/not ideal/);
          if (marker.status === "out_of_range") expect(headline).toMatch(/outside the reference range/);
          expect(headline).not.toMatch(/in range\.|looks good|critical|attention/i);
        }
      });

      it("only ever produces the four statuses", () => {
        for (const marker of Object.values(summary.markers)) {
          expect(MEMBER_STATUSES).toContain(marker.status);
        }
      });
    });
  }
});

describe("result annotation", () => {
  it("stamps status and canonical value onto a stored row", () => {
    const stamped = annotateResultRow({ biomarkerId: "hematocrit", value: 45, status: "CRITICAL" }, "MALE");
    expect(stamped).toMatchObject({
      value: 0.45,
      rawValue: 45,
      unitConverted: true,
      status: "OPTIMAL",
      memberStatus: "optimal",
      urgency: "none",
    });
  });

  it("never emits CRITICAL as a status; urgency carries that instead", () => {
    const band = getMarkerRangeModel("vitamin_d", "male")!.band!;
    const stamped = annotateResultRow(
      { biomarkerId: "vitamin_d", value: band.criticalLow! - 1, status: "CRITICAL" },
      "MALE"
    );
    expect(stamped.status).toBe("OUT_OF_RANGE");
    expect(stamped.memberStatus).toBe("out_of_range");
    expect(stamped.urgency).toBe("prompt_review");
  });

  it("leaves a marker outside the catalogue untouched", () => {
    const original = { biomarkerId: "not_a_marker", value: 7, status: "NORMAL", extra: "kept" };
    expect(annotateResultRow(original, "FEMALE")).toEqual({
      ...original,
      rawValue: 7,
      unitConverted: false,
      memberStatus: "unclassified",
      urgency: "none",
    });
  });

  it("does not mutate its input and is idempotent", () => {
    const original = { biomarkerId: "hematocrit", value: 45, status: "CRITICAL" };
    const once = annotateResultRow(original, "MALE");
    expect(original).toEqual({ biomarkerId: "hematocrit", value: 45, status: "CRITICAL" });
    const twice = annotateResultRow(once, "MALE");
    expect(twice.value).toBe(once.value);
    expect(twice.status).toBe(once.status);
    expect(twice.memberStatus).toBe(once.memberStatus);
  });

  it("round-trips every status through the stored enum", () => {
    expect(toMemberStatus(toLegacyStatusEnum("optimal", "x"))).toBe("optimal");
    expect(toMemberStatus(toLegacyStatusEnum("suboptimal", "x"))).toBe("suboptimal");
    expect(toMemberStatus(toLegacyStatusEnum("out_of_range", "x"))).toBe("out_of_range");
    expect(toLegacyStatusEnum("unclassified", "NORMAL")).toBe("NORMAL");
  });
});

describe("range bar layout", () => {
  const segments = segmentsFromBand({ normalLow: 2, optimalLow: 4, optimalHigh: 6, normalHigh: 8 });

  it("tiles the bar exactly, with no gaps or overlaps", () => {
    const layout = buildRangeBarLayout(segments, 5)!;
    expect(layout.segments).toHaveLength(5);
    let cursor = 0;
    for (const segment of layout.segments) {
      expect(segment.left).toBeCloseTo(cursor, 6);
      expect(segment.width).toBeGreaterThan(0);
      cursor += segment.width;
    }
    expect(cursor).toBeCloseTo(100, 6);
  });

  it("labels every threshold and places the marker inside the right segment", () => {
    const layout = buildRangeBarLayout(segments, 5)!;
    expect(layout.thresholds.map((threshold) => threshold.label)).toEqual(["2", "4", "6", "8"]);
    const optimal = layout.segments.find((segment) => segment.status === "optimal")!;
    expect(layout.marker!).toBeGreaterThanOrEqual(optimal.left);
    expect(layout.marker!).toBeLessThanOrEqual(optimal.left + optimal.width);
    expect(layout.markerClamped).toBe(false);
  });

  it("pins the marker to an edge when the value is off the scale", () => {
    expect(buildRangeBarLayout(segments, 500)).toMatchObject({ marker: 100, markerClamped: true });
    expect(buildRangeBarLayout(segments, -500)).toMatchObject({ marker: 0, markerClamped: true });
  });

  it("draws the scale without a marker for an untested marker", () => {
    expect(buildRangeBarLayout(segments, null)!.marker).toBeNull();
    expect(buildRangeBarLayout(segments, Number.NaN)!.marker).toBeNull();
  });

  it("returns nothing to draw without segments", () => {
    expect(buildRangeBarLayout([], 5)).toBeNull();
  });

  it("lays out every marker in the catalogue for both sexes", () => {
    for (const id of getCanonicalMarkerIds()) {
      for (const sex of ["male", "female"] as const) {
        const model = getMarkerRangeModel(id, sex)!;
        const layout = buildRangeBarLayout(model.segments, model.band!.optimalLow);
        expect(layout, `${id}/${sex}`).not.toBeNull();
        const total = layout!.segments.reduce((sum, segment) => sum + segment.width, 0);
        expect(total, `${id}/${sex}`).toBeCloseTo(100, 4);
        for (const segment of layout!.segments) {
          expect(Number.isFinite(segment.left) && Number.isFinite(segment.width), `${id}/${sex}`).toBe(true);
        }
      }
    }
  });

  it("leaves well-spaced labels exactly where their boundary is", () => {
    const layout = buildRangeBarLayout(segments, 5)!;
    for (const threshold of layout.thresholds) {
      expect(threshold.labelPosition).toBeCloseTo(threshold.position, 6);
    }
    expect(spreadLabelPositions([10, 40, 70, 90])).toEqual([10, 40, 70, 90]);
  });

  it("moves two close labels apart evenly instead of printing one on the other", () => {
    const spread = spreadLabelPositions([16.7, 18.5, 55, 83]);
    expect(spread[1] - spread[0]).toBeCloseTo(LABEL_MIN_GAP, 6);
    // moved by the same amount either side of where they were
    expect((spread[0] + spread[1]) / 2).toBeCloseTo((16.7 + 18.5) / 2, 6);
    expect(spread.slice(2)).toEqual([55, 83]);
  });

  it("keeps spread labels on the bar at both ends", () => {
    const left = spreadLabelPositions([0, 1, 2]);
    expect(left[0]).toBeCloseTo(LABEL_EDGE, 6);
    expect(left[2]).toBeCloseTo(LABEL_EDGE + 2 * LABEL_MIN_GAP, 6);
    const right = spreadLabelPositions([98, 99, 100]);
    expect(right[2]).toBeCloseTo(100 - LABEL_EDGE, 6);
    expect(right[0]).toBeCloseTo(100 - LABEL_EDGE - 2 * LABEL_MIN_GAP, 6);
  });

  it("shares the bar evenly when there are more labels than fit", () => {
    const many = spreadLabelPositions(Array.from({ length: 30 }, () => 50));
    expect(many[0]).toBeCloseTo(LABEL_EDGE, 6);
    expect(many[29]).toBeCloseTo(100 - LABEL_EDGE, 6);
    for (let i = 1; i < many.length; i++) expect(many[i]).toBeGreaterThan(many[i - 1]);
  });

  it("copes with empty, single and unusable input", () => {
    expect(spreadLabelPositions([])).toEqual([]);
    expect(spreadLabelPositions([50])).toEqual([50]);
    expect(spreadLabelPositions([-20])).toEqual([LABEL_EDGE]);
    expect(spreadLabelPositions([Number.NaN, 50])).toEqual([LABEL_EDGE, 50]);
  });

  it("never overlaps or reorders labels for any marker in the catalogue", () => {
    for (const id of getCanonicalMarkerIds()) {
      for (const sex of ["male", "female"] as const) {
        const model = getMarkerRangeModel(id, sex)!;
        const { thresholds } = buildRangeBarLayout(model.segments, null)!;
        for (let i = 0; i < thresholds.length; i++) {
          const at = thresholds[i].labelPosition;
          expect(at, `${id}/${sex}`).toBeGreaterThanOrEqual(LABEL_EDGE - 1e-9);
          expect(at, `${id}/${sex}`).toBeLessThanOrEqual(100 - LABEL_EDGE + 1e-9);
          if (i > 0) {
            expect(at - thresholds[i - 1].labelPosition, `${id}/${sex}`).toBeGreaterThanOrEqual(
              LABEL_MIN_GAP - 1e-9
            );
          }
        }
      }
    }
  });

  it("prints the adopted TSH boundaries 0.4 and 0.5 as two separate labels", () => {
    const model = getMarkerRangeModel("tsh", "female")!;
    const { thresholds } = buildRangeBarLayout(model.segments, 7.33)!;
    expect(thresholds.map((threshold) => threshold.label)).toEqual(["0.4", "0.5", "2.5", "4"]);
    expect(thresholds[1].labelPosition - thresholds[0].labelPosition).toBeGreaterThanOrEqual(
      LABEL_MIN_GAP - 1e-9
    );
  });

  it("formats thresholds without float noise", () => {
    expect(formatThreshold(0.30000000000000004)).toBe("0.3");
    expect(formatThreshold(5)).toBe("5");
    expect(formatThreshold(5.5)).toBe("5.5");
    expect(formatThreshold(120)).toBe("120");
    expect(formatThreshold(0.357)).toBe("0.357");
    expect(formatThreshold(-0.5)).toBe("-0.5");
  });
});

describe("result headline (D3)", () => {
  it("says which way a result is off", () => {
    expect(memberResultHeadline("LDL Cholesterol", "out_of_range", "high")).toBe(
      "Your LDL Cholesterol is high and outside the reference range."
    );
    expect(memberResultHeadline("Vitamin D", "out_of_range", "low")).toBe(
      "Your Vitamin D is low and outside the reference range."
    );
    expect(memberResultHeadline("LDL Cholesterol", "suboptimal", "high")).toBe(
      "Your LDL Cholesterol is a little high: acceptable, but not ideal."
    );
    expect(memberResultHeadline("TSH", "optimal", null)).toBe("Your TSH is in the optimal range.");
  });

  it("copes with a missing direction or name", () => {
    expect(memberResultHeadline("TSH", "suboptimal", null)).toBe("Your TSH is acceptable, but not ideal.");
    expect(memberResultHeadline("TSH", "out_of_range", null)).toBe("Your TSH is outside the reference range.");
    expect(memberResultHeadline("  ", "optimal", null)).toBe("Your result is in the optimal range.");
    expect(memberResultHeadline("TSH", "unclassified", null)).toMatch(/no range is defined/);
  });
});
