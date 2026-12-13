import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requirePrePaymentConsent } from "@/lib/legal/require-pre-payment-consent";
import { enqueuePortalPurchaseTriage } from "@/lib/portal/triage-enqueue";
import { PROGRAM_LABELS } from "@/lib/membership/keys";
import {
  confirmPortalProgramPayment,
  lookupSavedMembershipCard,
  payProgramWithSavedCard,
} from "@/lib/portal/program-purchase";
import { isProgramBillingTerm } from "@/lib/programs/offers";
import { PROGRAM_CARDS } from "@/lib/programs/catalog";
import { normalizeProgramKey } from "@/lib/membership/keys";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const card = await lookupSavedMembershipCard(session.user.id);
    return NextResponse.json({ card });
  } catch (error) {
    console.error("[portal/checkout/saved-card] lookup", error);
    const message = error instanceof Error ? error.message : "Could not look up the saved card";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const billingTerm = body?.billingTerm ?? "3m";
    if (!isProgramBillingTerm(billingTerm)) {
      return NextResponse.json({ error: "Invalid billing term" }, { status: 400 });
    }

    const consent = await requirePrePaymentConsent({
      consentRecordId: body?.consentRecordId,
      userId: session.user.id,
      email: session.user.email ?? undefined,
    });
    if (!consent.ok) {
      return NextResponse.json({ error: consent.error }, { status: consent.status });
    }

    const result = await payProgramWithSavedCard({
      userId: session.user.id,
      programKey: body?.programKey,
      billingTerm,
      intent: "program_subscription",
    });

    if ("includedCare" in result && result.includedCare) {
      const label = PROGRAM_LABELS[result.programKey] ?? result.label;
      await enqueuePortalPurchaseTriage({
        source: "portal_upsell",
        userId: session.user.id,
        paymentIntentId: `included-care:${session.user.id}:${result.programKey}`,
        programKey: result.programKey,
        priceLabel: result.priceLabel,
        label: `${label} (included care)`,
      }).catch(() => undefined);
      return NextResponse.json({
        includedCare: true,
        quizPath: quizPathFor(result.programKey),
      });
    }

    if (result.needsAuthentication && result.clientSecret && result.paymentIntentId) {
      return NextResponse.json({
        needsAuthentication: true,
        clientSecret: result.clientSecret,
        paymentIntentId: result.paymentIntentId,
        dueTodayLabel: result.dueTodayLabel,
        card: result.card,
        quizPath: quizPathFor(result.programKey),
      });
    }

    if (!result.charged || !result.paymentIntentId) {
      return NextResponse.json({ error: "The saved card could not be charged" }, { status: 402 });
    }

    await confirmPortalProgramPayment({
      userId: session.user.id,
      paymentIntentId: result.paymentIntentId,
    });
    return NextResponse.json({
      charged: true,
      quizPath: quizPathFor(result.programKey),
      card: result.card,
    });
  } catch (error) {
    console.error("[portal/checkout/saved-card]", error);
    const message = error instanceof Error ? error.message : "Could not charge the saved card";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function quizPathFor(programKey: string): string {
  const key = normalizeProgramKey(programKey);
  const card = PROGRAM_CARDS.find((item) => item.key === key);
  const path = card?.quizRoute ?? "/dashboard/services";
  return `${path}?quiz=1`;
}
