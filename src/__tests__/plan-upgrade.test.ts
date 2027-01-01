import { describe, expect, it } from "vitest";
import type { PlanLevel } from "@/lib/portal/plan-level";
import {
  isUpgradeTargetTier,
  planPriceAud,
  planPurchaseQuoteView,
  quotePlanPurchase,
  upgradeInvoiceDescription,
} from "@/lib/portal/plan-upgrade";

const NOW = new Date("2027-01-02T00:00:00.000Z");
const END = "2027-09-29T01:27:25.000Z";

function plan(tier: PlanLevel["tier"], overrides: Partial<PlanLevel> = {}): Pick<PlanLevel, "tier" | "active" | "endsAt"> {
  return { tier, active: Boolean(tier), endsAt: tier ? END : null, ...overrides };
}

describe("plan prices", () => {
  it("reads public and Virgin Active prices from the catalogue", () => {
    expect(planPriceAud("HEALTH_CHECK", false)).toBe(299);
    expect(planPriceAud("HEALTH_CHECK", true)).toBe(199);
    expect(planPriceAud("SANATIVE_360", false)).toBe(1199);
    expect(planPriceAud("SANATIVE_360", true)).toBe(959);
    expect(planPriceAud("SANATIVE_360_PLUS", false)).toBe(2399);
    expect(planPriceAud("SANATIVE_360_PLUS", true)).toBe(1799);
  });

  it("treats only 360 and 360 plus as upgrade targets", () => {
    expect(isUpgradeTargetTier("SANATIVE_360")).toBe(true);
    expect(isUpgradeTargetTier("SANATIVE_360_PLUS")).toBe(true);
    expect(isUpgradeTargetTier("HEALTH_CHECK")).toBe(false);
    expect(isUpgradeTargetTier(null)).toBe(false);
  });
});

