import { NextResponse } from "next/server";
import { CareJourneyError } from "@/lib/portal/care-journey";
import { loadMemberCareJourney } from "@/lib/portal/care-journey-service";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/journey: the published health-check plan, or null when there is none. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const journey = await loadMemberCareJourney(member.id);
    return NextResponse.json({ journey }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof CareJourneyError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    }
    console.error("[api/portal/journey] GET failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
