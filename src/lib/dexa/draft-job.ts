import { prisma } from "@/lib/prisma";
import { checkDexaReport, type DexaReportData } from "@/lib/dexa/report";
import { buildDexaAnalysis, loadMemberDexaContext, readAnalysis } from "@/lib/dexa/spec-analysis-draft";
import {
  historyOnFileError,
  missingHistoryCoverageError,
  narrativeQualityError,
  withIgnoredMissingHistory,
  withIgnoredOptionalHistory,
} from "@/lib/dexa/spec-facts";
import { dexaSpecTargets, loadDexaClinicalConfig } from "@/lib/dexa/spec-store";
import {
  narrativeCoverageError,
  narrativeExtraNumbers,
  narrativeShapeError,
  unmatchedNarrativeNumbers,
} from "@/lib/dexa/spec-verify";
import type { DexaSpecAnalysis, DexaSpecMemberContext, DexaSpecTargets } from "@/lib/dexa/spec-types";

export const DEXA_DRAFT_ANALYSIS_TYPE = "dexa-import-draft";
export const DEXA_DRAFT_STALE_MS = 8 * 60 * 1000;

export interface DexaDraftSuccess {
  analysis: DexaSpecAnalysis;
  unmatched: string[];
  context: DexaSpecMemberContext;
  targets: DexaSpecTargets;
  qualityWarning: string | null;
  coverageWarning: string | null;
}

export interface DexaDraftJobRecord {
  status: "pending" | "ready" | "error";
  jobId: string;
  startedAt: string;
  finishedAt?: string;
  report: unknown;
  previous?: unknown;
  ignoreOptionalHistory: boolean;
  ignoreMissingHistory?: boolean;
  result?: DexaDraftSuccess;
  error?: string;
}

export function isNetlifyRuntime() {
  return (
    process.env.NETLIFY === "true" ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(process.env.URL?.includes("netlify.app")) ||
    Boolean(process.env.DEPLOY_PRIME_URL?.includes("netlify.app"))
  );
}

export function getDexaDraftJobSecret() {
  return process.env.DEXA_DRAFT_JOB_SECRET || process.env.HOLISTIC_REPORT_JOB_SECRET || process.env.NEXTAUTH_SECRET || "";
}

export function isDexaDraftJobRecord(value: unknown): value is DexaDraftJobRecord {
  if (!value || typeof value !== "object") return false;
  const row = value as DexaDraftJobRecord;
  return typeof row.jobId === "string" && (row.status === "pending" || row.status === "ready" || row.status === "error");
}

export function isDexaDraftPendingStale(record: DexaDraftJobRecord, now = Date.now()) {
  if (record.status !== "pending") return false;
  const started = Date.parse(record.startedAt);
  return !Number.isFinite(started) || now - started > DEXA_DRAFT_STALE_MS;
}

