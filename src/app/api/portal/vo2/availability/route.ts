import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { prisma } from "@/lib/prisma";
import { getVo2CarePartnerAvailability } from "@/lib/vo2/availability";
import { getVo2FulfilmentStatus } from "@/lib/vo2/fulfilment";
import { listGymLocations, resolveGymLocationId } from "@/lib/dexa/gym-locations";
import { parseDexaClinicLocation } from "@/lib/dexa/roster";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/vo2/availability — care partner calendar slots. */
export async function GET(request: Request) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    const status = await getVo2FulfilmentStatus(member.id);
    if (!status.purchased) {
      return NextResponse.json(
        { error: "Purchase a VO2 Max & Physical Assessment to book a time" },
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
    const availability = await getVo2CarePartnerAvailability({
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
    console.error("[api/portal/vo2/availability] failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
