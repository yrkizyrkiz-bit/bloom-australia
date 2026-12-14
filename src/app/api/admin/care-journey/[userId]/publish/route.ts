import { NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { CareJourneyError } from "@/lib/portal/care-journey";
import { publishCareJourney } from "@/lib/portal/care-journey-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** POST /api/admin/care-journey/:userId/publish: copy the edited plan onto the member's live plan. */
export async function POST(request: Request, context: { params: Promise<{ userId: string }> }) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const journey = await publishCareJourney(userId, staff.userId, body?.steps);
    return NextResponse.json({ journey }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof CareJourneyError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    }
    console.error("[api/admin/care-journey/publish] request failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
