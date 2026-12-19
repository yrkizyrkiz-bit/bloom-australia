import { NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { contentDisposition } from "@/lib/records/upload-policy";
import { readVo2File } from "@/lib/vo2/service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/admin/vo2/:userId/:testId/files/:index: one of a test's original export files, for staff. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string; testId: string; index: string }> }
) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, testId, index: indexParam } = await context.params;
    const index = Number(indexParam);
    if (!Number.isInteger(index) || index < 0 || index > 4) {
      return NextResponse.json({ error: "We could not find that file" }, { status: 404, headers: NO_STORE });
    }
    const file = await readVo2File(userId, testId, index);
    if (!file.ok) {
      return NextResponse.json({ error: file.error }, { status: file.status, headers: NO_STORE });
    }
    return new NextResponse(file.value.bytes, {
      headers: {
        "Content-Type": file.value.contentType,
        "Content-Disposition": contentDisposition(file.value.fileName),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    console.error("[api/admin/vo2/files] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
