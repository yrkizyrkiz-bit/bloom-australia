import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { checkDexaReport } from "@/lib/dexa/report";
import { buildDexaAnalysis, loadMemberDexaContext, readAnalysis } from "@/lib/dexa/spec-analysis";
import {
  narrativeCoverageError,
  narrativeExtraNumbers,
  narrativeShapeError,
  unmatchedNarrativeNumbers,
} from "@/lib/dexa/spec-verify";
import { historyOnFileError, narrativeQualityError, withIgnoredOptionalHistory } from "@/lib/dexa/spec-facts";
import { dexaSpecTargets, loadDexaClinicalConfig } from "@/lib/dexa/spec-store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const NO_STORE = { "Cache-Control": "private, no-store" };

/** POST /api/admin/dexa/:userId/draft: derive metrics and write the interpretation draft. */
export async function POST(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      report?: unknown;
      previous?: unknown;
      ignoreOptionalHistory?: unknown;
    } | null;
    const checked = checkDexaReport(body?.report);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: 400, headers: NO_STORE });
    }
    try {
      const ignoreOptionalHistory = body?.ignoreOptionalHistory === true;
      const loaded = await loadMemberDexaContext(userId, checked.report);
      const member = ignoreOptionalHistory ? withIgnoredOptionalHistory(loaded) : loaded;
      const historyError = historyOnFileError(member, { ignoreOptionalHistory });
      if (historyError) return NextResponse.json({ error: historyError }, { status: 422, headers: NO_STORE });
      const analysis = await buildDexaAnalysis(userId, checked.report, {
        draftAi: true,
        previous: readAnalysis(body?.previous),
        ignoreOptionalHistory,
      });
      const config = await loadDexaClinicalConfig();
      const targets = dexaSpecTargets(checked.report.weightKg, config);
      const extras = narrativeExtraNumbers(analysis.metrics, targets);
      const shape = analysis.narrative ? narrativeShapeError(analysis.narrative) : "The draft is missing.";
      if (shape) return NextResponse.json({ error: shape }, { status: 422, headers: NO_STORE });
      const coverage = analysis.narrative
        ? narrativeCoverageError(analysis.narrative, analysis.metrics, member, targets)
        : "The draft is missing.";
      const qualityWarning = analysis.narrative ? narrativeQualityError(analysis.narrative, analysis.metrics) : null;
      if (coverage && coverage !== qualityWarning) {
        return NextResponse.json({ error: coverage }, { status: 422, headers: NO_STORE });
      }
      const unmatched = analysis.narrative
        ? unmatchedNarrativeNumbers(analysis.narrative, analysis.metrics, extras, { ageYears: checked.report.ageYears })
        : [];
      return NextResponse.json(
        { analysis, shapeError: null, unmatched, context: member, targets, qualityWarning },
        { headers: NO_STORE }
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "The draft could not be written.";
      return NextResponse.json({ error: message }, { status: 422, headers: NO_STORE });
    }
  } catch {
    console.error("[api/admin/dexa/draft] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
