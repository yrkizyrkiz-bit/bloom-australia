import { NextResponse } from "next/server";
import { requireWearablesMember, WEARABLES_NO_STORE } from "@/lib/wearables/route-guard";
import { loadWearablesState } from "@/lib/wearables/service";

export const dynamic = "force-dynamic";

/**
 * GET /api/portal/wearables
 *
 * The member's consent, connected devices and last seven days of steps,
 * resting heart rate and sleep. Readings are fetched live and not stored.
 */
export async function GET() {
  try {
    const member = await requireWearablesMember();
    if (member instanceof NextResponse) return member;
    const state = await loadWearablesState(member.id);
    return NextResponse.json({ wearables: state }, { headers: WEARABLES_NO_STORE });
  } catch (error) {
    console.error("[api/portal/wearables] failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
