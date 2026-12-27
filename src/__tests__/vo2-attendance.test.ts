import {
  canManageVo2Attendance,
  isVo2AttendanceStatus,
} from "@/lib/vo2/attendance";

describe("vo2 attendance helpers", () => {
  it("accepts clinic attendance statuses only", () => {
    expect(isVo2AttendanceStatus("COMPLETED")).toBe(true);
    expect(isVo2AttendanceStatus("NO_SHOW")).toBe(true);
    expect(isVo2AttendanceStatus("CANCELLED")).toBe(true);
    expect(isVo2AttendanceStatus("SCHEDULED")).toBe(false);
  });

  it("allows care partners and admins to manage attendance", () => {
    expect(canManageVo2Attendance("CARE_PARTNER")).toBe(true);
    expect(canManageVo2Attendance("ADMIN")).toBe(true);
    expect(canManageVo2Attendance("DEXA_CLINICIAN")).toBe(false);
    expect(canManageVo2Attendance("DOCTOR")).toBe(false);
    expect(canManageVo2Attendance("MEMBER")).toBe(false);
  });
});

describe("VO2 completion lives on booking details", () => {
  it("marks VO2 attendance through the bookings API and nudges unmarked visits", async () => {
    const { readFileSync } = await import("fs");
    const { join } = await import("path");
    const bookingsApi = readFileSync(
      join(process.cwd(), "src/app/api/admin/bookings/[id]/route.ts"),
      "utf8"
    );
    const attendance = readFileSync(join(process.cwd(), "src/lib/vo2/attendance.ts"), "utf8");
    const cron = readFileSync(join(process.cwd(), "src/app/api/cron/vo2-attendance/route.ts"), "utf8");
    const vercel = readFileSync(join(process.cwd(), "vercel.json"), "utf8");

    expect(bookingsApi).toContain("markVo2Attendance");
    expect(attendance).toContain("reminder.updateMany");
    expect(attendance).toContain("Assessment completed");
    expect(attendance).toContain("VO2 no-show");
    expect(attendance).toContain("nudgeUnmarkedVo2Attendance");
    expect(attendance).toContain("sendClinicStageSms");
    expect(cron).toContain("nudgeUnmarkedVo2Attendance");
    expect(vercel).toContain("/api/cron/vo2-attendance");
  });
});
