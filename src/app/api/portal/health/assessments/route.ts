import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function dayKey(date: Date | null | undefined): string | null {
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

/**
 * GET /api/portal/health/assessments: the date of the signed-in member's
 * latest published DEXA scan, VO2 test and strength report. Dates only, no
 * results. Read-only.
 */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const userId = member.id;
    const [dexa, vo2, vald] = await Promise.all([
      prisma.dexaScan.findFirst({
        where: { userId, state: "published" },
        orderBy: { scanDate: "desc" },
        select: { scanDate: true },
      }),
      prisma.vo2Test.findFirst({
        where: { userId, state: "published" },
        orderBy: { testedAt: "desc" },
        select: { testedAt: true },
      }),
      prisma.valdReport.findFirst({
        where: { userId, state: "published" },
        orderBy: { reportDate: "desc" },
        select: { reportDate: true },
      }),
    ]);
    return NextResponse.json(
      { latest: { dexa: dayKey(dexa?.scanDate), vo2: dayKey(vo2?.testedAt), vald: dayKey(vald?.reportDate) } },
      { headers: NO_STORE }
    );
  } catch {
    console.error("[api/portal/health/assessments] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
