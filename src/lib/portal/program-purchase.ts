import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { grantEntitlement } from "@/lib/membership/entitlement-service";
import {
  normalizeProgramKey,
  PROGRAM_LABELS,
  PROGRAM_TO_ESSENTIAL_SLUG,
  type ProgramKey,
} from "@/lib/membership/keys";
import { isProgramBillingTerm, type ProgramBillingTerm } from "@/lib/programs/offers";
import { resolveProgramCheckoutQuote } from "@/lib/billing/portal-pricing";
import { prisma } from "@/lib/prisma";
import { getOrCreateStripeCustomer } from "@/lib/portal/stripe-customer";
import {
  hasProcessedPortalPayment,
  recordPortalPaymentInvoice,
} from "@/lib/portal/purchase-invoice";
import { enqueuePortalPurchaseTriage } from "@/lib/portal/triage-enqueue";
import { periodLabel } from "@/lib/billing/included-care-dates";
import {
  getIncludedCarePolicy,
  includedCareAvailableFor,
  reserveIncludedCareProgram,
} from "@/lib/billing/included-care";
import { schedulePrepaidProgramRenewal } from "@/lib/billing/program-care-subscription";

export type PortalProgramCheckoutIntentInput = {
  userId: string;
  programKey: string;
  billingTerm: ProgramBillingTerm;
  planTier?: "CORE" | "PRECISION" | null;
  answers?: Record<string, unknown>;
  intent?: string;
  /** Customer that already holds the membership card. */
  customerId?: string;
};

export async function createPortalProgramPaymentIntent(input: PortalProgramCheckoutIntentInput) {
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe is not configured");

  const programKey = normalizeProgramKey(input.programKey);
  if (!programKey) throw new Error("Unknown program");
  if (!isProgramBillingTerm(input.billingTerm)) {
    throw new Error("Invalid billing term");
  }

  const quote = await resolveProgramCheckoutQuote(programKey, input.billingTerm, null);
  if (await includedCareAvailableFor(input.userId, programKey)) {
    const reserved = await reserveIncludedCareProgram({
      userId: input.userId,
      programKey,
      billingTerm: input.billingTerm,
    });
    if (reserved.reserved) {
      const label = PROGRAM_LABELS[programKey];
      const policy = await getIncludedCarePolicy();
      return {
        includedCare: true as const,
        clientSecret: null,
        paymentIntentId: null,
        amountAud: 0,
        programKey,
        billingTerm: input.billingTerm,
        planTier: null,
        label,
        priceLabel: "Included with membership",
        dueTodayLabel: "No charge today",
        recurringLabel: `Program fee starts ${policy.includedDays} days after your doctor approves ${label}. The card is charged ${policy.chargeLeadDays} days before that.`,
        savingsLabel: quote.savingsLabel,
        includesConsultation: true,
      };
    }
  }

  const { customerId, user } = input.customerId
    ? {
        customerId: input.customerId,
        user: await prisma.user.findUnique({
          where: { id: input.userId },
          select: { id: true, email: true, firstName: true, lastName: true },
        }),
      }
    : await getOrCreateStripeCustomer(input.userId);
  if (!user) throw new Error("User not found");
  const label = PROGRAM_LABELS[programKey];
  const isAnnual = input.billingTerm === "12m";

  const paymentIntent = await stripe.paymentIntents.create({
    amount: quote.firstMonth.amountCents,
    currency: "aud",
    customer: customerId,
    setup_future_usage: "off_session",
    payment_method_types: ["card"],
    metadata: {
      source: "portal_upsell",
      userId: user.id,
      customerEmail: user.email,
      programKey,
      billingTerm: input.billingTerm,
      planTier: "",
      intent: input.intent ?? "program_subscription",
      priceLabel: quote.priceLabel,
      firstMonthBillingPriceId: quote.firstMonth.id,
      recurringBillingPriceId: quote.recurring.id,
      savingsLabel: quote.savingsLabel ?? "",
    },
    description: isAnnual
      ? `${label}, annual care (save 10%, includes consultation)`
      : `${label}, first billing period (includes consultation)`,
  });

  if (!paymentIntent.client_secret) {
    throw new Error("Could not create payment");
  }

  return {
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    amountAud: quote.dueTodayAud,
    programKey,
    billingTerm: input.billingTerm,
    planTier: null,
    label,
    priceLabel: quote.priceLabel,
    dueTodayLabel: quote.dueTodayLabel,
    recurringLabel: quote.recurringLabel,
    savingsLabel: quote.savingsLabel,
    includesConsultation: true,
  };
}

