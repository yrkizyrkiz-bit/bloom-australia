import { prisma } from "@/lib/prisma";
import type { DexaReportData } from "./report";
import { fallbackDexaNarrative } from "./spec-copy";
import { presentDexaNarrative, withIgnoredMissingHistory, withIgnoredOptionalHistory } from "./spec-facts";
import { buildSpecMetrics } from "./spec-metrics";
import { DEXA_SPEC_PROMPT_VERSION, draftDexaNarrative } from "./spec-interpret";
import { dexaSpecTargets, loadDexaClinicalConfig, loadDexaRanges, seedDexaRangesIfEmpty } from "./spec-store";
import type {
  DexaSpecAnalysis,
  DexaSpecLimbFacts,
  DexaSpecMemberContext,
  DexaSpecReviewer,
} from "./spec-types";

const HISTORY_LABELS: Record<string, string> = {
  "health-check-concerns": "Health check - some concerns",
  "family-history-follow-up": "Family history follow-up",
  "monitoring-known-condition": "Monitoring a known condition",
  "diabetes-family": "Diabetes runs in my family",
  "weight-waist": "Weight gain around the middle, or hard to lose weight",
  "weight-issues": "Weight issues",
  fatigue: "Fatigue",
  "mens-health": "Men's health",
  "family-history-follow-up-goal": "Family history follow-up",
};

function readableHistory(value: string | null | undefined): string | null {
  if (!value) return null;
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean || /^none(?: of these)?$/i.test(clean)) return null;
  if (HISTORY_LABELS[clean]) return HISTORY_LABELS[clean];
  if (/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(clean)) return null;
  return clean;
}

function limbKg(report: DexaReportData, region: "left_arm" | "right_arm" | "left_leg" | "right_leg"): number | null {
  const grams = report.composition.find((row) => row.region === region)?.leanG ?? null;
  return grams === null ? null : Math.round((grams / 1000) * 100) / 100;
}

export function limbFactsFromReport(report: DexaReportData): DexaSpecLimbFacts | null {
  const limbs = {
    leftArmLeanKg: limbKg(report, "left_arm"),
    rightArmLeanKg: limbKg(report, "right_arm"),
    leftLegLeanKg: limbKg(report, "left_leg"),
    rightLegLeanKg: limbKg(report, "right_leg"),
  };
  return Object.values(limbs).some((value) => value !== null) ? limbs : null;
}

export async function loadMemberDexaContext(userId: string, report: DexaReportData): Promise<DexaSpecMemberContext> {
  const [member, background] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true, gender: true, dateOfBirth: true },
    }),
    prisma.memberHealthBackground.findUnique({
      where: { userId },
      select: {
        healthGoals: true,
        healthConcerns: true,
        conditionsDetails: true,
        medicationsDetails: true,
        specialistCareDetails: true,
        familyHistoryDetails: true,
        conditions: true,
        medications: true,
        specialistCare: true,
        familyHistory: true,
      },
    }),
  ]);
  const sex = report.sex ?? (member?.gender?.toLowerCase().startsWith("f") ? "female" : member?.gender?.toLowerCase().startsWith("m") ? "male" : null);
  const conditionsAnswered = background?.conditions ?? null;
  const medicationsAnswered = background?.medications ?? null;
  const specialistCareAnswered = background?.specialistCare ?? null;
  const familyHistoryAnswered = background?.familyHistory ?? null;
  const healthGoals = readableHistory(background?.healthGoals);
  const healthConcerns = readableHistory(background?.healthConcerns);
  const conditions = conditionsAnswered === true ? readableHistory(background?.conditionsDetails) : null;
  const medications = medicationsAnswered === true ? readableHistory(background?.medicationsDetails) : null;
  const specialistCare = specialistCareAnswered === true ? readableHistory(background?.specialistCareDetails) : null;
  const familyHistory = familyHistoryAnswered === true ? readableHistory(background?.familyHistoryDetails) : null;
  const historyComplete = Boolean(
    healthGoals &&
      healthConcerns &&
      typeof conditionsAnswered === "boolean" &&
      typeof medicationsAnswered === "boolean" &&
      typeof specialistCareAnswered === "boolean" &&
      typeof familyHistoryAnswered === "boolean" &&
      (conditionsAnswered === false || conditions) &&
      (medicationsAnswered === false || medications) &&
      (specialistCareAnswered === false || specialistCare) &&
      (familyHistoryAnswered === false || familyHistory)
  );
  return {
    firstName: member?.firstName ?? null,
    lastName: member?.lastName ?? null,
    ageYears: report.ageYears,
    sex,
    heightCm: report.heightCm,
    weightKg: report.weightKg,
    healthGoals,
    healthConcerns,
    conditions,
    medications,
    specialistCare,
    familyHistory,
    conditionsAnswered,
    medicationsAnswered,
    specialistCareAnswered,
    familyHistoryAnswered,
    historyComplete,
    limbs: limbFactsFromReport(report),
  };
}

