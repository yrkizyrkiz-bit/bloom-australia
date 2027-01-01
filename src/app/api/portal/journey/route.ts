import { NextResponse } from "next/server";
import { CareJourneyError } from "@/lib/portal/care-journey";
import { loadMemberCareJourney } from "@/lib/portal/care-journey-service";
import { loadPlanLevel } from "@/lib/portal/plan-level-service";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/journey: the published health-check plan, or null when there is none. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const journey = await loadMemberCareJourney(member.id);
    // The package names the action plan. A failure here must not stop the journey loading.
    const plan = await loadPlanLevel(member.id).catch(() => {
      console.error("[api/portal/journey] plan level failed");
      return null;
    });
    return NextResponse.json({ journey, planTier: plan?.tier ?? null }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof CareJourneyError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    }
    console.error("[api/portal/journey] GET failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
