import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { dexaFilesFromForm } from "@/lib/dexa/form";
import { createDexaScan, listDexaScans } from "@/lib/dexa/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ userId: string }> };

/** GET /api/admin/dexa/:userId: every DEXA scan on a member's file. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const scans = await listDexaScans(userId);
    return NextResponse.json({ scans }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/dexa] GET failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/admin/dexa/:userId: save a scan staff have checked against the report. */
export async function POST(request: NextRequest, context: RouteContext) {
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

    const saved = await createDexaScan({
      userId,
      staffUserId: staff.userId,
      report,
      files: await dexaFilesFromForm(form),
    });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NO_STORE });
    }
    return NextResponse.json({ scan: saved.value }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/dexa] POST failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
