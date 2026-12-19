import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { prisma } from "@/lib/prisma";
import { getDexaClinicianAvailability } from "@/lib/dexa/availability";
import { getDexaFulfilmentStatus } from "@/lib/dexa/fulfilment";
import { listGymLocations, resolveGymLocationId } from "@/lib/dexa/gym-locations";
import { parseDexaClinicLocation } from "@/lib/dexa/roster";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/dexa/availability — DEXA clinician calendar slots. */
export async function GET(request: Request) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const status = await getDexaFulfilmentStatus(member.id);
    if (!status.purchased) {
      return NextResponse.json(
        { error: "Purchase a DEXA scan to book a time" },
        { status: 403, headers: NO_STORE }
      );
    }

    const url = new URL(request.url);
    const daysAheadRaw = Number(url.searchParams.get("daysAhead") || "60");
    const daysAhead = Number.isFinite(daysAheadRaw) ? daysAheadRaw : 60;
    const memberRow = await prisma.user.findUnique({
      where: { id: member.id },
      select: { gymLocation: true },
    });
    const locations = await listGymLocations();
    const defaultLocation = resolveGymLocationId(memberRow?.gymLocation, locations);
    const requested = parseDexaClinicLocation(url.searchParams.get("location"));
    const location = resolveGymLocationId(requested ?? defaultLocation, locations);
    const availability = await getDexaClinicianAvailability({
      daysAhead,
      excludeAppointmentId: status.appointment?.id,
      location,
    });
    return NextResponse.json(
      {
        availability: {
          ...availability,
          location,
          defaultLocation,
          locations,
        },
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[api/portal/dexa/availability] failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
