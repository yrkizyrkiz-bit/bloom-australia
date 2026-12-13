import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import {
  biologicalAgeForOverview,
  computeMemberBiologicalAge,
} from "@/lib/biological-age-member";
import { loadMemberDashboard } from "@/lib/dashboard/load-member-dashboard";
import { annotateResultRows } from "@/lib/biomarkers/status/annotate";
import { ensureDerivedMarkersForPanel } from "@/lib/biomarkers/status/load-summary";
import { buildBiomarkerSummary, toLegacyBiomarkerStats } from "@/lib/biomarkers/status";

// GET /api/dashboard/stats - Get dashboard statistics for a user
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId") || session.user.id;

    const staffRoles = ["ADMIN", "CARE_PARTNER", "DOCTOR"];
    if (userId !== session.user.id && !staffRoles.includes(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = new Date();
    let loaded = await loadMemberDashboard(userId, now);
    if (!loaded) return NextResponse.json({ error: "User not found" }, { status: 404 });

    // Calculated markers are part of the panel. Persist any that are missing
    // so this page and the Biomarkers page describe the same result set.
    const derivedAdded = await ensureDerivedMarkersForPanel(userId, loaded.biomarkerResults, {
      gender: loaded.user.gender,
      dateOfBirth: loaded.user.dateOfBirth,
    });
    if (derivedAdded) {
      loaded = (await loadMemberDashboard(userId, now)) ?? loaded;
    }

    const {
      user,
      biomarkerResults: storedBiomarkerResults,
      healthScore: latestHealthScore,
      goals,
      upcomingReminders,
      upcomingAppointments,
      unreadNotifications,
      recentActivity,
      labReports,
    } = loaded;

    // One summary, computed once. Every count below is read from it.
    const biomarkerSummary = buildBiomarkerSummary(storedBiomarkerResults, user.gender);
    const biomarkerResults = annotateResultRows(storedBiomarkerResults, user.gender);
    const biomarkerStats = toLegacyBiomarkerStats(biomarkerSummary);

    const categoryBreakdown: Record<
      string,
      { total: number; optimal: number; normal: number; outOfRange: number }
    > = {};
    for (const category of biomarkerSummary.categories) {
      categoryBreakdown[category.key] = {
        total: category.tested,
        optimal: category.optimal,
        normal: category.suboptimal,
        outOfRange: category.outOfRange,
      };
    }

    // Biological age is worked out from the member's results on every load,
    // with the same function the Biological Age page uses, so the two pages
    // always agree. The saved snapshot is not read: it only existed once the
    // member had opened that page, and it went stale when new results arrived.
    let biologicalAgeData: { biologicalAge: number; chronologicalAge: number } | null = null;
    if (user.dateOfBirth && storedBiomarkerResults.length > 0) {
      try {
        const allResults = await prisma.biomarkerResult.findMany({
          where: { userId },
          select: { biomarkerId: true, value: true, testedAt: true },
          orderBy: { testedAt: "desc" },
        });
        biologicalAgeData = biologicalAgeForOverview(
          computeMemberBiologicalAge({
            dateOfBirth: user.dateOfBirth,
            gender: user.gender,
            results: allResults,
            now,
          })
        );
      } catch (error) {
        // The rest of Overview still loads; the card shows its "not available" state.
        console.error("[dashboard/stats] biological age", error);
      }
    }

    const goalStats = {
      total: goals.length,
      inProgress: goals.filter((g) => g.status === "IN_PROGRESS").length,
      achieved: goals.filter((g) => g.status === "ACHIEVED").length,
      missed: goals.filter((g) => g.status === "MISSED").length,
    };

    return NextResponse.json({
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        subscriptionStatus: user.subscriptionStatus,
        memberSince: user.createdAt,
      },
      healthScore: latestHealthScore,
      biologicalAge: biologicalAgeData,
      biomarkerStats,
      biomarkerSummary,
      categoryBreakdown,
      goalStats,
      goals: goals.filter((g) => g.status === "IN_PROGRESS").slice(0, 5),
      upcomingReminders,
      upcomingAppointments,
      unreadNotifications,
      recentActivity,
      labReports,
      biomarkerResults,
    });
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
