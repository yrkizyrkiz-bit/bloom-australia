import { NextRequest, NextResponse } from "next/server";
import { requireClinicalStaff } from "@/lib/auth/require-clinical-staff";
import { notifyMember } from "@/lib/notifications/member-notify";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { deleteValdReport, publishValdReport } from "@/lib/vald/service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** PATCH /api/admin/vald/:userId/:reportId: publish a checked report to the member. */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ userId: string; reportId: string }> }
) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, reportId } = await context.params;
    const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
    if (body?.action !== "publish") {
      return NextResponse.json({ error: "Choose publish." }, { status: 400, headers: NO_STORE });
    }
    const saved = await publishValdReport({ userId, reportId, reviewerId: staff.userId });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NO_STORE });
    }
    await notifyMember({
      userId,
      intent: "RESULTS_READY",
      title: "Your VALD results are ready",
      message: "Your strength and balance results are in Results, and your VALD report is ready under Insights.",
      actionUrl: MEMBER_ROUTES.valdReport,
    }).catch(() => undefined);
    const { syncWholeHealthAfterPublishedSource } = await import("@/lib/health-check/cycle-report");
    await syncWholeHealthAfterPublishedSource({
      userId,
      kind: "vald",
      dateKey: saved.value.reportDate,
    }).catch((error) => {
      console.warn("[vald] whole health cycle sync failed", error);
    });
    return NextResponse.json({ report: saved.value }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/vald] PATCH failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** DELETE /api/admin/vald/:userId/:reportId: take a report and its PDF off the member's file. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ userId: string; reportId: string }> }
) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId, reportId } = await context.params;
    const removed = await deleteValdReport(userId, reportId);
    if (!removed.ok) {
      return NextResponse.json({ error: removed.error }, { status: removed.status, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch {
    console.error("[api/admin/vald] DELETE failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
