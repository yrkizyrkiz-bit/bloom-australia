/**
 * Wording and links for the loop strip and the upgrade card.
 *
 * Pure logic. member-loop.ts says where a member stands; this file says how
 * that reads on screen. No prices here: upgrade pricing arrives in Stage 3.
 */
import type { LoopStage, LoopStageState, MemberLoop } from "@/lib/portal/member-loop";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import {
  PLAN_TIER_LABEL,
  planTierServiceId,
  type LoopStageId,
  type PlanTier,
} from "@/lib/portal/plan-level";
import { servicePath } from "@/lib/portal/service-catalogue";

export const LOOP_STAGE_NAME: Record<LoopStageId, string> = {
  discover: "Discover",
  restore: "Restore",
  optimise: "Optimise",
  prevent: "Prevent",
};

const SHORT_PLAN_NAME: Record<PlanTier, string> = {
  HEALTH_CHECK: "Health Check",
  SANATIVE_360: "360",
  SANATIVE_360_PLUS: "360 plus",
};

const STATE_LABEL: Record<Exclude<LoopStageState, "locked">, string> = {
  done: "Done",
  now: "Now",
  open: "In progress",
  next: "Next",
};

const STAGE_HREF: Record<LoopStageId, string> = {
  discover: MEMBER_ROUTES.biomarkers,
  restore: MEMBER_ROUTES.reports,
  optimise: `${MEMBER_ROUTES.journey}#action-plan`,
  prevent: MEMBER_ROUTES.timeline,
};

export type LoopStageView = {
  id: LoopStageId;
  /** "01" to "04". */
  number: string;
  name: string;
  state: LoopStageState;
  /** "Done", "Now", "In progress", "Next", or "In 360" for a locked stage. */
  stateLabel: string;
  note: string;
  href: string;
};

export function shortPlanName(tier: PlanTier): string {
  return SHORT_PLAN_NAME[tier];
}

/** Where a plan is described and bought. */
export function planHref(tier: PlanTier): string {
  return servicePath(planTierServiceId(tier));
}

function stageNote(stage: LoopStage, all: readonly LoopStage[]): string {
  if (stage.state === "locked") {
    if (stage.id === "optimise") return "Retests and builds on your action plan";
    if (stage.id === "prevent") return "Adds repeat testing through the year";
    return "Included in the Health Check";
  }
  if (stage.id === "discover") {
    const progress = stage.progress ?? { done: 0, total: 1 };
    if (progress.total === 1) return progress.done === 1 ? "Blood test in" : "Blood test to come";
    return `${progress.done} of ${progress.total} assessments in`;
  }
  if (stage.id === "restore") {
    if (stage.state === "done") return "Reviewed with your doctor";
    if (stage.state === "next") return "After your blood results";
    return "Your doctor's review and consult";
  }
  if (stage.id === "optimise") {
    if (stage.state !== "next") return "Your action plan";
    // Restore can be finished while a scan or assessment is still outstanding.
    const restoreDone = all.find((other) => other.id === "restore")?.state === "done";
    return restoreDone ? "After your remaining assessments" : "After your doctor consult";
  }
  return "Rechecks set by your doctor";
}

export function loopStageView(
  stage: LoopStage,
  index: number,
  all: readonly LoopStage[] = [stage]
): LoopStageView {
  const locked = stage.state === "locked";
  return {
    id: stage.id,
    number: String(index + 1).padStart(2, "0"),
    name: LOOP_STAGE_NAME[stage.id],
    state: stage.state,
    stateLabel:
      stage.state === "locked"
        ? stage.unlockTier
          ? `In ${SHORT_PLAN_NAME[stage.unlockTier]}`
          : "Not in your plan"
        : STATE_LABEL[stage.state],
    note: stageNote(stage, all),
    href: locked && stage.unlockTier ? planHref(stage.unlockTier) : STAGE_HREF[stage.id],
  };
}

export function loopStripView(loop: MemberLoop): LoopStageView[] {
  return loop.stages.map((stage, index) => loopStageView(stage, index, loop.stages));
}

/** What the plan is called where the loop layout is off, and for a member with no package. */
export const DEFAULT_ACTION_PLAN_NAME = "Action plan";

const ACTION_PLAN_NAME: Record<PlanTier, string> = {
  HEALTH_CHECK: "Restore action plan",
  SANATIVE_360: "Restore and Optimise action plan",
  SANATIVE_360_PLUS: "Restore, Optimise and Prevent action plan",
};

/**
 * The member's action plan is named for the stages their package covers:
 * Restore on the Health Check, Restore and Optimise on 360, and all three on
 * 360 plus.
 */
export function actionPlanName(tier: PlanTier | null | undefined): string {
  return tier ? ACTION_PLAN_NAME[tier] : DEFAULT_ACTION_PLAN_NAME;
}

/** A line under the plan name. Only 360 plus has one. */
export function actionPlanTagline(tier: PlanTier | null | undefined): string | null {
  return tier === "SANATIVE_360_PLUS" ? "Your complete longevity journey." : null;
}

/** "Open action plan" in the member's own plan name, for example "Open Restore action plan". */
export function openActionPlanLabel(tier: PlanTier | null | undefined): string {
  return tier ? `Open ${ACTION_PLAN_NAME[tier]}` : "Open action plan";
}

export type UpgradeOffer = {
  tier: PlanTier;
  planName: string;
  stage: LoopStageId;
  /** Small line above the headline, for example "Your next stage: Optimise". */
  kicker: string;
  headline: string;
  body: string;
  actionLabel: string;
  href: string;
};

/**
 * The single upgrade prompt for Home, or null when none should show.
 *
 * Shown only once the member has a result on file, and only for the first
 * stage their plan does not cover. It never mentions an out-of-range result:
 * those belong to the doctor, on every plan.
 */
export function upgradeOffer(
  loop: MemberLoop | null | undefined,
  counts: { suboptimal: number }
): UpgradeOffer | null {
  if (!loop?.planTier) return null;
  const discover = loop.stages.find((stage) => stage.id === "discover");
  if (!discover?.progress || discover.progress.done === 0) return null;
  const locked = loop.stages.find((stage) => stage.state === "locked" && stage.unlockTier);
  if (!locked?.unlockTier) return null;

  const tier = locked.unlockTier;
  const planName = PLAN_TIER_LABEL[tier];
  const suboptimal = Math.max(0, Math.floor(counts.suboptimal));

  if (locked.id === "prevent") {
    return {
      tier,
      planName,
      stage: locked.id,
      kicker: "Later: Prevent",
      headline: "Keep what you gain",
      body: `${planName} repeats your tests through the year, with quarterly progress tracking.`,
      actionLabel: `See what ${planName} adds`,
      href: planHref(tier),
    };
  }

  return {
    tier,
    planName,
    stage: locked.id,
    kicker: "Your next stage: Optimise",
    headline:
      suboptimal > 0
        ? `Turn ${suboptimal} suboptimal ${suboptimal === 1 ? "result" : "results"} into a plan`
        : "Ready for the next stage",
    body: `${planName} adds a DEXA scan, a VO2 max and strength assessment, and a second blood test and consultation, then builds on your action plan.`,
    actionLabel: `See what ${planName} adds`,
    href: planHref(tier),
  };
}
