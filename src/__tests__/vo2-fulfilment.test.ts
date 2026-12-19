import {
  isVo2AppointmentTitle,
  isVo2NeedsBookingReminder,
  isVo2ReminderText,
  serviceIdsIncludeVo2,
  vo2TestBelongsToAppointment,
} from "@/lib/vo2/fulfilment-shared";
import { pastPurchasesFromClinicAppointments } from "@/lib/portal/past-purchases";
import { classifyAdminBookingKind } from "@/lib/admin/booking-calendar";
import { CARE_PARTNER_ROSTER_STAFF_TYPE, isClinicRosterStaffType, rosterUserRole } from "@/lib/dexa/roster";

describe("vo2 fulfilment helpers", () => {
  it("detects vo2-max in a purchase basket", () => {
    expect(serviceIdsIncludeVo2(["doctor-consult", "vo2-max"])).toBe(true);
    expect(serviceIdsIncludeVo2(["sanative-360"])).toBe(true);
    expect(serviceIdsIncludeVo2(["dexa-scan"])).toBe(false);
  });

  it("recognises VO2 reminder and appointment copy", () => {
    expect(isVo2ReminderText("VO2 Max & Physical Assessment", "ready\n[vo2-max]")).toBe(true);
    expect(isVo2ReminderText("Repeat thyroid test", "Three months later")).toBe(false);
    expect(isVo2AppointmentTitle("VO2 Max & Physical Assessment")).toBe(true);
    expect(isVo2AppointmentTitle("Blood test")).toBe(false);
  });

  it("only treats the purchase reminder as still needing a booking", () => {
    expect(
      isVo2NeedsBookingReminder(
        "VO2 Max & Physical Assessment",
        "Book your 90-minute assessment.\n[vo2-max]"
      )
    ).toBe(true);
    expect(
      isVo2NeedsBookingReminder(
        "VO2 assessment reminder",
        "Your VO2 Max & Physical Assessment is coming up.\n[vo2-max]"
      )
    ).toBe(false);
  });

  it("matches a VO2 report to a visit by import time", () => {
    expect(vo2TestBelongsToAppointment("2026-12-19T00:00:00.000Z", "2026-12-01T00:00:00.000Z")).toBe(true);
    expect(vo2TestBelongsToAppointment("2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z")).toBe(false);
  });

  it("lists completed VO2 visits as past purchases", () => {
    const rows = pastPurchasesFromClinicAppointments([
      {
        id: "vo2-1",
        title: "VO2 Max & Physical Assessment",
        scheduledAt: "2026-12-24T01:00:00.000Z",
        status: "COMPLETED",
      },
    ]);
    expect(rows[0]?.serviceName).toBe("VO2 Max & Physical Assessment");
    expect(rows[0]?.timelineHref).toContain("appointment%3Avo2-1");
  });

  it("classifies VO2 appointments as physical tests", () => {
    expect(
      classifyAdminBookingKind({
        source: "appointment",
        type: "GENERAL",
        title: "VO2 Max & Physical Assessment",
        notes: "[vo2-max]",
      })
    ).toBe("PHYSICAL_TEST");
  });

  it("points a ready VO2 report at Reports, and Health VO2 follows booking progress", async () => {
    const { readFileSync } = await import("fs");
    const { join } = await import("path");
    const fulfilment = readFileSync(join(process.cwd(), "src/lib/vo2/fulfilment.ts"), "utf8");
    const health = readFileSync(join(process.cwd(), "src/components/portal/vo2/MemberVo2.tsx"), "utf8");
    const book = readFileSync(join(process.cwd(), "src/components/portal/vo2/Vo2BookView.tsx"), "utf8");

    expect(fulfilment).toContain("reportHref: MEMBER_ROUTES.vo2Report");
    expect(fulfilment).not.toMatch(/reportHref: MEMBER_ROUTES\.vo2(?!Report)/);
    expect(health).toContain("/api/portal/vo2/fulfilment");
    expect(health).toContain("Awaiting your VO2 results");
    expect(health).toContain("Book your assessment");
    expect(book).toContain("Open it anytime from Reports.");
    const reminders = readFileSync(join(process.cwd(), "src/components/dashboard/RemindersCard.tsx"), "utf8");
    expect(reminders).toContain("VO2_BOOK_HREF");
    expect(reminders).toContain("isVo2NeedsBookingReminder");
    expect(reminders).toContain('clinicNeedsBooking ? "Book" : "View"');
  });
});

describe("care partner roster", () => {
  it("maps the VO2 calendar to care partner staff", () => {
    expect(CARE_PARTNER_ROSTER_STAFF_TYPE).toBe("CARE_PARTNER");
    expect(isClinicRosterStaffType("CARE_PARTNER")).toBe(true);
    expect(rosterUserRole("CARE_PARTNER")).toBe("CARE_PARTNER");
  });
});
