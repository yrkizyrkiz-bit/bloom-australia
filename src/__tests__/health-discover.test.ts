import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { DexaFulfilmentStatus } from "@/lib/dexa/fulfilment-shared";
import {
  assessmentPageTitle,
  ORGAN_SYSTEM_KEYS,
  bodySystemCard,
  discoverAssessments,
  loopHealthTabs,
  loopReportsTabs,
  notMeasuredCopy,
  splitBodySystems,
  type BodySystemInput,
  type DiscoverInput,
} from "@/lib/portal/health-discover";
import { HEALTH_TABS, REPORTS_TABS } from "@/lib/portal/navigation";
import type { Vo2FulfilmentStatus } from "@/lib/vo2/fulfilment-shared";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

const NO_DEXA: DexaFulfilmentStatus = {
  purchased: false,
  needsBooking: false,
  scanCompleted: false,
  reportReady: false,
  reminderId: null,
  appointment: null,
  bookHref: "/dashboard/services/dexa-scan/book",
  reportHref: "/dashboard/reports/dexa",
  title: "DEXA",
};
const NO_VO2: Vo2FulfilmentStatus = {
  purchased: false,
  needsBooking: false,
  assessmentCompleted: false,
  reportReady: false,
  reminderId: null,
  appointment: null,
  bookHref: "/dashboard/services/vo2-max/book",
  reportHref: "/dashboard/reports/vo2",
  title: "VO2",
};
const appointment = (status: string) => ({
  id: "a1",
  scheduledAt: "2027-02-10T00:30:00.000Z",
  durationMinutes: 30,
  location: null,
  status,
  title: "Visit",
});

const BASE: DiscoverInput = {
  planTier: "HEALTH_CHECK",
  blood: { tested: 87, panelDateKey: "2026-09-03" },
  dexa: NO_DEXA,
  vo2: NO_VO2,
  latest: { dexa: null, vo2: null, vald: null },
};
const cards = (input: Partial<DiscoverInput>) => discoverAssessments({ ...BASE, ...input });
const byId = (input: Partial<DiscoverInput>, id: string) => cards(input).find((card) => card.id === id)!;

describe("loop names for tabs and pages", () => {
  it("renames the three physical tabs, drops the Organs tab, and keeps every other id and address", () => {
    const tabs = loopHealthTabs(HEALTH_TABS, true);
    expect(tabs.map((tab) => tab.label)).toEqual([
      "Biomarkers",
      "Body composition",
      "Cardio fitness",
      "Strength and balance",
      "Records",
    ]);
    const kept = HEALTH_TABS.filter((tab) => tab.id !== "organs");
    expect(tabs.map((tab) => tab.id)).toEqual(kept.map((tab) => tab.id));
    expect(tabs.map((tab) => tab.href)).toEqual(kept.map((tab) => tab.href));
  });

  it("renames the three report tabs the same way", () => {
    const tabs = loopReportsTabs(REPORTS_TABS, true);
    expect(tabs.map((tab) => tab.label)).toEqual([
      "Insights",
      "Whole health report",
      "Body composition report",
      "Cardio fitness report",
      "Strength and balance report",
      "Trends and compare",
    ]);
    expect(tabs.map((tab) => tab.href)).toEqual(REPORTS_TABS.map((tab) => tab.href));
  });

  it("changes nothing when the loop layout is off", () => {
    expect(loopHealthTabs(HEALTH_TABS, false)).toEqual([...HEALTH_TABS]);
    expect(loopReportsTabs(REPORTS_TABS, false)).toEqual([...REPORTS_TABS]);
    expect(assessmentPageTitle("dexa", false, "DEXA")).toBe("DEXA");
    expect(assessmentPageTitle("vo2", true, "VO2")).toBe("Cardio fitness");
  });
});

