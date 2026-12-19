import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import {
  expandPurchasedServiceIds,
  quoteServices,
  formatServicePrice,
} from "@/lib/portal/service-catalogue";
import { chargeMembershipCard } from "@/lib/portal/program-purchase";
import { hasProcessedPortalPayment, recordPortalPaymentInvoice } from "@/lib/portal/purchase-invoice";
import { ensureDexaFulfilmentAfterPurchase } from "@/lib/dexa/fulfilment";
import { ensureVo2FulfilmentAfterPurchase } from "@/lib/vo2/fulfilment";
import { ensurePackageFulfilmentAfterPurchase } from "@/lib/portal/package-fulfilment";

const SOURCE = "portal_service";

function parseServiceIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

async function memberVirginActive(userId: string): Promise<boolean> {
  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: { virginActiveMember: true },
  });
  return Boolean(member?.virginActiveMember);
}

async function fulfilPaidServices(userId: string, serviceIds: readonly string[]) {
  const expanded = expandPurchasedServiceIds(serviceIds);
  await ensurePackageFulfilmentAfterPurchase({ userId, serviceIds });
  await ensureDexaFulfilmentAfterPurchase({ userId, serviceIds: expanded });
  await ensureVo2FulfilmentAfterPurchase({ userId, serviceIds: expanded });
}

export async function payServicesWithSavedCard(input: { userId: string; serviceIds: string[] }) {
  const virginActiveMember = await memberVirginActive(input.userId);
  const quote = quoteServices(input.serviceIds, { virginActiveMember });
  if (!quote) throw new Error("Choose a service to purchase");

  const serviceIds = quote.services.map((service) => service.id);
  const charge = await chargeMembershipCard({
    userId: input.userId,
    amountCents: quote.amountCents,
    description: quote.description,
    metadata: {
      source: SOURCE,
      userId: input.userId,
      serviceIds: serviceIds.join(","),
      priceLabel: formatServicePrice(quote.amountAud),
      virginActiveMember: virginActiveMember ? "true" : "false",
    },
  });

  if (charge.charged) {
    await recordPortalPaymentInvoice({
      userId: input.userId,
      paymentIntentId: charge.paymentIntentId,
      amountAud: quote.amountAud,
      description: quote.description,
      paymentMethod: `${charge.card.brand} ${charge.card.last4}`,
    });
    await fulfilPaidServices(input.userId, serviceIds);
  }

  return {
    ...charge,
    amountAud: quote.amountAud,
    priceLabel: formatServicePrice(quote.amountAud),
    description: quote.description,
  };
}

/** After the bank confirms the card, record the paid invoice once. */
export async function confirmServicePayment(input: { userId: string; paymentIntentId: string }) {
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe is not configured");
  const intent = await stripe.paymentIntents.retrieve(input.paymentIntentId);
  if (intent.metadata?.userId !== input.userId || intent.metadata?.source !== SOURCE) {
    throw new Error("Payment does not belong to this member");
  }
  if (intent.status !== "succeeded") throw new Error("Payment has not succeeded yet");
  if (await hasProcessedPortalPayment(intent.id)) {
    return { alreadyProcessed: true, priceLabel: intent.metadata.priceLabel ?? "" };
  }
  const amountAud = intent.amount_received / 100;
  await recordPortalPaymentInvoice({
    userId: input.userId,
    paymentIntentId: intent.id,
    amountAud,
    description: intent.description || "Service",
    paymentMethod: null,
  });
  const serviceIds = parseServiceIds(intent.metadata.serviceIds);
  await fulfilPaidServices(input.userId, serviceIds);
  return { alreadyProcessed: false, priceLabel: formatServicePrice(amountAud) };
}
