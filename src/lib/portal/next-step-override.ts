/**
 * A doctor's override of what a member should do first.
 *
 * Pure logic. The doctor does not write a task: they pick which of the
 * member's existing tasks should lead. If the member has no such task, the
 * override simply has no effect until one appears.
 */
import type { NextStep, NextSteps } from "@/lib/portal/next-step";

export const LEAD_KEYS = ["DOCTOR", "JOURNEY", "DEXA", "PHYSICAL", "NUTRITION", "RESULTS"] as const;
export type LeadKey = (typeof LEAD_KEYS)[number];

/** Staff-facing names for each choice. */
export const LEAD_KEY_LABEL: Record<LeadKey, string> = {
  DOCTOR: "Doctor consult",
  JOURNEY: "Current care plan step",
  DEXA: "DEXA scan",
  PHYSICAL: "VO2 and physical assessment",
  NUTRITION: "Nutrition consult",
  RESULTS: "Results ready to view",
};

export const OVERRIDE_NOTE_MAX = 500;

export function isLeadKey(value: unknown): value is LeadKey {
  return typeof value === "string" && (LEAD_KEYS as readonly string[]).includes(value);
}

export function parseLeadKey(raw: unknown): LeadKey | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toUpperCase();
  return isLeadKey(value) ? value : null;
}

/** Trimmed staff note, cut to the limit. Empty becomes null. */
export function cleanOverrideNote(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  return value ? value.slice(0, OVERRIDE_NOTE_MAX) : null;
}

/** True when a task is the kind of thing the doctor chose. A report in review never matches. */
export function matchesLeadKey(step: NextStep, key: LeadKey): boolean {
  if (step.kind === "review") return false;
  switch (key) {
    case "DOCTOR":
      return step.kind === "doctor" || step.kind === "join";
    case "JOURNEY":
      return step.kind === "journey";
    case "DEXA":
      return step.id.startsWith("dexa-");
    case "PHYSICAL":
      return step.id.startsWith("vo2-");
    case "NUTRITION":
      return step.id === "nutrition-consult-arrange";
    case "RESULTS":
      return step.kind === "results";
  }
}

export type OverriddenNextSteps = NextSteps & {
  /** True when the lead is there because the doctor chose it. */
  overridden: boolean;
};

/**
 * Move the doctor's choice to the front. Nothing is added or dropped.
 * A consultation that can be joined now still leads, whatever was chosen.
 */
export function applyLeadOverride(steps: NextSteps, key: LeadKey | null | undefined): OverriddenNextSteps {
  if (!key || !steps.lead) return { ...steps, overridden: false };
  if (steps.lead.kind === "join") return { ...steps, overridden: false };
  if (matchesLeadKey(steps.lead, key)) return { ...steps, overridden: true };

  const chosen = steps.others.find((step) => matchesLeadKey(step, key));
  if (!chosen) return { ...steps, overridden: false };
  return {
    lead: chosen,
    others: [steps.lead, ...steps.others.filter((step) => step !== chosen)],
    overridden: true,
  };
}

/** What the member's browser is told. No note and no staff name. */
export type MemberLeadOverride = {
  leadKey: LeadKey;
  setAt: string;
};

/** What staff see. */
export type StaffNextStepOverride = {
  id: string;
  leadKey: LeadKey;
  label: string;
  note: string | null;
  setByName: string;
  setByRole: string;
  setAt: string;
  clearedAt: string | null;
};
