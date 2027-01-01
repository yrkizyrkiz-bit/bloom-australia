/**
 * Backfill MemberPlan rows for members who already have an active membership.
 *
 * Dry run by default: prints what it would write and changes nothing.
 * Safe to re-run: members who already have a plan row are skipped.
 * Prints member ids only. No names, emails or results.
 *
 * Usage:
 *   bun run scripts/backfill-member-plans.ts            (dry run)
 *   bun run scripts/backfill-member-plans.ts --apply    (write rows)
 */

import prisma from "../src/lib/prisma";
import { getHealthCheckMembershipStatus } from "../src/lib/portal/health-check-membership";
import {
  higherPlanTier,
  planTierFromText,
  subtractAccessPeriod,
  type PlanTier,
} from "../src/lib/portal/plan-level";

const APPLY = process.argv.includes("--apply");

type Decision = {
  userId: string;
  tier: PlanTier;
  evidence: "invoice" | "complete_health_entitlement" | "membership_only";
  review: boolean;
  startedAt: Date;
  accessEndsAt: Date | null;
};

async function decide(userId: string, now: Date): Promise<Decision | null> {
  const status = await getHealthCheckMembershipStatus(userId, now);
  if (!status.owned) return null;

  const existing = await prisma.memberPlan.findFirst({ where: { userId }, select: { id: true } });
  if (existing) return null;

  const accessEndsAt = status.periodEnd ? new Date(status.periodEnd) : null;
  const periodStart = accessEndsAt ? subtractAccessPeriod(accessEndsAt) : null;

  const invoices = await prisma.invoice.findMany({
    where: {
      userId,
      status: "PAID",
      ...(periodStart ? { paidAt: { gte: periodStart } } : {}),
    },
    select: { description: true, paidAt: true },
    orderBy: { paidAt: "asc" },
  });

  let invoiceTier: PlanTier | null = null;
  let invoiceAt: Date | null = null;
  for (const invoice of invoices) {
    const tier = planTierFromText(invoice.description);
    if (!tier) continue;
    const next = higherPlanTier(invoiceTier, tier);
    if (next !== invoiceTier) {
      invoiceTier = next;
      invoiceAt = invoice.paidAt;
    }
  }

  const complete = await prisma.entitlement.findFirst({
    where: { userId, type: "SCOPE", key: "COMPLETE_HEALTH", status: "ACTIVE" },
    select: { notes: true, grantedAt: true, expiresAt: true },
  });
  const completeActive = Boolean(complete && (!complete.expiresAt || complete.expiresAt.getTime() > now.getTime()));

  if (invoiceTier && invoiceTier !== "HEALTH_CHECK") {
    return {
      userId,
      tier: invoiceTier,
      evidence: "invoice",
      review: false,
      startedAt: invoiceAt ?? periodStart ?? now,
      accessEndsAt,
    };
  }

  if (completeActive && complete) {
    // 360-level access with no invoice naming 360: granted by staff. Listed for review.
    const noted = planTierFromText(complete.notes);
    return {
      userId,
      tier: noted === "SANATIVE_360_PLUS" ? "SANATIVE_360_PLUS" : "SANATIVE_360",
      evidence: "complete_health_entitlement",
      review: true,
      startedAt: complete.grantedAt ?? periodStart ?? now,
      accessEndsAt,
    };
  }

  return {
    userId,
    tier: "HEALTH_CHECK",
    evidence: invoiceTier ? "invoice" : "membership_only",
    review: false,
    startedAt: invoiceAt ?? periodStart ?? now,
    accessEndsAt,
  };
}

async function main() {
  const now = new Date();
  const members = await prisma.user.findMany({
    where: { role: "MEMBER" },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });

  const counts: Record<string, number> = { HEALTH_CHECK: 0, SANATIVE_360: 0, SANATIVE_360_PLUS: 0 };
  let review = 0;
  let written = 0;

  for (const member of members) {
    const decision = await decide(member.id, now);
    if (!decision) continue;
    counts[decision.tier] += 1;
    if (decision.review) review += 1;

    console.log(
      [
        decision.userId,
        decision.tier,
        decision.evidence,
        decision.review ? "REVIEW" : "ok",
        decision.accessEndsAt ? decision.accessEndsAt.toISOString().slice(0, 10) : "no-end-date",
      ].join("\t")
    );

    if (APPLY) {
      await prisma.memberPlan.create({
        data: {
          userId: decision.userId,
          tier: decision.tier,
          // A backfilled row must cover today, so it never starts in the future.
          startedAt: decision.startedAt.getTime() > now.getTime() ? now : decision.startedAt,
          accessEndsAt: decision.accessEndsAt,
          source: "BACKFILL",
        },
      });
      written += 1;
    }
  }

  console.log("");
  console.log(`Members checked: ${members.length}`);
  console.log(`Health Check: ${counts.HEALTH_CHECK}`);
  console.log(`Sanative 360: ${counts.SANATIVE_360}`);
  console.log(`Sanative 360 plus: ${counts.SANATIVE_360_PLUS}`);
  console.log(`Marked REVIEW (360-level access with no invoice): ${review}`);
  console.log(APPLY ? `Rows written: ${written}` : "Dry run. Nothing was written. Re-run with --apply to write.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
