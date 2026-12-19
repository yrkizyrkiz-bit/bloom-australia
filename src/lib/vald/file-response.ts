import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/records/upload-policy";
import { readValdReportFile } from "@/lib/vald/service";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Send a report's original PDF as a download. A member only gets a PDF that was marked as theirs. */
export async function valdFileResponse(
  userId: string,
  reportId: string,
  indexParam: string,
  audience: "staff" | "member"
) {
  const index = Number(indexParam);
  if (!Number.isInteger(index) || index < 0 || index > 4) {
    return NextResponse.json({ error: "We could not find that file" }, { status: 404, headers: NO_STORE });
  }
  const file = await readValdReportFile(userId, reportId, index, audience);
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
}
