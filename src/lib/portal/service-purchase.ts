import { getStripe } from "@/lib/stripe";
import { quoteServices, formatServicePrice } from "@/lib/portal/service-catalogue";
import { chargeMembershipCard } from "@/lib/portal/program-purchase";
import { hasProcessedPortalPayment, recordPortalPaymentInvoice } from "@/lib/portal/purchase-invoice";

const SOURCE = "portal_service";

export async function payServicesWithSavedCard(input: { userId: string; serviceIds: string[] }) {
  const quote = quoteServices(input.serviceIds);
  if (!quote) throw new Error("Choose a service to purchase");

  const charge = await chargeMembershipCard({
    userId: input.userId,
    amountCents: quote.amountCents,
    description: quote.description,
    metadata: {
      source: SOURCE,
      userId: input.userId,
      serviceIds: quote.services.map((service) => service.id).join(","),
      priceLabel: formatServicePrice(quote.amountAud),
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
  return { alreadyProcessed: false, priceLabel: formatServicePrice(amountAud) };
}
