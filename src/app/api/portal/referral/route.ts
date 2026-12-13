import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canUseReferrals } from "@/lib/portal/referral";
import { ensureInviteCode, loadReferralSummary } from "@/lib/portal/referral-service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

async function memberId(): Promise<{ id: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canUseReferrals(session.user.role)) {
    return NextResponse.json({ error: "Referrals are for member accounts" }, { status: 403 });
  }
  return { id: session.user.id };
}

/** GET /api/portal/referral: the member's link and counts, if they have a link. */
export async function GET() {
  try {
    const member = await memberId();
    if (member instanceof NextResponse) return member;
    const referral = await loadReferralSummary(member.id);
    return NextResponse.json({ referral }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/referral] GET failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** POST /api/portal/referral: the member's link, created on first use. */
export async function POST() {
  try {
    const member = await memberId();
    if (member instanceof NextResponse) return member;
    await ensureInviteCode(member.id);
    const referral = await loadReferralSummary(member.id);
    return NextResponse.json({ referral }, { headers: NO_STORE });
  } catch (error) {
    console.error("[api/portal/referral] POST failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
