import { describe, expect, it } from "vitest";
import { utcIsoFromDashboardTimestamp } from "@/lib/dashboard/load-member-dashboard";
import { testedAtUtcDayKey } from "@/lib/biomarkers/panel-scoped";

describe("dashboard JSON timestamps", () => {
  it("reads a zone-less midnight timestamp as UTC, so the panel day stays 3 September", () => {
    const iso = utcIsoFromDashboardTimestamp("2026-09-03T00:00:00");
    expect(iso).toBe("2026-09-03T00:00:00.000Z");
    expect(testedAtUtcDayKey(iso)).toBe("2026-09-03");
  });

  it("keeps a timestamp that already carries a zone", () => {
    expect(utcIsoFromDashboardTimestamp("2026-09-03T00:00:00.000Z")).toBe("2026-09-03T00:00:00.000Z");
    expect(utcIsoFromDashboardTimestamp("2026-09-03T10:00:00+10:00")).toBe("2026-09-03T00:00:00.000Z");
  });
});
