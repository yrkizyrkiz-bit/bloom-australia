import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { listMemberVo2Tests } from "@/lib/vo2/service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/vo2: the signed-in member's VO2 max tests, newest first. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const tests = await listMemberVo2Tests(member.id);
    return NextResponse.json({ tests }, { headers: NO_STORE });
  } catch {
    console.error("[api/portal/vo2] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
