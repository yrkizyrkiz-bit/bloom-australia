import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BiomarkerSummary, SummaryMarker } from "@/lib/biomarkers/status/summary";
import {
  buildInsightFindings,
  dateReviewLine,
  findingPlanLink,
  panelDayKey,
  pickInsightsDate,
  previousInsightsDate,
  withFindingChanges,
  type DateReview,
  type InsightsDate,
  reviewStatus,
  suboptimalUpgradeLine,
} from "@/lib/portal/insight-findings";
import { buildMemberLoop } from "@/lib/portal/member-loop";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

type Status = SummaryMarker["status"];
function marker(id: string, name: string, status: Status, categories: string[], urgent = false): SummaryMarker {
  return {
    resultId: `r-${id}`,
    biomarkerId: id,
    name,
    code: null,
    unit: "u",
    value: 1,
    rawValue: 1,
    unitConverted: false,
    status,
    urgency: urgent ? "prompt_review" : "none",
    direction: null,
    testedAt: "2026-09-03T00:00:00.000Z",
    categories: categories as SummaryMarker["categories"],
    derived: false,
    labReportId: null,
  };
}

function summary(markers: SummaryMarker[]): BiomarkerSummary {
  const count = (status: Status) => markers.filter((item) => item.status === status).length;
  const category = (key: string, name: string) => ({
    key,
    name,
    color: "#000",
    tested: 0,
    optimal: 0,
    suboptimal: 0,
    outOfRange: 0,
    unclassified: 0,
    inPanel: 0,
    notTested: 0,
    score: null,
  });
  return {
    version: 1,
    rangeSource: "sanative-blood-panel",
    sex: "female",
    panelDate: "2026-09-03",
    counts: {
      tested: markers.length,
      optimal: count("optimal"),
      suboptimal: count("suboptimal"),
      outOfRange: count("out_of_range"),
      unclassified: count("unclassified"),
      inPanel: markers.length,
      notTested: 0,
      promptReview: markers.filter((item) => item.urgency === "prompt_review").length,
    },
    categories: [
      category("heart", "Heart Health"),
      category("liver", "Liver Function"),
      category("kidney", "Kidney Function"),
      category("nutrients", "Nutrients"),
    ],
    markers: Object.fromEntries(markers.map((item) => [item.biomarkerId, item])),
    attention: [],
  } as unknown as BiomarkerSummary;
}

const PANEL = summary([
  marker("ldl", "LDL cholesterol", "out_of_range", ["heart"]),
  marker("apob", "ApoB", "out_of_range", ["heart"]),
  marker("ferritin", "Iron stores (ferritin)", "out_of_range", ["nutrients"], true),
  marker("hdl", "HDL cholesterol", "suboptimal", ["heart"]),
  marker("alt", "ALT", "suboptimal", ["liver", "heart"]),
  marker("ast", "AST", "optimal", ["liver"]),
  marker("egfr", "Kidney filter rate", "optimal", ["kidney"]),
  marker("creatinine", "Creatinine", "optimal", ["kidney"]),
  marker("odd", "Unplaced", "unclassified", ["heart"]),
]);

