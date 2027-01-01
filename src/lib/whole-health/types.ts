/**
 * The Whole health report: one document that brings a member's blood results, DEXA scan,
 * VO2 max test, strength and balance testing and health background together.
 *
 * It has two layers that are kept apart on purpose:
 *  - Facts: built by code from what is on file. Every number carries its date and its source.
 *  - Narrative: written by George (AI) from those facts, and shown to the member only after a
 *    Sanative health practitioner has reviewed and released it.
 *
 * Types only, so the server, the page and the tests share one shape.
 */
import type { RangeSegment } from "@/lib/biomarkers/status/segments";
import type { MemberStatus } from "@/lib/biomarkers/status/vocabulary";

export const WHOLE_HEALTH_VERSION = 1;
export const WHOLE_HEALTH_ANALYSIS_TYPE = "whole_health_v1";

export const PILLAR_IDS = [
  "cardiovascular",
  "strength",
  "frailty",
  "liver",
  "kidneys",
  "metabolic",
  "vitamins",
  "cancer",
  "sanative",
] as const;
export type PillarId = (typeof PILLAR_IDS)[number];

export const SOURCE_KINDS = ["blood", "dexa", "vo2", "vald"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface WholeHealthMetric {
  /** Stable id the narrative cites, such as "blood:ldl_cholesterol" or "dexa:percentFat". */
  id: string;
  source: SourceKind;
  label: string;
  /** Lab short code, when it adds something to the label. */
  code: string | null;
  value: number;
  /** The value as it is shown: the decimals the report printed, or a range such as "132 to 148". */
  display: string;
  unit: string;
  /** YYYY-MM-DD of the test, scan or report the number came from. */
  date: string;
  /**
   * Sanative's status. Blood markers use the portal range table. DEXA numbers use the status
   * on the DEXA report attached to that same scan. VO2 and strength numbers stay ungraded here
   * and carry what their own report printed.
   */
  status: MemberStatus | null;
  /** True when an out-of-range blood result is far enough out to need prompt review. */
  promptReview: boolean;
  direction: "low" | "high" | null;
  /** The marker's range, for the range bar. Blood markers only. */
  segments: RangeSegment[];
  /** What the provider's report printed beside the number, in their terms. Never Sanative's view. */
  printed: string | null;
  previous: { value: number; display: string; date: string } | null;
  /** Earlier results, oldest first, ending with this one. Blood markers only. */
  history: Array<{ dateKey: string; value: number; status: MemberStatus }>;
}

export interface WholeHealthGroup {
  id: string;
  label: string;
  /** Plain definition of what the group covers. No targets and no verdicts. */
  about: string;
  source: SourceKind;
  metricIds: string[];
  /** Blood markers this member is shown that have no result on the latest panel. */
  notTested: string[];
}

export interface PillarCounts {
  tested: number;
  optimal: number;
  suboptimal: number;
  outOfRange: number;
  unclassified: number;
}

export interface WholeHealthPillar {
  id: PillarId;
  label: string;
  /** One line on what the pillar covers. */
  about: string;
  groups: WholeHealthGroup[];
  /** Blood-marker statuses in this pillar, each marker counted once. */
  counts: PillarCounts;
  /** The numbers to lead with: flagged blood markers first, then the pillar's headline measures. */
  focus: string[];
  /** Sources this pillar draws on that are not on file, in words. */
  missing: string[];
  /** A fixed caution shown with the pillar. */
  caution: string | null;
}

export type BackgroundAnswer = "yes" | "no" | "unanswered";

export interface BackgroundItem {
  answer: BackgroundAnswer;
  details: string | null;
}

export interface WholeHealthProfile {
  ageYears: number | null;
  sex: "female" | "male" | null;
  /** True when the member has opened and saved any of their health background. */
  backgroundOnFile: boolean;
  backgroundCompleted: boolean;
  ethnicity: string | null;
  countryOfBirth: string | null;
  occupation: string | null;
  goals: string | null;
  concerns: string | null;
  conditions: BackgroundItem;
  medications: BackgroundItem;
  allergies: BackgroundItem;
  specialistCare: BackgroundItem;
  familyHistory: BackgroundItem;
}

export interface WholeHealthSource {
  kind: SourceKind;
  label: string;
  onFile: boolean;
  /** How many tests, scans or reports are on file. */
  count: number;
  latestDate: string | null;
  earliestDate: string | null;
  /** How many numbers from the latest one are in this report. */
  readings: number;
}

/** The published DEXA report attached to one scan. Advice for that scan must follow this report. */
export interface WholeHealthDexaReport {
  scanDate: string;
  summary: string;
  nextSteps: string;
  categories: Array<{
    key: string;
    label: string;
    interpretation: string[];
    recommendations: string[];
  }>;
  statuses: Array<{ key: string; label: string; status: string; display: string; unit: string }>;
}

export interface WholeHealthFacts {
  version: typeof WHOLE_HEALTH_VERSION;
  builtAt: string;
  /** Changes when any number, date or background answer in the report changes. */
  hash: string;
  profile: WholeHealthProfile;
  sources: WholeHealthSource[];
  /** Blood-marker statuses on the latest panel, each marker counted once. */
  counts: PillarCounts & { promptReview: number };
  metrics: Record<string, WholeHealthMetric>;
  pillars: WholeHealthPillar[];
  /** Published DEXA reports, newest first. Older stored facts may omit this. */
  dexaReports?: WholeHealthDexaReport[];
}

/* ---------- Narrative (George) ---------- */

export interface NarrativePoint {
  title: string;
  detail: string;
  /** Metric ids this point rests on. Every one exists in the facts. */
  metricIds: string[];
}

export interface NarrativePriority extends NarrativePoint {
  pillar: PillarId;
}

export interface NarrativeConnection extends NarrativePoint {
  pillars: PillarId[];
}

export const NEXT_STEP_KINDS = ["habit", "discuss", "retest", "track"] as const;
export type NextStepKind = (typeof NEXT_STEP_KINDS)[number];

export interface NarrativeNextStep {
  /** The plain-English outcome this step works toward. */
  goal: string;
  action: string;
  why: string;
  kind: NextStepKind;
  metricIds: string[];
}

export interface NarrativePillar {
  pillar: PillarId;
  summary: string;
  working: string[];
  watch: string[];
  metricIds: string[];
}

export interface WholeHealthNarrative {
  headline: string;
  overview: string[];
  strengths: NarrativePoint[];
  priorities: NarrativePriority[];
  pillars: NarrativePillar[];
  connections: NarrativeConnection[];
  nextSteps: NarrativeNextStep[];
  questions: string[];
  gaps: Array<{ title: string; detail: string }>;
  /** For the reviewing practitioner. Never shown to the member. */
  clinicianSummary: string;
  limitations: string[];
}

/** Something the automatic check found in the narrative, for the reviewer to look at. */
export interface ReviewFlag {
  kind: "number_not_on_file" | "number_not_cited" | "unknown_metric" | "source_not_on_file" | "wording";
  /** Where in the narrative, in words. */
  where: string;
  detail: string;
}

export const APPROVAL_STATUSES = ["pending_approval", "held", "approved", "superseded"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export interface WholeHealthReport {
  version: typeof WHOLE_HEALTH_VERSION;
  kind: "report";
  aiModel: string;
  generatedAt: string;
  /** The facts exactly as they were when George wrote the narrative. */
  facts: WholeHealthFacts;
  narrative: WholeHealthNarrative;
  flags: ReviewFlag[];
  approvalStatus: ApprovalStatus;
  assignedDoctorId: string | null;
  assignedDoctorName: string | null;
  reviewedById: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  lastEditedByName: string | null;
  lastEditedAt: string | null;
  /** Health Check cycle this report belongs to. */
  healthCheckId?: string | null;
  /** Dated key for this report: the blood test day, or the later scan that opened a new dated report. */
  reportDateKey?: string | null;
}

export interface WholeHealthPending {
  kind: "generating";
  startedAt: string;
  hash: string;
}

export interface WholeHealthFailure {
  kind: "error";
  message: string;
  failedAt: string;
  hash: string;
}

export type WholeHealthStored = WholeHealthReport | WholeHealthPending | WholeHealthFailure;

/** Goals and the published action plan the Sanative team has set from this report. */
export interface WholeHealthCarePlan {
  goals: Array<{ id: string; plainEnglish: string }>;
  actionPlan: Array<{ id: string; name: string }>;
}

/** What the member's page receives. The narrative is present only once it has been released. */
export interface WholeHealthMemberView {
  /** Facts as they stand today. */
  facts: WholeHealthFacts;
  carePlan: WholeHealthCarePlan;
  /** The latest released report, if there is one. */
  released: {
    facts: WholeHealthFacts;
    narrative: Omit<WholeHealthNarrative, "clinicianSummary">;
    generatedAt: string;
    reviewedByName: string | null;
    reviewedAt: string | null;
    /** True when results or background have changed since it was written. */
    outOfDate: boolean;
  } | null;
  /** A report George has written that a practitioner has not released yet. */
  inReview: { generatedAt: string; held: boolean } | null;
  generating: boolean;
  generationError: string | null;
  canGenerate: boolean;
  /** Why George cannot write a report yet, in words. Null when he can. */
  blockedReason: string | null;
}

/** What admin and doctor see on the member profile while they generate, review and publish. */
export interface WholeHealthStaffView {
  userId: string;
  memberName: string;
  email: string;
  generating: boolean;
  generationError: string | null;
  canGenerate: boolean;
  blockedReason: string | null;
  /** Current draft or released report in the cache, if George has written one. */
  report: WholeHealthReport | null;
  released: boolean;
  inReview: boolean;
}

export const WHOLE_HEALTH_NOTICE =
  "General health information from your own results. It is not a diagnosis.";
