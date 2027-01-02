import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { planCards, planIntro, tiersToQuote, type PlanQuotes } from "@/lib/portal/plan-cards";
import type { PlanPurchaseQuoteView } from "@/lib/portal/plan-upgrade";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

const upgrade = (priceLabel: string): PlanPurchaseQuoteView => ({
  kind: "upgrade",
  amountAud: 0,
  priceLabel,
  actionLabel: "Upgrade",
  explanation: null,
});
const cards = (currentTier: Parameters<typeof planCards>[0]["currentTier"], quotes: PlanQuotes = {}, virginActiveMember = false) =>
  planCards({ currentTier, quotes, virginActiveMember });

describe("Your plan cards", () => {
  it("always lists the three packages, lowest first, with the stages each covers", () => {
    const all = cards("HEALTH_CHECK");
    expect(all.map((card) => card.name)).toEqual(["Sanative Health Check", "Sanative 360", "Sanative 360 plus"]);
    expect(all.map((card) => card.stages.filter((stage) => stage.covered).map((stage) => stage.name))).toEqual([
      ["Discover", "Restore"],
      ["Discover", "Restore", "Optimise"],
      ["Discover", "Restore", "Optimise", "Prevent"],
    ]);
  });

  it("takes what each package includes from the catalogue", () => {
    const all = cards("HEALTH_CHECK");
    expect(all[1].includes).toContain("One DEXA scan");
    expect(all[2].includes).toContain("Three DEXA scans");
    expect(all[0].includes.length).toBeGreaterThan(2);
  });

  it("Health Check member: own plan marked, 360 is the next stage with its upgrade price", () => {
    const all = cards("HEALTH_CHECK", { SANATIVE_360: upgrade("$900"), SANATIVE_360_PLUS: upgrade("$2,100") });
    expect(all.map((card) => card.role)).toEqual(["current", "next", "later"]);
    expect(all.map((card) => card.badge)).toEqual(["Your plan", "Your next stage", null]);
    expect(all[0].action).toEqual({ label: "Book a retest", href: "/dashboard/services/health-check" });
    expect(all[0].priceLine).toBeNull();
    expect(all[1]).toMatchObject({
      priceLine: "$900 to upgrade",
      action: { label: "Upgrade to Sanative 360", href: "/dashboard/services/sanative-360" },
    });
    expect(all[2].priceLine).toBe("$2,100 to upgrade");
  });

  it("360 member: Health Check is included, 360 plus is the next stage", () => {
    const all = cards("SANATIVE_360", { SANATIVE_360_PLUS: upgrade("$1,200") });
    expect(all.map((card) => card.role)).toEqual(["included", "current", "next"]);
    expect(all[0].action).toBeNull();
    expect(all[0].priceLine).toBeNull();
    expect(all[1].action).toEqual({ label: "Open your journey", href: "/dashboard/timeline" });
    expect(all[2].priceLine).toBe("$1,200 to upgrade");
  });

  it("360 plus member: nothing left to buy", () => {
    const all = cards("SANATIVE_360_PLUS");
    expect(all.map((card) => card.role)).toEqual(["included", "included", "current"]);
    expect(all.filter((card) => card.priceLine !== null)).toEqual([]);
  });

  it("never shows a price it was not given: without a quote the card only links to the package", () => {
    const all = cards("HEALTH_CHECK");
    expect(all[1].priceLine).toBeNull();
    expect(all[1].action).toEqual({ label: "See Sanative 360", href: "/dashboard/services/sanative-360" });
  });

  it("shows the server's price as it is when the purchase is not an upgrade", () => {
    const standard: PlanPurchaseQuoteView = { kind: "standard", amountAud: 1199, priceLabel: "$1,199", actionLabel: "Purchase", explanation: null };
    expect(cards("HEALTH_CHECK", { SANATIVE_360: standard })[1]).toMatchObject({
      priceLine: "$1,199",
      action: { label: "See Sanative 360" },
    });
  });

  it("no package: every card shows its catalogue price for this member", () => {
    expect(cards(null).map((card) => card.priceLine)).toEqual(["$299", "$1,199", "$2,399"]);
    expect(cards(null, {}, true).map((card) => card.priceLine)).toEqual(["$199", "$959", "$1,799"]);
    expect(cards(null).every((card) => card.role === "open" && card.badge === null)).toBe(true);
  });

  it("asks the server only for packages above the member's own", () => {
    expect(tiersToQuote("HEALTH_CHECK")).toEqual(["SANATIVE_360", "SANATIVE_360_PLUS"]);
    expect(tiersToQuote("SANATIVE_360")).toEqual(["SANATIVE_360_PLUS"]);
    expect(tiersToQuote("SANATIVE_360_PLUS")).toEqual([]);
    expect(tiersToQuote(null)).toEqual([]);
  });

  it("says which stages the member's plan covers", () => {
    expect(planIntro("HEALTH_CHECK")).toContain("covers Discover and Restore");
    expect(planIntro("SANATIVE_360")).toContain("Sanative 360 plus adds Prevent");
    expect(planIntro("SANATIVE_360_PLUS")).toContain("the full loop");
    expect(planIntro(null)).toContain("Three plans");
  });
});