describe("buildInsightFindings", () => {
  it("returns nothing without a tested panel", () => {
    expect(buildInsightFindings(null)).toBeNull();
    expect(buildInsightFindings(summary([]))).toBeNull();
  });

  it("groups results by body system within each status", () => {
    const findings = buildInsightFindings(PANEL)!;
    expect(findings.outOfRange.map((item) => item.title)).toEqual([
      "Nutrients: 1 result out of range",
      "Heart Health: 2 results out of range",
    ]);
    expect(findings.suboptimal.map((item) => item.title)).toEqual([
      "Heart Health: 1 suboptimal result",
      "Liver Function: 1 suboptimal result",
    ]);
  });

  it("puts a finding flagged for prompt review first, even when it is smaller", () => {
    const findings = buildInsightFindings(PANEL)!;
    expect(findings.outOfRange[0].key).toBe("nutrients");
    expect(findings.outOfRange[0].promptReview).toBe(true);
    expect(findings.outOfRange[1].promptReview).toBe(false);
  });

  it("counts a marker listed under two systems once, under the first", () => {
    const findings = buildInsightFindings(PANEL)!;
    const listed = [...findings.outOfRange, ...findings.suboptimal].reduce((sum, item) => sum + item.count, 0);
    expect(listed).toBe(findings.outOfRangeCount + findings.suboptimalCount);
    expect(findings.suboptimal.find((item) => item.key === "liver")?.markers).toBe("ALT");
    expect(findings.suboptimal.find((item) => item.key === "heart")?.markers).toBe("HDL cholesterol");
  });

  it("takes its totals from the shared summary, so they match Health", () => {
    const findings = buildInsightFindings(PANEL)!;
    expect(findings.tested).toBe(PANEL.counts.tested);
    expect(findings.outOfRangeCount).toBe(PANEL.counts.outOfRange);
    expect(findings.suboptimalCount).toBe(PANEL.counts.suboptimal);
    expect(findings.optimalCount).toBe(PANEL.counts.optimal);
  });

  it("names the systems where everything tested is optimal", () => {
    expect(buildInsightFindings(PANEL)!.optimalSystems).toEqual(["Kidney Function"]);
  });

  it("names up to four markers, prompt-review ones first, then says how many more", () => {
    const many = summary([
      marker("a", "Alpha", "out_of_range", ["heart"]),
      marker("b", "Bravo", "out_of_range", ["heart"]),
      marker("c", "Charlie", "out_of_range", ["heart"]),
      marker("d", "Delta", "out_of_range", ["heart"]),
      marker("e", "Echo", "out_of_range", ["heart"]),
      marker("z", "Zulu", "out_of_range", ["heart"], true),
    ]);
    expect(buildInsightFindings(many)!.outOfRange[0].markers).toBe("Zulu, Alpha, Bravo, Charlie and 2 more");
    const two = summary([marker("a", "Alpha", "suboptimal", ["heart"]), marker("b", "Bravo", "suboptimal", ["heart"])]);
    expect(buildInsightFindings(two)!.suboptimal[0].markers).toBe("Alpha and Bravo");
  });

  it("links each finding to Health at that body system", () => {
    expect(buildInsightFindings(PANEL)!.outOfRange[1].href).toBe("/dashboard/health/biomarkers?category=heart");
  });
});

describe("findingPlanLink", () => {
  const step = (stepType: string, state: string, href: string | null) => ({
    stepType,
    state,
    action: { href, label: "Book" },
  }) as never;

  it("sends an out-of-range finding to the open doctor consult", () => {
    const link = findingPlanLink({
      status: "out_of_range",
      steps: [step("DOCTOR_CONSULT", "CURRENT", "/dashboard/consult/book")],
      planTier: "HEALTH_CHECK",
    });
    expect(link).toEqual({ label: "In your plan: doctor consult", href: "/dashboard/consult/book" });
  });

  it("sends it to the action plan once no consult is open", () => {
    const link = findingPlanLink({
      status: "out_of_range",
      steps: [step("DOCTOR_CONSULT", "DONE", "/dashboard/consult/book")],
      planTier: "SANATIVE_360",
    });
    expect(link).toEqual({ label: "In your Restore and Optimise action plan", href: "/dashboard/journey#action-plan" });
  });

  it("sends a suboptimal finding to the member's action plan, named for their package", () => {
    const open = [step("DOCTOR_CONSULT", "CURRENT", "/dashboard/consult/book")];
    expect(findingPlanLink({ status: "suboptimal", steps: open, planTier: "HEALTH_CHECK" }).label).toBe(
      "In your Restore action plan"
    );
    expect(findingPlanLink({ status: "suboptimal", steps: [], planTier: null }).label).toBe("In your Action plan");
  });
});

describe("suboptimalUpgradeLine", () => {
  it("shows for a Health Check member with suboptimal results only", () => {
    expect(suboptimalUpgradeLine("HEALTH_CHECK", 3)).toEqual({
      label: "Sanative 360 retests these and builds on your action plan.",
      href: "/dashboard/services/sanative-360",
    });
    expect(suboptimalUpgradeLine("HEALTH_CHECK", 0)).toBeNull();
    expect(suboptimalUpgradeLine("SANATIVE_360", 3)).toBeNull();
    expect(suboptimalUpgradeLine(null, 3)).toBeNull();
  });
});

