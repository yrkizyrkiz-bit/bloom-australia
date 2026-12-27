import { NextResponse } from "next/server";
import { CareJourneyError } from "@/lib/portal/care-journey";
import { loadMemberCareJourney } from "@/lib/portal/care-journey-service";
import { buildMemberDashboardStats } from "@/lib/dashboard/member-dashboard-stats";
import { getDexaFulfilmentStatus } from "@/lib/dexa/fulfilment";
import { getVo2FulfilmentStatus } from "@/lib/vo2/fulfilment";
import { getHealthCheckMembershipStatus } from "@/lib/portal/health-check-membership";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * GET /api/portal/home: one payload for the member Home page.
 * Stats, the care journey, and DEXA / VO2 fulfilment used to be four
 * separate requests after login.
 */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const [stats, journey, dexa, vo2, healthCheck] = await Promise.all([
      buildMemberDashboardStats(member.id),
      loadMemberCareJourney(member.id).catch((error) => {
        if (error instanceof CareJourneyError) {
          console.error("[api/portal/home] journey", error.message);
          return null;
        }
        throw error;
      }),
      getDexaFulfilmentStatus(member.id).catch((error) => {
        console.error("[api/portal/home] dexa", error);
        return null;
      }),
      getVo2FulfilmentStatus(member.id).catch((error) => {
        console.error("[api/portal/home] vo2", error);
        return null;
      }),
      getHealthCheckMembershipStatus(member.id).catch((error) => {
        console.error("[api/portal/home] health-check", error);
        return null;
      }),
    ]);

    if (!stats) {
      return NextResponse.json({ error: "User not found" }, { status: 404, headers: NO_STORE });
    }

    return NextResponse.json({ stats, journey, dexa, vo2, healthCheck }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/home] GET failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
