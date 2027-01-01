/**
 * Plan level: which Sanative package a member is on, and which stages of the
 * Discover, Restore, Optimise, Prevent loop that package covers.
 *
 * Pure logic. Nothing here touches React or the database, so it is testable
 * on its own. The database side lives in plan-level-service.ts.
 *
 * Access (whether a member can use the portal, and until when) is still
 * decided by the MEMBERSHIP entitlement. Plan level only says which package
 * that access belongs to.
 */
import {
  HEALTH_CHECK_SERVICE_ID,
  SANATIVE_360_PLUS_SERVICE_ID,
  SANATIVE_360_SERVICE_ID,
} from "@/lib/portal/service-catalogue";

/** Lowest to highest. The order is the ranking. */
export const PLAN_TIERS = ["HEALTH_CHECK", "SANATIVE_360", "SANATIVE_360_PLUS"] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const PLAN_SOURCES = ["PURCHASE", "UPGRADE", "BACKFILL", "STAFF"] as const;
export type PlanSource = (typeof PLAN_SOURCES)[number];

export const LOOP_STAGE_IDS = ["discover", "restore", "optimise", "prevent"] as const;
export type LoopStageId = (typeof LOOP_STAGE_IDS)[number];

/** Same names as the service catalogue. */
export const PLAN_TIER_LABEL: Record<PlanTier, string> = {
  HEALTH_CHECK: "Sanative Health Check",
  SANATIVE_360: "Sanative 360",
  SANATIVE_360_PLUS: "Sanative 360 plus",
};

const PLAN_TIER_SERVICE_ID: Record<PlanTier, string> = {
  HEALTH_CHECK: HEALTH_CHECK_SERVICE_ID,
  SANATIVE_360: SANATIVE_360_SERVICE_ID,
  SANATIVE_360_PLUS: SANATIVE_360_PLUS_SERVICE_ID,
};

const PLAN_STAGES: Record<PlanTier, readonly LoopStageId[]> = {
  HEALTH_CHECK: ["discover", "restore"],
  SANATIVE_360: ["discover", "restore", "optimise"],
  SANATIVE_360_PLUS: ["discover", "restore", "optimise", "prevent"],
};

/** Every package gives 12 months of access. */
export const PLAN_ACCESS_MONTHS = 12;

/** A start date this far ahead means the row belongs to a renewal bought early. */
const FUTURE_START_TOLERANCE_MS = 24 * 60 * 60 * 1000;

export function isPlanTier(value: unknown): value is PlanTier {
  return typeof value === "string" && (PLAN_TIERS as readonly string[]).includes(value);
}

export function planTierRank(tier: PlanTier): number {
  return PLAN_TIERS.indexOf(tier);
}

export function higherPlanTier(a: PlanTier | null, b: PlanTier | null): PlanTier | null {
  if (!a) return b;
  if (!b) return a;
  return planTierRank(b) > planTierRank(a) ? b : a;
}

/** True when `to` ranks above `from`. Moving from no plan is not an upgrade. */
export function isPlanUpgrade(from: PlanTier | null, to: PlanTier): boolean {
  return Boolean(from) && planTierRank(to) > planTierRank(from as PlanTier);
}

export function planTierServiceId(tier: PlanTier): string {
  return PLAN_TIER_SERVICE_ID[tier];
}

/** The highest package among catalogue ids. Null when the ids hold single services only. */
export function planTierFromServiceIds(ids: readonly string[]): PlanTier | null {
  let found: PlanTier | null = null;
  for (const tier of PLAN_TIERS) {
    if (ids.includes(PLAN_TIER_SERVICE_ID[tier])) found = higherPlanTier(found, tier);
  }
  return found;
}

/**
 * Package named in an invoice description or an entitlement note.
 * "360 plus" is tested before "360", which it contains.
 */
