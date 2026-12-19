import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { valdFileResponse } from "@/lib/vald/file-response";

export const dynamic = "force-dynamic";

/**
 * GET /api/portal/vald/:reportId/files/:index: the original PDF of one of the member's own reports.
 * Only a PDF whose birth date matched the member's at import is sent.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ reportId: string; index: string }> }
) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const { reportId, index } = await context.params;
    return await valdFileResponse(member.id, reportId, index, "member");
  } catch {
    console.error("[api/portal/vald/files] failed");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
