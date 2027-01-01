import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { dexaFilesFromForm } from "@/lib/dexa/form";
import { createDexaScan, listDexaScans } from "@/lib/dexa/service";
import { analysisForScan, loadMemberDexaContext, recoverDiagnosticBone, reviewerFromStaff, withEditedNarrative } from "@/lib/dexa/spec-analysis";
import {
  narrativeCoverageError,
  narrativeExtraNumbers,
  narrativeShapeError,
  unmatchedNarrativeNumbers,
} from "@/lib/dexa/spec-verify";
import {
  historyOnFileError,
  narrativeQualityError,
  withIgnoredMissingHistory,
  withIgnoredOptionalHistory,
} from "@/lib/dexa/spec-facts";
import { dexaSpecTargets, loadDexaClinicalConfig } from "@/lib/dexa/spec-store";
import { notifyMember } from "@/lib/notifications/member-notify";
import { sendClinicStageSms } from "@/lib/portal/clinic-stage-sms";
import type { DexaSpecAnalysis, DexaSpecNarrative } from "@/lib/dexa/spec-types";
import { checkDexaReport } from "@/lib/dexa/report";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ userId: string }> };

/** GET /api/admin/dexa/:userId: every DEXA scan on a member's file, with the narrative the member sees. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const scans = await listDexaScans(userId);
    const recovered = await Promise.all(
      scans.map(async (scan) => ({ ...scan, report: await recoverDiagnosticBone(userId, scan.report) }))
    );
    const analyses = await Promise.all(
      recovered.map(async (scan) => {
        const stored = scan.analysis && typeof scan.analysis === "object" ? (scan.analysis as { narrative?: unknown }) : null;
        if (scan.state !== "published" && !stored?.narrative) return [scan.id, null] as const;
        return [scan.id, await analysisForScan(userId, scan.report, scan.analysis)] as const;
      })
    );
    return NextResponse.json({ scans: recovered, analyses: Object.fromEntries(analyses) }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/dexa] GET failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/admin/dexa/:userId: save a scan staff have checked against the report. */
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: "Choose the report PDF" }, { status: 400, headers: NO_STORE });
    }
    if (form.get("checked") !== "true") {
      return NextResponse.json(
        { error: "Confirm you have checked the numbers against the report" },
        { status: 400, headers: NO_STORE }
      );
    }
    let report: unknown;
    try {
      report = JSON.parse(String(form.get("report") ?? ""));
    } catch {
      return NextResponse.json({ error: "That report could not be read" }, { status: 400, headers: NO_STORE });
    }

    const checked = checkDexaReport(report);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: 400, headers: NO_STORE });
    }

    let analysis: DexaSpecAnalysis | null = null;
    const analysisRaw = form.get("analysis");
    if (typeof analysisRaw === "string" && analysisRaw) {
      try {
        analysis = JSON.parse(analysisRaw) as DexaSpecAnalysis;
      } catch {
        return NextResponse.json({ error: "The draft analysis could not be read" }, { status: 400, headers: NO_STORE });
      }
    }

    const publish = form.get("publish") === "true";
    if (publish && !analysis?.narrative) {
      return NextResponse.json(
        { error: "Prepare the written report before publishing." },
        { status: 400, headers: NO_STORE }
      );
    }
    if (analysis?.narrative) {
      const narrativeRaw = form.get("narrative");
      if (typeof narrativeRaw === "string" && narrativeRaw) {
        try {
          analysis = withEditedNarrative(analysis, JSON.parse(narrativeRaw) as DexaSpecNarrative, staff.userId);
        } catch {
          return NextResponse.json({ error: "The edited draft could not be read" }, { status: 400, headers: NO_STORE });
        }
      }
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
      const ignoreOptionalHistory = form.get("ignoreOptionalHistory") === "true";
      const ignoreMissingHistory =
        form.get("ignoreMissingHistory") === "true" || ignoreOptionalHistory;
      const loaded = await loadMemberDexaContext(userId, recovered);
      const context = ignoreMissingHistory
        ? withIgnoredMissingHistory(loaded)
        : ignoreOptionalHistory
          ? withIgnoredOptionalHistory(loaded)
          : loaded;
      const historyError = historyOnFileError(context, { ignoreOptionalHistory, ignoreMissingHistory });
      if (historyError) return NextResponse.json({ error: historyError }, { status: 400, headers: NO_STORE });
      const ignoreQuality = form.get("ignoreQuality") === "true";
      const coverage = narrativeCoverageError(analysis.narrative!, analysis.metrics, context, targets, {
        ignoreQuality,
        ignoreMissingHistory,
      });
      if (coverage) {
        return NextResponse.json({ error: coverage }, { status: 400, headers: NO_STORE });
      }
      if (!ignoreQuality) {
        const qualityWarning = narrativeQualityError(analysis.narrative!, analysis.metrics);
        if (qualityWarning) return NextResponse.json({ error: qualityWarning }, { status: 400, headers: NO_STORE });
      }
    }

    const reviewerUser = await prisma.user.findUnique({
      where: { id: staff.userId },
      select: { id: true, firstName: true, lastName: true, role: true },
    });
    const reviewer = reviewerUser ? reviewerFromStaff(reviewerUser) : null;
    if (analysis && reviewer && publish) {
      analysis = {
        ...analysis,
        reviewer,
        versions: [
          ...analysis.versions,
          { at: new Date().toISOString(), by: staff.userId, kind: "publish", narrative: analysis.narrative! },
        ],
      };
    }

    const saved = await createDexaScan({
      userId,
      staffUserId: staff.userId,
      report,
      files: await dexaFilesFromForm(form),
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
    console.error("[api/admin/dexa] POST failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
