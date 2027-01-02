import { NextResponse } from "next/server";
import { loadCheckups } from "@/lib/portal/checkups-service";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/checkups: the signed-in member's check-ups this plan year. Dates and ids only, no results. Read-only. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const checkups = await loadCheckups(member.id);
    return NextResponse.json({ checkups }, { headers: NO_STORE });
  } catch {
    console.error("[api/portal/checkups] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
