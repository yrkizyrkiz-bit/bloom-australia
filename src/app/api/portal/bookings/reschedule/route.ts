import { NextResponse } from "next/server";
import { rescheduleConsultationBooking } from "@/lib/booking-manage";
import { prisma } from "@/lib/prisma";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** POST /api/portal/bookings/reschedule: move the member's own confirmed consultation. */
export async function POST(request: Request) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const body = (await request.json()) as { bookingId?: unknown; slotId?: unknown; scheduledAt?: unknown };
    const bookingId = typeof body.bookingId === "string" ? body.bookingId : "";
    const slotId = typeof body.slotId === "string" ? body.slotId : undefined;
    const scheduledAt = typeof body.scheduledAt === "string" ? body.scheduledAt : undefined;
    if (!bookingId) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404, headers: NO_STORE });
    }

    const booking = await prisma.consultationBooking.findFirst({
      where: { id: bookingId, userId: member.id, status: "BOOKING_CONFIRMED" },
      select: { id: true },
    });
    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404, headers: NO_STORE });
    }

    const updated = await rescheduleConsultationBooking(
      bookingId,
      { userId: member.id, role: "MEMBER" },
      { slotId, scheduledAt, reason: "Member rescheduled", notifyMember: true }
    );
    return NextResponse.json(
      { ok: true, scheduledAt: updated.scheduledAt.toISOString() },
      { headers: NO_STORE }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Reschedule failed";
    const status = /not found/i.test(message) ? 404 : 400;
    console.error("[api/portal/bookings/reschedule] POST failed");
    return NextResponse.json({ error: message }, { status, headers: NO_STORE });
  }
}
