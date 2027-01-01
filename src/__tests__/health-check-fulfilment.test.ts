import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  healthCheckDoctorReportHref,
  healthCheckIdForResult,
  healthCheckRecordHref,
  healthCheckResultsHref,
  serviceIdsIncludeHealthCheck,
} from "@/lib/health-check/fulfilment-shared";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("health check fulfilment helpers", () => {
  it("opens a Health Check record for Health Check and 360 packages", () => {
    expect(serviceIdsIncludeHealthCheck(["health-check"])).toBe(true);
    expect(serviceIdsIncludeHealthCheck(["sanative-360"])).toBe(true);
    expect(serviceIdsIncludeHealthCheck(["sanative-360-plus"])).toBe(true);
    expect(serviceIdsIncludeHealthCheck(["dexa-scan"])).toBe(false);
  });

  it("links each dated result to the Health Check purchased for that cycle", () => {
    const checks = [
      { id: "hc-2", purchasedAt: "2026-12-01T00:00:00.000Z", resultDateKey: null },
      { id: "hc-1", purchasedAt: "2026-06-01T00:00:00.000Z", resultDateKey: "2026-06-14" },
    ];
    expect(healthCheckIdForResult("2026-06-14T00:00:00.000Z", checks)).toBe("hc-1");
    expect(healthCheckIdForResult("2026-12-10T00:00:00.000Z", checks)).toBe("hc-2");
    expect(healthCheckIdForResult("2026-05-01T00:00:00.000Z", checks)).toBeNull();
  });

  it("builds record, results, and doctor-report links for a dated test", () => {
    expect(healthCheckRecordHref("hc-1")).toBe("/dashboard/services/health-check/record?id=hc-1");
    expect(healthCheckResultsHref("2026-06-14")).toBe("/dashboard/health/records/2026-06-14");
    expect(healthCheckDoctorReportHref("hc-1", "2026-06-14")).toBe("/dashboard/reports/whole-health?healthCheck=hc-1");
    expect(healthCheckDoctorReportHref(null, "2026-06-14")).toBe("/dashboard/reports/whole-health?date=2026-06-14");
  });

  it("creates the record at purchase and shows the health-plan progress steps", () => {
    expect(read("src/lib/portal/service-purchase.ts")).toContain("ensureHealthCheckRecordAfterPurchase");
    expect(read("src/lib/health-check/fulfilment.ts")).toContain("ensurePublishedCareJourney");
    expect(read("src/components/portal/health-check/HealthCheckRecordView.tsx")).toContain("Your progress");
    expect(read("src/components/portal/health-check/HealthCheckRecordView.tsx")).toContain("status.steps");
    expect(read("src/app/api/biomarkers/results/route.ts")).toContain("attachResultsToHealthCheck");
    expect(read("src/lib/whole-health/approval.ts")).toContain("attachWholeHealthReportToHealthCheck");
    expect(read("src/lib/health-check/cycle-report.ts")).toContain("ensureHealthCheckRecordsForDatedResults");
    expect(read("src/lib/health-check/cycle-report.ts")).toContain("syncWholeHealthAfterPublishedSource");
    expect(read("src/components/dashboard/HolisticHealthReportView.tsx")).toContain("View results from this test");
    expect(read("src/components/portal/records/RecordDetail.tsx")).toContain("Health Check record");
  });
});
