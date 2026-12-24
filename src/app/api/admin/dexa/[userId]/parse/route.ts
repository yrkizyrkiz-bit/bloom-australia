import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { dexaFilesFromForm } from "@/lib/dexa/form";
import { dexaFilesError } from "@/lib/dexa/import-policy";
import { memberBirthDateCheck, readDexaFiles } from "@/lib/dexa/service";
import { extractDexaWithClaude } from "@/lib/dexa/spec-extract";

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

    let read: Awaited<ReturnType<typeof readDexaFiles>> = { parsed: null, images: [] };
    try {
      read = await readDexaFiles(files);
    } catch {
      read = { parsed: null, images: [] };
    }
    let parsed = read.parsed;
    if (!parsed) {
      const pdf = files.find((file) => file.fileName.toLowerCase().endsWith(".pdf")) ?? files[0];
      const extracted = pdf ? await extractDexaWithClaude(pdf.bytes).catch(() => null) : null;
      if (!extracted) {
        return NextResponse.json({ error: UNREADABLE }, { status: 422, headers: NO_STORE });
      }
      parsed = { report: extracted, warnings: ["Read with AI extraction. Check every number against the PDF."], problems: [], birthDate: null };
    }

    const birthDate = await memberBirthDateCheck(userId, parsed.birthDate);
    if (birthDate === null) {
      return NextResponse.json({ error: "We could not find that member" }, { status: 404, headers: NO_STORE });
    }

    return NextResponse.json(
      {
        report: parsed.report,
        warnings: parsed.warnings,
        problems: parsed.problems,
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
