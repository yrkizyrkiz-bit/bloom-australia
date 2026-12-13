import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { finishMemberUpload } from "@/lib/records/upload-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** POST /api/portal/uploads/:id/complete: confirm the file arrived and keep it for review. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const { id } = await context.params;
    const finished = await finishMemberUpload(member.id, id);
    if (!finished.ok) {
      return NextResponse.json({ error: finished.error }, { status: finished.status, headers: NO_STORE });
    }
    return NextResponse.json({ document: finished.value }, { headers: NO_STORE });
  } catch (error) {
    console.error(
      "[api/portal/uploads/complete] failed:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
