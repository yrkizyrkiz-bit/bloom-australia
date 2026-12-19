import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { listGymLocations } from "@/lib/dexa/gym-locations";

export const dynamic = "force-dynamic";

const READ_ROLES = new Set(["ADMIN", "SUPER_ADMIN", "CARE_PARTNER", "DOCTOR", "admin"]);

/** GET /api/admin/gym-locations — shared gym / DEXA clinic sites. */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const role = session?.user?.role;
    if (!session?.user?.id || !role || !(READ_ROLES.has(role) || READ_ROLES.has(role.toUpperCase()))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const locations = await listGymLocations();
    return NextResponse.json({ locations }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[api/admin/gym-locations] GET failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
