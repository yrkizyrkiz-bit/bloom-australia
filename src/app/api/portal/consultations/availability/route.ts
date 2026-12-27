import { NextResponse } from "next/server";
import { getUnifiedAvailability } from "@/lib/bookings/unified-availability";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/consultations/availability — doctor roster slots for the member calendar. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const availability = await getUnifiedAvailability({
      appointmentType: "PHONE_CONSULT",
      daysAhead: 60,
      dayOffset: 0,
      windowDays: 60,
      fullCalendar: true,
      staffMode: false,
      requestUserId: member.id,
    });

    return NextResponse.json({ availability }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/consultations/availability] failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
