import { NextRequest, NextResponse } from "next/server";
import { requireDoctorOrAdmin } from "@/lib/auth/require-clinical-staff";
import { startDoctorMeet } from "@/lib/telehealth/meet-service";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireDoctorOrAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const record = body?.record === true;
  try {
    const meeting = await startDoctorMeet(id, { userId: auth.userId, role: auth.role }, { record });
    return NextResponse.json({ ...meeting, recording: record });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The consultation could not be started";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
