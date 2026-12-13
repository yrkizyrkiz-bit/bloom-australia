import { NextRequest, NextResponse } from "next/server";
import { getRequestIpAddress, getRequestUserAgent } from "@/lib/legal/request-metadata";
import { isWearablesConfigured } from "@/lib/wearables/config";
import {
  requireWearablesMember,
  wearablesOffResponse,
  WEARABLES_NO_STORE,
} from "@/lib/wearables/route-guard";
import {
  memberHasWearablesConsent,
  recordWearablesConsent,
  withdrawWearablesConsent,
} from "@/lib/wearables/service";

export const dynamic = "force-dynamic";

/** POST /api/portal/wearables/consent  { accepted: true } */
export async function POST(request: NextRequest) {
  try {
    const member = await requireWearablesMember();
    if (member instanceof NextResponse) return member;
    if (!isWearablesConfigured()) return wearablesOffResponse();

    let accepted = false;
    try {
      const body: unknown = await request.json();
      accepted = Boolean(body && typeof body === "object" && (body as { accepted?: unknown }).accepted === true);
    } catch {
      accepted = false;
    }
    if (!accepted) {
      return NextResponse.json(
        { error: "Tick the box to agree before continuing" },
        { status: 400, headers: WEARABLES_NO_STORE }
      );
    }

    // Agreeing twice changes nothing, so it is not written twice.
    if (!(await memberHasWearablesConsent(member.id))) {
      await recordWearablesConsent(member.id, {
        ipAddress: getRequestIpAddress(request),
        userAgent: getRequestUserAgent(request),
      });
    }
    return NextResponse.json({ consented: true }, { headers: WEARABLES_NO_STORE });
  } catch (error) {
    console.error("[api/portal/wearables/consent] POST failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** DELETE /api/portal/wearables/consent: withdraw and disconnect every device. */
export async function DELETE(request: NextRequest) {
  try {
    const member = await requireWearablesMember();
    if (member instanceof NextResponse) return member;

    if (!(await memberHasWearablesConsent(member.id))) {
      return NextResponse.json({ consented: false, allDisconnected: true }, { headers: WEARABLES_NO_STORE });
    }
    const { allDisconnected } = await withdrawWearablesConsent(member.id, {
      ipAddress: getRequestIpAddress(request),
      userAgent: getRequestUserAgent(request),
    });
    return NextResponse.json({ consented: false, allDisconnected }, { headers: WEARABLES_NO_STORE });
  } catch (error) {
    console.error("[api/portal/wearables/consent] DELETE failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
