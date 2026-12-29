import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createMemberConsultationBooking } from "@/lib/booking-manage";
import { completeDoctorConsultBookReminder } from "@/lib/portal/consult-fulfilment";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function bookingView(row: {
  id: string;
  scheduledAt: Date;
  duration: number;
  status: string;
  doctorName: string | null;
  appointmentType: string;
  meetUrl: string | null;
}) {
  return {
    id: row.id,
    scheduledAt: row.scheduledAt.toISOString(),
    duration: row.duration,
    status: row.status,
    doctorName: row.doctorName,
    appointmentType: row.appointmentType,
    meetUrl: row.meetUrl,
  };
}

/** GET /api/portal/consultations — the member's open upcoming consultation, if any. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const booking = await prisma.consultationBooking.findFirst({
      where: {
        userId: member.id,
        scheduledAt: { gte: new Date() },
        status: { in: ["BOOKING_CONFIRMED", "BOOKING_RESCHEDULED"] },
      },
      orderBy: { scheduledAt: "asc" },
      select: {
        id: true,
        scheduledAt: true,
        duration: true,
        status: true,
        doctorName: true,
        appointmentType: true,
        meetUrl: true,
      },
    });

    return NextResponse.json({ booking: booking ? bookingView(booking) : null }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/consultations] GET failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/portal/consultations — book a doctor consultation from the member calendar. */
export async function POST(request: Request) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const body = (await request.json()) as { slotId?: unknown; scheduledAt?: unknown };
    const slotId = typeof body.slotId === "string" ? body.slotId : undefined;
    const scheduledAt = typeof body.scheduledAt === "string" ? body.scheduledAt : undefined;
    if (!slotId && !scheduledAt) {
      return NextResponse.json({ error: "Choose a consultation time" }, { status: 400, headers: NO_STORE });
    }

    const booking = await createMemberConsultationBooking(member.id, { slotId, scheduledAt });
    await completeDoctorConsultBookReminder(member.id);
    return NextResponse.json({ booking: bookingView(booking) }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not book that time";
    const status = /already have/i.test(message) ? 409 : /no longer|not available|past/i.test(message) ? 409 : 400;
    console.error("[api/portal/consultations] POST failed");
    return NextResponse.json({ error: message }, { status, headers: NO_STORE });
  }
}
