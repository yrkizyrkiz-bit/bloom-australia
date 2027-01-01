import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("plan upgrade wiring", () => {
  it("prices a package purchase on the server before the card is charged", () => {
    const source = read("src/lib/portal/service-purchase.ts");
    expect(source.indexOf("await quotePlanPurchaseFor(")).toBeGreaterThan(-1);
    expect(source.indexOf("await quotePlanPurchaseFor(")).toBeLessThan(source.indexOf("await chargeMembershipCard("));
    expect(source).toContain("amountCents: amountAud * 100");
    // A failed price lookup must stop the purchase, not fall back to the full price.
    expect(source).not.toMatch(/quotePlanPurchaseFor\([^)]*\)\.catch\(/);
  });

  it("fulfils an upgrade as an upgrade on both payment paths", () => {
    const source = read("src/lib/portal/service-purchase.ts");
    expect(source.match(/await fulfilPlanUpgrade\(/g)?.length).toBe(2);
    expect(source).toContain('planUpgrade: "true"');
    expect(source).toContain('intent.metadata.planUpgrade === "true"');
  });

  it("never restarts the membership period or opens a new blood-test cycle for an upgrade", () => {
    const source = read("src/lib/portal/plan-upgrade-service.ts");
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toContain("ensurePackageFulfilmentAfterPurchase");
    expect(code).not.toContain("ensureHealthCheckRecordAfterPurchase");
    expect(code).not.toContain("fulfilHealthCheckMembershipPurchase");
    expect(code).toContain('source: "UPGRADE"');
    expect(code).toContain('key: "COMPLETE_HEALTH"');
    expect(code).toContain("expiresAt: accessEndsAt");
  });

  it("serves the quote to signed-in members only, and only for the two packages", () => {
    const source = read("src/app/api/portal/checkout/plan-quote/route.ts");
    expect(source).toContain("getServerSession(authOptions)");
    expect(source).toContain("status: 401");
    expect(source).toContain("quotePlanPurchaseFor(session.user.id, [serviceId])");
    expect(source).toContain("PACKAGE_IDS.includes(serviceId)");
    expect(source).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });

  it("will not let the purchase panel charge a package before its price is known", () => {
    const source = read("src/components/portal/services/ServicePanel.tsx");
    expect(source).toContain("/api/portal/checkout/plan-quote?serviceId=");
    expect(source).toContain("(isPlanPackage && !planQuote) ||");
  });

  it("names the action plan for the package only where the loop layout is on", () => {
    const home = read("src/components/portal/overview/OverviewLead.tsx");
    expect(home).toContain('label={loopOn ? actionPlanName(loop?.planTier) : "Action plan"}');
    const page = read("src/app/dashboard/journey/page.tsx");
    expect(page).toContain("const planTier = loopLayout ? (data?.planTier ?? null) : null;");
    const route = read("src/app/api/portal/journey/route.ts");
    expect(route).toMatch(/loadPlanLevel\([^)]*\)\.catch\(/);
  });

  it("leaves a step title staff wrote alone", () => {
    const rail = read("src/components/portal/journey/JourneyRail.tsx");
    expect(rail).toContain('step.stepType === "ACTION_PLAN" && step.title === "Action plan"');
  });
});
