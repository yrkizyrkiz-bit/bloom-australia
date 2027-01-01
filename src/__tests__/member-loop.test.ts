import { describe, expect, it } from "vitest";
import { buildMemberLoop, type LoopSignals, type MemberLoop } from "@/lib/portal/member-loop";

const BLANK: LoopSignals = {
  planTier: null,
  bloodOnFile: false,
  dexaOnFile: false,
  physicalOnFile: false,
  doctorReportApproved: false,
  resultsConsultDone: false,
};

const loop = (signals: Partial<LoopSignals>): MemberLoop => buildMemberLoop({ ...BLANK, ...signals });
const states = (value: MemberLoop) => value.stages.map((stage) => stage.state);
const stage = (value: MemberLoop, id: string) => value.stages.find((item) => item.id === id)!;

const CASES: Array<{ name: string; signals: Partial<LoopSignals> }> = [
  { name: "no plan", signals: {} },
  { name: "health check, nothing yet", signals: { planTier: "HEALTH_CHECK" } },
  { name: "health check, results in", signals: { planTier: "HEALTH_CHECK", bloodOnFile: true } },
  {
    name: "health check, finished",
    signals: { planTier: "HEALTH_CHECK", bloodOnFile: true, doctorReportApproved: true, resultsConsultDone: true },
  },
  { name: "360, blood only", signals: { planTier: "SANATIVE_360", bloodOnFile: true } },
  {
    name: "360, restore done, scan outstanding",
    signals: { planTier: "SANATIVE_360", bloodOnFile: true, doctorReportApproved: true, resultsConsultDone: true },
  },
  {
    name: "360 plus, all in",
    signals: {
      planTier: "SANATIVE_360_PLUS",
      bloodOnFile: true,
      dexaOnFile: true,
      physicalOnFile: true,
      doctorReportApproved: true,
      resultsConsultDone: true,
    },
  },
];

describe("member loop", () => {
  it("always returns the four stages in order", () => {
    for (const item of CASES) {
      expect(loop(item.signals).stages.map((s) => s.id)).toEqual(["discover", "restore", "optimise", "prevent"]);
    }
  });

  it("marks at most one stage now, and it is the current stage", () => {
    for (const item of CASES) {
      const value = loop(item.signals);
      const now = value.stages.filter((s) => s.state === "now");
      expect(now.length, item.name).toBeLessThanOrEqual(1);
      expect(now[0]?.id ?? null, item.name).toBe(value.current);
    }
  });

  it("locks every stage for a member with no active plan", () => {
    const value = loop({});
    expect(states(value)).toEqual(["locked", "locked", "locked", "locked"]);
    expect(value.current).toBeNull();
    expect(value.stages.map((s) => s.unlockTier)).toEqual([
      "HEALTH_CHECK",
      "HEALTH_CHECK",
      "SANATIVE_360",
      "SANATIVE_360_PLUS",
    ]);
    expect(value.stages.every((s) => !s.included && s.progress === null)).toBe(true);
  });

  it("Health Check, no blood results: Discover is now", () => {
    const value = loop({ planTier: "HEALTH_CHECK" });
    expect(states(value)).toEqual(["now", "next", "locked", "locked"]);
    expect(stage(value, "discover").progress).toEqual({ done: 0, total: 1 });
    expect(stage(value, "optimise").unlockTier).toBe("SANATIVE_360");
    expect(stage(value, "prevent").unlockTier).toBe("SANATIVE_360_PLUS");
  });

  it("Health Check, results in, report not approved: Restore is now", () => {
    const value = loop({ planTier: "HEALTH_CHECK", bloodOnFile: true });
    expect(states(value)).toEqual(["done", "now", "locked", "locked"]);
    expect(stage(value, "discover").progress).toEqual({ done: 1, total: 1 });
  });

  it("Health Check, report approved but consult outstanding: Restore stays now", () => {
    const value = loop({ planTier: "HEALTH_CHECK", bloodOnFile: true, doctorReportApproved: true });
    expect(states(value)).toEqual(["done", "now", "locked", "locked"]);
  });

  it("Health Check, report approved and consult done: nothing is now", () => {
    const value = loop({
      planTier: "HEALTH_CHECK",
      bloodOnFile: true,
      doctorReportApproved: true,
      resultsConsultDone: true,
    });
    expect(states(value)).toEqual(["done", "done", "locked", "locked"]);
    expect(value.current).toBeNull();
  });

  it("360, nothing yet: Discover is now with three assessments", () => {
    const value = loop({ planTier: "SANATIVE_360" });
    expect(states(value)).toEqual(["now", "next", "next", "locked"]);
    expect(stage(value, "discover").progress).toEqual({ done: 0, total: 3 });
  });

  it("360, blood in, DEXA and assessment outstanding: Restore is now and Discover stays open", () => {
    const value = loop({ planTier: "SANATIVE_360", bloodOnFile: true });
    expect(states(value)).toEqual(["open", "now", "next", "locked"]);
    expect(stage(value, "discover").progress).toEqual({ done: 1, total: 3 });
  });

  it("360, scan done before blood: Discover is still now", () => {
    const value = loop({ planTier: "SANATIVE_360", dexaOnFile: true });
    expect(states(value)).toEqual(["now", "next", "next", "locked"]);
    expect(stage(value, "discover").progress).toEqual({ done: 1, total: 3 });
  });

  it("360, Restore done but a scan outstanding: Discover is now again", () => {
    const value = loop({
      planTier: "SANATIVE_360",
      bloodOnFile: true,
      doctorReportApproved: true,
      resultsConsultDone: true,
    });
    expect(states(value)).toEqual(["now", "done", "next", "locked"]);
  });

  it("360, all results in and Restore done: Optimise is now, Prevent locked", () => {
    const value = loop({
      planTier: "SANATIVE_360",
      bloodOnFile: true,
      dexaOnFile: true,
      physicalOnFile: true,
      doctorReportApproved: true,
      resultsConsultDone: true,
    });
    expect(states(value)).toEqual(["done", "done", "now", "locked"]);
    expect(stage(value, "prevent").unlockTier).toBe("SANATIVE_360_PLUS");
    expect(stage(value, "prevent").included).toBe(false);
  });

  it("360 plus, all results in and Restore done: Optimise is now, Prevent is next", () => {
    const value = loop({
      planTier: "SANATIVE_360_PLUS",
      bloodOnFile: true,
      dexaOnFile: true,
      physicalOnFile: true,
      doctorReportApproved: true,
      resultsConsultDone: true,
    });
    expect(states(value)).toEqual(["done", "done", "now", "next"]);
    expect(value.stages.every((s) => s.included && s.unlockTier === null)).toBe(true);
  });

  it("a new blood-test cycle with no results yet puts Discover back to now", () => {
    const value = loop({ planTier: "SANATIVE_360_PLUS", dexaOnFile: true, physicalOnFile: true });
    expect(states(value)).toEqual(["now", "next", "next", "next"]);
    expect(stage(value, "discover").progress).toEqual({ done: 2, total: 3 });
  });
});
