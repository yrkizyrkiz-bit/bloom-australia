import { NextResponse } from "next/server";
import { readDexaFile } from "@/lib/dexa/service";
import { contentDisposition } from "@/lib/records/upload-policy";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Send one file of a scan. Pictures show in the page. The report downloads unless inline is set. */
export async function dexaFileResponse(
  userId: string,
  scanId: string,
  indexParam: string,
  options?: { publishedOnly?: boolean; inline?: boolean }
) {
  const index = Number(indexParam);
  if (!Number.isInteger(index) || index < 0 || index > 20) {
    return NextResponse.json({ error: "We could not find that file" }, { status: 404, headers: NO_STORE });
  }
  const file = await readDexaFile(userId, scanId, index, { publishedOnly: options?.publishedOnly });
  if (!file.ok) {
    return NextResponse.json({ error: file.error }, { status: file.status, headers: NO_STORE });
  }
  const inline = file.value.kind === "image" || options?.inline;
  return new NextResponse(file.value.bytes, {
    headers: {
      "Content-Type": file.value.contentType,
      "Content-Disposition": inline ? `inline; filename="${file.value.fileName}"` : contentDisposition(file.value.fileName),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
