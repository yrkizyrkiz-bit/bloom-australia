import { NextRequest, NextResponse } from "next/server";
import { requireDoctorOrAdmin } from "@/lib/auth/require-clinical-staff";
import {
  assertCanPresentMember,
  loadConsultResults,
  publishConsultActionPlan,
  saveConsultServices,
} from "@/lib/doctor/consult-results-service";

type RouteContext = { params: Promise<{ userId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await requireDoctorOrAdmin();
  if ("error" in auth) return auth.error;
  const { userId } = await context.params;
  try {
    await assertCanPresentMember(auth, userId);
    const results = await loadConsultResults(userId, {
      healthCheckId: request.nextUrl.searchParams.get("healthCheck"),
      consultId: request.nextUrl.searchParams.get("consult"),
    });
    return NextResponse.json(results);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The results could not be opened";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireDoctorOrAdmin();
  if ("error" in auth) return auth.error;
  const { userId } = await context.params;
  const body = await request.json().catch(() => null);
  const serviceIds = Array.isArray(body?.serviceIds) ? body.serviceIds.filter((id: unknown) => typeof id === "string") : [];
  try {
    await assertCanPresentMember(auth, userId);
    if (body?.publish === true) {
      const published = await publishConsultActionPlan(userId, auth.userId, serviceIds);
      return NextResponse.json(published);
    }
    const saved = await saveConsultServices(userId, auth.userId, serviceIds);
    return NextResponse.json(saved);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The action plan could not be updated";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
