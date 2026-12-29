import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canAssignHolisticDoctor, isStaffRole } from "@/lib/holistic-report-approval";
import {
  approveWholeHealthReport,
  assignWholeHealthDoctor,
  canManageWholeHealth,
  holdWholeHealthReport,
  loadWholeHealthDraft,
  saveWholeHealthEdits,
} from "@/lib/whole-health/approval";
import { startWholeHealthGeneration } from "@/lib/whole-health/generate";
import { buildStaffView } from "@/lib/whole-health/store";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ userId: string }> };

async function staffSession() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !isStaffRole(session.user.role)) return null;
  return {
    id: session.user.id,
    firstName: session.user.firstName,
    lastName: session.user.lastName,
    email: session.user.email,
    role: session.user.role,
  };
}

/** Staff status for this member: generating, draft, or published report. */
export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const staff = await staffSession();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { userId } = await params;
    const view = await buildStaffView(userId);
    if (!view) return NextResponse.json({ error: "Member not found" }, { status: 404 });
    const draft = view.report ? await loadWholeHealthDraft(userId) : null;
    return NextResponse.json({
      ...view,
      report: draft?.report ?? view.report,
      updatedAt: draft?.updatedAt ?? null,
    });
  } catch (error) {
    console.error("[admin/whole-health-reports/user] GET", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Failed to load report" }, { status: 500 });
  }
}

/** Save an edited narrative. It is checked against the facts again before it is stored. */
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const staff = await staffSession();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!canManageWholeHealth(staff.role)) {
      return NextResponse.json({ error: "Only an admin or a doctor can edit this report" }, { status: 403 });
    }
    const { userId } = await params;
    const draft = await loadWholeHealthDraft(userId);
    if (!draft) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    const body = await request.json().catch(() => ({}));
    const report = await saveWholeHealthEdits({ userId, editor: staff, narrative: body?.narrative });
    return NextResponse.json({ report });
  } catch (error) {
    console.error("[admin/whole-health-reports/user] PATCH", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save report" },
      { status: 400 }
    );
  }
}

/** Generate, assign a doctor, hold for a consult, or publish to the member. */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const staff = await staffSession();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { userId } = await params;
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "");
    const isDoctor = staff.role?.toUpperCase() === "DOCTOR";

    if (action === "generate") {
      if (!canManageWholeHealth(staff.role)) {
        return NextResponse.json({ error: "Only an admin or a doctor can generate this report" }, { status: 403 });
      }
      try {
        const started = await startWholeHealthGeneration({
          userId,
          request,
          doctorId: isDoctor ? staff.id : null,
        });
        return NextResponse.json(started.view, { status: started.status });
      } catch (error) {
        const failed = error as Error & { status?: number; view?: unknown };
        if (failed.status === 409) {
          return NextResponse.json({ ...(failed.view as object), error: failed.message }, { status: 409 });
        }
        throw error;
      }
    }
    if (action === "assign") {
      if (!canAssignHolisticDoctor(staff.role)) {
        return NextResponse.json({ error: "Only an admin or care partner can assign a doctor" }, { status: 403 });
      }
      if (typeof body?.doctorId !== "string" || !body.doctorId) {
        return NextResponse.json({ error: "Choose a doctor" }, { status: 400 });
      }
      return NextResponse.json({ report: await assignWholeHealthDoctor({ userId, doctorId: body.doctorId }) });
    }
    if (action === "hold") {
      if (!isDoctor) {
        return NextResponse.json({ error: "Only a doctor can hold a report" }, { status: 403 });
      }
      return NextResponse.json({ report: await holdWholeHealthReport({ userId, doctor: staff }) });
    }
    if (action === "approve") {
      if (!canManageWholeHealth(staff.role)) {
        return NextResponse.json({ error: "Only an admin or a doctor can publish this report" }, { status: 403 });
      }
      return NextResponse.json({ report: await approveWholeHealthReport({ userId, doctor: staff }) });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.error("[admin/whole-health-reports/user] POST", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update report" },
      { status: 400 }
    );
  }
}
