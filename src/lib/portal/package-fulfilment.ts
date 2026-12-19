import { prisma } from "@/lib/prisma";
import { grantEntitlement, syncEntitlementsFromSignals } from "@/lib/membership/entitlement-service";
import {
  HEALTH_CHECK_SERVICE_ID,
  SANATIVE_360_SERVICE_ID,
} from "@/lib/portal/service-catalogue";

const PACKAGE_ACCESS_MONTHS = 12;

function packageAccessExpiry(from = new Date()): Date {
  const expires = new Date(from);
  expires.setMonth(expires.getMonth() + PACKAGE_ACCESS_MONTHS);
  return expires;
}

function serviceIdsIncludeHealthCheck(serviceIds: readonly string[]): boolean {
  return serviceIds.some(
    (id) => id === HEALTH_CHECK_SERVICE_ID || id === SANATIVE_360_SERVICE_ID
  );
}

/** After a paid Health Check or Sanative 360 purchase, open 12-month portal access. */
export async function ensurePackageFulfilmentAfterPurchase(input: {
  userId: string;
  serviceIds: readonly string[];
}): Promise<void> {
  if (!serviceIdsIncludeHealthCheck(input.serviceIds)) return;

  const expiresAt = packageAccessExpiry();
  const packageName = input.serviceIds.includes(SANATIVE_360_SERVICE_ID)
    ? "Sanative 360"
    : "Sanative Health Check";

  await grantEntitlement({
    userId: input.userId,
    type: "SCOPE",
    key: "MEMBERSHIP",
    status: "ACTIVE",
    source: "PORTAL_PURCHASE",
    expiresAt,
    notes: `${packageName}: 12-month portal access`,
  });

  if (input.serviceIds.includes(SANATIVE_360_SERVICE_ID)) {
    await grantEntitlement({
      userId: input.userId,
      type: "SCOPE",
      key: "COMPLETE_HEALTH",
      status: "ACTIVE",
      source: "PORTAL_PURCHASE",
      expiresAt,
      notes: "Sanative 360: complete health and performance",
    });
  }

  await prisma.user.update({
    where: { id: input.userId },
    data: {
      memberStatus: "MEMBER",
      subscriptionStatus: "ACTIVE",
    },
  });

  await syncEntitlementsFromSignals(input.userId);
}