export async function activatePortalProgramPurchase(params: {
  userId: string;
  programKey: string;
  paymentIntentId: string;
  amountAud: number;
  priceLabel: string;
  billingTerm?: string;
  recurringBillingPriceId?: string;
  customerId?: string;
  planTier?: string;
}) {
  const programKey = normalizeProgramKey(params.programKey) as ProgramKey | null;
  if (!programKey) throw new Error("Unknown program");

  if (await hasProcessedPortalPayment(params.paymentIntentId)) {
    return { alreadyProcessed: true as const, programKey };
  }

  const label = PROGRAM_LABELS[programKey];
  const essentialSlug = PROGRAM_TO_ESSENTIAL_SLUG[programKey];
  const termNote = params.billingTerm ? ` · ${params.billingTerm}` : "";

  await grantEntitlement({
    userId: params.userId,
    type: "PROGRAM",
    key: programKey,
    status: "ACTIVE",
    source: "PORTAL_PURCHASE",
    notes: `Subscription in-portal: ${label} (${params.priceLabel}${termNote}). PI ${params.paymentIntentId}`,
  });

  await grantEntitlement({
    userId: params.userId,
    type: "SCOPE",
    key: "PROGRAM_ESSENTIAL",
    status: "ACTIVE",
    source: "PORTAL_PURCHASE",
    notes: `Program essential biomarkers (${essentialSlug}) via ${label} subscription.`,
  });

  await recordPortalPaymentInvoice({
    userId: params.userId,
    paymentIntentId: params.paymentIntentId,
    amountAud: params.amountAud,
    description: `${label}, ${periodLabel(params.billingTerm)}`,
  });

  if (params.recurringBillingPriceId && params.customerId) {
    await schedulePrepaidProgramRenewal({
      userId: params.userId,
      customerId: params.customerId,
      programKey,
      recurringBillingPriceId: params.recurringBillingPriceId,
      billingTerm: params.billingTerm,
    }).catch((err) => console.error("[portal] schedule recurring failed:", err));
  }

  await enqueuePortalPurchaseTriage({
    source: "portal_upsell",
    userId: params.userId,
    paymentIntentId: params.paymentIntentId,
    programKey,
    priceLabel: params.priceLabel,
    label: `${label} (${params.priceLabel})`,
  });

  return { alreadyProcessed: false as const, programKey };
}

export type SavedCardSummary = {
  brand: string;
  last4: string;
};

/** Card saved on the Stripe customer from the membership subscription. */
export async function lookupSavedMembershipCard(userId: string): Promise<SavedCardSummary | null> {
  const located = await locateSavedCard(userId);
  if (!located) return null;
  return { brand: located.brand, last4: located.last4 };
}

/**
 * Charge the card already saved on the membership. Returns the payment intent
 * when Stripe needs the member to authenticate that same card.
 */
