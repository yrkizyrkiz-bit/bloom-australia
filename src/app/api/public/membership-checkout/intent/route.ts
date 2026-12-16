import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { resolveSanativeMembershipStripePriceId } from "@/lib/portal/sanative-membership";
import { resumeOrCreateMembershipCheckoutPayment } from "@/lib/portal/stripe-subscription";
import {
  bindCheckoutEmail,
  verifyVerifiedContactToken,
} from "@/lib/auth/verified-contact-token";
import { RATE_LIMITS } from "@/lib/security/rate-limit-config";
import {
  enforceIpRateLimit,
  rateLimitExceededResponse,
} from "@/lib/security/rate-limit-http";
import { resolvePublicCheckoutStripeCustomer } from "@/lib/portal/stripe-customer";
import { isEstablishedCheckoutUser } from "@/lib/auth/assert-phone-available";
import { ESTABLISHED_MEMBER_CHECKOUT_MESSAGE } from "@/lib/auth/member-identity-guard";
import {
  isLiverBiomarkerInsightsCheckout,
  resolveMembershipCheckoutOffer,
} from "@/lib/membership/checkout-product";
import { resolveLiverBiomarkerInsightsStripePriceId } from "@/lib/portal/liver-biomarker-insights";
import { STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES } from "@/lib/checkout/stripe-payment-methods";

let stripeClient: Stripe | null = null;
function getStripeClient(): Stripe {
  if (!stripeClient) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error("STRIPE_SECRET_KEY is not configured");
    }
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return stripeClient;
}

/**
 * Create an incomplete Stripe Subscription for Sanative Membership.
 * First invoice is paid via Payment Element; the card is saved as the
 * subscription default for annual auto-renewal.
 */
export async function POST(req: NextRequest) {
  try {
    const ipLimited = await enforceIpRateLimit(
      req,
      "membership-checkout:ip",
      RATE_LIMITS.checkoutIp
    );
    if (!ipLimited.allowed) {
      return rateLimitExceededResponse(ipLimited.retryAfterSec);
    }

    const body = await req.json().catch(() => ({}));
    const {
      sessionToken,
      email,
      phone,
      firstName,
      lastName,
      postcode,
      intentProgram,
      product,
      button,
    } = body as Record<string, string | undefined>;

    if (!sessionToken) {
      return NextResponse.json({ error: "Verification required" }, { status: 401 });
    }

    const tokenData = verifyVerifiedContactToken(sessionToken);
    if (!tokenData) {
      return NextResponse.json({ error: "Invalid or expired session" }, { status: 401 });
    }

    const identity = await bindCheckoutEmail(tokenData, email);
    if (!identity.ok) {
      return NextResponse.json({ error: identity.error }, { status: identity.status });
    }
    const resolvedEmail = identity.email;
    const resolvedPhone = phone || (tokenData.type === "phone" ? tokenData.contact : "");

    if (!resolvedEmail) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    if (await isEstablishedCheckoutUser(identity.userId)) {
      return NextResponse.json(
        { error: ESTABLISHED_MEMBER_CHECKOUT_MESSAGE },
        { status: 409 }
      );
    }

    // Duplicate mobiles must not block payment — activation flags triage if needed.

    const offer = await resolveMembershipCheckoutOffer({ product, button });
    const stripe = getStripeClient();

    const customerId = await resolvePublicCheckoutStripeCustomer({
      stripe,
      email: resolvedEmail,
      userId: identity.userId,
      firstName,
      lastName,
      phone: resolvedPhone,
    });

    if (isLiverBiomarkerInsightsCheckout({ product, button })) {
      const { stripePriceId } = await resolveLiverBiomarkerInsightsStripePriceId();
      const metadata = {
        purchaseType: offer.purchaseType,
        productSlug: offer.slug,
        billingPriceId: offer.billingPriceId ?? "",
        stripePriceId: stripePriceId ?? "",
        intentProgram: intentProgram || "",
        email: resolvedEmail,
        phone: resolvedPhone || "",
        postcode: postcode || "",
        userId: identity.userId || "",
      };

      const paymentIntent = await stripe.paymentIntents.create({
        amount: offer.amountCents,
        currency: "aud",
        customer: customerId,
        payment_method_types: [...STRIPE_CHECKOUT_PAYMENT_METHOD_TYPES],
        metadata,
        description: `${offer.productName}, ${offer.intervalLabel}`,
      });

      if (!paymentIntent.client_secret) {
        throw new Error("Could not initialise liver insights payment");
      }

      await stripe.paymentIntents
        .update(paymentIntent.id, { receipt_email: "" })
        .catch(() => undefined);

      return NextResponse.json({
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
        subscriptionId: null,
        customerId,
        amountAud: offer.amountAud,
        priceLabel: offer.priceLabel,
        productName: offer.productName,
        intervalLabel: offer.intervalLabel,
        autoRenew: false,
      });
    }

    const { stripePriceId, pricing } = await resolveSanativeMembershipStripePriceId();

    const metadata = {
      purchaseType: "sanative_membership",
      productSlug: "sanative_membership",
      billingPriceId: pricing.billingPriceId ?? "",
      intentProgram: intentProgram || "",
      email: resolvedEmail,
      phone: resolvedPhone || "",
      postcode: postcode || "",
      userId: identity.userId || "",
    };

    const payment = await resumeOrCreateMembershipCheckoutPayment({
      customerId,
      userId: identity.userId || "",
      stripePriceId,
      metadata,
      description: `${pricing.productName}, annual membership (auto-renews)`,
    });

    if (payment.alreadyPaid) {
      return NextResponse.json(
        {
          error:
            "Sanative Membership is already active on this account. Manage it from billing instead of starting another plan.",
        },
        { status: 409 }
      );
    }

    const { subscriptionId, clientSecret, paymentIntentId } = payment;

    // Empty string clears a receipt email. Stripe emails a receipt and invoice PDF when one is set, even with Dashboard emails off.
    await stripe.paymentIntents
      .update(paymentIntentId, { receipt_email: "" })
      .catch(() => undefined);

    return NextResponse.json({
      clientSecret,
      paymentIntentId,
      subscriptionId,
      customerId,
      amountAud: pricing.amountAud,
      priceLabel: pricing.priceLabel,
      productName: pricing.productName,
      autoRenew: true,
    });
  } catch (error) {
    console.error("[public/membership-checkout/intent]", error);
    return NextResponse.json({ error: "Failed to initialise payment" }, { status: 500 });
  }
}
