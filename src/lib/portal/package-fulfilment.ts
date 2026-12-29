import { grantEntitlement } from "@/lib/membership/entitlement-service";
import { fulfilHealthCheckMembershipPurchase } from "@/lib/portal/health-check-membership";
import {
  HEALTH_CHECK_SERVICE_ID,
  SANATIVE_360_PLUS_SERVICE_ID,
  SANATIVE_360_SERVICE_ID,
  isSanative360PackageId,
} from "@/lib/portal/service-catalogue";
import { addCalendarMonths } from "@/lib/portal/health-check-membership-shared";

const PACKAGE_ACCESS_MONTHS = 12;

function serviceIdsIncludeHealthCheck(serviceIds: readonly string[]): boolean {
  return serviceIds.some(
    (id) => id === HEALTH_CHECK_SERVICE_ID || isSanative360PackageId(id)
  );
}

/** After a paid Health Check or Sanative 360 purchase, open 12-month portal access. */
export async function ensurePackageFulfilmentAfterPurchase(input: {
  userId: string;
  serviceIds: readonly string[];
  healthCheckAction?: "purchase" | "retest" | "renew";
}): Promise<void> {
  if (!serviceIdsIncludeHealthCheck(input.serviceIds)) return;

  const is360Plus = input.serviceIds.includes(SANATIVE_360_PLUS_SERVICE_ID);
  const is360 = is360Plus || input.serviceIds.includes(SANATIVE_360_SERVICE_ID);
  const action = is360 ? "purchase" : (input.healthCheckAction ?? "purchase");
  const packageName = is360Plus
    ? "Sanative 360 plus"
    : is360
      ? "Sanative 360"
      : "Sanative Health Check";

  await fulfilHealthCheckMembershipPurchase({
    userId: input.userId,
    action,
    packageName,
  });

  if (is360) {
    const expiresAt = addCalendarMonths(new Date(), PACKAGE_ACCESS_MONTHS);
    await grantEntitlement({
      userId: input.userId,
      type: "SCOPE",
      key: "COMPLETE_HEALTH",
      status: "ACTIVE",
      source: "PORTAL_PURCHASE",
      expiresAt,
      notes: is360Plus
        ? "Sanative 360 plus: complete health and performance"
        : "Sanative 360: complete health and performance",
    });
  }
}
