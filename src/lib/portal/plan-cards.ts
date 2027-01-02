/**
 * "Your plan" at the top of The Clinic: the three packages, which one the
 * member is on, and what the next one costs them.
 *
 * Pure logic. Prices are never worked out here: an upgrade price comes from
 * the server's quote, and a package price from the catalogue.
 */
import { LOOP_STAGE_NAME } from "@/lib/portal/loop-view";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  LOOP_STAGE_IDS,
  PLAN_TIERS,
  PLAN_TIER_LABEL,
  planIncludesStage,
  planTierRank,
  planTierServiceId,
  type LoopStageId,
  type PlanTier,
} from "@/lib/portal/plan-level";
import { planPriceAud, type PlanPurchaseQuoteView } from "@/lib/portal/plan-upgrade";
import { formatServicePrice, serviceById, servicePath } from "@/lib/portal/service-catalogue";

const TAGLINE: Record<PlanTier, string> = {
  HEALTH_CHECK: "Know where you stand, and what your doctor wants addressed.",
  SANATIVE_360: "Measure body, fitness and strength, then act on anything not yet optimal.",
  SANATIVE_360_PLUS: "Retest through the year to prove what changed and catch what drifts.",
};

/**
 * current: the member's package. next: the first package above it.
 * later: a package further above. included: a package below the member's.
 * open: the member has no package, so every one can be bought.
 */
export type PlanCardRole = "current" | "next" | "later" | "included" | "open";

export type PlanCard = {
  tier: PlanTier;
  name: string;
  tagline: string;
  role: PlanCardRole;
  /** "Your plan", "Your next stage", or null. */
  badge: string | null;
  stages: Array<{ id: LoopStageId; name: string; covered: boolean }>;
  /** The "What's included" lines from the catalogue. */
  includes: string[];
  /** For example "$900 to upgrade", "$1,199", or null for the member's own and lower packages. */
  priceLine: string | null;
  /** Null for a package below the member's. */
  action: { label: string; href: string } | null;
};

export type PlanQuotes = Partial<Record<PlanTier, PlanPurchaseQuoteView | null>>;

function includesFromCatalogue(tier: PlanTier): string[] {
  const service = serviceById(planTierServiceId(tier));
  const section = service?.sections.find((item) => item.label === "What's included");
  return section ? section.bullets.map((bullet) => bullet.text) : [];
}

function roleFor(tier: PlanTier, current: PlanTier | null): PlanCardRole {
  if (!current) return "open";
  const difference = planTierRank(tier) - planTierRank(current);
  if (difference === 0) return "current";
  if (difference < 0) return "included";
  return difference === 1 ? "next" : "later";
}

/** The three package cards, lowest first. */
export function planCards(input: {
  currentTier: PlanTier | null;
  quotes: PlanQuotes;
  virginActiveMember: boolean;
}): PlanCard[] {
  return PLAN_TIERS.map((tier) => {
    const role = roleFor(tier, input.currentTier);
    const name = PLAN_TIER_LABEL[tier];
    const href = servicePath(planTierServiceId(tier));
    const quote = input.quotes[tier] ?? null;
    const listPrice = planPriceAud(tier, input.virginActiveMember);

    let priceLine: string | null = null;
    let action: PlanCard["action"] = null;
    if (role === "current") {
      action =
        tier === "HEALTH_CHECK"
          ? { label: "Book a retest", href }
          : { label: "Open your journey", href: MEMBER_ROUTES.timeline };
    } else if (role === "next" || role === "later") {
      if (quote) {
        priceLine = quote.kind === "upgrade" ? `${quote.priceLabel} to upgrade` : quote.priceLabel;
        action = { label: quote.kind === "upgrade" ? `Upgrade to ${name}` : `See ${name}`, href };
      } else {
        // No quote yet: link to the panel, which asks the server for the price before anything is charged.
        action = { label: `See ${name}`, href };
      }
    } else if (role === "open") {
      priceLine = listPrice != null ? formatServicePrice(listPrice) : null;
      action = { label: `See ${name}`, href };
    }

    return {
      tier,
      name,
      tagline: TAGLINE[tier],
      role,
      badge: role === "current" ? "Your plan" : role === "next" ? "Your next stage" : null,
      stages: LOOP_STAGE_IDS.map((id) => ({ id, name: LOOP_STAGE_NAME[id], covered: planIncludesStage(tier, id) })),
      includes: includesFromCatalogue(tier),
      priceLine,
      action,
    };
  });
}

/** The sentence above the cards. */
export function planIntro(currentTier: PlanTier | null): string {
  if (currentTier === "HEALTH_CHECK") {
    return "You are on the Health Check, which covers Discover and Restore. Each plan below takes you one stage further round the loop.";
  }
  if (currentTier === "SANATIVE_360") {
    return "You are on Sanative 360, which covers Discover, Restore and Optimise. Sanative 360 plus adds Prevent.";
  }
  if (currentTier === "SANATIVE_360_PLUS") {
    return "You are on Sanative 360 plus, which covers the full loop for 12 months.";
  }
  return "Three plans, each one stage further round the loop: Discover, Restore, Optimise, Prevent.";
}

/** Packages the member can still move up to, which are the ones that need a price from the server. */
export function tiersToQuote(currentTier: PlanTier | null): PlanTier[] {
  if (!currentTier) return [];
  return PLAN_TIERS.filter((tier) => tier !== "HEALTH_CHECK" && planTierRank(tier) > planTierRank(currentTier));
}
