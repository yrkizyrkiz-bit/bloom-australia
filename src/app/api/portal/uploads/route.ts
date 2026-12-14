import { NextRequest, NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { parseUploadRequest } from "@/lib/records/upload-policy";
import { listMemberDocuments, storeMemberDocument } from "@/lib/records/upload-service";

export const dynamic = "force-dynamic";
// Reading a blood test uses the same parser as the admin upload, which can take a while.
export const maxDuration = 120;

const NO_STORE = { "Cache-Control": "private, no-store" };

/** GET /api/portal/uploads: documents this member added, and whether storage is on. */
export async function GET() {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;
    const body = await listMemberDocuments(member.id);
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/uploads] GET failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/portal/uploads: store one file in R2 and keep it for review. */
export async function POST(request: NextRequest) {
  try {
    const member = await requireMember();
    if (isMemberResponse(member)) return member;

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: "Nothing to add" }, { status: 400, headers: NO_STORE });
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose a PDF, JPEG or PNG" }, { status: 400, headers: NO_STORE });
    }
    const parsed = parseUploadRequest({
      fileName: file.name,
      contentType: file.type || typeFromName(file.name),
      byteSize: file.size,
      consent: form.get("consent") === "true",
      recordType: form.get("recordType"),
      provider: form.get("provider") || null,
      recordDate: form.get("recordDate") || null,
    });
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const stored = await storeMemberDocument(member.id, parsed.request, bytes);
    if (!stored.ok) {
      return NextResponse.json({ error: stored.error }, { status: stored.status, headers: NO_STORE });
    }
    return NextResponse.json({ document: stored.value }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/uploads] POST failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

function typeFromName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "";
}
