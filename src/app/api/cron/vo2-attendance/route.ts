import { NextResponse } from "next/server";
import { assertCronAuthorized } from "@/lib/security/cron-auth";
import { nudgeUnmarkedVo2Attendance } from "@/lib/vo2/attendance";

export const dynamic = "force-dynamic";

/** GET /api/cron/vo2-attendance — nudge care team about VO2 visits still awaiting a completed status. */
export async function GET(request: Request) {
  try {
    const cronAuth = assertCronAuthorized(request);
    if (cronAuth) return cronAuth;

    const result = await nudgeUnmarkedVo2Attendance();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/vo2-attendance]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