describe("reviewStatus", () => {
  const restore = (signals: Parameters<typeof buildMemberLoop>[0]) => buildMemberLoop(signals).restore;
  const BASE = {
    planTier: "HEALTH_CHECK" as const,
    bloodOnFile: false,
    dexaOnFile: false,
    physicalOnFile: false,
    doctorReportApproved: false,
    resultsConsultDone: false,
  };

  it("follows the loop from results to review to consult", () => {
    expect(reviewStatus(restore(BASE))?.stage).toBe("awaiting_results");
    expect(reviewStatus(restore({ ...BASE, bloodOnFile: true }))?.stage).toBe("in_review");
    expect(reviewStatus(restore({ ...BASE, bloodOnFile: true, doctorReportApproved: true }))?.stage).toBe("reviewed");
    expect(
      reviewStatus(restore({ ...BASE, bloodOnFile: true, doctorReportApproved: true, resultsConsultDone: true }))?.stage
    ).toBe("discussed");
  });

  it("says the findings show before the doctor's report is approved", () => {
    expect(reviewStatus(restore({ ...BASE, bloodOnFile: true }))?.line).toBe(
      "Your doctor is reviewing these results. Their report appears below once it is approved."
    );
  });

  it("never calls a new cycle reviewed on the strength of the last one", () => {
    const status = reviewStatus(restore({ ...BASE, doctorReportApproved: true, resultsConsultDone: true }));
    expect(status?.stage).toBe("awaiting_results");
  });

  it("says nothing when the loop has no Restore status (an older cached payload, or no package)", () => {
    expect(reviewStatus(undefined)).toBeNull();
    expect(reviewStatus(buildMemberLoop({ ...BASE, planTier: null }).restore)).toBeNull();
  });
});

describe("insights wiring", () => {
  it("shows findings only with the loop layout on, for members with results", () => {
    const source = read("src/components/portal/insights/InsightFindings.tsx");
    expect(source).toContain('const show = loopLayout && Boolean(portal) && hasPortalFeature(portal, "biomarkerResults");');
    expect(source).toContain("buildInsightFindings(data.summary)");
    expect(source).not.toContain("bg-white");
    expect(read("src/app/dashboard/reports/page.tsx")).toContain("<InsightFindings />");
  });

  it("uses the one status badge, so the three status words match the rest of the portal", () => {
    const source = read("src/components/portal/insights/InsightFindings.tsx");
    for (const status of ["out_of_range", "suboptimal", "optimal"]) {
      expect(source).toContain(`<StatusBadge status="${status}" />`);
    }
  });

  it("puts a Suboptimal result in the look-out band of a newly generated report", () => {
    const source = read("src/lib/holistic-health-report.ts");
    expect(source).toContain('if (status === "optimal") return "good";');
    expect(source).not.toContain('status === "optimal" || status === "normal"');
  });
});

describe("one test at a time", () => {
  const date = (dateKey: string, state: DateReview["state"] = "none"): InsightsDate => ({
    dateKey,
    review: { state, reviewedByName: state === "reviewed" ? "Dr Example" : null, reviewedOn: state === "reviewed" ? "2026-12-30" : null },
  });
  const DATES = [date("2027-03-01"), date("2026-09-03", "reviewed"), date("2026-03-01", "in_review")];

  it("opens on the newest test unless a test on file is asked for", () => {
    expect(pickInsightsDate(DATES, null)?.dateKey).toBe("2027-03-01");
    expect(pickInsightsDate(DATES, "2026-09-03")?.dateKey).toBe("2026-09-03");
    expect(pickInsightsDate(DATES, "2020-01-01")?.dateKey).toBe("2027-03-01");
    expect(pickInsightsDate([], "2026-09-03")).toBeNull();
  });

  it("compares with the test before it, and the oldest with nothing", () => {
    expect(previousInsightsDate(DATES, "2027-03-01")?.dateKey).toBe("2026-09-03");
    expect(previousInsightsDate(DATES, "2026-03-01")).toBeNull();
    expect(previousInsightsDate(DATES, "2020-01-01")).toBeNull();
  });

  it("says a new test is with the doctor, whether or not a draft exists", () => {
    for (const state of ["none", "in_review"] as const) {
      expect(dateReviewLine({ review: date("2027-03-01", state).review, isNewest: true, consultDone: false, reviewedOnLabel: null })).toBe(
        "Your doctor is reviewing these results. Their report appears below once it is approved."
      );
    }
  });

  it("points the newest reviewed test at the consult until the consult is done", () => {
    const review = date("2026-09-03", "reviewed").review;
    expect(dateReviewLine({ review, isNewest: true, consultDone: false, reviewedOnLabel: "Wed 30 Dec 2026" })).toBe(
      "Your doctor has reviewed these results. Your consult is where you go through them together."
    );
    expect(dateReviewLine({ review, isNewest: true, consultDone: true, reviewedOnLabel: "Wed 30 Dec 2026" })).toBe(
      "Reviewed by Dr Example on Wed 30 Dec 2026."
    );
  });

  it("says plainly what an earlier test has", () => {
    expect(dateReviewLine({ review: date("2026-09-03", "reviewed").review, isNewest: false, consultDone: false, reviewedOnLabel: null })).toBe(
      "Reviewed by Dr Example."
    );
    expect(dateReviewLine({ review: date("2026-03-01", "in_review").review, isNewest: false, consultDone: false, reviewedOnLabel: null })).toBe(
      "The doctor's report for this test was not approved."
    );
    expect(dateReviewLine({ review: date("2026-03-01").review, isNewest: false, consultDone: false, reviewedOnLabel: null })).toBe(
      "There is no doctor's report for this test."
    );
    expect(dateReviewLine({ review: null, isNewest: true, consultDone: false, reviewedOnLabel: null })).toBeNull();
  });
});

