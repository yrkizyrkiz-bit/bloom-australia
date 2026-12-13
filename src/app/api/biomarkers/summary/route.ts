import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { loadMemberBiomarkerSummary } from "@/lib/biomarkers/status/load-summary";

export const dynamic = "force-dynamic";

const STAFF_ROLES = ["ADMIN", "CARE_PARTNER", "DOCTOR"];

/**
 * GET /api/biomarkers/summary
 *
 * The one set of biomarker numbers for a member: counts, per-category
 * breakdown and each tested marker's status. Every member page reads this
 * rather than counting for itself.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const requestedUserId = new URL(request.url).searchParams.get("userId");
    const userId = requestedUserId || session.user.id;

    // Members may only read their own numbers.
    if (userId !== session.user.id && !STAFF_ROLES.includes(session.user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const loaded = await loadMemberBiomarkerSummary(userId);
    if (!loaded) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json(
      { summary: loaded.summary },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[api/biomarkers/summary] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
