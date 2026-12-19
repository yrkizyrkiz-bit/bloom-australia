import { NextResponse } from "next/server";
import { assertCronAuthorized } from "@/lib/security/cron-auth";
import { nudgeUnmarkedDexaAttendance } from "@/lib/dexa/attendance";

export const dynamic = "force-dynamic";

/** GET /api/cron/dexa-attendance — nudge care team about DEXA visits still awaiting a completed status. */
export async function GET(request: Request) {
  try {
    const cronAuth = assertCronAuthorized(request);
    if (cronAuth) return cronAuth;

    const result = await nudgeUnmarkedDexaAttendance();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/dexa-attendance]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
