import { prisma } from "@/lib/prisma";
import { grantEntitlement, syncEntitlementsFromSignals } from "@/lib/membership/entitlement-service";
import {
  HEALTH_CHECK_SERVICE_ID,
  servicePriceAud,
  serviceById,
} from "@/lib/portal/service-catalogue";
import {
  SANATIVE_MEMBERSHIP_PRODUCT_SLUG,
  getSanativeMembershipPricing,
} from "@/lib/portal/sanative-membership";
import {
  addCalendarMonths,
  healthCheckActionLabel,
  healthCheckMembershipAction,
  isHealthCheckRenewalWindow,
  type HealthCheckMembershipAction,
  type HealthCheckMembershipStatus,
} from "@/lib/portal/health-check-membership-shared";

export type { HealthCheckMembershipAction, HealthCheckMembershipStatus };

const PACKAGE_ACCESS_MONTHS = 12;
const RETEST_MARKER = "health-check-retest";

function laterDate(a: Date | null | undefined, b: Date | null | undefined): Date | null {
  if (a && b) return a.getTime() >= b.getTime() ? a : b;
  return a ?? b ?? null;
}

export async function getHealthCheckMembershipStatus(
  userId: string,
  now = new Date()
): Promise<HealthCheckMembershipStatus> {
  const [user, entitlement, subscription] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { virginActiveMember: true, memberStatus: true, subscriptionStatus: true },
    }),
    prisma.entitlement.findFirst({
      where: { userId, type: "SCOPE", key: "MEMBERSHIP" },
      select: { status: true, expiresAt: true },
    }),
    prisma.memberSubscription.findFirst({
      where: { userId, product: { slug: SANATIVE_MEMBERSHIP_PRODUCT_SLUG } },
      select: { status: true, currentPeriodEnd: true },
      orderBy: { currentPeriodEnd: "desc" },
    }),
  ]);

  const entitlementActive =
    entitlement?.status === "ACTIVE" && (!entitlement.expiresAt || entitlement.expiresAt.getTime() > now.getTime());
  const subscriptionActive =
    subscription?.status === "ACTIVE" &&
    (!subscription.currentPeriodEnd || subscription.currentPeriodEnd.getTime() > now.getTime());
  const owned = Boolean(entitlementActive || subscriptionActive);
  const previouslyOwned = Boolean(entitlement || subscription);
  const periodEnd = laterDate(subscription?.currentPeriodEnd ?? null, entitlement?.expiresAt ?? null);
  const action = healthCheckMembershipAction({ owned, previouslyOwned, periodEnd, now });
  const virginActiveMember = Boolean(user?.virginActiveMember);
  const service = serviceById(HEALTH_CHECK_SERVICE_ID);

  return {
    owned,
    action,
    actionLabel: healthCheckActionLabel(action),
    periodEnd: periodEnd?.toISOString() ?? null,
    renewPrompt: action === "renew" && (owned || previouslyOwned),
    ...(service ? { priceAud: servicePriceAud(service, virginActiveMember) } : {}),
  };
}

async function upsertMembershipPeriod(input: {
  userId: string;
  periodStart: Date;
  periodEnd: Date;
}): Promise<void> {
  const pricing = await getSanativeMembershipPricing();
  if (pricing.productId) {
    await prisma.memberSubscription.upsert({
      where: { userId_productId: { userId: input.userId, productId: pricing.productId } },
      update: {
        billingPriceId: pricing.billingPriceId,
        status: "ACTIVE",
        currentPeriodStart: input.periodStart,
        currentPeriodEnd: input.periodEnd,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        activatedAt: input.periodStart,
      },
      create: {
        userId: input.userId,
        productId: pricing.productId,
        billingPriceId: pricing.billingPriceId,
        status: "ACTIVE",
        currentPeriodStart: input.periodStart,
        currentPeriodEnd: input.periodEnd,
        activatedAt: input.periodStart,
      },
    });
  }

  await prisma.membershipSubscription.upsert({
    where: { userId: input.userId },
    update: {
      status: "ACTIVE",
      startDate: input.periodStart,
      currentPeriodEnd: input.periodEnd,
      amount: pricing.amountAud,
      currency: "AUD",
      billingCycle: "yearly",
      planName: pricing.productName,
      cancelledAt: null,
    },
    create: {
      userId: input.userId,
      status: "ACTIVE",
      startDate: input.periodStart,
      currentPeriodEnd: input.periodEnd,
      amount: pricing.amountAud,
      currency: "AUD",
      billingCycle: "yearly",
      planName: pricing.productName,
    },
  });
}

