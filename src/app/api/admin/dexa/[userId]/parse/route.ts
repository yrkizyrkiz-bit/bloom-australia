import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { dexaFilesFromForm } from "@/lib/dexa/form";
import { dexaFilesError } from "@/lib/dexa/import-policy";
import { memberBirthDateCheck, readDexaFiles } from "@/lib/dexa/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };

const UNREADABLE =
  "We could not read results from this file. It needs to be the original PDF from a Medix DR or Hologic scanner, not a scan or photo of the report.";

/**
 * POST /api/admin/dexa/:userId/parse: read a report into a draft for staff to check.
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
      return NextResponse.json({ error: "Choose the report PDF" }, { status: 400, headers: NO_STORE });
    }
    const files = await dexaFilesFromForm(form);
    const filesError = dexaFilesError(files);
    if (filesError) {
      return NextResponse.json({ error: filesError }, { status: 400, headers: NO_STORE });
    }

    let read: Awaited<ReturnType<typeof readDexaFiles>>;
    try {
      read = await readDexaFiles(files);
    } catch {
      return NextResponse.json({ error: UNREADABLE }, { status: 422, headers: NO_STORE });
    }
    if (!read.parsed) {
      return NextResponse.json({ error: UNREADABLE }, { status: 422, headers: NO_STORE });
    }

    const birthDate = await memberBirthDateCheck(userId, read.parsed.birthDate);
    if (birthDate === null) {
      return NextResponse.json({ error: "We could not find that member" }, { status: 404, headers: NO_STORE });
    }

    return NextResponse.json(
      {
        report: read.parsed.report,
        warnings: read.parsed.warnings,
        problems: read.parsed.problems,
        birthDate,
        images: read.images.map((image) => ({
          caption: image.caption,
          src: `data:image/png;base64,${Buffer.from(image.png).toString("base64")}`,
        })),
      },
      { headers: NO_STORE }
    );
  } catch {
    console.error("[api/admin/dexa/parse] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