describe("Journey and Clinic layout wiring", () => {
  const journey = read("src/components/portal/timeline/TimelineView.tsx");
  const clinic = read("src/components/portal/services/ServiceCatalogue.tsx");

  it("lays Journey out as the concept page, only where the loop layout is on", () => {
    const loopBranch = journey.slice(journey.indexOf("if (showLoop) {"), journey.lastIndexOf('<PortalPageHeader title="Health Journey" description={DESCRIPTION} />'));
    const order = ["<LoopStrip", "<JourneyDoNext />", "<JourneyOptimisePanel />", "<JourneyPreventPanel />", 'title="Your care plan"', 'title="Appointments and history"'];
    const positions = order.map((text) => loopBranch.indexOf(text));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((x, y) => x - y)).toEqual(positions);
    expect(loopBranch).toContain("lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]");
    expect(loopBranch).toContain(">Journey</h1>");
  });

  it("folds the care plan and the dated list, and opens the care plan when a visit is booked", () => {
    expect(journey).toContain("defaultOpen={hasBookedVisit}");
    expect(journey).toContain('{view === "now" ? (');
    expect(journey).toContain("plain={showLoop}");
  });

  it("leaves the switch-off page as it was: heading, care plan, dated list", () => {
    const offBranch = journey.slice(journey.lastIndexOf('<PortalPageHeader title="Health Journey" description={DESCRIPTION} />'));
    expect(offBranch).toMatch(/\{careRail\}\s*\{datedList\}/);
    expect(offBranch).not.toContain("JourneyDoNext");
  });

  it("orders Journey's list with the same functions as Home", () => {
    const list = read("src/components/portal/journey/JourneyDoNext.tsx");
    expect(list).toContain("orderNextSteps(");
    expect(list).toContain("applyLeadOverride(");
    expect(list).toContain("home.nextStepOverride?.leadKey ?? null");
  });

  it("shows finished steps and optional add-ons inside Do next", () => {
    const list = read("src/components/portal/journey/JourneyDoNext.tsx");
    expect(list).toContain("Show completed steps");
    expect(list).toContain("journeyAddOns(");
    expect(list).toContain("completedStepTitles(steps)");
    expect(list).not.toContain("bg-white");
  });

  it("shows the plan cards in place of the package rows, only where the loop layout is on", () => {
    expect(clinic).toContain('!(showPlanCards && service.category === "packages")');
    expect(clinic).toContain('!(showPlanCards && filter.id === "packages")');
    expect(clinic).toContain("Or add one service");
  });

  it("never charges from a card: every action is a link to the package panel or the journey", () => {
    const component = read("src/components/portal/clinic/PlanCards.tsx");
    expect(component).not.toContain("/api/portal/checkout/service");
    expect(component).toContain("/api/portal/checkout/plan-quote?serviceId=");
    expect(component).not.toContain("bg-white");
  });
});