export function planTierFromText(text: string | null | undefined): PlanTier | null {
  const value = (text ?? "").toLowerCase();
  if (!value) return null;
  if (/\b360\s*(plus\b|\+)/.test(value)) return "SANATIVE_360_PLUS";
  if (/\b360\b/.test(value)) return "SANATIVE_360";
  if (/sanative health check|sanative membership/.test(value)) return "HEALTH_CHECK";
  return null;
}

export function planStages(tier: PlanTier): readonly LoopStageId[] {
  return PLAN_STAGES[tier];
}

export function planIncludesStage(tier: PlanTier | null, stage: LoopStageId): boolean {
  return Boolean(tier) && PLAN_STAGES[tier as PlanTier].includes(stage);
}

/** The lowest package that covers a stage. */
export function minimumTierForStage(stage: LoopStageId): PlanTier {
  return PLAN_TIERS.find((tier) => PLAN_STAGES[tier].includes(stage)) ?? "SANATIVE_360_PLUS";
}

export function subtractAccessPeriod(end: Date): Date {
  const start = new Date(end);
  start.setMonth(start.getMonth() - PLAN_ACCESS_MONTHS);
  return start;
}

/**
 * When a newly bought plan starts. A renewal bought before the current period
 * ends starts when that period ends; everything else starts now.
 */
export function planStartFor(accessEndsAt: Date | null, now: Date): Date {
  if (!accessEndsAt || Number.isNaN(accessEndsAt.getTime())) return now;
  const periodStart = subtractAccessPeriod(accessEndsAt);
  return periodStart.getTime() - now.getTime() > FUTURE_START_TOLERANCE_MS ? periodStart : now;
}

/** The columns of a MemberPlan row this file reads. */
export type PlanRow = {
  tier: string;
  startedAt: Date;
  accessEndsAt: Date | null;
  supersededAt: Date | null;
};

export type PlanLevel = {
  /** Null when the member has no active membership. */
  tier: PlanTier | null;
  active: boolean;
  /** True when no plan row covers today and Health Check was assumed from the membership. */
  inferred: boolean;
  /** ISO time the current 12-month period started, when known. */
  startedAt: string | null;
  /** ISO time access ends, from the membership. */
  endsAt: string | null;
};

function isLivePlanRow(row: PlanRow, now: Date): boolean {
  if (!isPlanTier(row.tier) || row.supersededAt) return false;
  if (row.startedAt.getTime() > now.getTime()) return false;
  return !row.accessEndsAt || row.accessEndsAt.getTime() > now.getTime();
}

/**
 * The member's plan today.
 *  1. No active membership: no plan.
 *  2. Active membership and plan rows covering today: the highest of them.
 *  3. Active membership and no such row: Health Check, marked inferred. Members
 *     who joined through the public checkout, a subscription or a gift card
 *     land here, and none of those sell 360.
 */
export function resolvePlanLevel(input: {
  rows: readonly PlanRow[];
  membershipOwned: boolean;
  membershipPeriodEnd: Date | null;
  now?: Date;
}): PlanLevel {
  const now = input.now ?? new Date();
  const periodEnd =
    input.membershipPeriodEnd && !Number.isNaN(input.membershipPeriodEnd.getTime())
      ? input.membershipPeriodEnd
      : null;
  const endsAt = periodEnd ? periodEnd.toISOString() : null;

  if (!input.membershipOwned) {
    return { tier: null, active: false, inferred: false, startedAt: null, endsAt };
  }

  const live = input.rows.filter((row) => isLivePlanRow(row, now));
  if (live.length === 0) {
    return {
      tier: "HEALTH_CHECK",
      active: true,
      inferred: true,
      startedAt: periodEnd ? subtractAccessPeriod(periodEnd).toISOString() : null,
      endsAt,
    };
  }

  let tier: PlanTier | null = null;
  let earliest = live[0].startedAt;
  for (const row of live) {
    tier = higherPlanTier(tier, row.tier as PlanTier);
    if (row.startedAt.getTime() < earliest.getTime()) earliest = row.startedAt;
  }
  return { tier, active: true, inferred: false, startedAt: earliest.toISOString(), endsAt };
}
