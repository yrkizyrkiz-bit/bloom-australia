import { NextResponse } from "next/server";
import { isMemberResponse, requireMember } from "@/lib/portal/require-member";
import { openMemberMeet } from "@/lib/telehealth/meet-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** The member joins only after the doctor has started the consultation. */
export async function POST(request: Request) {
  const member = await requireMember();
  if (isMemberResponse(member)) return member;
  const body = await request.json().catch(() => null);
  const bookingId = typeof body?.bookingId === "string" ? body.bookingId : "";
  if (!bookingId) {
    return NextResponse.json({ error: "Choose a consultation" }, { status: 400, headers: NO_STORE });
  }
  try {
    const meetUrl = await openMemberMeet(bookingId, member.id);
    return NextResponse.json({ meetUrl }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The consultation is not open";
    return NextResponse.json({ error: message }, { status: 400, headers: NO_STORE });
  }
}