describe("discoverAssessments", () => {
  it("always returns blood, body composition, cardio fitness and strength, in that order", () => {
    expect(cards({}).map((card) => card.id)).toEqual(["blood", "dexa", "vo2", "vald"]);
    expect(cards({}).map((card) => card.name)).toEqual([
      "Blood",
      "Body composition",
      "Cardio fitness",
      "Strength and balance",
    ]);
  });

  it("shows the blood panel's marker count and date", () => {
    const blood = byId({}, "blood");
    expect(blood.detail).toMatch(/^87 markers · .*3 Sept? 2026$/);
    expect(blood.statusLabel).toBe("Showing below");
    expect(blood.href).toBe("/dashboard/health/biomarkers");
  });

  it("says results are to come when no blood panel is on file", () => {
    for (const blood of [null, { tested: 0, panelDateKey: null }]) {
      const card = byId({ blood }, "blood");
      expect(card.state).toBe("blood-pending");
      expect(card.statusLabel).toBe("Awaiting results");
    }
  });

  it("Health Check with nothing bought: each physical test is included in 360", () => {
    for (const id of ["dexa", "vo2", "vald"]) {
      const card = byId({}, id);
      expect(card.state, id).toBe("upgrade");
      expect(card.statusLabel, id).toBe("Included in 360");
      expect(card.detail, id).toContain("not measured yet");
      expect(card.href, id).toBe("/dashboard/services/sanative-360");
    }
  });

  it("no package: the tests are in The Clinic", () => {
    const card = byId({ planTier: null }, "dexa");
    expect(card.state).toBe("clinic");
    expect(card.statusLabel).toBe("In The Clinic");
    expect(card.href).toBe("/dashboard/services");
  });

  it("360 with nothing arranged yet: included in your plan", () => {
    const card = byId({ planTier: "SANATIVE_360" }, "vo2");
    expect(card.state).toBe("included");
    expect(card.statusLabel).toBe("Included in your plan");
  });

  it("a paid scan that is not booked asks the member to book it", () => {
    const card = byId({ dexa: { ...NO_DEXA, purchased: true, needsBooking: true } }, "dexa");
    expect(card.state).toBe("book");
    expect(card.statusLabel).toBe("Book scan");
    expect(card.detail).toBe("DEXA scan · not yet booked");
    expect(card.href).toBe("/dashboard/services/dexa-scan/book");
  });

  it("a booked visit shows its Sydney date and time", () => {
    const card = byId({ dexa: { ...NO_DEXA, purchased: true, appointment: appointment("CONFIRMED") } }, "dexa");
    expect(card.state).toBe("booked");
    expect(card.statusLabel).toBe("Booked");
    expect(card.detail).toMatch(/^DEXA scan · .*10 Feb 2027, 11:30 am$/i);
  });

  it("a cancelled appointment is not shown as booked", () => {
    const card = byId(
      { dexa: { ...NO_DEXA, purchased: true, needsBooking: true, appointment: appointment("CANCELLED") } },
      "dexa"
    );
    expect(card.state).toBe("book");
  });

  it("a finished visit without a report is in review, even with older results on file", () => {
    const card = byId(
      { vo2: { ...NO_VO2, purchased: true, assessmentCompleted: true }, latest: { dexa: null, vo2: "2026-03-01", vald: null } },
      "vo2"
    );
    expect(card.state).toBe("review");
    expect(card.statusLabel).toBe("In review");
    expect(card.href).toBe("/dashboard/health/vo2");
  });

  it("published results show as ready with their date", () => {
    const card = byId({ latest: { dexa: "2026-12-09", vo2: null, vald: null } }, "dexa");
    expect(card.state).toBe("ready");
    expect(card.statusLabel).toBe("Results ready");
    expect(card.detail).toMatch(/^DEXA scan · .*9 Dec 2026$/);
    expect(card.href).toBe("/dashboard/health/dexa");
  });

  it("strength follows the cardio fitness visit until its own results are published", () => {
    const inReview = { ...NO_VO2, purchased: true, assessmentCompleted: true };
    expect(byId({ vo2: inReview }, "vald").state).toBe("review");
    expect(byId({ vo2: { ...NO_VO2, purchased: true, needsBooking: true } }, "vald").statusLabel).toBe("Book assessment");
    const published = byId({ vo2: inReview, latest: { dexa: null, vo2: null, vald: "2026-12-09" } }, "vald");
    expect(published.state).toBe("ready");
    expect(published.href).toBe("/dashboard/health/vald");
  });

  it("never invents a date from a malformed value", () => {
    const card = byId({ latest: { dexa: "soon", vo2: null, vald: null } }, "dexa");
    expect(card.state).toBe("ready");
    expect(card.detail).toBe("DEXA scan");
  });
});

