import {
  canManageDexaAttendance,
  isDexaAttendanceStatus,
} from "@/lib/dexa/attendance";

describe("dexa attendance helpers", () => {
  it("accepts clinic attendance statuses only", () => {
    expect(isDexaAttendanceStatus("COMPLETED")).toBe(true);
    expect(isDexaAttendanceStatus("NO_SHOW")).toBe(true);
    expect(isDexaAttendanceStatus("CANCELLED")).toBe(true);
    expect(isDexaAttendanceStatus("SCHEDULED")).toBe(false);
  });

  it("allows DEXA clinicians, care partners and admins to manage attendance", () => {
    expect(canManageDexaAttendance("DEXA_CLINICIAN")).toBe(true);
    expect(canManageDexaAttendance("CARE_PARTNER")).toBe(true);
    expect(canManageDexaAttendance("ADMIN")).toBe(true);
    expect(canManageDexaAttendance("DOCTOR")).toBe(false);
    expect(canManageDexaAttendance("MEMBER")).toBe(false);
  });
});

describe("DEXA completion lives on booking details", () => {
  it("sends clinicians to the bookings calendar instead of a separate attendance page", async () => {
    const { readFileSync } = await import("fs");
    const { join } = await import("path");
    const staffHome = readFileSync(join(process.cwd(), "src/lib/portal/staff-home.ts"), "utf8");
    const layout = readFileSync(join(process.cwd(), "src/app/admin/AdminLayoutClient.tsx"), "utf8");
    const bookingsApi = readFileSync(
      join(process.cwd(), "src/app/api/admin/bookings/[id]/route.ts"),
      "utf8"
    );
    const attendancePage = readFileSync(
      join(process.cwd(), "src/app/admin/dexa-attendance/page.tsx"),
      "utf8"
    );

    expect(staffHome).toContain('DEXA_PORTAL_HOME = "/admin/bookings"');
    expect(layout).not.toContain("DEXA attendance");
    expect(layout).toContain('{ href: "/admin/bookings", label: "Bookings"');
    const attendance = readFileSync(join(process.cwd(), "src/lib/dexa/attendance.ts"), "utf8");
    expect(bookingsApi).toContain("markDexaAttendance");
    expect(attendance).toContain("sendClinicStageSms");
    expect(bookingsApi).toContain("DEXA_CLINICIAN");
    expect(attendancePage).toContain('redirect(`/admin/bookings${suffix}`)');
  });
});
