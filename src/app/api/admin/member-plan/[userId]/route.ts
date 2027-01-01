import { NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { loadMemberLoop } from "@/lib/portal/member-loop-service";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ userId: string }> };

/** GET /api/admin/member-plan/:userId: a member's plan level and loop, for clinical staff. Read-only. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const member = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!member) {
      return NextResponse.json({ error: "Member not found" }, { status: 404, headers: NO_STORE });
    }
    const { plan, loop } = await loadMemberLoop(userId);
    return NextResponse.json({ plan, loop }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/member-plan] request failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
