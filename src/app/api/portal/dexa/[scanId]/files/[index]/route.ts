import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { dexaFileResponse } from "@/lib/dexa/file-response";

export const dynamic = "force-dynamic";

/** GET /api/portal/dexa/:scanId/files/:index: a scan picture or the original report, for the member it belongs to. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ scanId: string; index: string }> }
) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const { scanId, index } = await context.params;
    return await dexaFileResponse(member.id, scanId, index);
  } catch {
    console.error("[api/portal/dexa/files] failed");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