describe("notMeasuredCopy", () => {
  it("tells a Health Check member the test is included in 360", () => {
    expect(notMeasuredCopy("dexa", "HEALTH_CHECK")).toEqual({
      title: "Body composition is not measured yet",
      message: "A DEXA scan measures bone density, muscle and body fat. It is included in Sanative 360.",
      href: "/dashboard/services/sanative-360",
      label: "See what Sanative 360 adds",
    });
    expect(notMeasuredCopy("vald", "HEALTH_CHECK")?.title).toBe("Strength and balance is not measured yet");
  });

  it("leaves today's empty state for everyone else", () => {
    for (const tier of [null, undefined, "SANATIVE_360", "SANATIVE_360_PLUS"] as const) {
      expect(notMeasuredCopy("vo2", tier)).toBeNull();
    }
  });
});

describe("health discover wiring", () => {
  it("shows the Discover header only with the loop layout on, for members with results, on the Biomarkers tab", () => {
    const source = read("src/components/portal/health/DiscoverHeader.tsx");
    expect(source).toContain('resolveHealthTab(pathname) === "biomarkers"');
    expect(source).toContain('hasPortalFeature(portal, "biomarkerResults")');
    expect(source).toContain("const show = loopLayout && onLanding &&");
    expect(source).toContain('show ? "/api/portal/health/assessments" : null');
    expect(source).not.toContain("bg-white");
    expect(source).toContain("/images/portal/results/biomarkers.jpg");
    expect(source).toContain("/images/portal/results/dexa.jpg");
    expect(source).toContain("/images/portal/results/vo2.jpg");
    expect(source).toContain("/images/portal/results/vald.jpg");
    expect(source).toContain("#194737");
    expect(source).toContain("#8a5a42");
    expect(source).toContain("#1f6f68");
    expect(source).toContain("#5c7a52");
  });

  it("keeps the old tab names and page titles when the loop layout is off", () => {
    expect(read("src/components/portal/shell/HealthTabs.tsx")).toContain("loopHealthTabs(HEALTH_TABS, loopLayout)");
    expect(read("src/components/portal/shell/ReportsTabs.tsx")).toContain("loopReportsTabs(tabs, loopLayout)");
    expect(read("src/components/portal/dexa/MemberDexa.tsx")).toContain('assessmentPageTitle("dexa", loopLayout, "DEXA")');
    expect(read("src/components/portal/vo2/MemberVo2.tsx")).toContain('assessmentPageTitle("vo2", loopLayout, "VO2")');
    expect(read("src/components/portal/vald/MemberVald.tsx")).toContain('assessmentPageTitle("vald", loopLayout, "VALD")');
  });

  it("offers the 360 empty state only with the loop layout on", () => {
    for (const file of ["dexa/MemberDexa.tsx", "vo2/MemberVo2.tsx"]) {
      expect(read(`src/components/portal/${file}`), file).toMatch(/const notMeasured = loopLayout \? notMeasuredCopy\(/);
    }
    expect(read("src/components/portal/vald/MemberVald.tsx")).toContain("loopLayout && !home?.vo2?.purchased ? notMeasuredCopy(");
  });

  it("serves dates only, to the signed-in member only, and only published results", () => {
    const source = read("src/app/api/portal/health/assessments/route.ts");
    expect(source).toContain("requireMember()");
    expect(source.match(/state: "published"/g)?.length).toBe(3);
    expect(source.match(/where: \{ userId, /g)?.length).toBe(3);
    expect(source).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });
});

describe("organs and body systems", () => {
  const system = (key: string, name: string, counts: Partial<BodySystemInput> = {}): BodySystemInput => ({
    key,
    name,
    score: 80,
    tested: 10,
    optimal: 10,
    suboptimal: 0,
    outOfRange: 0,
    ...counts,
  });

  it("treats heart, liver, kidney, thyroid, metabolic and hormones as organs", () => {
    expect([...ORGAN_SYSTEM_KEYS]).toEqual(["heart", "liver", "kidney", "thyroid", "metabolism", "hormones"]);
  });

  it("splits the groups into organs and the rest, keeping the order given", () => {
    const { organs, more } = splitBodySystems([
      system("heart", "Heart Health"),
      system("nutrients", "Nutrients"),
      system("liver", "Liver Function"),
      system("blood", "Complete Blood Count"),
      system("inflammation", "Inflammation & Stress"),
      system("metabolism", "Metabolic"),
    ]);
    expect(organs.map((card) => card.key)).toEqual(["heart", "liver", "metabolism"]);
    expect(more.map((card) => card.key)).toEqual(["nutrients", "blood", "inflammation"]);
  });

  it("shows the least favourable status in the group", () => {
    expect(bodySystemCard(system("heart", "Heart", { optimal: 8, suboptimal: 5, tested: 13 })).status).toBe("suboptimal");
    expect(bodySystemCard(system("blood", "Blood", { optimal: 12, suboptimal: 2, outOfRange: 6, tested: 20 })).status).toBe("out_of_range");
    expect(bodySystemCard(system("liver", "Liver", { optimal: 13, tested: 13 })).status).toBe("optimal");
  });

  it("counts optimal results out of those tested, with the score the summary gives", () => {
    const card = bodySystemCard(system("heart", "Heart Health", { score: 76, optimal: 8, suboptimal: 5, tested: 13 }));
    expect(card.countLabel).toBe("8 of 13 optimal");
    expect(card.score).toBe(76);
  });

  it("shows no score and no status for a group with nothing tested", () => {
    const card = bodySystemCard(system("hormones", "Hormones", { score: 50, tested: 0, optimal: 0 }));
    expect(card).toEqual({ key: "hormones", name: "Hormones", score: null, countLabel: "Not tested yet", status: null });
  });
});

describe("Health layout wiring", () => {
  const page = read("src/app/dashboard/health/biomarkers/page.tsx");

  it("opens on organs and groups, and shows the marker list only when asked", () => {
    expect(page).toContain("const showResultList = !loopLayout || Boolean(hasActiveFilters) || showEveryResult;");
    expect(page).toContain("<DiscoverSystems systems={categoryCards} activeKey={selectedCategory} onOpen={openCategory} />");
    expect(page).toContain("View every result");
    expect(page).toContain('window.location.hash === "#biomarker-results") setShowEveryResult(true)');
  });

  it("takes organ scores and counts from the shared summary, not from a second scoring method", () => {
    const systems = read("src/components/portal/health/DiscoverSystems.tsx");
    expect(systems).not.toContain("healthTestScoring");
    expect(systems).not.toContain("bg-white");
    expect(page).toContain("score: category.score,");
  });

  it("keeps today's page for the switch-off branch", () => {
    for (const text of ["Biomarkers", "View and explore", "Categories", "<CategoryCard"]) {
      expect(page, text).toContain(text);
    }
  });

  it("keeps the marker drawer outside the folded list, so a marker link always opens", () => {
    expect(page.indexOf("<BiomarkerDetailDialog")).toBeGreaterThan(page.lastIndexOf(") : null}"));
  });

  it("gives Health one page heading on the Discover header", () => {
    expect(read("src/components/portal/health/DiscoverHeader.tsx")).toContain(">Health</h1>");
  });
});
