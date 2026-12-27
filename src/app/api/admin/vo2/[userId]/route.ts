import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { dexaFilesFromForm } from "@/lib/dexa/form";
import { VO2_FILES_HINT } from "@/lib/vo2/import-policy";
import { createVo2Test, listVo2Tests } from "@/lib/vo2/service";
import { notifyMember } from "@/lib/notifications/member-notify";
import { sendClinicStageSms } from "@/lib/portal/clinic-stage-sms";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ userId: string }> };

/** GET /api/admin/vo2/:userId: every VO2 max test on a member's file. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const tests = await listVo2Tests(userId);
    return NextResponse.json({ tests }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/vo2] GET failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/admin/vo2/:userId: save a test staff have checked against the report. */
export async function POST(request: NextRequest, context: RouteContext) {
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
      return NextResponse.json({ error: "That test could not be read" }, { status: 400, headers: NO_STORE });
    }

    const saved = await createVo2Test({
      userId,
      staffUserId: staff.userId,
      report,
      files: await dexaFilesFromForm(form),
    });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NO_STORE });
    }
    await notifyMember({
      userId,
      intent: "RESULTS_READY",
      title: "Your VO2 Max results are ready",
      message: "Your VO2 Max report is ready to view.",
      actionUrl: "/dashboard/reports/vo2",
    }).catch(() => undefined);
    await sendClinicStageSms({
      userId,
      service: "vo2",
      kind: "ready",
    });
    return NextResponse.json({ test: saved.value }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/vo2] POST failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
