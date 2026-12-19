import { NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { valdFileResponse } from "@/lib/vald/file-response";

export const dynamic = "force-dynamic";

/** GET /api/admin/vald/:userId/:reportId/files/:index: a report's original PDF, for staff. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string; reportId: string; index: string }> }
) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, reportId, index } = await context.params;
    return await valdFileResponse(userId, reportId, index, "staff");
  } catch {
    console.error("[api/admin/vald/files] failed");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