export async function fulfilHealthCheckMembershipPurchase(input: {
  userId: string;
  action: HealthCheckMembershipAction;
  packageName?: string;
}): Promise<void> {
  const now = new Date();
  const status = await getHealthCheckMembershipStatus(input.userId, now);
  const currentEnd = status.periodEnd ? new Date(status.periodEnd) : null;

  if (input.action === "retest") {
    await arrangeHealthCheckRetest(input.userId);
    return;
  }

  const periodStart =
    input.action === "renew" && currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : now;
  const periodEnd = addCalendarMonths(periodStart, PACKAGE_ACCESS_MONTHS);
  const packageName = input.packageName ?? "Sanative Health Check";

  await grantEntitlement({
    userId: input.userId,
    type: "SCOPE",
    key: "MEMBERSHIP",
    status: "ACTIVE",
    source: "PORTAL_PURCHASE",
    expiresAt: periodEnd,
    notes: `${packageName}: 12-month portal access`,
  });

  await prisma.user.update({
    where: { id: input.userId },
    data: {
      memberStatus: "MEMBER",
      subscriptionStatus: "ACTIVE",
      subscriptionTier: "membership",
    },
  });

  await upsertMembershipPeriod({ userId: input.userId, periodStart, periodEnd });
  await syncEntitlementsFromSignals(input.userId);
}

export async function arrangeHealthCheckRetest(userId: string): Promise<void> {
  const existing = await prisma.reminder.findFirst({
    where: {
      userId,
      isActive: true,
      isCompleted: false,
      description: { contains: RETEST_MARKER },
    },
    select: { id: true },
  });
  if (existing) return;

  const dueDate = new Date();
  dueDate.setUTCHours(12, 0, 0, 0);

  await prisma.reminder.create({
    data: {
      userId,
      type: "TEST",
      title: "Book your health check retest",
      description: `Your care team will arrange a repeat blood draw.\n${RETEST_MARKER}`,
      dueDate,
      frequency: "ONCE",
      isCompleted: false,
      isActive: true,
    },
  });

  await prisma.notification.create({
    data: {
      userId,
      type: "INFO",
      title: "Health check retest booked with your care team",
      message: "Your care team will arrange the repeat blood draw.",
      category: "APPOINTMENT",
      actionUrl: "/dashboard/services/health-check",
    },
  });

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { assignedCarePartnerId: true, firstName: true, lastName: true },
  });
  await prisma.preTriageTask.create({
    data: {
      patientId: userId,
      assignedOwnerId: user?.assignedCarePartnerId ?? null,
      dueDate: new Date(Date.now() + 48 * 60 * 60 * 1000),
      status: "PENDING",
      quizComplete: true,
      appointmentConfirmed: false,
      notes: JSON.stringify({
        source: RETEST_MARKER,
        label: "Sanative Health Check retest",
        memberName: `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim(),
      }),
    },
  });
}

export function healthCheckInvoiceDescription(action: HealthCheckMembershipAction): string {
  if (action === "retest") return "Sanative Health Check retest";
  if (action === "renew") return "Sanative Membership renewal";
  return "Sanative Health Check";
}

export { isHealthCheckRenewalWindow };
