import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { listDexaScans } from "@/lib/dexa/service";
import { loadDexaDemographics } from "@/lib/dexa/interpret-context";
import { buildDexaReference } from "@/lib/dexa/reference";
import { analysisForScan, recoverDiagnosticBone } from "@/lib/dexa/spec-analysis";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/dexa: the signed-in member's DEXA scans, newest first, with demographics for LMS. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const [scans, demographics] = await Promise.all([
      listDexaScans(member.id, { publishedOnly: true }),
      loadDexaDemographics(member.id),
    ]);
    const newest = scans[0] ?? null;
    const previous = newest ? scans.find((scan) => scan.scanDate < newest.scanDate) ?? null : null;
    const reference = newest
      ? buildDexaReference(newest.report, {
          previous: previous ? { scanDate: previous.scanDate, report: previous.report } : null,
          demographics,
        })
      : null;
    const recovered = await Promise.all(
      scans.map(async (scan) => ({ ...scan, report: await recoverDiagnosticBone(member.id, scan.report) }))
    );
    const analyses = await Promise.all(
      recovered.map(async (scan) => [scan.id, await analysisForScan(member.id, scan.report, scan.analysis)] as const)
    );
    return NextResponse.json(
      { scans: recovered, demographics, reference, analyses: Object.fromEntries(analyses) },
      { headers: NO_STORE }
    );
  } catch {
    console.error("[api/portal/dexa] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
