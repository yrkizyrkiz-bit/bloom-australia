import {
  dexaAppointmentHasReport,
  dexaAppointmentIdForScan,
  dexaBookHref,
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
    expect(serviceIdsIncludeDexa(["sanative-360-plus"])).toBe(true);
    expect(serviceIdsIncludeDexa(["vo2-max"])).toBe(false);
  });

  it("recognises DEXA reminder and appointment copy", () => {
    expect(isDexaReminderText("DEXA Body Composition", "ready\n[dexa-scan]")).toBe(true);
    expect(isDexaReminderText("Repeat thyroid test", "Three months later")).toBe(false);
    expect(isDexaAppointmentTitle("DEXA Body Composition and Bone Mineral Density")).toBe(true);
    expect(isDexaAppointmentTitle("Blood test")).toBe(false);
  });

  it("matches a scan to a visit only after that visit took place", () => {
    expect(dexaScanBelongsToAppointment("2026-12-25T00:00:00.000Z", "2026-12-24T01:00:00.000Z")).toBe(true);
    expect(dexaScanBelongsToAppointment("2026-12-19T00:00:00.000Z", "2026-12-24T01:00:00.000Z")).toBe(false);
    expect(dexaScanBelongsToAppointment(null, "2026-12-24T01:00:00.000Z")).toBe(false);
  });

  it("attaches each uploaded report to one completed visit", () => {
    const visits = [
      {
        id: "dexa-24",
        scheduledAt: "2026-12-23T22:00:00.000Z",
        status: "COMPLETED",
      },
      {
        id: "dexa-25",
        scheduledAt: "2026-12-24T23:45:00.000Z",
        status: "COMPLETED",
      },
    ];
    expect(dexaAppointmentIdForScan("2026-12-18T12:24:18.484Z", visits)).toBeNull();
    expect(dexaAppointmentHasReport("dexa-24", ["2026-12-18T12:24:18.484Z"], visits)).toBe(false);
    expect(dexaAppointmentIdForScan("2026-12-24T00:00:00.000Z", visits)).toBe("dexa-24");
    expect(dexaAppointmentHasReport("dexa-24", ["2026-12-24T00:00:00.000Z"], visits)).toBe(true);
    expect(dexaAppointmentHasReport("dexa-25", ["2026-12-24T00:00:00.000Z"], visits)).toBe(false);
    expect(dexaAppointmentIdForScan("2026-12-26T00:00:00.000Z", visits)).toBe("dexa-25");
    expect(dexaBookHref("dexa-24")).toBe("/dashboard/services/dexa-scan/book?appointmentId=dexa-24");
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

  it("shows the four DEXA progress steps on the booking record", async () => {
    const { readFileSync } = await import("fs");
    const { join } = await import("path");
    const book = readFileSync(join(process.cwd(), "src/components/portal/dexa/DexaBookView.tsx"), "utf8");
    const fulfilment = readFileSync(join(process.cwd(), "src/lib/dexa/fulfilment.ts"), "utf8");
    const publish = readFileSync(join(process.cwd(), "src/app/api/admin/dexa/[userId]/route.ts"), "utf8");
    expect(book).toContain("Scan booked");
    expect(book).toContain("Scan done");
    expect(book).toContain("Report in review");
    expect(book).toContain("Report ready");
    expect(fulfilment).toContain("sendClinicStageSms");
    expect(publish).toContain("sendClinicStageSms");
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
