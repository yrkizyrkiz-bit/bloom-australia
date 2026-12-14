import { NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { CareJourneyError } from "@/lib/portal/care-journey";
import { loadStaffCareJourney, saveCareJourneyDraft } from "@/lib/portal/care-journey-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ userId: string }> };

/** GET /api/admin/care-journey/:userId: draft and live plan for clinical staff. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const journey = await loadStaffCareJourney(userId);
    return NextResponse.json({ journey }, { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

/** PUT /api/admin/care-journey/:userId: replace the draft. The member still sees the live plan. */
export async function PUT(request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const journey = await saveCareJourneyDraft(userId, staff.userId, body?.steps);
    return NextResponse.json({ journey }, { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

function fail(error: unknown) {
  if (error instanceof CareJourneyError) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
  }
  console.error("[api/admin/care-journey] request failed");
  return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
}
