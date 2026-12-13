import { NextRequest, NextResponse } from "next/server";
import { resolveAppBaseUrl } from "@/lib/app-base-url";
import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { CONNECT_RETURN_PARAM, pickReturnOrigin } from "@/lib/wearables/connect-flow";
import {
  requireWearablesMember,
  wearablesOffResponse,
  WEARABLES_NO_STORE,
} from "@/lib/wearables/route-guard";
import {
  getWearablesClient,
  logJunctionFailure,
  memberHasWearablesConsent,
} from "@/lib/wearables/service";
import { parseProviderSlug } from "@/lib/wearables/summary";

export const dynamic = "force-dynamic";

const CONSENT_NEEDED = "Agree to the device data terms before connecting a device";
const SERVICE_DOWN = "The device service is not responding. Please try again in a few minutes.";

/**
 * POST /api/portal/wearables/connect
 *
 * Starts a connection: returns the address of the hosted page where the
 * member picks a device and signs in to it. They come back to Wearables.
 */
export async function POST(request: NextRequest) {
  try {
    const member = await requireWearablesMember();
    if (member instanceof NextResponse) return member;
    const client = getWearablesClient();
    if (!client) return wearablesOffResponse();
    if (!(await memberHasWearablesConsent(member.id))) {
      return NextResponse.json({ error: CONSENT_NEEDED }, { status: 403, headers: WEARABLES_NO_STORE });
    }

    // Back to the address the member's browser is using, never the server's own.
    const browserOrigin = pickReturnOrigin({
      origin: request.headers.get("origin"),
      host: request.headers.get("host"),
      forwardedHost: request.headers.get("x-forwarded-host"),
      forwardedProto: request.headers.get("x-forwarded-proto"),
    });
    const returnTo = `${resolveAppBaseUrl({ clientOrigin: browserOrigin })}${MEMBER_ROUTES.wearables}?${CONNECT_RETURN_PARAM}=1`;
    try {
      const deviceUser = await client.ensureUser(member.id);
      const url = await client.createLinkUrl(deviceUser, returnTo);
      return NextResponse.json({ url }, { headers: WEARABLES_NO_STORE });
    } catch (error) {
      logJunctionFailure("connect", error);
      return NextResponse.json({ error: SERVICE_DOWN }, { status: 502, headers: WEARABLES_NO_STORE });
    }
  } catch (error) {
    console.error("[api/portal/wearables/connect] POST failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** DELETE /api/portal/wearables/connect?provider=slug: disconnect one device. */
export async function DELETE(request: NextRequest) {
  try {
    const member = await requireWearablesMember();
    if (member instanceof NextResponse) return member;
    const client = getWearablesClient();
    if (!client) return wearablesOffResponse();

    const provider = parseProviderSlug(new URL(request.url).searchParams.get("provider"));
    if (!provider) {
      return NextResponse.json({ error: "Unknown device" }, { status: 400, headers: WEARABLES_NO_STORE });
    }

    try {
      const deviceUser = await client.findUser(member.id);
      if (deviceUser) await client.disconnectDevice(deviceUser, provider);
      return NextResponse.json({ disconnected: true }, { headers: WEARABLES_NO_STORE });
    } catch (error) {
      logJunctionFailure("disconnect", error);
      return NextResponse.json({ error: SERVICE_DOWN }, { status: 502, headers: WEARABLES_NO_STORE });
    }
  } catch (error) {
    console.error("[api/portal/wearables/connect] DELETE failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
