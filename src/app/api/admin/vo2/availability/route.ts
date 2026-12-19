import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { classifyAdminBookingKind } from "@/lib/admin/booking-calendar";
import { getVo2CarePartnerAvailability } from "@/lib/vo2/availability";
import { listGymLocations, resolveGymLocationId } from "@/lib/dexa/gym-locations";
import { parseDexaClinicLocation } from "@/lib/dexa/roster";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const STAFF_ROLES = new Set(["ADMIN", "SUPER_ADMIN", "CARE_PARTNER"]);

/** GET /api/admin/vo2/availability — clinic slots for staff VO2 reschedule. */
export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const role = session?.user?.role;
    if (!session?.user?.id || !role || !(STAFF_ROLES.has(role) || STAFF_ROLES.has(role.toUpperCase()))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
    }

    const url = new URL(request.url);
    const daysAheadRaw = Number(url.searchParams.get("daysAhead") || "60");
    const daysAhead = Number.isFinite(daysAheadRaw) ? daysAheadRaw : 60;
    const appointmentId = url.searchParams.get("appointmentId")?.trim() || "";
    const locations = await listGymLocations();

    let memberGymLocation: string | null = null;
    let appointmentLocation: string | null = null;
    if (appointmentId) {
      const appointment = await prisma.appointment.findUnique({
        where: { id: appointmentId },
        select: {
          id: true,
          type: true,
          title: true,
          notes: true,
          description: true,
          location: true,
          user: { select: { gymLocation: true } },
        },
      });
      if (!appointment) {
        return NextResponse.json({ error: "Booking not found" }, { status: 404, headers: NO_STORE });
      }
      const isVo2 =
        classifyAdminBookingKind({
          source: "appointment",
          type: appointment.type,
          title: appointment.title,
          notes: appointment.notes,
          description: appointment.description,
        }) === "PHYSICAL_TEST";
      if (!isVo2) {
        return NextResponse.json(
          { error: "Booking is not a physical assessment" },
          { status: 400, headers: NO_STORE }
        );
      }
      appointmentLocation = appointment.location;
      memberGymLocation = appointment.user?.gymLocation ?? null;
    }

    const requested = parseDexaClinicLocation(url.searchParams.get("location"));
    const defaultLocation = resolveGymLocationId(
      parseDexaClinicLocation(appointmentLocation) ?? memberGymLocation,
      locations
    );
    const location = resolveGymLocationId(requested ?? defaultLocation, locations);
    const availability = await getVo2CarePartnerAvailability({
      daysAhead,
      excludeAppointmentId: appointmentId || null,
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
    console.error("[api/admin/vo2/availability] failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