describe("what changed since the last test", () => {
  const BEFORE = summary([
    marker("ldl", "LDL cholesterol", "out_of_range", ["heart"]),
    marker("apob", "ApoB", "out_of_range", ["heart"]),
    marker("hdl", "HDL cholesterol", "suboptimal", ["heart"]),
    marker("alt", "ALT", "suboptimal", ["liver"]),
  ]);
  const AFTER = summary([
    marker("ldl", "LDL cholesterol", "out_of_range", ["heart"]),
    marker("apob", "ApoB", "optimal", ["heart"]),
    marker("hdl", "HDL cholesterol", "suboptimal", ["heart"]),
    marker("alt", "ALT", "suboptimal", ["liver"]),
    marker("ast", "AST", "suboptimal", ["liver"]),
    marker("ferritin", "Ferritin", "out_of_range", ["nutrients"]),
  ]);

  it("says fewer, more or the same for each finding", () => {
    const changed = withFindingChanges(buildInsightFindings(AFTER)!, buildInsightFindings(BEFORE), "Thu 3 Sep 2026");
    const text = Object.fromEntries([...changed.outOfRange, ...changed.suboptimal].map((item) => [`${item.status}|${item.key}`, item.change]));
    expect(text["out_of_range|heart"]).toBe("1 fewer than Thu 3 Sep 2026");
    expect(text["suboptimal|heart"]).toBe("Same as Thu 3 Sep 2026");
    expect(text["suboptimal|liver"]).toBe("1 more than Thu 3 Sep 2026");
    // A body system with nothing flagged last time is compared with zero.
    expect(text["out_of_range|nutrients"]).toBe("1 more than Thu 3 Sep 2026");
  });

  it("adds nothing when there is no earlier test", () => {
    const current = buildInsightFindings(AFTER)!;
    expect(withFindingChanges(current, null, "")).toBe(current);
    expect(current.outOfRange.every((item) => item.change === undefined)).toBe(true);
  });

  it("dates a panel by its results, whatever the summary's own date field says", () => {
    const panel = summary([marker("ldl", "LDL", "optimal", ["heart"])]);
    expect(panelDayKey({ ...panel, panelDate: "2026-09-02" })).toBe("2026-09-03");
    expect(panelDayKey(null)).toBeNull();
  });
});

describe("Insights layout wiring", () => {
  it("drives the findings and the report from one address parameter", () => {
    const findings = read("src/components/portal/insights/InsightFindings.tsx");
    expect(findings).toContain('const DATE_PARAM = "date";');
    expect(findings).toContain("router.replace(");
    const panel = read("src/components/dashboard/GeneratedAIReportPanel.tsx");
    expect(panel).toContain('useSearchParams().get("date")');
    expect(panel).toContain("dateNav={loopLayout ? null : dateNav}");
    expect(panel).toContain("setNoReportForDate(Boolean(requestedDate) && requestedIndex < 0);");
    expect(panel).toContain("reportIsForAnEarlierTest");
  });

  it("folds the full report away where the loop layout is on, and leaves it as it was where it is off", () => {
    const page = read("src/app/dashboard/reports/page.tsx");
    expect(page).toContain("<details");
    expect(page).toContain("Your doctor's full report");
    expect(page).toMatch(/\) : \(\s*report\s*\)\}/);
  });

  it("chooses the report that counts by package, and only reads", () => {
    const service = read("src/lib/portal/insights-service.ts");
    expect(service).toContain('plan.tier === "SANATIVE_360" || plan.tier === "SANATIVE_360_PLUS"');
    expect(service).toContain("listMemberHolisticReports(userId)");
    expect(service).toContain("doctorReportApprovedAt");
    const code = service.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(code).not.toMatch(/prisma\.\w+\.(create|update|updateMany|upsert|delete|deleteMany)\(/);
  });

  it("serves Insights to the signed-in member only", () => {
    const route = read("src/app/api/portal/insights/route.ts");
    expect(route).toContain("requireMember()");
    expect(route).toContain("isDayKey(requested) ? requested : null");
    expect(route).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });

  it("dates the Blood card on Health from the results", () => {
    expect(read("src/components/portal/health/DiscoverHeader.tsx")).toContain("panelDateKey: panelDayKey(summary)");
  });
});
