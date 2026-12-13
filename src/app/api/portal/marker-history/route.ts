import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildMarkerHistories } from "@/lib/portal/marker-history";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * GET /api/portal/marker-history
 *
 * Every biomarker's results over time for the signed-in member, oldest
 * first, each scored by the single status function. Feeds the sparkline on
 * each biomarker and the history chart in its detail panel. Read-only.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;

    const member = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, gender: true },
    });
    if (!member) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const results = await prisma.biomarkerResult.findMany({
      where: { userId },
      select: { id: true, biomarkerId: true, value: true, testedAt: true },
    });

    return NextResponse.json(
      { histories: buildMarkerHistories(results, member.gender) },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      "[api/portal/marker-history] failed:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
