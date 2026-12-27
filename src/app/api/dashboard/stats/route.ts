import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { buildMemberDashboardStats } from "@/lib/dashboard/member-dashboard-stats";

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

    const stats = await buildMemberDashboardStats(userId);
    if (!stats) return NextResponse.json({ error: "User not found" }, { status: 404 });

    return NextResponse.json(stats);
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