export async function payProgramWithSavedCard(input: PortalProgramCheckoutIntentInput) {
  const located = await locateSavedCard(input.userId);
  const programKey = normalizeProgramKey(input.programKey);
  if (!located && programKey && (await includedCareAvailableFor(input.userId, programKey))) {
    const included = await createPortalProgramPaymentIntent(input);
    if ("includedCare" in included && included.includedCare) {
      return { ...included, charged: false as const, card: null, needsAuthentication: false as const };
    }
  }
  if (!located) {
    throw new Error("No card is saved from your membership yet.");
  }

  const created = await createPortalProgramPaymentIntent({
    ...input,
    customerId: located.customerId,
  });
  if ("includedCare" in created && created.includedCare) {
    return { ...created, charged: false as const, card: null, needsAuthentication: false as const };
  }

  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe is not configured");
  const paymentIntentId = created.paymentIntentId;
  if (!paymentIntentId) throw new Error("Could not create payment");
  const methodId = located.paymentMethodId;
  const card: SavedCardSummary = { brand: located.brand, last4: located.last4 };
  if (!located.alreadyDefault) {
    await stripe.customers
      .update(located.customerId, { invoice_settings: { default_payment_method: methodId } })
      .catch(() => undefined);
  }

  try {
    const confirmed = await stripe.paymentIntents.confirm(paymentIntentId, {
      payment_method: methodId,
      off_session: true,
    });
    return {
      ...created,
      charged: confirmed.status === "succeeded",
      needsAuthentication: confirmed.status === "requires_action",
      status: confirmed.status,
      card,
    };
  } catch (error) {
    const intent = stripeIntentFromError(error);
    if (intent?.status === "requires_action" && intent.client_secret) {
      return {
        ...created,
        clientSecret: intent.client_secret,
        paymentIntentId: intent.id,
        charged: false as const,
        needsAuthentication: true as const,
        status: intent.status,
        card,
      };
    }
    const message = error instanceof Error ? error.message : "The saved card could not be charged";
    throw new Error(message);
  }
}

async function locateSavedCard(userId: string): Promise<{
  customerId: string;
  paymentMethodId: string;
  brand: string;
  last4: string;
  alreadyDefault: boolean;
} | null> {
  const stripe = getStripe();
  if (!stripe) return null;

  const [user, membership, programs] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true } }),
    prisma.membershipSubscription.findUnique({
      where: { userId },
      select: { stripeCustomerId: true, stripeSubscriptionId: true },
    }),
    prisma.memberSubscription.findMany({
      where: { userId },
      select: { stripeCustomerId: true, stripeSubscriptionId: true },
    }),
  ]);

  const customerIds: string[] = [];
  const push = (id?: string | null) => {
    if (id && !customerIds.includes(id)) customerIds.push(id);
  };
  push(membership?.stripeCustomerId);
  for (const row of programs) push(row.stripeCustomerId);

  const subscriptionIds = [
    membership?.stripeSubscriptionId,
    ...programs.map((row) => row.stripeSubscriptionId),
  ].filter((id): id is string => Boolean(id));
  for (const subscriptionId of subscriptionIds) {
    try {
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
      push(customerId);
      const method = subscription.default_payment_method;
      const methodId = typeof method === "string" ? method : method?.id;
      if (customerId && methodId) {
        const summary = await cardSummary(stripe, methodId);
        if (summary) return { customerId, paymentMethodId: methodId, ...summary, alreadyDefault: false };
      }
    } catch {
      // A stored subscription from another Stripe mode is ignored.
    }
  }

  if (user?.email) {
    const listed = await stripe.customers.list({ email: user.email, limit: 10 });
    for (const customer of listed.data) push(customer.id);
  }

  for (const customerId of customerIds) {
    const found = await paymentMethodOnCustomer(stripe, customerId);
    if (!found) continue;
    const summary = await cardSummary(stripe, found.id);
    if (summary) {
      return { customerId, paymentMethodId: found.id, ...summary, alreadyDefault: found.alreadyDefault };
    }
  }
  return null;
}

