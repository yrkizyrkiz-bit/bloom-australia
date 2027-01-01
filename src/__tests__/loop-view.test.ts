import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loopStripView, planHref, shortPlanName, upgradeOffer } from "@/lib/portal/loop-view";
import { buildMemberLoop, type LoopSignals } from "@/lib/portal/member-loop";

const BLANK: LoopSignals = {
  planTier: null,
  bloodOnFile: false,
  dexaOnFile: false,
  physicalOnFile: false,
  doctorReportApproved: false,
  resultsConsultDone: false,
};
const loop = (signals: Partial<LoopSignals>) => buildMemberLoop({ ...BLANK, ...signals });

describe("loop strip wording", () => {
  it("numbers and names the four stages", () => {
    const view = loopStripView(loop({ planTier: "HEALTH_CHECK" }));
    expect(view.map((stage) => `${stage.number} ${stage.name}`)).toEqual([
      "01 Discover",
      "02 Restore",
      "03 Optimise",
      "04 Prevent",
    ]);
  });

  it("Health Check with results in: Restore is now, the rest name the plan that unlocks them", () => {
    const view = loopStripView(loop({ planTier: "HEALTH_CHECK", bloodOnFile: true }));
    expect(view.map((stage) => stage.stateLabel)).toEqual(["Done", "Now", "In 360", "In 360 plus"]);
    expect(view.map((stage) => stage.note)).toEqual([
      "Blood test in",
      "Your doctor's review and consult",
      "Adds a personalised action plan",
      "Adds repeat testing through the year",
    ]);
    expect(view.map((stage) => stage.href)).toEqual([
      "/dashboard/health/biomarkers",
      "/dashboard/reports",
      "/dashboard/services/sanative-360",
      "/dashboard/services/sanative-360-plus",
    ]);
  });

  it("360 with blood in and scans outstanding: Discover reads in progress with its count", () => {
    const view = loopStripView(loop({ planTier: "SANATIVE_360", bloodOnFile: true }));
    expect(view[0].stateLabel).toBe("In progress");
    expect(view[0].note).toBe("1 of 3 assessments in");
    expect(view[2].stateLabel).toBe("Next");
    expect(view[2].note).toBe("After your doctor consult");
    expect(view[2].href).toBe("/dashboard/journey#action-plan");
    expect(view[3].stateLabel).toBe("In 360 plus");
  });

  it("360 plus with everything in: Optimise is now and Prevent is next", () => {
    const view = loopStripView(
      loop({
        planTier: "SANATIVE_360_PLUS",
        bloodOnFile: true,
        dexaOnFile: true,
        physicalOnFile: true,
        doctorReportApproved: true,
        resultsConsultDone: true,
      })
    );
    expect(view.map((stage) => stage.stateLabel)).toEqual(["Done", "Done", "Now", "Next"]);
    expect(view[1].note).toBe("Reviewed with your doctor");
    expect(view[2].note).toBe("Your action plan");
    expect(view[3].note).toBe("Rechecks set by your doctor");
    expect(view[3].href).toBe("/dashboard/timeline");
  });

  it("Health Check before the blood test", () => {
    const view = loopStripView(loop({ planTier: "HEALTH_CHECK" }));
    expect(view[0].stateLabel).toBe("Now");
    expect(view[0].note).toBe("Blood test to come");
    expect(view[1].note).toBe("After your blood results");
  });

  it("no active plan: every stage names the plan that includes it", () => {
    const view = loopStripView(loop({}));
    expect(view.map((stage) => stage.stateLabel)).toEqual([
      "In Health Check",
      "In Health Check",
      "In 360",
      "In 360 plus",
    ]);
    expect(view[0].href).toBe("/dashboard/services/health-check");
  });

  it("names plans the short way and links to their Clinic page", () => {
    expect(shortPlanName("SANATIVE_360_PLUS")).toBe("360 plus");
    expect(planHref("SANATIVE_360")).toBe("/dashboard/services/sanative-360");
  });
});

describe("upgrade offer", () => {
  it("offers nothing before the member has a result, or without a plan", () => {
    expect(upgradeOffer(loop({ planTier: "HEALTH_CHECK" }), { suboptimal: 4 })).toBeNull();
    expect(upgradeOffer(loop({}), { suboptimal: 4 })).toBeNull();
    expect(upgradeOffer(null, { suboptimal: 4 })).toBeNull();
  });

  it("offers 360 to a Health Check member with results, counting suboptimal results", () => {
    const offer = upgradeOffer(loop({ planTier: "HEALTH_CHECK", bloodOnFile: true }), { suboptimal: 16 });
    expect(offer?.tier).toBe("SANATIVE_360");
    expect(offer?.stage).toBe("optimise");
    expect(offer?.headline).toBe("Turn 16 suboptimal results into a plan");
    expect(offer?.actionLabel).toBe("See what Sanative 360 adds");
    expect(offer?.href).toBe("/dashboard/services/sanative-360");
  });

  it("uses the singular for one result and a plain headline for none", () => {
    const one = upgradeOffer(loop({ planTier: "HEALTH_CHECK", bloodOnFile: true }), { suboptimal: 1 });
    expect(one?.headline).toBe("Turn 1 suboptimal result into a plan");
    const none = upgradeOffer(loop({ planTier: "HEALTH_CHECK", bloodOnFile: true }), { suboptimal: 0 });
    expect(none?.headline).toBe("Ready for the next stage");
  });

  it("offers 360 plus to a 360 member, and nothing to a 360 plus member", () => {
    const offer = upgradeOffer(loop({ planTier: "SANATIVE_360", bloodOnFile: true }), { suboptimal: 16 });
    expect(offer?.tier).toBe("SANATIVE_360_PLUS");
    expect(offer?.stage).toBe("prevent");
    expect(offer?.headline).toBe("Keep what you gain");
    expect(upgradeOffer(loop({ planTier: "SANATIVE_360_PLUS", bloodOnFile: true }), { suboptimal: 16 })).toBeNull();
  });

  it("shows no price and never refers to out-of-range results", () => {
    const source = readFileSync(join(process.cwd(), "src/lib/portal/loop-view.ts"), "utf8");
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/\$\d/);
    expect(code).not.toMatch(/out.of.range/i);
    expect(code).not.toMatch(/prompt review/i);
  });
});
