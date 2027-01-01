import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { notifyMember } from "@/lib/notifications/member-notify";
import { sendClinicStageSms } from "@/lib/portal/clinic-stage-sms";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { deleteVo2Test, publishVo2Test } from "@/lib/vo2/service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** PATCH /api/admin/vo2/:userId/:testId: publish a checked test to the member. */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ userId: string; testId: string }> }
) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, testId } = await context.params;
    const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
    if (body?.action !== "publish") {
      return NextResponse.json({ error: "Choose publish." }, { status: 400, headers: NO_STORE });
    }
    const saved = await publishVo2Test({ userId, testId, reviewerId: staff.userId });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NO_STORE });
    }
    await notifyMember({
      userId,
      intent: "RESULTS_READY",
      title: "Your VO2 Max results are ready",
      message: "Your VO2 results are in Results, and your VO2 report is ready under Insights.",
      actionUrl: MEMBER_ROUTES.vo2Report,
    }).catch(() => undefined);
    await sendClinicStageSms({
      userId,
      service: "vo2",
      kind: "ready",
    });
    const { syncWholeHealthAfterPublishedSource } = await import("@/lib/health-check/cycle-report");
    await syncWholeHealthAfterPublishedSource({
      userId,
      kind: "vo2",
      dateKey: saved.value.testDate,
    }).catch((error) => {
      console.warn("[vo2] whole health cycle sync failed", error);
    });
    return NextResponse.json({ test: saved.value }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/vo2] PATCH failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** DELETE /api/admin/vo2/:userId/:testId: take a test and its files off the member's file. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ userId: string; testId: string }> }
) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, testId } = await context.params;
    const removed = await deleteVo2Test(userId, testId);
    if (!removed.ok) {
      return NextResponse.json({ error: removed.error }, { status: removed.status, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/vo2] DELETE failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
