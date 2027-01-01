import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { planPurchaseQuoteView } from "@/lib/portal/plan-upgrade";
import { quotePlanPurchaseFor } from "@/lib/portal/plan-upgrade-service";
import { SANATIVE_360_PLUS_SERVICE_ID, SANATIVE_360_SERVICE_ID } from "@/lib/portal/service-catalogue";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const PACKAGE_IDS: readonly string[] = [SANATIVE_360_SERVICE_ID, SANATIVE_360_PLUS_SERVICE_ID];

/**
 * GET /api/portal/checkout/plan-quote?serviceId=sanative-360
 * What Sanative 360 or Sanative 360 plus costs this member today: the package
 * price, or the upgrade price when they already hold a lower package. Read-only.
 */
export async function GET(request: Request) {
  try {
    // The same sign-in rule as the purchase route this price is for.
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
    }
    const serviceId = new URL(request.url).searchParams.get("serviceId") ?? "";
    if (!PACKAGE_IDS.includes(serviceId)) {
      return NextResponse.json({ error: "Unknown package" }, { status: 400, headers: NO_STORE });
    }
    const quote = await quotePlanPurchaseFor(session.user.id, [serviceId]);
    if (!quote) {
      return NextResponse.json({ error: "Unknown package" }, { status: 400, headers: NO_STORE });
    }
    return NextResponse.json({ quote: planPurchaseQuoteView(quote) }, { headers: NO_STORE });
  } catch {
    console.error("[api/portal/checkout/plan-quote] request failed");
    return NextResponse.json({ error: "We could not work out the price for this package." }, { status: 500, headers: NO_STORE });
  }
}
