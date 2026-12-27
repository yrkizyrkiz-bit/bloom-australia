import { describe, expect, it } from "vitest";
import {
  clinicVisitReminderKind,
  clinicVisitService,
} from "@/lib/portal/clinic-visit-reminders";
import { buildClinicStageSms } from "@/lib/portal/clinic-stage-sms";

// Maria-style VO2: Tuesday 29 December 2026, 10:30 am Sydney.
const VO2_AT = new Date("2026-12-28T23:30:00.000Z");

describe("clinic visit reminder windows", () => {
  it("recognises DEXA and VO2 visits", () => {
    expect(clinicVisitService({ title: "DEXA Body Composition and Bone Mineral Density" })).toBe("dexa");
    expect(clinicVisitService({ title: "VO2 Max & Physical Assessment" })).toBe("vo2");
    expect(clinicVisitService({ title: "Doctor consultation" })).toBeNull();
  });

  it("stays quiet in the days before the visit", () => {
    expect(clinicVisitReminderKind(VO2_AT, new Date("2026-12-27T02:00:00.000Z"))).toBeNull();
    expect(clinicVisitReminderKind(VO2_AT, new Date("2026-12-28T06:00:00.000Z"))).toBeNull();
  });

  it("sends the night-before reminder from 6 pm Sydney", () => {
    expect(clinicVisitReminderKind(VO2_AT, new Date("2026-12-28T07:00:00.000Z"))).toBe("night_before");
    expect(clinicVisitReminderKind(VO2_AT, new Date("2026-12-28T10:00:00.000Z"))).toBe("night_before");
  });

  it("sends the hour-ahead reminder in the last 75 minutes", () => {
    expect(clinicVisitReminderKind(VO2_AT, new Date("2026-12-28T22:20:00.000Z"))).toBe("hour_ahead");
    expect(clinicVisitReminderKind(VO2_AT, new Date("2026-12-28T23:00:00.000Z"))).toBe("hour_ahead");
    expect(clinicVisitReminderKind(VO2_AT, new Date("2026-12-28T23:30:00.000Z"))).toBeNull();
  });
});

describe("clinic visit reminder SMS", () => {
  it("repeats DEXA prep the night before", () => {
    const message = buildClinicStageSms({
      service: "dexa",
      kind: "night_before",
      scheduledAt: "2026-12-23T02:30:00.000Z",
      location: "Syd - Bondi Junction",
      appointmentId: "dexa-1",
    });
    expect(message).toContain("Your DEXA scan is tomorrow.");
    expect(message).toContain("Skip strength training for 24 hours before the scan.");
    expect(message).toContain("Do not take calcium or iron medication for 24 hours before the scan.");
    expect(message).toContain("Please arrive 15 minutes before your appointment start time.");
  });

  it("repeats VO2 prep an hour ahead", () => {
    const message = buildClinicStageSms({
      service: "vo2",
      kind: "hour_ahead",
      scheduledAt: VO2_AT,
      location: "Syd - Bondi Junction",
      appointmentId: "vo2-1",
    });
    expect(message).toContain("Your VO2 Max & Physical Assessment is in about an hour.");
    expect(message).toContain("Please arrive 10 minutes before your appointment start time.");
    expect(message).toContain("Avoid a heavy meal for 2 hours beforehand. Water is fine.");
  });
});
