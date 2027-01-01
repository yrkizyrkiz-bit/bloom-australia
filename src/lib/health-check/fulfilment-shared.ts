import { MEMBER_ROUTES } from "@/lib/portal/navigation";
import { testedAtUtcDayKey } from "@/lib/biomarkers/panel-scoped";
import {
  HEALTH_CHECK_SERVICE_ID,
  isSanative360PackageId,
} from "@/lib/portal/service-catalogue";
import type { HealthCheckMembershipAction } from "@/lib/portal/health-check-membership-shared";

export const HEALTH_CHECK_RECORD_HREF = MEMBER_ROUTES.healthCheckRecord;

export function healthCheckRecordHref(healthCheckId?: string | null): string {
  const id = healthCheckId?.trim();
  if (!id) return HEALTH_CHECK_RECORD_HREF;
  return `${HEALTH_CHECK_RECORD_HREF}?id=${encodeURIComponent(id)}`;
}

export function healthCheckResultsHref(resultDateKey?: string | null): string | null {
  const key = resultDateKey?.trim();
  if (!key) return null;
  return `${MEMBER_ROUTES.records}/${encodeURIComponent(key)}`;
}

export function healthCheckDoctorReportHref(
  healthCheckId?: string | null,
  resultDateKey?: string | null
): string {
  const id = healthCheckId?.trim();
  if (id) return `${MEMBER_ROUTES.wholeHealth}?healthCheck=${encodeURIComponent(id)}`;
  const key = resultDateKey?.trim();
  if (!key) return MEMBER_ROUTES.wholeHealth;
  return `${MEMBER_ROUTES.wholeHealth}?date=${encodeURIComponent(key)}`;
}

export function serviceIdsIncludeHealthCheck(serviceIds: readonly string[]): boolean {
  return serviceIds.some(
    (id) => id === HEALTH_CHECK_SERVICE_ID || isSanative360PackageId(id)
  );
}

export type HealthCheckCycleRef = {
  id: string;
  purchasedAt: Date | string;
  resultDateKey?: string | null;
};

function timeValue(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * A dated blood test belongs to the latest Health Check purchased on or before
 * that test day. Later purchases start a new cycle and do not take earlier results.
 */
export function healthCheckIdForResult(
  testedAt: Date | string | null | undefined,
  checks: readonly HealthCheckCycleRef[]
): string | null {
  const testTime = timeValue(testedAt);
  const testDay = testedAtUtcDayKey(testedAt);
  if (testTime == null || !testDay) return null;

  const eligible = checks
    .filter((check) => {
      const purchased = timeValue(check.purchasedAt);
      if (purchased == null) return false;
      const purchaseDay = testedAtUtcDayKey(check.purchasedAt);
      return purchased <= testTime || purchaseDay === testDay;
    })
    .sort((a, b) => (timeValue(b.purchasedAt) ?? 0) - (timeValue(a.purchasedAt) ?? 0));

  return eligible[0]?.id ?? null;
}

export type HealthCheckRecordStep = {
  id: string;
  stepType: string;
  title: string;
  state: string;
  note: string | null;
  actionLabel: string;
  href: string | null;
};

export type HealthCheckRecordSummary = {
  id: string;
  purchasedAt: string;
  action: HealthCheckMembershipAction | string;
  packageName: string;
  resultDateKey: string | null;
  testedAt: string | null;
  resultsHref: string | null;
  doctorReportHref: string | null;
  doctorReportReady: boolean;
  current: boolean;
  recordHref: string;
};

export type HealthCheckRecordStatus = {
  purchased: boolean;
  currentId: string | null;
  record: HealthCheckRecordSummary | null;
  records: HealthCheckRecordSummary[];
  steps: HealthCheckRecordStep[];
  currentStepTitle: string | null;
  resultsReady: boolean;
  doctorReportReady: boolean;
  resultsHref: string | null;
  doctorReportHref: string | null;
  journeyHref: string;
  recordHref: string;
  title: string;
};
