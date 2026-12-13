import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { claimInvite } from "@/lib/portal/referral-service";

export const dynamic = "force-dynamic";

/**
 * POST /api/portal/referral/claim  { code }
 *
 * Called once after a new member signs in, when their browser is carrying a
 * friend's invite code. Always answers 200 with whether it counted, so the
 * browser knows it can drop the code either way.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let code: unknown = null;
    try {
      const body: unknown = await request.json();
      if (body && typeof body === "object") code = (body as Record<string, unknown>).code;
    } catch {
      code = null;
    }

    const outcome = await claimInvite(session.user.id, code);
    // The reason stays on the server: the browser only needs to know it is done.
    return NextResponse.json(
      { claimed: outcome.claimed },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("[api/portal/referral/claim] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
