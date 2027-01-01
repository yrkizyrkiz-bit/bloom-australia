import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("loop layout wiring", () => {
  it("is off by default and documented in the example environment file", () => {
    expect(read(".env.example")).toContain("NEXT_PUBLIC_PORTAL_LOOP=off");
    expect(read("src/lib/portal/loop-release.ts")).toContain("process.env.NEXT_PUBLIC_PORTAL_LOOP");
  });

  it("Home keeps Coming up and adds the loop layout behind the switch", () => {
    const lead = read("src/components/portal/overview/OverviewLead.tsx");
    expect(lead).toContain("useLoopLayout()");
    expect(lead).toContain("Coming up");
    expect(lead).toContain("journeyLoading || plan.advice");
    expect(lead).toContain("{loopOn ? (");
    expect(lead).toContain("<LoopStrip stages={loopStripView(loop)} dark={dark} />");
    expect(lead).toContain("orderNextSteps({");
    expect(lead).toContain("upgradeOffer(loop, { suboptimal: suboptimalCount })");
    // An older test forbids this exact wording in the file.
    expect(lead).not.toContain("Next step");
  });

  it("the Home page passes the loop and the two counts from the shared summary", () => {
    const page = read("src/app/dashboard/page.tsx");
    expect(page).toContain("loop={home?.loop ?? null}");
    expect(page).toContain("promptReviewCount={summary?.counts.promptReview ?? 0}");
    expect(page).toContain("suboptimalCount={summary?.counts.suboptimal ?? 0}");
  });

  it("Journey shows the loop strip and the goals link only behind the switch", () => {
    const view = read("src/components/portal/timeline/TimelineView.tsx");
    expect(view).toContain("useLoopLayout()");
    expect(view).toContain("{loop ? <LoopStrip stages={loopStripView(loop)} /> : null}");
    expect(view).toContain("href={MEMBER_ROUTES.plans}");
    expect(view).toContain("JourneyRail");
  });

  it("the member menu reads the same switch", () => {
    const hook = read("src/components/portal/shell/useMemberNav.ts");
    expect(hook).toContain("useLoopLayout()");
    expect(hook).toContain("{ hasHealthResults, wearablesEnabled, loopLayout }");
  });

  it("the ordering and wording files stay free of React and the database", () => {
    for (const file of ["src/lib/portal/next-step.ts", "src/lib/portal/loop-view.ts", "src/lib/portal/loop-release.ts"]) {
      const source = read(file);
      expect(source, file).not.toMatch(/from "react"/);
      expect(source, file).not.toContain("@/lib/prisma");
      expect(source, file).not.toContain("toLocaleDateString");
    }
  });
});
