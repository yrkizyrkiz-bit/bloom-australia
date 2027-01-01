import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { deleteDexaScan, updateDexaScanAnalysis } from "@/lib/dexa/service";
import {
  analysisForScan,
  loadMemberDexaContext,
  recoverDiagnosticBone,
  reviewerFromStaff,
  withEditedNarrative,
} from "@/lib/dexa/spec-analysis";
import {
  narrativeCoverageError,
  narrativeExtraNumbers,
  narrativeShapeError,
  unmatchedNarrativeNumbers,
} from "@/lib/dexa/spec-verify";
import {
  historyOnFileError,
  narrativeQualityError,
  operatorIgnoresMissingHistory,
  withIgnoredMissingHistory,
  withIgnoredOptionalHistory,
} from "@/lib/dexa/spec-facts";
import { dexaSpecTargets, loadDexaClinicalConfig } from "@/lib/dexa/spec-store";
import { notifyMember } from "@/lib/notifications/member-notify";
import { sendClinicStageSms } from "@/lib/portal/clinic-stage-sms";
import { checkDexaReport } from "@/lib/dexa/report";
import type { DexaSpecAnalysis, DexaSpecNarrative } from "@/lib/dexa/spec-types";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ userId: string; scanId: string }> };

/** PATCH /api/admin/dexa/:userId/:scanId: save a prepared draft, or approve and publish it. */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, scanId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      analysis?: unknown;
      narrative?: unknown;
      ignoreOptionalHistory?: unknown;
      ignoreMissingHistory?: unknown;
      ignoreQuality?: unknown;
    } | null;
    const publish = body?.action === "publish";
    if (body?.action !== "draft" && !publish) {
      return NextResponse.json({ error: "Choose save draft or publish." }, { status: 400, headers: NO_STORE });
    }

    const scan = await prisma.dexaScan.findFirst({
      where: { id: scanId, userId },
      select: { id: true, report: true, analysis: true, state: true },
    });
    if (!scan) return NextResponse.json({ error: "We could not find that scan" }, { status: 404, headers: NO_STORE });

    const checked = checkDexaReport(scan.report);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400, headers: NO_STORE });

    let analysis = (body?.analysis ?? scan.analysis) as DexaSpecAnalysis | null;
    if (!analysis || typeof analysis !== "object" || !Array.isArray(analysis.metrics)) {
      const rebuilt = await analysisForScan(userId, scan.report, scan.analysis, false);
      analysis = rebuilt;
    }
    if (!analysis?.narrative && body?.narrative) {
      analysis = analysis ? { ...analysis, narrative: body.narrative as DexaSpecNarrative } : analysis;
    }
    if (!analysis?.narrative) {
      return NextResponse.json({ error: "Prepare the written report first." }, { status: 400, headers: NO_STORE });
    }
    if (body?.narrative) {
      try {
        analysis = withEditedNarrative(analysis, body.narrative as DexaSpecNarrative, staff.userId);
      } catch {
        return NextResponse.json({ error: "The edited draft could not be read" }, { status: 400, headers: NO_STORE });
      }
    }

    if (publish) {
      const shape = narrativeShapeError(analysis.narrative!);
      if (shape) return NextResponse.json({ error: shape }, { status: 400, headers: NO_STORE });
      const config = await loadDexaClinicalConfig();
      const targets = dexaSpecTargets(checked.report.weightKg, config);
      const extras = narrativeExtraNumbers(analysis.metrics, targets);
      const unmatched = unmatchedNarrativeNumbers(analysis.narrative!, analysis.metrics, extras, {
        ageYears: checked.report.ageYears,
      });
      if (unmatched.length) {
        return NextResponse.json(
          { error: `The draft uses numbers that are not on the scan: ${unmatched.join(", ")}` },
          { status: 400, headers: NO_STORE }
        );
      }
      const recovered = await recoverDiagnosticBone(userId, checked.report);
      const ignoreOptionalHistory = body?.ignoreOptionalHistory === true;
      const ignoreMissingHistory = operatorIgnoresMissingHistory(body ?? {});
      const loaded = await loadMemberDexaContext(userId, recovered);
      const member = ignoreMissingHistory
        ? withIgnoredMissingHistory(loaded)
        : ignoreOptionalHistory
          ? withIgnoredOptionalHistory(loaded)
          : loaded;
      const historyError = historyOnFileError(member, { ignoreOptionalHistory, ignoreMissingHistory });
      if (historyError) return NextResponse.json({ error: historyError }, { status: 400, headers: NO_STORE });
      const ignoreQuality = body?.ignoreQuality === true;
      const coverage = narrativeCoverageError(analysis.narrative!, analysis.metrics, member, targets, {
        ignoreQuality,
        ignoreMissingHistory,
      });
      if (coverage) return NextResponse.json({ error: coverage }, { status: 400, headers: NO_STORE });
      if (!ignoreQuality) {
        const qualityWarning = narrativeQualityError(analysis.narrative!, analysis.metrics);
        if (qualityWarning) return NextResponse.json({ error: qualityWarning }, { status: 400, headers: NO_STORE });
      }

      const reviewerUser = await prisma.user.findUnique({
        where: { id: staff.userId },
        select: { id: true, firstName: true, lastName: true, role: true },
      });
      const reviewer = reviewerUser ? reviewerFromStaff(reviewerUser) : null;
      if (reviewer) {
        analysis = {
          ...analysis,
          reviewer,
          versions: [
            ...analysis.versions,
            { at: new Date().toISOString(), by: staff.userId, kind: "publish", narrative: analysis.narrative! },
          ],
        };
      }
    }

    const saved = await updateDexaScanAnalysis({
      userId,
      scanId,
      analysis,
      publish,
      reviewerId: publish ? staff.userId : null,
    });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NO_STORE });
    }
    if (publish) {
      await notifyMember({
        userId,
        intent: "RESULTS_READY",
        title: "Your DEXA analysis is ready",
        message: "Your DEXA results are in Results, and your DEXA report is ready under Insights.",
        actionUrl: "/dashboard/reports/dexa",
      }).catch(() => undefined);
      await sendClinicStageSms({
        userId,
        service: "dexa",
        kind: "ready",
      });
      const { syncWholeHealthAfterPublishedSource } = await import("@/lib/health-check/cycle-report");
      await syncWholeHealthAfterPublishedSource({
        userId,
        kind: "dexa",
        dateKey: saved.value.scanDate,
      }).catch((error) => {
        console.warn("[dexa] whole health cycle sync failed", error);
      });
    }
    return NextResponse.json({ scan: saved.value }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/dexa] PATCH failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** DELETE /api/admin/dexa/:userId/:scanId: take a scan and its files off the member's file. */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, scanId } = await context.params;
    const removed = await deleteDexaScan(userId, scanId);
    if (!removed.ok) {
      return NextResponse.json({ error: removed.error }, { status: removed.status, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/dexa] DELETE failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
