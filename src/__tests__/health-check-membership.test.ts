import { describe, expect, it } from "vitest";
import {
  healthCheckActionLabel,
  healthCheckComingUpTask,
  healthCheckMembershipAction,
  isHealthCheckRenewalWindow,
} from "@/lib/portal/health-check-membership-shared";
import { readFileSync } from "fs";
import { join } from "path";

describe("health check membership", () => {
  const periodEnd = new Date("2027-09-29T01:27:25.000Z");

  it("treats an owned 12-month membership as a retest until one month before expiry", () => {
    expect(
      healthCheckMembershipAction({
        owned: true,
        previouslyOwned: true,
        periodEnd,
        now: new Date("2027-08-28T01:27:25.000Z"),
      })
    ).toBe("retest");
    expect(healthCheckActionLabel("retest")).toBe("Retest");
  });

  it("prompts renewal from one month before the membership ends", () => {
    expect(isHealthCheckRenewalWindow(periodEnd, new Date("2027-08-29T01:27:25.000Z"))).toBe(true);
    expect(
      healthCheckMembershipAction({
        owned: true,
        previouslyOwned: true,
        periodEnd,
        now: new Date("2027-08-29T01:27:25.000Z"),
      })
    ).toBe("renew");
    expect(healthCheckActionLabel("renew")).toBe("Renew membership");
    expect(
      healthCheckComingUpTask({
        owned: true,
        action: "renew",
        actionLabel: "Renew membership",
        periodEnd: periodEnd.toISOString(),
        renewPrompt: true,
      })?.title
    ).toBe("Renew your Sanative membership");
  });

  it("asks a new member to purchase, and a lapsed member to renew", () => {
    expect(
      healthCheckMembershipAction({
        owned: false,
        previouslyOwned: false,
        periodEnd: null,
      })
    ).toBe("purchase");
    expect(
      healthCheckMembershipAction({
        owned: false,
        previouslyOwned: true,
        periodEnd,
        now: new Date("2027-10-01T00:00:00.000Z"),
      })
    ).toBe("renew");
  });

  it("keeps public membership checkout on the current public price", () => {
    const publicCheckout = readFileSync(join(process.cwd(), "src/lib/membership/checkout-product-select.ts"), "utf8");
    const publicPricing = readFileSync(join(process.cwd(), "src/lib/portal/sanative-membership.ts"), "utf8");
    expect(publicCheckout).toContain("amountAud: 365");
    expect(publicPricing).toContain("FALLBACK_AMOUNT_CENTS = 36500");
  });
});