export function presentReviewer(reviewer: DexaSpecReviewer | null | undefined): DexaSpecReviewer | null {
  if (!reviewer) return null;
  if (/^admin user$/i.test(reviewer.name.trim()) || /^admin$/i.test(reviewer.name.trim())) {
    return { id: reviewer.id, name: "Sanative clinician", credentials: "Sanative clinical reviewer" };
  }
  return reviewer;
}

export async function buildDexaAnalysis(
  userId: string,
  report: DexaReportData,
  options?: {
    draftAi?: boolean;
    previous?: DexaSpecAnalysis | null;
    ignoreOptionalHistory?: boolean;
    ignoreMissingHistory?: boolean;
  }
): Promise<DexaSpecAnalysis> {
  await seedDexaRangesIfEmpty().catch(() => undefined);
  const [ranges, config, loaded] = await Promise.all([
    loadDexaRanges(),
    loadDexaClinicalConfig(),
    loadMemberDexaContext(userId, report),
  ]);
  const context = options?.ignoreMissingHistory
    ? withIgnoredMissingHistory(loaded)
    : options?.ignoreOptionalHistory
      ? withIgnoredOptionalHistory(loaded)
      : loaded;
  const built = buildSpecMetrics(report, ranges, { sex: context.sex, ageYears: context.ageYears });
  const targets = dexaSpecTargets(context.weightKg ?? report.weightKg, config);

  let narrative = options?.previous?.narrative ?? null;
  let aiModel = options?.previous?.aiModel ?? null;
  let promptVersion = options?.previous?.promptVersion ?? null;
  let tokenUsage = options?.previous?.tokenUsage ?? null;
  const versions = [...(options?.previous?.versions ?? [])];

  if (options?.draftAi || !narrative) {
    const drafted = options?.draftAi
      ? await draftDexaNarrative({
          metrics: built.metrics,
          context,
          targets,
          ignoreMissingHistory: options?.ignoreMissingHistory,
        })
      : {
          narrative: presentDexaNarrative(fallbackDexaNarrative(built.metrics, context, targets), built.metrics, context, targets),
          model: null,
          tokens: null,
          fallback: true,
        };
    narrative = drafted.narrative;
    aiModel = drafted.model;
    promptVersion = drafted.fallback ? "fallback-v1" : DEXA_SPEC_PROMPT_VERSION;
    tokenUsage = drafted.tokens;
    versions.push({
      at: new Date().toISOString(),
      by: null,
      kind: drafted.fallback ? "fallback" : "ai",
      narrative,
    });
  }

  return {
    metrics: built.metrics,
    mismatches: built.mismatches,
    narrative,
    versions,
    aiModel,
    promptVersion,
    tokenUsage,
    reviewer: presentReviewer(options?.previous?.reviewer ?? null),
    boneAlert: built.boneAlert,
    error: null,
  };
}

export function readAnalysis(value: unknown): DexaSpecAnalysis | null {
  if (!value || typeof value !== "object") return null;
  const row = value as DexaSpecAnalysis;
  if (!Array.isArray(row.metrics)) return null;
  return row;
}
