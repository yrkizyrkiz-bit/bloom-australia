import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { listMemberValdReports } from "@/lib/vald/service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/vald: the signed-in member's VALD reports, newest first. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const reports = await listMemberValdReports(member.id);
    return NextResponse.json({ reports }, { headers: NO_STORE });
  } catch {
    console.error("[api/portal/vald] failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
