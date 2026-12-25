import { prisma } from "@/lib/prisma";
import { readDexaPdf } from "./read-pdf";
import { parseDexaPages } from "./parse-report";
import { hasDiagnosticBone, mergeDiagnosticBone } from "./parse-diagnostic-bone";
import { checkDexaReport, type DexaReportData } from "./report";
import { readRecordObject, isR2Configured } from "@/lib/records/r2";
import { presentDexaNarrative } from "./spec-facts";
import { buildSpecMetrics } from "./spec-metrics";
import { dexaSpecTargets, loadDexaClinicalConfig, loadDexaRanges } from "./spec-store";
import {
  buildDexaAnalysis as buildDexaAnalysisFromReport,
  loadMemberDexaContext,
  presentReviewer,
  readAnalysis,
} from "./spec-analysis-draft";
import type {
  DexaSpecAnalysis,
  DexaSpecNarrative,
  DexaSpecReviewer,
} from "./spec-types";

export {
  limbFactsFromReport,
  loadMemberDexaContext,
  presentReviewer,
  readAnalysis,
} from "./spec-analysis-draft";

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
  const recovered = await recoverDiagnosticBone(userId, report);
  return buildDexaAnalysisFromReport(userId, recovered, options);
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
