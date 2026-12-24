import { prisma } from "@/lib/prisma";
import { readDexaPdf } from "./read-pdf";
import { parseDexaPages } from "./parse-report";
import { hasDiagnosticBone, mergeDiagnosticBone } from "./parse-diagnostic-bone";
import { checkDexaReport, type DexaReportData } from "./report";
import { readRecordObject, isR2Configured } from "@/lib/records/r2";
import { fallbackDexaNarrative } from "./spec-copy";
import { presentDexaNarrative, withIgnoredOptionalHistory } from "./spec-facts";
import { buildSpecMetrics } from "./spec-metrics";
import { DEXA_SPEC_PROMPT_VERSION, draftDexaNarrative } from "./spec-interpret";
import { dexaSpecTargets, loadDexaClinicalConfig, loadDexaRanges, seedDexaRangesIfEmpty } from "./spec-store";
import type {
  DexaSpecAnalysis,
  DexaSpecLimbFacts,
  DexaSpecMemberContext,
  DexaSpecNarrative,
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

export async function recoverDiagnosticBone(userId: string, report: DexaReportData): Promise<DexaReportData> {
  if (hasDiagnosticBone(report) || !isR2Configured() || !report.scanDate) return report;
  try {
    const scan = await prisma.dexaScan.findFirst({
      where: { userId, scanDate: new Date(`${report.scanDate}T12:00:00.000Z`) },
      select: { files: true },
    });
    const files = Array.isArray(scan?.files) ? scan.files : [];
    for (const item of files) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const file = item as Record<string, unknown>;
      if (file.kind !== "report" || typeof file.key !== "string") continue;
      const bytes = await readRecordObject(file.key);
      if (!bytes) continue;
      const read = await readDexaPdf(bytes);
      const parsed = parseDexaPages(read.pages);
      if (parsed && hasDiagnosticBone(parsed.report)) {
        return mergeDiagnosticBone(report, parsed.report.diagnosticBone);
      }
    }
  } catch {
    return report;
  }
  return report;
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

export async function buildDexaAnalysis(
  userId: string,
  report: DexaReportData,
  options?: { draftAi?: boolean; previous?: DexaSpecAnalysis | null; ignoreOptionalHistory?: boolean }
): Promise<DexaSpecAnalysis> {
  await seedDexaRangesIfEmpty().catch(() => undefined);
  const recovered = await recoverDiagnosticBone(userId, report);
  const [ranges, config, loaded] = await Promise.all([
    loadDexaRanges(),
    loadDexaClinicalConfig(),
    loadMemberDexaContext(userId, recovered),
  ]);
  const context = options?.ignoreOptionalHistory ? withIgnoredOptionalHistory(loaded) : loaded;
  const built = buildSpecMetrics(recovered, ranges, { sex: context.sex, ageYears: context.ageYears });
  const targets = dexaSpecTargets(context.weightKg ?? recovered.weightKg, config);

  let narrative = options?.previous?.narrative ?? null;
  let aiModel = options?.previous?.aiModel ?? null;
  let promptVersion = options?.previous?.promptVersion ?? null;
  let tokenUsage = options?.previous?.tokenUsage ?? null;
  const versions = [...(options?.previous?.versions ?? [])];

  if (options?.draftAi || !narrative) {
    const drafted = options?.draftAi
      ? await draftDexaNarrative({ metrics: built.metrics, context, targets })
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

export async function analysisForScan(userId: string, reportJson: unknown, stored: unknown, draftAi = false): Promise<DexaSpecAnalysis | null> {
  const checked = checkDexaReport(reportJson);
  if (!checked.ok) return null;
  const report = await recoverDiagnosticBone(userId, checked.report);
  const previous = readAnalysis(stored);
  if (previous?.narrative && !draftAi) {
    const [ranges, config, context] = await Promise.all([
      loadDexaRanges(),
      loadDexaClinicalConfig(),
      loadMemberDexaContext(userId, report),
    ]);
    const rebuilt = buildSpecMetrics(report, ranges, { sex: context.sex, ageYears: context.ageYears });
    const targets = dexaSpecTargets(context.weightKg ?? report.weightKg, config);
    return {
      ...previous,
      metrics: rebuilt.metrics,
      mismatches: rebuilt.mismatches,
      boneAlert: rebuilt.boneAlert,
      narrative: presentDexaNarrative(previous.narrative, rebuilt.metrics, context, targets),
      reviewer: await reviewerForPublishedScan(userId, previous.reviewer),
    };
  }
  return buildDexaAnalysis(userId, report, { draftAi, previous });
}

export function reviewerFromStaff(user: { id: string; firstName: string | null; lastName: string | null; role: string | null }): DexaSpecReviewer {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  if (user.role === "DOCTOR" && name) {
    return { id: user.id, name: `Dr ${name}`, credentials: "AHPRA-registered doctor" };
  }
  return { id: user.id, name: "Sanative clinician", credentials: "Sanative clinical reviewer" };
}

export function presentReviewer(reviewer: DexaSpecReviewer | null | undefined): DexaSpecReviewer | null {
  if (!reviewer) return null;
  if (/^admin user$/i.test(reviewer.name.trim()) || /^admin$/i.test(reviewer.name.trim())) {
    return { id: reviewer.id, name: "Sanative clinician", credentials: "Sanative clinical reviewer" };
  }
  return reviewer;
}

export async function reviewerForPublishedScan(
  userId: string,
  stored: DexaSpecReviewer | null | undefined
): Promise<DexaSpecReviewer | null> {
  const presented = presentReviewer(stored);
  if (presented && presented.credentials === "AHPRA-registered doctor") return presented;
  const booking = await prisma.consultationBooking.findFirst({
    where: { userId, doctorId: { not: null } },
    orderBy: { scheduledAt: "desc" },
    select: { doctorId: true },
  });
  if (!booking?.doctorId) return presented;
  const doctor = await prisma.user.findUnique({
    where: { id: booking.doctorId },
    select: { id: true, firstName: true, lastName: true, role: true },
  });
  return doctor?.role === "DOCTOR" ? reviewerFromStaff(doctor) : presented;
}

export function withEditedNarrative(analysis: DexaSpecAnalysis, narrative: DexaSpecNarrative, editorId: string): DexaSpecAnalysis {
  return {
    ...analysis,
    narrative,
    versions: [...analysis.versions, { at: new Date().toISOString(), by: editorId, kind: "edit", narrative }],
  };
}