describe("quotePlanPurchase", () => {
  it("charges a Health Check member the difference and keeps their end date", () => {
    const quote = quotePlanPurchase({
      targetTier: "SANATIVE_360",
      plan: plan("HEALTH_CHECK"),
      virginActiveMember: false,
      now: NOW,
    });
    expect(quote).toEqual({
      kind: "upgrade",
      tier: "SANATIVE_360",
      fromTier: "HEALTH_CHECK",
      amountAud: 900,
      fullPriceAud: 1199,
      creditAud: 299,
      accessEndsAt: END,
    });
  });

  it("matches the upgrade prices published in the plans for Virgin Active members", () => {
    const to360 = quotePlanPurchase({ targetTier: "SANATIVE_360", plan: plan("HEALTH_CHECK"), virginActiveMember: true, now: NOW });
    const toPlus = quotePlanPurchase({ targetTier: "SANATIVE_360_PLUS", plan: plan("HEALTH_CHECK"), virginActiveMember: true, now: NOW });
    expect(to360?.amountAud).toBe(760);
    expect(toPlus?.amountAud).toBe(1600);
  });

  it("charges the difference from 360 to 360 plus", () => {
    const publicQuote = quotePlanPurchase({ targetTier: "SANATIVE_360_PLUS", plan: plan("SANATIVE_360"), virginActiveMember: false, now: NOW });
    const memberQuote = quotePlanPurchase({ targetTier: "SANATIVE_360_PLUS", plan: plan("SANATIVE_360"), virginActiveMember: true, now: NOW });
    expect(publicQuote).toMatchObject({ kind: "upgrade", fromTier: "SANATIVE_360", amountAud: 1200 });
    expect(memberQuote).toMatchObject({ kind: "upgrade", fromTier: "SANATIVE_360", amountAud: 840 });
  });

  it("charges the package price to someone with no active package", () => {
    for (const current of [plan(null), plan("HEALTH_CHECK", { active: false })]) {
      const quote = quotePlanPurchase({ targetTier: "SANATIVE_360", plan: current, virginActiveMember: false, now: NOW });
      expect(quote).toEqual({ kind: "standard", tier: "SANATIVE_360", amountAud: 1199 });
    }
  });

  it("is not an upgrade when the member already holds the same or a higher package", () => {
    const same = quotePlanPurchase({ targetTier: "SANATIVE_360", plan: plan("SANATIVE_360"), virginActiveMember: false, now: NOW });
    const lower = quotePlanPurchase({ targetTier: "SANATIVE_360", plan: plan("SANATIVE_360_PLUS"), virginActiveMember: false, now: NOW });
    expect(same?.kind).toBe("standard");
    expect(lower?.kind).toBe("standard");
  });

  it("is a new period, not an upgrade, in the last month of access", () => {
    const lastMonth = quotePlanPurchase({
      targetTier: "SANATIVE_360",
      plan: plan("HEALTH_CHECK", { endsAt: "2027-01-20T00:00:00.000Z" }),
      virginActiveMember: false,
      now: NOW,
    });
    const justOutside = quotePlanPurchase({
      targetTier: "SANATIVE_360",
      plan: plan("HEALTH_CHECK", { endsAt: "2027-02-03T00:00:00.000Z" }),
      virginActiveMember: false,
      now: NOW,
    });
    expect(lastMonth?.kind).toBe("standard");
    expect(justOutside?.kind).toBe("upgrade");
  });

  it("is not an upgrade when the end of access is unknown or already past", () => {
    for (const endsAt of [null, "not a date", "2026-12-01T00:00:00.000Z"]) {
      const quote = quotePlanPurchase({
        targetTier: "SANATIVE_360",
        plan: plan("HEALTH_CHECK", { endsAt }),
        virginActiveMember: false,
        now: NOW,
      });
      expect(quote?.kind, String(endsAt)).toBe("standard");
    }
  });

  it("never quotes more than the package price, and never less than one dollar", () => {
    for (const virginActiveMember of [true, false]) {
      for (const targetTier of ["SANATIVE_360", "SANATIVE_360_PLUS"] as const) {
        for (const from of [null, "HEALTH_CHECK", "SANATIVE_360", "SANATIVE_360_PLUS"] as const) {
          const quote = quotePlanPurchase({ targetTier, plan: plan(from), virginActiveMember, now: NOW });
          const full = planPriceAud(targetTier, virginActiveMember) as number;
          expect(quote).not.toBeNull();
          expect(quote!.amountAud).toBeGreaterThanOrEqual(1);
          expect(quote!.amountAud).toBeLessThanOrEqual(full);
        }
      }
    }
  });
});

describe("upgrade wording", () => {
  it("names both packages on the invoice", () => {
    expect(upgradeInvoiceDescription({ tier: "SANATIVE_360", fromTier: "HEALTH_CHECK" })).toBe(
      "Upgrade to Sanative 360 from Sanative Health Check"
    );
  });

  it("shows the upgrade price, what was taken off, and the unchanged end date", () => {
    const quote = quotePlanPurchase({ targetTier: "SANATIVE_360", plan: plan("HEALTH_CHECK"), virginActiveMember: false, now: NOW });
    const view = planPurchaseQuoteView(quote!);
    expect(view.kind).toBe("upgrade");
    expect(view.priceLabel).toBe("$900");
    expect(view.actionLabel).toBe("Upgrade");
    expect(view.explanation).toMatch(
      /^Upgrade price: \$1,199 less the \$299 for your Sanative Health Check\. Your access still ends on 29 Sept? 2027\.$/
    );
  });

  it("shows a standard purchase with no explanation", () => {
    const view = planPurchaseQuoteView({ kind: "standard", tier: "SANATIVE_360_PLUS", amountAud: 2399 });
    expect(view).toEqual({ kind: "standard", amountAud: 2399, priceLabel: "$2,399", actionLabel: "Purchase", explanation: null });
  });
});