export async function executeDexaDraft(
  userId: string,
  reportInput: unknown,
  options: { previous?: unknown; ignoreOptionalHistory: boolean; ignoreMissingHistory?: boolean }
): Promise<{ ok: true; payload: DexaDraftSuccess } | { ok: false; status: number; error: string }> {
  const checked = checkDexaReport(reportInput);
  if (!checked.ok) return { ok: false, status: 400, error: checked.error };

  try {
    const ignoreMissingHistory = options.ignoreMissingHistory === true;
    const loaded = await loadMemberDexaContext(userId, checked.report);
    const member = ignoreMissingHistory
      ? withIgnoredMissingHistory(loaded)
      : options.ignoreOptionalHistory
        ? withIgnoredOptionalHistory(loaded)
        : loaded;
    const historyError = historyOnFileError(member, {
      ignoreOptionalHistory: options.ignoreOptionalHistory,
      ignoreMissingHistory,
    });
    if (historyError) return { ok: false, status: 422, error: historyError };

    const analysis = await buildDexaAnalysis(userId, checked.report, {
      draftAi: true,
      previous: readAnalysis(options.previous),
      ignoreOptionalHistory: options.ignoreOptionalHistory,
      ignoreMissingHistory,
    });
    const config = await loadDexaClinicalConfig();
    const targets = dexaSpecTargets(checked.report.weightKg, config);
    const extras = narrativeExtraNumbers(analysis.metrics, targets);
    const shape = analysis.narrative ? narrativeShapeError(analysis.narrative) : "The draft is missing.";
    if (shape) return { ok: false, status: 422, error: shape };
    const coverage = analysis.narrative
      ? narrativeCoverageError(analysis.narrative, analysis.metrics, member, targets, { ignoreMissingHistory })
      : "The draft is missing.";
    const qualityWarning = analysis.narrative ? narrativeQualityError(analysis.narrative, analysis.metrics) : null;
    const coverageWarning =
      coverage && coverage !== qualityWarning && !ignoreMissingHistory && missingHistoryCoverageError(coverage)
        ? coverage
        : null;
    if (coverage && coverage !== qualityWarning && !coverageWarning) {
      return { ok: false, status: 422, error: coverage };
    }
    const unmatched = analysis.narrative
      ? unmatchedNarrativeNumbers(analysis.narrative, analysis.metrics, extras, { ageYears: checked.report.ageYears })
      : [];
    return {
      ok: true,
      payload: { analysis, unmatched, context: member, targets, qualityWarning, coverageWarning },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The draft could not be written.";
    return { ok: false, status: 422, error: message };
  }
}

async function saveDraftJob(userId: string, record: DexaDraftJobRecord) {
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await prisma.aIAnalysisCache.upsert({
    where: { userId_analysisType: { userId, analysisType: DEXA_DRAFT_ANALYSIS_TYPE } },
    create: {
      userId,
      analysisType: DEXA_DRAFT_ANALYSIS_TYPE,
      analysisData: record as object,
      biomarkerHash: record.jobId,
      expiresAt,
    },
    update: {
      analysisData: record as object,
      biomarkerHash: record.jobId,
      expiresAt,
    },
  });
}

export async function loadDexaDraftJob(userId: string): Promise<DexaDraftJobRecord | null> {
  const row = await prisma.aIAnalysisCache.findUnique({
    where: { userId_analysisType: { userId, analysisType: DEXA_DRAFT_ANALYSIS_TYPE } },
  });
  return isDexaDraftJobRecord(row?.analysisData) ? row.analysisData : null;
}

export async function startDexaDraftJob(
  userId: string,
  report: DexaReportData,
  options: { previous?: unknown; ignoreOptionalHistory: boolean; ignoreMissingHistory?: boolean }
) {
  const jobId = crypto.randomUUID();
  const record: DexaDraftJobRecord = {
    status: "pending",
    jobId,
    startedAt: new Date().toISOString(),
    report,
    previous: options.previous ?? null,
    ignoreOptionalHistory: options.ignoreOptionalHistory,
    ignoreMissingHistory: options.ignoreMissingHistory === true,
  };
  await saveDraftJob(userId, record);
  return record;
}

export async function markDexaDraftJobError(userId: string, jobId: string, error: string) {
  const current = await loadDexaDraftJob(userId);
  if (!current || current.jobId !== jobId) return;
  await saveDraftJob(userId, {
    ...current,
    status: "error",
    finishedAt: new Date().toISOString(),
    error,
  });
}

export async function runDexaDraftJob(userId: string, jobId: string) {
  const current = await loadDexaDraftJob(userId);
  if (!current || current.jobId !== jobId) {
    throw new Error("The draft job was not found.");
  }
  if (current.status !== "pending") return current;

  const drafted = await executeDexaDraft(userId, current.report, {
    previous: current.previous,
    ignoreOptionalHistory: current.ignoreOptionalHistory,
    ignoreMissingHistory: current.ignoreMissingHistory === true,
  });
  const finished: DexaDraftJobRecord = drafted.ok
    ? {
        ...current,
        status: "ready",
        finishedAt: new Date().toISOString(),
        result: drafted.payload,
      }
    : {
        ...current,
        status: "error",
        finishedAt: new Date().toISOString(),
        error: drafted.error,
      };
  await saveDraftJob(userId, finished);
  return finished;
}
