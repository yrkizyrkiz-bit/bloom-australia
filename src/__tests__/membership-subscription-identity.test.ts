import { describe, expect, it } from "vitest";
import { isSanativeMembershipSubscription } from "@/lib/portal/stripe-subscription";

describe("sanative membership subscription identity", () => {
  it("recognises a membership subscription from either metadata field", () => {
    expect(
      isSanativeMembershipSubscription({ metadata: { purchaseType: "sanative_membership" } })
    ).toBe(true);
    expect(
      isSanativeMembershipSubscription({ metadata: { productSlug: "sanative_membership" } })
    ).toBe(true);
  });

  it("does not treat another program subscription as membership", () => {
    expect(
      isSanativeMembershipSubscription({
        metadata: { purchaseType: "program", productSlug: "hair_loss" },
      })
    ).toBe(false);
    expect(isSanativeMembershipSubscription({ metadata: null })).toBe(false);
  });
});
