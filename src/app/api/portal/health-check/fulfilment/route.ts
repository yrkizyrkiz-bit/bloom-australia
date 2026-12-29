import { NextRequest, NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { getHealthCheckRecordStatus } from "@/lib/health-check/fulfilment";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/health-check/fulfilment — Health Check record and journey progress. */
export async function GET(request: NextRequest) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const healthCheckId = request.nextUrl.searchParams.get("id");
    const status = await getHealthCheckRecordStatus(member.id, healthCheckId);
    return NextResponse.json({ status }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/health-check/fulfilment] GET failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
