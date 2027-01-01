import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import {
  expandPurchasedServiceIds,
  quoteServices,
  formatServicePrice,
  HEALTH_CHECK_SERVICE_ID,
  SANATIVE_360_PLUS_SERVICE_ID,
  SANATIVE_360_SERVICE_ID,
} from "@/lib/portal/service-catalogue";
import { chargeMembershipCard } from "@/lib/portal/program-purchase";
import { hasProcessedPortalPayment, recordPortalPaymentInvoice } from "@/lib/portal/purchase-invoice";
import { ensureDexaFulfilmentAfterPurchase } from "@/lib/dexa/fulfilment";
import { ensureVo2FulfilmentAfterPurchase } from "@/lib/vo2/fulfilment";
import {
  ensureDoctorConsultFulfilmentAfterPurchase,
  ensureNutritionConsultFulfilmentAfterPurchase,
} from "@/lib/portal/consult-fulfilment";
import { ensureHealthCheckRecordAfterPurchase } from "@/lib/health-check/fulfilment";
import { ensurePackageFulfilmentAfterPurchase } from "@/lib/portal/package-fulfilment";
import { recordPlanPurchase } from "@/lib/portal/plan-level-service";
import { upgradeInvoiceDescription } from "@/lib/portal/plan-upgrade";
import {
  fulfilPlanUpgrade,
  parseUpgradeFromTier,
  quotePlanPurchaseFor,
  upgradeTargetFromServiceIds,
} from "@/lib/portal/plan-upgrade-service";
import {
  getHealthCheckMembershipStatus,
  healthCheckInvoiceDescription,
} from "@/lib/portal/health-check-membership";
import type { HealthCheckMembershipAction } from "@/lib/portal/health-check-membership-shared";
import {
  markActionPlanServicesPaid,
  syncPaidActionPlanServicesFromInvoices,
  unpaidActionPlanServiceIds,
} from "@/lib/portal/action-plan-paid";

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
  healthCheckAction?: HealthCheckMembershipAction,
  paymentIntentId?: string | null
) {
  const expanded = expandPurchasedServiceIds(serviceIds);
  await ensurePackageFulfilmentAfterPurchase({ userId, serviceIds, healthCheckAction });
  // Plan level is a record beside fulfilment. A failure here must never stop a paid purchase.
  await recordPlanPurchase({ userId, serviceIds, healthCheckAction, paymentIntentId }).catch((error) => {
    console.error("[service-purchase] plan level was not recorded", error);
  });
  await ensureHealthCheckRecordAfterPurchase({
    userId,
    serviceIds,
    healthCheckAction,
    packageName: serviceIds.includes(SANATIVE_360_PLUS_SERVICE_ID)
      ? "Sanative 360 plus"
      : serviceIds.includes(SANATIVE_360_SERVICE_ID)
        ? "Sanative 360"
        : "Sanative Health Check",
  });
  await ensureDexaFulfilmentAfterPurchase({ userId, serviceIds: expanded });
  await ensureVo2FulfilmentAfterPurchase({ userId, serviceIds: expanded });
  await ensureDoctorConsultFulfilmentAfterPurchase({ userId, serviceIds: expanded });
  await ensureNutritionConsultFulfilmentAfterPurchase({ userId, serviceIds: expanded });
  await markActionPlanServicesPaid(userId, expanded);
}

async function chargeableServiceIds(userId: string, serviceIds: readonly string[]): Promise<string[]> {
  const planSteps = await prisma.careJourneyStep.findMany({
    where: { journey: { userId }, lane: "LIVE", stepType: "ACTION_PLAN" },
    select: { serviceIds: true },
  });
  const planIds = planSteps.flatMap((step) => step.serviceIds);
  const paid = await syncPaidActionPlanServicesFromInvoices(userId, planIds);
  const blocked = paid.filter((id) => planIds.includes(id));
  return unpaidActionPlanServiceIds(serviceIds, blocked);
}

export async function payServicesWithSavedCard(input: { userId: string; serviceIds: string[] }) {
  const unpaidIds = await chargeableServiceIds(input.userId, input.serviceIds);
  if (unpaidIds.length === 0) {
    return {
      charged: false,
      alreadyPaid: true as const,
      needsAuthentication: false,
      clientSecret: null,
      paymentIntentId: null,
      card: null,
      amountAud: 0,
      priceLabel: "",
      description: "Already paid",
    };
  }

  const virginActiveMember = await memberVirginActive(input.userId);
  const quote = quoteServices(unpaidIds, { virginActiveMember });
  if (!quote) throw new Error("Choose a service to purchase");

  const serviceIds = quote.services.map((service) => service.id);
  const healthCheckAction = await resolveHealthCheckAction(input.userId, serviceIds);

  // A member who already holds a lower package pays the difference and keeps their end date.
  // If the price cannot be worked out this throws, and nothing is charged.
  const planQuote = await quotePlanPurchaseFor(input.userId, serviceIds);
  const upgrade = planQuote?.kind === "upgrade" ? planQuote : null;
  const amountAud = upgrade ? upgrade.amountAud : quote.amountAud;

  const description = upgrade
    ? upgradeInvoiceDescription(upgrade)
    : healthCheckAction
      ? healthCheckInvoiceDescription(healthCheckAction)
      : quote.description;
  const charge = await chargeMembershipCard({
    userId: input.userId,
    amountCents: amountAud * 100,
    description,
    metadata: {
      source: SOURCE,
      userId: input.userId,
      serviceIds: serviceIds.join(","),
      priceLabel: formatServicePrice(amountAud),
      virginActiveMember: virginActiveMember ? "true" : "false",
      ...(healthCheckAction ? { healthCheckAction } : {}),
      ...(upgrade ? { planUpgrade: "true", upgradeFromTier: upgrade.fromTier } : {}),
    },
  });

  if (charge.charged) {
    await recordPortalPaymentInvoice({
      userId: input.userId,
      paymentIntentId: charge.paymentIntentId,
      amountAud,
      description,
      paymentMethod: `${charge.card.brand} ${charge.card.last4}`,
    });
    if (upgrade) {
      await fulfilPlanUpgrade({
        userId: input.userId,
        tier: upgrade.tier,
        fromTier: upgrade.fromTier,
        paymentIntentId: charge.paymentIntentId,
      });
    } else {
      await fulfilPaidServices(input.userId, serviceIds, healthCheckAction, charge.paymentIntentId);
    }
  }

  return {
    ...charge,
    alreadyPaid: false as const,
    amountAud,
    priceLabel: formatServicePrice(amountAud),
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
    await markActionPlanServicesPaid(input.userId, parseServiceIds(intent.metadata.serviceIds));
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
  // An upgrade confirmed by the bank is fulfilled as an upgrade: no new period, no new blood-test cycle.
  const upgradeTier = intent.metadata.planUpgrade === "true" ? upgradeTargetFromServiceIds(serviceIds) : null;
  if (upgradeTier) {
    await fulfilPlanUpgrade({
      userId: input.userId,
      tier: upgradeTier,
      fromTier: parseUpgradeFromTier(intent.metadata.upgradeFromTier),
      paymentIntentId: intent.id,
    });
    return { alreadyProcessed: false, priceLabel: formatServicePrice(amountAud) };
  }
  await fulfilPaidServices(input.userId, serviceIds, healthCheckAction, intent.id);
  return { alreadyProcessed: false, priceLabel: formatServicePrice(amountAud) };
}
