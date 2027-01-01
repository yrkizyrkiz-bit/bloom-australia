/**
 * What a member pays when they buy Sanative 360 or Sanative 360 plus.
 *
 * Pure logic. A member who already holds a lower package pays the difference
 * between the two package prices and keeps the end date they already have.
 * Everyone else pays the package price, as before.
 *
 * The database side lives in plan-upgrade-service.ts.
 */
import { isHealthCheckRenewalWindow } from "@/lib/portal/health-check-membership-shared";
import {
  PLAN_TIER_LABEL,
  isPlanUpgrade,
  planTierServiceId,
  type PlanLevel,
  type PlanTier,
} from "@/lib/portal/plan-level";
import { formatServicePrice, serviceById, servicePriceAud } from "@/lib/portal/service-catalogue";

/** The packages a member can upgrade to. Health Check is the lowest, so it is never an upgrade. */
export const UPGRADE_TARGET_TIERS = ["SANATIVE_360", "SANATIVE_360_PLUS"] as const;
export type UpgradeTargetTier = (typeof UPGRADE_TARGET_TIERS)[number];

export function isUpgradeTargetTier(tier: PlanTier | null | undefined): tier is UpgradeTargetTier {
  return tier === "SANATIVE_360" || tier === "SANATIVE_360_PLUS";
}

/** The catalogue price of a package for this member, in whole dollars. Null when the catalogue has none. */
export function planPriceAud(tier: PlanTier, virginActiveMember: boolean): number | null {
  const service = serviceById(planTierServiceId(tier));
  if (!service) return null;
  const price = servicePriceAud(service, virginActiveMember);
  return Number.isInteger(price) && price > 0 ? price : null;
}

/**
 * standard: the package price, and a new 12-month period. Today's behaviour.
 * upgrade: the difference only, and the end date the member already has.
 */
export type PlanPurchaseQuote =
  | { kind: "standard"; tier: UpgradeTargetTier; amountAud: number }
  | {
      kind: "upgrade";
      tier: UpgradeTargetTier;
      fromTier: PlanTier;
      /** What is charged: the package price less the price of the package already held. */
      amountAud: number;
      fullPriceAud: number;
      creditAud: number;
      /** ISO time. The member's access still ends here after the upgrade. */
      accessEndsAt: string;
    };

/**
 * Work out what buying `targetTier` costs this member today.
 *
 * It is an upgrade only when all of these hold:
 *  - the member has an active package, and it ranks below the one being bought;
 *  - the end of their access is known, so it can be kept;
 *  - they are not in the last month of that access. Then the purchase is a new
 *    12-month period at the package price, because an upgrade would buy only
 *    the few weeks that are left.
 *
 * Returns null when the catalogue has no usable price, so the caller can refuse
 * the purchase instead of guessing an amount.
 */
export function quotePlanPurchase(input: {
  targetTier: UpgradeTargetTier;
  plan: Pick<PlanLevel, "tier" | "active" | "endsAt">;
  virginActiveMember: boolean;
  now?: Date;
}): PlanPurchaseQuote | null {
  const now = input.now ?? new Date();
  const fullPriceAud = planPriceAud(input.targetTier, input.virginActiveMember);
  if (fullPriceAud == null) return null;
  const standard: PlanPurchaseQuote = { kind: "standard", tier: input.targetTier, amountAud: fullPriceAud };

  const fromTier = input.plan.active ? input.plan.tier : null;
  if (!fromTier || !isPlanUpgrade(fromTier, input.targetTier)) return standard;

  const end = input.plan.endsAt ? new Date(input.plan.endsAt) : null;
  if (!end || Number.isNaN(end.getTime()) || end.getTime() <= now.getTime()) return standard;
  if (isHealthCheckRenewalWindow(end, now)) return standard;

  const creditAud = planPriceAud(fromTier, input.virginActiveMember);
  if (creditAud == null) return null;
  const amountAud = fullPriceAud - creditAud;
  if (amountAud < 1) return null;

  return {
    kind: "upgrade",
    tier: input.targetTier,
    fromTier,
    amountAud,
    fullPriceAud,
    creditAud,
    accessEndsAt: end.toISOString(),
  };
}

/** The line on the member's invoice, for example "Upgrade to Sanative 360 from Sanative Health Check". */
export function upgradeInvoiceDescription(quote: { tier: PlanTier; fromTier: PlanTier }): string {
  return `Upgrade to ${PLAN_TIER_LABEL[quote.tier]} from ${PLAN_TIER_LABEL[quote.fromTier]}`;
}

/** What the purchase panel shows for a quote. Plain data, so the browser never works out a price. */
export type PlanPurchaseQuoteView = {
  kind: "standard" | "upgrade";
  amountAud: number;
  priceLabel: string;
  /** "Upgrade" or "Purchase". */
  actionLabel: string;
  /** One sentence under the price. Null for a standard purchase. */
  explanation: string | null;
};

function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Australia/Sydney",
  });
}

export function planPurchaseQuoteView(quote: PlanPurchaseQuote): PlanPurchaseQuoteView {
  if (quote.kind === "standard") {
    return {
      kind: "standard",
      amountAud: quote.amountAud,
      priceLabel: formatServicePrice(quote.amountAud),
      actionLabel: "Purchase",
      explanation: null,
    };
  }
  return {
    kind: "upgrade",
    amountAud: quote.amountAud,
    priceLabel: formatServicePrice(quote.amountAud),
    actionLabel: "Upgrade",
    explanation:
      `Upgrade price: ${formatServicePrice(quote.fullPriceAud)} less the ${formatServicePrice(quote.creditAud)} ` +
      `for your ${PLAN_TIER_LABEL[quote.fromTier]}. Your access still ends on ${dayLabel(quote.accessEndsAt)}.`,
  };
}
