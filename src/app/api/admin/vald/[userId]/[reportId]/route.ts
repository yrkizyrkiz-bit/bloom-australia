import { NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { deleteValdReport } from "@/lib/vald/service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** DELETE /api/admin/vald/:userId/:reportId: take a report and its PDF off the member's file. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ userId: string; reportId: string }> }
) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, reportId } = await context.params;
    const removed = await deleteValdReport(userId, reportId);
    if (!removed.ok) {
      return NextResponse.json({ error: removed.error }, { status: removed.status, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/vald] DELETE failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
