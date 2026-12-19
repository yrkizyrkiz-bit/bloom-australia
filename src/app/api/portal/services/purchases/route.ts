import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { DEXA_FULFILMENT_MARKER } from "@/lib/dexa/fulfilment-shared";
import { VO2_FULFILMENT_MARKER } from "@/lib/vo2/fulfilment-shared";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { pastPurchasesFromClinicAppointments } from "@/lib/portal/past-purchases";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/services/purchases — completed service purchases for the Services table. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const appointments = await prisma.appointment.findMany({
      where: {
        userId: member.id,
        status: "COMPLETED",
        OR: [
          { notes: { contains: DEXA_FULFILMENT_MARKER } },
          { title: { contains: "DEXA", mode: "insensitive" } },
          { notes: { contains: VO2_FULFILMENT_MARKER } },
          { title: { contains: "VO2", mode: "insensitive" } },
          { title: { contains: "Physical Assessment", mode: "insensitive" } },
        ],
      },
      select: { id: true, title: true, scheduledAt: true, status: true },
      orderBy: { scheduledAt: "desc" },
      take: 50,
    });

    return NextResponse.json(
      { purchases: pastPurchasesFromClinicAppointments(appointments) },
      { headers: NO_STORE }
    );
  } catch {
    console.error("[api/portal/services/purchases] GET failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
