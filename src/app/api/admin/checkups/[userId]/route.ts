import { NextResponse } from "next/server";
import { requireClinicalStaff, requireDoctorOrAdmin } from "@/lib/auth/require-clinical-staff";
import { CheckupError, loadCheckups, moveCheckupResult } from "@/lib/portal/checkups-service";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ userId: string }> };

/** GET /api/admin/checkups/:userId: a member's check-ups this plan year. Any clinical staff. Read-only. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const member = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!member || member.role !== "MEMBER") {
      return NextResponse.json({ error: "Member not found" }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ checkups: await loadCheckups(userId) }, { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

/**
 * PUT /api/admin/checkups/:userId: move one result.
 * Body: { kind, resultId, target, note }. target is a check-up number, "EXTRA", or "AUTO" for the usual filing.
 * Doctors and admins only.
 */
export async function PUT(request: Request, context: RouteContext) {
  try {
    const staff = await requireDoctorOrAdmin();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const checkups = await moveCheckupResult({
      userId,
      kind: body?.kind,
      resultId: body?.resultId,
      target: body?.target,
      note: body?.note,
      actor: { id: staff.userId, role: String(staff.role ?? "") },
    });
    return NextResponse.json({ checkups }, { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

function fail(error: unknown) {
  if (error instanceof CheckupError) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
  }
  console.error("[api/admin/checkups] request failed");
  return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
}
