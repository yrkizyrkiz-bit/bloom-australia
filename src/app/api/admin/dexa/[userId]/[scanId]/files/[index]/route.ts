import { NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { dexaFileResponse } from "@/lib/dexa/file-response";

export const dynamic = "force-dynamic";

/** GET /api/admin/dexa/:userId/:scanId/files/:index: a scan picture or the original report, for staff. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string; scanId: string; index: string }> }
) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, scanId, index } = await context.params;
    return await dexaFileResponse(userId, scanId, index);
  } catch {
    console.error("[api/admin/dexa/files] failed");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
