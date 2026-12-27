import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { HEALTH_CHECK_SERVICE_ID, servicePath } from "@/lib/portal/service-catalogue";

export const HEALTH_CHECK_RENEWAL_PROMPT_MONTHS = 1;

export type HealthCheckMembershipAction = "purchase" | "retest" | "renew";

export type HealthCheckMembershipStatus = {
  owned: boolean;
  action: HealthCheckMembershipAction;
  actionLabel: string;
  periodEnd: string | null;
  renewPrompt: boolean;
  priceAud?: number;
};

export function healthCheckServiceHref(): string {
  return servicePath(HEALTH_CHECK_SERVICE_ID);
}

export function addCalendarMonths(from: Date, months: number): Date {
  const next = new Date(from);
  next.setMonth(next.getMonth() + months);
  return next;
}

export function healthCheckRenewalPromptAt(periodEnd: Date): Date {
  return addCalendarMonths(periodEnd, -HEALTH_CHECK_RENEWAL_PROMPT_MONTHS);
}

export function isHealthCheckRenewalWindow(periodEnd: Date | null, now = new Date()): boolean {
  if (!periodEnd || Number.isNaN(periodEnd.getTime())) return false;
  return now.getTime() >= healthCheckRenewalPromptAt(periodEnd).getTime();
}

export function healthCheckMembershipAction(input: {
  owned: boolean;
  previouslyOwned: boolean;
  periodEnd: Date | null;
  now?: Date;
}): HealthCheckMembershipAction {
  const now = input.now ?? new Date();
  if (input.owned) {
    return isHealthCheckRenewalWindow(input.periodEnd, now) ? "renew" : "retest";
  }
  if (input.previouslyOwned) return "renew";
  return "purchase";
}

export function healthCheckActionLabel(action: HealthCheckMembershipAction): string {
  if (action === "retest") return "Retest";
  if (action === "renew") return "Renew membership";
  return "Purchase";
}

export function healthCheckComingUpTask(status: HealthCheckMembershipStatus | null | undefined) {
  if (!status?.renewPrompt || !status.periodEnd) return null;
  const ends = new Date(status.periodEnd);
  const dateLabel = Number.isNaN(ends.getTime())
    ? null
    : ends.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
  return {
    id: "membership-renew",
    title: "Renew your Sanative membership",
    detail: dateLabel
      ? `Your membership ends on ${dateLabel}. Renew to keep your health check and portal access.`
      : "Renew to keep your health check and portal access.",
    href: healthCheckServiceHref() || MEMBER_ROUTES.services,
    actionLabel: "Renew",
  };
}
