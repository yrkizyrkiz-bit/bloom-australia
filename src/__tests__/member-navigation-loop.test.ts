import { describe, expect, it } from "vitest";
import {
  MOBILE_TAB_LIMIT,
  mobileNavLabel,
  resolveMobileNav,
  usesLoopLayout,
  visibleSidebarItems,
  type NavAccess,
} from "@/lib/portal/navigation";

const LOOP: NavAccess = { hasHealthResults: true, loopLayout: true };
const LOOP_OFF: NavAccess = { hasHealthResults: true, loopLayout: false };
const LOOP_NO_RESULTS: NavAccess = { hasHealthResults: false, loopLayout: true };

describe("member menu in the loop layout", () => {
  it("applies only to members who have results", () => {
    expect(usesLoopLayout(LOOP)).toBe(true);
    expect(usesLoopLayout(LOOP_OFF)).toBe(false);
    expect(usesLoopLayout(LOOP_NO_RESULTS)).toBe(false);
    expect(usesLoopLayout({ hasHealthResults: true })).toBe(false);
  });

  it("folds Goals into Journey on the sidebar and keeps everything else in order", () => {
    expect(visibleSidebarItems(LOOP).map((item) => item.id)).toEqual([
      "overview",
      "health",
      "reports",
      "timeline",
      "services",
      "care-team",
    ]);
  });

  it("gives the phone tabs to the four loop pages and moves The Clinic under More", () => {
    const layout = resolveMobileNav(LOOP);
    expect(layout.tabs.map((tab) => tab.id)).toEqual(["overview", "health", "reports", "timeline"]);
    expect(layout.tabs.map((tab) => mobileNavLabel(tab))).toEqual(["Home", "Health", "Insights", "Journey"]);
    expect(layout.more.map((tab) => tab.id)).toEqual(["services", "care-team", "reminders", "refer"]);
    expect(layout.tabs.length).toBeLessThanOrEqual(MOBILE_TAB_LIMIT);
  });

  it("leaves the menu exactly as it is today when the layout is off", () => {
    expect(visibleSidebarItems(LOOP_OFF)).toEqual(visibleSidebarItems({ hasHealthResults: true }));
    expect(resolveMobileNav(LOOP_OFF)).toEqual(resolveMobileNav({ hasHealthResults: true }));
    expect(resolveMobileNav(LOOP_OFF).tabs.map((tab) => tab.id)).toEqual(["overview", "health", "timeline", "services"]);
  });

  it("leaves members without results on today's menu even when the layout is on", () => {
    expect(visibleSidebarItems(LOOP_NO_RESULTS)).toEqual(visibleSidebarItems({ hasHealthResults: false }));
    expect(resolveMobileNav(LOOP_NO_RESULTS)).toEqual(resolveMobileNav({ hasHealthResults: false }));
  });
});
