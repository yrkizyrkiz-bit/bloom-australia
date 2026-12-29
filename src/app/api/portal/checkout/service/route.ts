import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requirePrePaymentConsent } from "@/lib/legal/require-pre-payment-consent";
import { confirmServicePayment, payServicesWithSavedCard } from "@/lib/portal/service-purchase";

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const consent = await requirePrePaymentConsent({
      consentRecordId: body?.consentRecordId,
      userId: session.user.id,
      email: session.user.email ?? undefined,
    });
    if (!consent.ok) {
      return NextResponse.json({ error: consent.error }, { status: consent.status });
    }

    const paymentIntentId = typeof body?.paymentIntentId === "string" ? body.paymentIntentId : "";
    if (paymentIntentId) {
      const confirmed = await confirmServicePayment({
        userId: session.user.id,
        paymentIntentId,
      });
      return NextResponse.json({ charged: true, ...confirmed });
    }

    const serviceIds = Array.isArray(body?.serviceIds)
      ? body.serviceIds.filter((id: unknown): id is string => typeof id === "string")
      : [];
    const result = await payServicesWithSavedCard({
      userId: session.user.id,
      serviceIds,
    });

    if ("alreadyPaid" in result && result.alreadyPaid) {
      return NextResponse.json({ charged: false, alreadyPaid: true });
    }

    if (result.needsAuthentication && result.clientSecret) {
      return NextResponse.json({
        needsAuthentication: true,
        clientSecret: result.clientSecret,
        paymentIntentId: result.paymentIntentId,
        dueTodayLabel: result.priceLabel,
      });
    }

    if (!result.charged) {
      return NextResponse.json({ error: "The saved card could not be charged" }, { status: 402 });
    }

    return NextResponse.json({
      charged: true,
      priceLabel: result.priceLabel,
      description: result.description,
      card: result.card,
    });
  } catch (error) {
    console.error("[portal/checkout/service]", error);
    const message = error instanceof Error ? error.message : "Could not complete the purchase";
    const status = message.startsWith("Choose a service") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
