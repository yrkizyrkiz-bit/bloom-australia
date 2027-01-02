/**
 * The member loop: where a member stands in Discover, Restore, Optimise and
 * Prevent, worked out from what is already on file.
 *
 * Pure logic. It returns ids and states only; screens add the wording.
 * The database side lives in member-loop-service.ts.
 */
import {
  LOOP_STAGE_IDS,
  minimumTierForStage,
  planIncludesStage,
  type LoopStageId,
  type PlanTier,
} from "@/lib/portal/plan-level";

/**
 * done: finished. now: the one stage the member should act on.
 * open: started, but not the current focus. next: included, not started.
 * locked: outside the member's plan.
 */
export const LOOP_STAGE_STATES = ["done", "now", "open", "next", "locked"] as const;
export type LoopStageState = (typeof LOOP_STAGE_STATES)[number];

export type LoopSignals = {
  planTier: PlanTier | null;
  /** The current blood-test cycle has results. */
  bloodOnFile: boolean;
  /** A published DEXA scan dated within the current plan period. */
  dexaOnFile: boolean;
  /** A published VO2 test or strength report within the current plan period. They are one visit. */
  physicalOnFile: boolean;
  /** The doctor has approved the report for the current cycle. */
  doctorReportApproved: boolean;
  /** The results consultation for the current cycle is completed or skipped. */
  resultsConsultDone: boolean;
};

export type LoopStage = {
  id: LoopStageId;
  included: boolean;
  state: LoopStageState;
  /** Assessments with a result, out of those in the plan. Discover only. */
  progress: { done: number; total: number } | null;
  /** The lowest plan that covers a locked stage. Null when the stage is included. */
  unlockTier: PlanTier | null;
};

export type MemberLoop = {
  planTier: PlanTier | null;
  stages: LoopStage[];
  /** The stage marked now, or null when nothing is open to the member. */
  current: LoopStageId | null;
  /**
   * Where Restore stands, for Insights. Optional: payloads cached before this
   * field existed stay valid.
   */
  restore?: LoopRestoreStatus;
};

/** What Insights needs to say where the doctor's review stands. */
export type LoopRestoreStatus = {
  bloodOnFile: boolean;
  doctorReportApproved: boolean;
  resultsConsultDone: boolean;
};

function discoverProgress(signals: LoopSignals): { done: number; total: number } {
  const assessments =
    signals.planTier === "HEALTH_CHECK"
      ? [signals.bloodOnFile]
      : [signals.bloodOnFile, signals.dexaOnFile, signals.physicalOnFile];
  return { done: assessments.filter(Boolean).length, total: assessments.length };
}

export function buildMemberLoop(signals: LoopSignals): MemberLoop {
  const tier = signals.planTier;

  if (!tier) {
    return {
      planTier: null,
      current: null,
      stages: LOOP_STAGE_IDS.map((id) => ({
        id,
        included: false,
        state: "locked" as const,
        progress: null,
        unlockTier: minimumTierForStage(id),
      })),
    };
  }

  const progress = discoverProgress(signals);
  const restoreDone =
    signals.bloodOnFile && signals.doctorReportApproved && signals.resultsConsultDone;

  // Optimise and Prevent have no finish line until allowances exist (Stage 3).
  const done: Record<LoopStageId, boolean> = {
    discover: progress.done === progress.total,
    restore: restoreDone,
    optimise: false,
    prevent: false,
  };
  const started: Record<LoopStageId, boolean> = {
    discover: progress.done > 0,
    restore: signals.bloodOnFile,
    optimise: false,
    prevent: false,
  };

  const included = LOOP_STAGE_IDS.filter((id) => planIncludesStage(tier, id));

  // A doctor follow-up outranks a booking: once blood results are in, Restore
  // is the focus even while a scan or assessment is still outstanding.
  const current: LoopStageId | null =
    signals.bloodOnFile && !restoreDone
      ? "restore"
      : (included.find((id) => !done[id]) ?? null);

  const stages: LoopStage[] = LOOP_STAGE_IDS.map((id) => {
    const isIncluded = included.includes(id);
    const state: LoopStageState = !isIncluded
      ? "locked"
      : done[id]
        ? "done"
        : id === current
          ? "now"
          : started[id]
            ? "open"
            : "next";
    return {
      id,
      included: isIncluded,
      state,
      progress: id === "discover" ? progress : null,
      unlockTier: isIncluded ? null : minimumTierForStage(id),
    };
  });

  return {
    planTier: tier,
    stages,
    current,
    restore: {
      bloodOnFile: signals.bloodOnFile,
      doctorReportApproved: signals.bloodOnFile && signals.doctorReportApproved,
      resultsConsultDone: signals.bloodOnFile && signals.resultsConsultDone,
    },
  };
}
