import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canAssignHolisticDoctor, isStaffRole } from "@/lib/holistic-report-approval";
import {
  approveWholeHealthReport,
  assignWholeHealthDoctor,
  holdWholeHealthReport,
  loadWholeHealthDraft,
  saveWholeHealthEdits,
} from "@/lib/whole-health/approval";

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

/** The draft as the reviewer sees it: facts, narrative, clinician summary and the check's flags. */
export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const staff = await staffSession();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { userId } = await params;
    const draft = await loadWholeHealthDraft(userId);
    if (!draft) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    return NextResponse.json({
      userId: draft.member.id,
      memberName: `${draft.member.firstName} ${draft.member.lastName}`.trim(),
      email: draft.member.email,
      report: draft.report,
      updatedAt: draft.updatedAt,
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
    const { userId } = await params;
    const draft = await loadWholeHealthDraft(userId);
    if (!draft) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    if (staff.role?.toUpperCase() === "DOCTOR" && draft.report.assignedDoctorId !== staff.id) {
      return NextResponse.json({ error: "Only the assigned doctor can edit this report" }, { status: 403 });
    }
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

/** Assign a doctor, hold for a consult, or release to the member. */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const staff = await staffSession();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { userId } = await params;
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "");
    const isDoctor = staff.role?.toUpperCase() === "DOCTOR";

    if (action === "assign") {
      if (!canAssignHolisticDoctor(staff.role)) {
        return NextResponse.json({ error: "Only an admin or care partner can assign a doctor" }, { status: 403 });
      }
      if (typeof body?.doctorId !== "string" || !body.doctorId) {
        return NextResponse.json({ error: "Choose a doctor" }, { status: 400 });
      }
      return NextResponse.json({ report: await assignWholeHealthDoctor({ userId, doctorId: body.doctorId }) });
    }
    if (action === "hold" || action === "approve") {
      if (!isDoctor) {
        return NextResponse.json(
          { error: "Only the assigned doctor can hold or release a report" },
          { status: 403 }
        );
      }
      const report =
        action === "hold"
          ? await holdWholeHealthReport({ userId, doctor: staff })
          : await approveWholeHealthReport({ userId, doctor: staff });
      return NextResponse.json({ report });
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
