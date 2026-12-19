import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { dexaFilesFromForm } from "@/lib/dexa/form";
import { VO2_FILES_HINT } from "@/lib/vo2/import-policy";
import { memberVo2BirthDateCheck, readVo2Files } from "@/lib/vo2/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };

const UNREADABLE =
  "We could not read a test from these files. They need to be the Details.txt and DataAverage.xlsx the VO2 Master app exports for one test.";

/**
 * POST /api/admin/vo2/:userId/parse: read the two export files into a draft for staff to check.
 * Nothing is saved. The birth date in the files is compared with the member's and then dropped.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: VO2_FILES_HINT }, { status: 400, headers: NO_STORE });
    }

    let read: ReturnType<typeof readVo2Files>;
    try {
      read = readVo2Files(await dexaFilesFromForm(form));
    } catch {
      return NextResponse.json({ error: UNREADABLE }, { status: 422, headers: NO_STORE });
    }
    if (!read.ok) {
      return NextResponse.json({ error: read.error }, { status: read.status, headers: NO_STORE });
    }
    if (!read.value) {
      return NextResponse.json({ error: UNREADABLE }, { status: 422, headers: NO_STORE });
    }

    const birthDate = await memberVo2BirthDateCheck(userId, read.value.birthDate);
    if (birthDate === null) {
      return NextResponse.json({ error: "We could not find that member" }, { status: 404, headers: NO_STORE });
    }

    return NextResponse.json(
      {
        report: read.value.report,
        warnings: read.value.warnings,
        problems: read.value.problems,
        birthDate,
      },
      { headers: NO_STORE }
    );
  } catch {
    console.error("[api/admin/vo2/parse] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
