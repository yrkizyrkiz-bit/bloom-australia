import { NextRequest, NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { confirmVo2Booking, getVo2FulfilmentStatus } from "@/lib/vo2/fulfilment";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/vo2/fulfilment — book-or-booked status after a VO2 purchase. */
export async function GET(request: NextRequest) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const appointmentId = request.nextUrl.searchParams.get("appointmentId");
    const status = await getVo2FulfilmentStatus(member.id, appointmentId);
    return NextResponse.json({ status }, { headers: NO_STORE });
  } catch {
    console.error("[api/portal/vo2/fulfilment] GET failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/portal/vo2/fulfilment — member confirms a clinic booking. */
export async function POST(request: Request) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const body = await request.json().catch(() => ({}));
    const scheduledAt = typeof body?.scheduledAt === "string" ? body.scheduledAt : "";
    const location = typeof body?.location === "string" ? body.location : null;
    const doctorId = typeof body?.doctorId === "string" ? body.doctorId : null;
    const durationMinutes =
      typeof body?.durationMinutes === "number" && Number.isFinite(body.durationMinutes)
        ? body.durationMinutes
        : undefined;

    const appointment = await confirmVo2Booking({
      userId: member.id,
      scheduledAt,
      location,
      doctorId,
      durationMinutes,
    });
    const status = await getVo2FulfilmentStatus(member.id);
    return NextResponse.json(
      {
        appointment: {
          id: appointment.id,
          scheduledAt: appointment.scheduledAt.toISOString(),
          durationMinutes: appointment.duration,
          location: appointment.location,
          status: appointment.status,
          title: appointment.title,
        },
        status,
      },
      { status: 201, headers: NO_STORE }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the booking";
    const status = message.startsWith("Choose") ? 400 : 500;
    if (status === 500) console.error("[api/portal/vo2/fulfilment] POST failed", error);
    return NextResponse.json({ error: message }, { status, headers: NO_STORE });
  }
}
