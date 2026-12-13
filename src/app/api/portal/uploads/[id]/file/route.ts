import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { contentDisposition } from "@/lib/records/upload-policy";
import { readMemberDocument } from "@/lib/records/upload-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/uploads/:id/file: download the original, for the member who added it. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const { id } = await context.params;
    const file = await readMemberDocument(member.id, id);
    if (!file.ok) {
      return NextResponse.json({ error: file.error }, { status: file.status, headers: NO_STORE });
    }
    return new NextResponse(file.value.bytes, {
      headers: {
        "Content-Type": file.value.contentType,
        "Content-Disposition": contentDisposition(file.value.fileName),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[api/portal/uploads/file] failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
