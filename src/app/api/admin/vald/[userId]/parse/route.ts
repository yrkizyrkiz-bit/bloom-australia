import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { dexaFilesFromForm } from "@/lib/dexa/form";
import { VALD_FILE_HINT, valdFileError } from "@/lib/vald/import-policy";
import type { ValdParseResult } from "@/lib/vald/parse-report";
import { memberValdBirthDateCheck, readValdFile } from "@/lib/vald/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };

const UNREADABLE =
  "We could not read results from this file. It needs to be the PDF report exported from VALD Hub, not a scan or a photo of it.";

/**
 * POST /api/admin/vald/:userId/parse: read a report PDF into a draft for staff to check.
 * Nothing is saved. The birth date on the report is compared with the member's and then dropped.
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
      return NextResponse.json({ error: VALD_FILE_HINT }, { status: 400, headers: NO_STORE });
    }
    const files = await dexaFilesFromForm(form);
    const fileError = valdFileError(files);
    if (fileError) return NextResponse.json({ error: fileError }, { status: 400, headers: NO_STORE });

    let read: ValdParseResult | null;
    try {
      read = await readValdFile(files[0]);
    } catch {
      read = null;
    }
    if (!read) return NextResponse.json({ error: UNREADABLE }, { status: 422, headers: NO_STORE });

    const birthDate = await memberValdBirthDateCheck(userId, read.birthDate);
    if (birthDate === null) {
      return NextResponse.json({ error: "We could not find that member" }, { status: 404, headers: NO_STORE });
    }

    return NextResponse.json(
      { report: read.report, warnings: read.warnings, problems: read.problems, birthDate },
      { headers: NO_STORE }
    );
  } catch {
    console.error("[api/admin/vald/parse] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
