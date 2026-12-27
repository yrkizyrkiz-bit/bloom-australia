import { NextResponse } from "next/server";
import { assertCronAuthorized } from "@/lib/security/cron-auth";
import { sendClinicVisitReminders } from "@/lib/portal/clinic-visit-reminders";

export const dynamic = "force-dynamic";

/** GET /api/cron/clinic-visit-reminders — night-before and hour-ahead DEXA / VO2 reminders. */
export async function GET(request: Request) {
  try {
    const cronAuth = assertCronAuthorized(request);
    if (cronAuth) return cronAuth;

    const result = await sendClinicVisitReminders();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/clinic-visit-reminders]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
