import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** The signed-in member, or a response to return immediately. */
export async function requireMember(): Promise<{ id: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (session.user.role !== "MEMBER") {
    return NextResponse.json(
      { error: "This is for member accounts" },
      { status: 403, headers: NO_STORE }
    );
  }
  return { id: session.user.id };
}

export function isMemberResponse(value: { id: string } | NextResponse): value is NextResponse {
  return value instanceof NextResponse;
}
