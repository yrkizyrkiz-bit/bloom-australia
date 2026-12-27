import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import {
  expandPurchasedServiceIds,
  quoteServices,
  formatServicePrice,
  HEALTH_CHECK_SERVICE_ID,
} from "@/lib/portal/service-catalogue";
import { chargeMembershipCard } from "@/lib/portal/program-purchase";
import { hasProcessedPortalPayment, recordPortalPaymentInvoice } from "@/lib/portal/purchase-invoice";
import { ensureDexaFulfilmentAfterPurchase } from "@/lib/dexa/fulfilment";
import { ensureVo2FulfilmentAfterPurchase } from "@/lib/vo2/fulfilment";
import { ensurePackageFulfilmentAfterPurchase } from "@/lib/portal/package-fulfilment";
import {
  getHealthCheckMembershipStatus,
  healthCheckInvoiceDescription,
} from "@/lib/portal/health-check-membership";
import type { HealthCheckMembershipAction } from "@/lib/portal/health-check-membership-shared";

const SOURCE = "portal_service";

function parseServiceIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

function parseHealthCheckAction(raw: string | null | undefined): HealthCheckMembershipAction | undefined {
  if (raw === "purchase" || raw === "retest" || raw === "renew") return raw;
  return undefined;
}

async function memberVirginActive(userId: string): Promise<boolean> {
  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: { virginActiveMember: true },
  });
  return Boolean(member?.virginActiveMember);
}

async function resolveHealthCheckAction(
  userId: string,
  serviceIds: readonly string[]
): Promise<HealthCheckMembershipAction | undefined> {
  if (serviceIds.length !== 1 || serviceIds[0] !== HEALTH_CHECK_SERVICE_ID) return undefined;
  const status = await getHealthCheckMembershipStatus(userId);
  return status.action;
}

async function fulfilPaidServices(
  userId: string,
  serviceIds: readonly string[],
  healthCheckAction?: HealthCheckMembershipAction
) {
  const expanded = expandPurchasedServiceIds(serviceIds);
  await ensurePackageFulfilmentAfterPurchase({ userId, serviceIds, healthCheckAction });
  await ensureDexaFulfilmentAfterPurchase({ userId, serviceIds: expanded });
  await ensureVo2FulfilmentAfterPurchase({ userId, serviceIds: expanded });
}

export async function payServicesWithSavedCard(input: { userId: string; serviceIds: string[] }) {
  const virginActiveMember = await memberVirginActive(input.userId);
  const quote = quoteServices(input.serviceIds, { virginActiveMember });
  if (!quote) throw new Error("Choose a service to purchase");

  const serviceIds = quote.services.map((service) => service.id);
  const healthCheckAction = await resolveHealthCheckAction(input.userId, serviceIds);
  const description = healthCheckAction
    ? healthCheckInvoiceDescription(healthCheckAction)
    : quote.description;
  const charge = await chargeMembershipCard({
    userId: input.userId,
    amountCents: quote.amountCents,
    description,
    metadata: {
      source: SOURCE,
      userId: input.userId,
      serviceIds: serviceIds.join(","),
      priceLabel: formatServicePrice(quote.amountAud),
      virginActiveMember: virginActiveMember ? "true" : "false",
      ...(healthCheckAction ? { healthCheckAction } : {}),
    },
  });

  if (charge.charged) {
    await recordPortalPaymentInvoice({
      userId: input.userId,
      paymentIntentId: charge.paymentIntentId,
      amountAud: quote.amountAud,
      description,
      paymentMethod: `${charge.card.brand} ${charge.card.last4}`,
    });
    await fulfilPaidServices(input.userId, serviceIds, healthCheckAction);
  }

  return {
    ...charge,
    amountAud: quote.amountAud,
    priceLabel: formatServicePrice(quote.amountAud),
    description,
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
  const serviceIds = parseServiceIds(intent.metadata.serviceIds);
  const healthCheckAction = parseHealthCheckAction(intent.metadata.healthCheckAction);
  await recordPortalPaymentInvoice({
    userId: input.userId,
    paymentIntentId: intent.id,
    amountAud,
    description: intent.description || "Service",
    paymentMethod: null,
  });
  await fulfilPaidServices(input.userId, serviceIds, healthCheckAction);
  return { alreadyProcessed: false, priceLabel: formatServicePrice(amountAud) };
}
