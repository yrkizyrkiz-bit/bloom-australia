import { NextRequest, NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { findHealthCheckForResultDate } from "@/lib/health-check/fulfilment";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/health-check/by-date?date=YYYY-MM-DD — Health Check linked to that test. */
export async function GET(request: NextRequest) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const date = request.nextUrl.searchParams.get("date")?.trim() ?? "";
    const record = date ? await findHealthCheckForResultDate(member.id, date) : null;
    return NextResponse.json({ record }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/health-check/by-date] GET failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
