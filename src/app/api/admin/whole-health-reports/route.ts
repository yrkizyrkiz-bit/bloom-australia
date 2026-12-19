import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  canAssignHolisticDoctor,
  isStaffRole,
  listDoctorsForAssignment,
} from "@/lib/holistic-report-approval";
import { listPendingWholeHealthReports } from "@/lib/whole-health/approval";

export const dynamic = "force-dynamic";

/** Whole health reports waiting for a practitioner. A doctor sees the ones assigned to them. */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || !isStaffRole(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const assignedOnly = session.user.role?.toUpperCase() === "DOCTOR";
    const items = await listPendingWholeHealthReports(
      assignedOnly ? { assignedDoctorId: session.user.id } : undefined
    );
    const doctors = canAssignHolisticDoctor(session.user.role) ? await listDoctorsForAssignment() : [];
    return NextResponse.json({ items, doctors, count: items.length });
  } catch (error) {
    console.error("[admin/whole-health-reports] GET", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Failed to load reports" }, { status: 500 });
  }
}
