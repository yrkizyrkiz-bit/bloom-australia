import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getHealthCheckMembershipStatus } from "@/lib/portal/health-check-membership";
import type { HealthCheckMembershipAction } from "@/lib/portal/health-check-membership-shared";
import {
  planStartFor,
  planTierFromServiceIds,
  resolvePlanLevel,
  type PlanLevel,
  type PlanTier,
} from "@/lib/portal/plan-level";

/**
 * Reads and records a member's plan level. Access is not decided here: the
 * MEMBERSHIP entitlement stays the authority on whether and until when a
 * member has access. These rows only say which package that access is for.
 */

/** The member's plan today. Read-only. */
export async function loadPlanLevel(userId: string, now: Date = new Date()): Promise<PlanLevel> {
  const [status, rows] = await Promise.all([
    getHealthCheckMembershipStatus(userId, now),
    prisma.memberPlan.findMany({
      where: { userId, supersededAt: null },
      select: { tier: true, startedAt: true, accessEndsAt: true, supersededAt: true },
    }),
  ]);
  return resolvePlanLevel({
    rows,
    membershipOwned: status.owned,
    membershipPeriodEnd: status.periodEnd ? new Date(status.periodEnd) : null,
    now,
  });
}

export type RecordPlanPurchaseResult =
  | { recorded: true; tier: PlanTier }
  | { recorded: false; reason: "no_package" | "retest" | "already_recorded" };

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Record the package a paid purchase bought. Call it after package fulfilment,
 * so the membership period it reads is the one the purchase just set.
 *
 * One row per package purchase or renewal. A Health Check retest buys another
 * blood test, not a new period, so it records nothing. Safe to call twice for
 * the same payment.
 */
export async function recordPlanPurchase(input: {
  userId: string;
  serviceIds: readonly string[];
  healthCheckAction?: HealthCheckMembershipAction;
  paymentIntentId?: string | null;
  now?: Date;
}): Promise<RecordPlanPurchaseResult> {
  const tier = planTierFromServiceIds(input.serviceIds);
  if (!tier) return { recorded: false, reason: "no_package" };
  if (tier === "HEALTH_CHECK" && input.healthCheckAction === "retest") {
    return { recorded: false, reason: "retest" };
  }

  const paymentIntentId = input.paymentIntentId?.trim() || null;
  if (paymentIntentId) {
    const existing = await prisma.memberPlan.findUnique({
      where: { paymentIntentId },
      select: { id: true },
    });
    if (existing) return { recorded: false, reason: "already_recorded" };
  }

  const now = input.now ?? new Date();
  const status = await getHealthCheckMembershipStatus(input.userId, now);
  const accessEndsAt = status.periodEnd ? new Date(status.periodEnd) : null;

  try {
    await prisma.memberPlan.create({
      data: {
        userId: input.userId,
        tier,
        startedAt: planStartFor(accessEndsAt, now),
        accessEndsAt,
        source: "PURCHASE",
        paymentIntentId,
      },
    });
  } catch (error) {
    // Two confirmations of the same payment can race; the unique index settles it.
    if (isUniqueViolation(error)) return { recorded: false, reason: "already_recorded" };
    throw error;
  }
  return { recorded: true, tier };
}
