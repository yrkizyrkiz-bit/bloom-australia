import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { getHealthCheckMembershipStatus } from "@/lib/portal/health-check-membership";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/health-check/status — purchase, retest, or renew for the 12-month Health Check. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const status = await getHealthCheckMembershipStatus(member.id);
    return NextResponse.json({ status }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/health-check/status] GET failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
