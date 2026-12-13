import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const WEARABLES_NO_STORE = { "Cache-Control": "private, no-store" };

/** The signed-in member, or the response to send instead. Staff accounts are refused. */
export async function requireWearablesMember(): Promise<{ id: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "MEMBER") {
    return NextResponse.json({ error: "Wearables are for member accounts" }, { status: 403 });
  }
  return { id: session.user.id };
}

export function wearablesOffResponse(): NextResponse {
  return NextResponse.json(
    { error: "Device connections are not available yet" },
    { status: 503, headers: WEARABLES_NO_STORE }
  );
}
