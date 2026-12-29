import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { dexaFilesFromForm } from "@/lib/dexa/form";
import { VALD_FILE_HINT } from "@/lib/vald/import-policy";
import { createValdReport, listValdReports } from "@/lib/vald/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ userId: string }> };

/** GET /api/admin/vald/:userId: every VALD report on a member's file. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const reports = await listValdReports(userId);
    return NextResponse.json({ reports }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/vald] GET failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/admin/vald/:userId: save a report staff have checked against the PDF. */
export async function POST(request: NextRequest, context: RouteContext) {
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
    if (form.get("checked") !== "true") {
      return NextResponse.json(
        { error: "Confirm you have checked the numbers against the report" },
        { status: 400, headers: NO_STORE }
      );
    }
    let report: unknown;
    try {
      report = JSON.parse(String(form.get("report") ?? ""));
    } catch {
      return NextResponse.json({ error: "That report could not be read" }, { status: 400, headers: NO_STORE });
    }

    const saved = await createValdReport({
      userId,
      staffUserId: staff.userId,
      report,
      files: await dexaFilesFromForm(form),
      publish: false,
    });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NO_STORE });
    }
    return NextResponse.json({ report: saved.value }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/vald] POST failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
