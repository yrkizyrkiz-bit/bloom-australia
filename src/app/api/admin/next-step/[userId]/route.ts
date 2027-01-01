import { NextResponse } from "next/server";
import { requireClinicalStaff, requireDoctorOrAdmin } from "@/lib/auth/require-clinical-staff";
import { LEAD_KEYS, LEAD_KEY_LABEL, parseLeadKey } from "@/lib/portal/next-step-override";
import {
  NextStepOverrideError,
  clearNextStepOverride,
  loadStaffNextStepOverride,
  setNextStepOverride,
} from "@/lib/portal/next-step-override-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ userId: string }> };

const CHOICES = LEAD_KEYS.map((key) => ({ key, label: LEAD_KEY_LABEL[key] }));

/** GET /api/admin/next-step/:userId: the override in force and its history. Any clinical staff. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const staff = await requireClinicalStaff();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const { current, history } = await loadStaffNextStepOverride(userId);
    return NextResponse.json({ current, history, choices: CHOICES }, { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

/** PUT /api/admin/next-step/:userId: set what the member should do first. Doctors and admins only. */
export async function PUT(request: Request, context: RouteContext) {
  try {
    const staff = await requireDoctorOrAdmin();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const leadKey = parseLeadKey(body?.leadKey);
    if (!leadKey) {
      return NextResponse.json({ error: "Choose what the member should do first" }, { status: 400, headers: NO_STORE });
    }
    await setNextStepOverride({
      userId,
      leadKey,
      note: body?.note,
      actor: { id: staff.userId, role: String(staff.role ?? "") },
    });
    const { current, history } = await loadStaffNextStepOverride(userId);
    return NextResponse.json({ current, history, choices: CHOICES }, { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

/** DELETE /api/admin/next-step/:userId: return the member to the usual order. Doctors and admins only. */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const staff = await requireDoctorOrAdmin();
    if (staff.error) return staff.error;
    const { userId } = await context.params;
    await clearNextStepOverride({ userId, actor: { id: staff.userId, role: String(staff.role ?? "") } });
    const { current, history } = await loadStaffNextStepOverride(userId);
    return NextResponse.json({ current, history, choices: CHOICES }, { headers: NO_STORE });
  } catch (error) {
    return fail(error);
  }
}

function fail(error: unknown) {
  if (error instanceof NextStepOverrideError) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
  }
  console.error("[api/admin/next-step] request failed");
  return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
}
