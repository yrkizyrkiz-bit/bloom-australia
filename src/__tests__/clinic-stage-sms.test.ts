import { describe, expect, it } from "vitest";
import { buildClinicStageSms, formatClinicSmsWhen } from "@/lib/portal/clinic-stage-sms";

describe("clinic stage SMS", () => {
  it("formats the visit in Sydney time with the offset", () => {
    expect(formatClinicSmsWhen("2026-12-23T02:30:00.000Z")).toBe(
      "Wednesday, 23 December 2026 at 1:30 pm GMT+11"
    );
  });

  it("confirms a booked DEXA scan with time, place and prep", () => {
    const message = buildClinicStageSms({
      service: "dexa",
      kind: "booked",
      scheduledAt: "2026-12-23T02:30:00.000Z",
      location: "MeasureUp Sydney CBD",
      appointmentId: "dexa-1",
    });
    expect(message).toContain("Your DEXA scan has been confirmed. Here are the details:");
    expect(message).toContain("Wednesday, 23 December 2026 at 1:30 pm GMT+11");
    expect(message).toContain("MeasureUp Sydney CBD");
    expect(message).toContain("preparation instructions in the Sanative app");
    expect(message).toContain("/dashboard/services/dexa-scan/book?appointmentId=dexa-1");
  });

  it("tells the member the report is in review after attendance is confirmed", () => {
    expect(
      buildClinicStageSms({
        service: "vo2",
        kind: "in_review",
        appointmentId: "vo2-1",
      })
    ).toContain("Your report is now in review.");
  });

  it("tells the member when results are ready", () => {
    expect(buildClinicStageSms({ service: "dexa", kind: "ready" })).toContain(
      "Your DEXA scan results are ready to view."
    );
    expect(buildClinicStageSms({ service: "vo2", kind: "ready" })).toContain(
      "/dashboard/reports/vo2"
    );
  });

  it("does not ask the member to confirm attendance", () => {
    expect(
      buildClinicStageSms({
        service: "dexa",
        kind: "booked",
        appointmentId: "dexa-1",
      })
    ).not.toContain("confirm you attended");
  });
});
