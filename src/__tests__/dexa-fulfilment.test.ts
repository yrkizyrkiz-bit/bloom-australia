import {
  dexaScanBelongsToAppointment,
  isDexaAppointmentTitle,
  isDexaNeedsBookingReminder,
  isDexaReminderText,
  serviceIdsIncludeDexa,
} from "@/lib/dexa/fulfilment-shared";
import { pastPurchasesFromDexaAppointments } from "@/lib/portal/past-purchases";
import { DEXA_REFERRING_DOCTOR, generateDexaReferralPdf } from "@/lib/dexa/generate-referral-pdf";

describe("dexa fulfilment helpers", () => {
  it("detects dexa-scan in a purchase basket", () => {
    expect(serviceIdsIncludeDexa(["doctor-consult", "dexa-scan"])).toBe(true);
    expect(serviceIdsIncludeDexa(["sanative-360"])).toBe(true);
    expect(serviceIdsIncludeDexa(["vo2-max"])).toBe(false);
  });

  it("recognises DEXA reminder and appointment copy", () => {
    expect(isDexaReminderText("DEXA Body Composition", "ready\n[dexa-scan]")).toBe(true);
    expect(isDexaReminderText("Repeat thyroid test", "Three months later")).toBe(false);
    expect(isDexaAppointmentTitle("DEXA Body Composition and Bone Mineral Density")).toBe(true);
    expect(isDexaAppointmentTitle("Blood test")).toBe(false);
  });

  it("matches a scan to a visit by import time, not clinical scan date", () => {
    expect(dexaScanBelongsToAppointment("2026-12-19T00:00:00.000Z", "2026-12-01T00:00:00.000Z")).toBe(true);
    expect(dexaScanBelongsToAppointment("2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z")).toBe(false);
    expect(dexaScanBelongsToAppointment(null, "2026-12-01T00:00:00.000Z")).toBe(false);
  });

  it("lists completed DEXA visits as past purchases linked to Timeline", () => {
    const rows = pastPurchasesFromDexaAppointments([
      {
        id: "dexa2",
        title: "DEXA Body Composition and Bone Mineral Density",
        scheduledAt: "2026-12-24T01:00:00.000Z",
        status: "COMPLETED",
      },
      {
        id: "dexa1",
        title: "DEXA Body Composition and Bone Mineral Density",
        scheduledAt: "2026-06-01T01:00:00.000Z",
        status: "SCHEDULED",
      },
    ]);
    expect(rows).toEqual([
      {
        id: "dexa2",
        serviceName: "DEXA Body Composition and Bone Mineral Density",
        date: "2026-12-24T01:00:00.000Z",
        status: "Completed",
        timelineHref: "/dashboard/timeline/past?event=appointment%3Adexa2",
      },
    ]);
  });

  it("only treats the purchase reminder as still needing a booking", () => {
    expect(
      isDexaNeedsBookingReminder(
        "DEXA Body Composition and Bone Mineral Density",
        "Your referral is ready.\n[dexa-scan]"
      )
    ).toBe(true);
    expect(
      isDexaNeedsBookingReminder("DEXA scan reminder", "Your DEXA appointment is coming up.\n[dexa-scan]")
    ).toBe(false);
  });
});

describe("dexa referral pdf", () => {
  it("builds a letter with Dr Phil pending approval", () => {
    expect(DEXA_REFERRING_DOCTOR).toEqual({ name: "Dr Phil", status: "pending approval" });
    const doc = generateDexaReferralPdf({
      issuedAt: new Date("2026-12-14T00:00:00.000Z"),
      patient: {
        fullName: "George Member",
        firstName: "George",
        lastName: "Member",
        email: "george@example.com",
        phone: "0400 000 000",
        dateOfBirth: "04/09/1987",
        sex: "M",
        address: "Sydney NSW 2000",
      },
    });
    expect(doc.output("arraybuffer").byteLength).toBeGreaterThan(500);
  });
});
