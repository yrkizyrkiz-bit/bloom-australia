import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureDexaFulfilmentAfterPurchase } from "@/lib/dexa/fulfilment";
import { grantEntitlement } from "@/lib/membership/entitlement-service";
import { markActionPlanServicesPaid } from "@/lib/portal/action-plan-paid";
import {
  PLAN_TIER_LABEL,
  isPlanTier,
  isPlanUpgrade,
  planTierFromServiceIds,
  planTierServiceId,
  type PlanTier,
} from "@/lib/portal/plan-level";
import { loadPlanLevel } from "@/lib/portal/plan-level-service";
import {
  isUpgradeTargetTier,
  quotePlanPurchase,
  type PlanPurchaseQuote,
  type UpgradeTargetTier,
} from "@/lib/portal/plan-upgrade";
import { expandPurchasedServiceIds } from "@/lib/portal/service-catalogue";
import { ensureVo2FulfilmentAfterPurchase } from "@/lib/vo2/fulfilment";

/**
 * Prices and fulfils an upgrade to Sanative 360 or Sanative 360 plus.
 *
 * An upgrade must not start a new 12-month period and must not open a new
 * blood-test cycle. So it never calls ensurePackageFulfilmentAfterPurchase or
 * ensureHealthCheckRecordAfterPurchase: the first restarts the membership
 * period, the second resets the member's care journey.
 */

/** The package a purchase is for, when the purchase is one 360 package and nothing else. */
export function upgradeTargetFromServiceIds(serviceIds: readonly string[]): UpgradeTargetTier | null {
  if (serviceIds.length !== 1) return null;
  const tier = planTierFromServiceIds(serviceIds);
  return isUpgradeTargetTier(tier) ? tier : null;
}

/**
 * What this purchase costs this member. Null when the purchase is not a single
 * 360 package, so the usual catalogue price applies.
 *
 * Throws when the price cannot be worked out. The caller must then refuse the
 * purchase: charging the full package price to a member who is owed the
 * upgrade price is the mistake this file exists to prevent.
 */
export async function quotePlanPurchaseFor(
  userId: string,
  serviceIds: readonly string[],
  now: Date = new Date()
): Promise<PlanPurchaseQuote | null> {
  const targetTier = upgradeTargetFromServiceIds(serviceIds);
  if (!targetTier) return null;

  const [plan, member] = await Promise.all([
    loadPlanLevel(userId, now),
    prisma.user.findUnique({ where: { id: userId }, select: { virginActiveMember: true } }),
  ]);
  const quote = quotePlanPurchase({
    targetTier,
    plan,
    virginActiveMember: Boolean(member?.virginActiveMember),
    now,
  });
  if (!quote) throw new Error("We could not work out the price for this package. Please message your care team.");
  return quote;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export type FulfilPlanUpgradeResult = { recorded: boolean; tier: UpgradeTargetTier };

/**
 * After an upgrade is paid: raise the plan level and open the 360 services,
 * keeping the end date the member already has. Safe to call twice for the
 * same payment.
 */
export async function fulfilPlanUpgrade(input: {
  userId: string;
  tier: UpgradeTargetTier;
  fromTier: PlanTier | null;
  paymentIntentId: string | null;
  now?: Date;
}): Promise<FulfilPlanUpgradeResult> {
  const now = input.now ?? new Date();
  const paymentIntentId = input.paymentIntentId?.trim() || null;

  // Read the period again rather than trusting what the payment carried.
  const plan = await loadPlanLevel(input.userId, now);
  const accessEndsAt = plan.endsAt ? new Date(plan.endsAt) : null;
  const startedAt = plan.startedAt ? new Date(plan.startedAt) : now;
  const fromTier = input.fromTier ?? (plan.tier && isPlanUpgrade(plan.tier, input.tier) ? plan.tier : null);
  const planName = PLAN_TIER_LABEL[input.tier];

  await grantEntitlement({
    userId: input.userId,
    type: "SCOPE",
    key: "COMPLETE_HEALTH",
    status: "ACTIVE",
    source: "PORTAL_PURCHASE",
    expiresAt: accessEndsAt,
    notes: `${planName}: upgrade, complete health and performance`,
  });

  let recorded = false;
  const existing = paymentIntentId
    ? await prisma.memberPlan.findUnique({ where: { paymentIntentId }, select: { id: true } })
    : null;
  if (!existing) {
    try {
      await prisma.memberPlan.create({
        data: {
          userId: input.userId,
          tier: input.tier,
          startedAt: startedAt.getTime() > now.getTime() ? now : startedAt,
          accessEndsAt,
          source: "UPGRADE",
          upgradedFromTier: fromTier,
          paymentIntentId,
        },
      });
      recorded = true;
    } catch (error) {
      // Two confirmations of the same payment can race; the unique index settles it.
      if (!isUniqueViolation(error)) throw error;
    }
  }

  const expanded = expandPurchasedServiceIds([planTierServiceId(input.tier)]);
  await ensureDexaFulfilmentAfterPurchase({ userId: input.userId, serviceIds: expanded });
  await ensureVo2FulfilmentAfterPurchase({ userId: input.userId, serviceIds: expanded });
  await markActionPlanServicesPaid(input.userId, expanded);

  if (recorded) {
    // The second blood test and consultation are arranged by the care team until rechecks are scheduled in the portal.
    const member = await prisma.user
      .findUnique({ where: { id: input.userId }, select: { assignedCarePartnerId: true } })
      .catch(() => null);
    await prisma.careCommunication
      .create({
        data: {
          userId: input.userId,
          type: "FOLLOW_UP",
          priority: "NORMAL",
          subject: `Upgraded to ${planName}`,
          notes:
            `This member upgraded${fromTier ? ` from ${PLAN_TIER_LABEL[fromTier]}` : ""} to ${planName}. ` +
            "Their access end date has not changed. DEXA and VO2 bookings are open in their portal. " +
            "Please arrange the further blood collection and doctor consultation this package includes. " +
            "If the member already had a DEXA or VO2 booking open from a separate purchase, the portal has not added a second one: arrange it by hand.",
          status: "PENDING",
          dueDate: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000),
          assignedTo: member?.assignedCarePartnerId || undefined,
        },
      })
      .catch(() => {
        console.error("[plan-upgrade] care team task was not created");
      });
  }

  return { recorded, tier: input.tier };
}

/** Reads the package a paid upgrade came from, out of the payment's own record. */
export function parseUpgradeFromTier(raw: string | null | undefined): PlanTier | null {
  return isPlanTier(raw) ? raw : null;
}