async function paymentMethodOnCustomer(
  stripe: Stripe,
  customerId: string
): Promise<{ id: string; alreadyDefault: boolean } | null> {
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted) return null;
  const preferred = customer.invoice_settings?.default_payment_method;
  const preferredId = typeof preferred === "string" ? preferred : preferred?.id;
  if (preferredId) return { id: preferredId, alreadyDefault: true };
  const listed = await stripe.paymentMethods.list({ customer: customerId, type: "card", limit: 1 });
  const id = listed.data[0]?.id;
  return id ? { id, alreadyDefault: false } : null;
}

async function cardSummary(stripe: Stripe, paymentMethodId: string): Promise<{ brand: string; last4: string } | null> {
  const method = await stripe.paymentMethods.retrieve(paymentMethodId);
  if (!method.card?.last4) return null;
  return { brand: method.card.brand || "card", last4: method.card.last4 };
}

function stripeIntentFromError(error: unknown): Stripe.PaymentIntent | null {
  if (!error || typeof error !== "object" || !("payment_intent" in error)) return null;
  const intent = (error as { payment_intent?: Stripe.PaymentIntent }).payment_intent;
  return intent?.id ? intent : null;
}

export type MembershipCardCharge = {
  charged: boolean;
  needsAuthentication: boolean;
  paymentIntentId: string;
  clientSecret: string | null;
  status: string;
  card: SavedCardSummary;
};

/** Charge the membership card a fixed amount. Used for one-off services. */
export async function chargeMembershipCard(input: {
  userId: string;
  amountCents: number;
  description: string;
  metadata: Record<string, string>;
}): Promise<MembershipCardCharge> {
  if (!Number.isInteger(input.amountCents) || input.amountCents < 100) {
    throw new Error("That amount cannot be charged");
  }
  const located = await locateSavedCard(input.userId);
  if (!located) throw new Error("No card is saved from your membership yet.");
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe is not configured");

  let intent: Stripe.PaymentIntent;
  try {
    intent = await stripe.paymentIntents.create({
      amount: input.amountCents,
      currency: "aud",
      customer: located.customerId,
      payment_method: located.paymentMethodId,
      confirm: true,
      off_session: true,
      description: input.description,
      metadata: input.metadata,
    });
  } catch (error) {
    const failed = stripeIntentFromError(error);
    if (failed?.status === "requires_action" && failed.client_secret) {
      return {
        charged: false,
        needsAuthentication: true,
        paymentIntentId: failed.id,
        clientSecret: failed.client_secret,
        status: failed.status,
        card: { brand: located.brand, last4: located.last4 },
      };
    }
    const message = error instanceof Error ? error.message : "The saved card could not be charged";
    throw new Error(message);
  }

  return {
    charged: intent.status === "succeeded",
    needsAuthentication: intent.status === "requires_action",
    paymentIntentId: intent.id,
    clientSecret: intent.client_secret,
    status: intent.status,
    card: { brand: located.brand, last4: located.last4 },
  };
}

export async function confirmPortalProgramPayment(params: {
  userId: string;
  paymentIntentId: string;
}) {
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe is not configured");

  const pi = await stripe.paymentIntents.retrieve(params.paymentIntentId);
  if (pi.metadata?.userId !== params.userId) {
    throw new Error("Payment does not belong to this member");
  }
  if (pi.metadata?.source !== "portal_upsell") {
    throw new Error("Invalid payment type");
  }
  if (pi.status !== "succeeded") {
    throw new Error("Payment has not succeeded yet");
  }

  const programKey = pi.metadata.programKey;
  if (!programKey) throw new Error("Missing program on payment");

  return activatePortalProgramPurchase({
    userId: params.userId,
    programKey,
    paymentIntentId: pi.id,
    amountAud: pi.amount_received / 100,
    priceLabel: pi.metadata.priceLabel ?? "",
    billingTerm: pi.metadata.billingTerm,
    recurringBillingPriceId: pi.metadata.recurringBillingPriceId,
    customerId: (pi.customer as string) || undefined,
    planTier: pi.metadata.planTier || undefined,
  });
}
