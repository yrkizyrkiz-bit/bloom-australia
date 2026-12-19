import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchingLegacyConsultAppointmentIds } from "@/lib/admin/booking-reschedule";
import { rescheduleDialogKind } from "@/lib/admin/reschedule-dialog-kind";

const previousConsultAt = new Date("2026-12-22T03:00:00.000Z");

describe("legacy consult appointment matching", () => {
  it("moves only the matching consult copy and leaves DEXA unchanged", () => {
    const ids = matchingLegacyConsultAppointmentIds(
      [
        {
          id: "consult-copy",
          type: "CONSULTATION",
          title: "Weight Management Doctor Review",
          notes: null,
          description: null,
          scheduledAt: previousConsultAt,
        },
        {
          id: "dexa-open",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          notes: "[dexa-scan]",
          description: "DEXA clinician calendar booking.\n[dexa-scan]",
          scheduledAt: new Date("2026-12-24T22:00:00.000Z"),
        },
        {
          id: "blood-open",
          type: "BLOOD_TEST",
          title: "Blood Draw",
          notes: null,
          description: null,
          scheduledAt: previousConsultAt,
        },
      ],
      previousConsultAt
    );

    expect(ids).toEqual(["consult-copy"]);
  });

  it("opens the matching reschedule calendar for each booking type", () => {
    expect(rescheduleDialogKind({ source: "consultation", type: "DOCTOR_CONSULT" })).toBe("consult");
    expect(rescheduleDialogKind({ source: "appointment", type: "DEXA_SCAN" })).toBe("dexa");
    expect(rescheduleDialogKind({ source: "appointment", type: "BLOOD_DRAW" })).toBe("appointment");
    expect(rescheduleDialogKind({ source: "appointment", type: "PHYSICAL_TEST" })).toBe("vo2");
  });
});

describe("reschedule wiring", () => {
  it("stops consult reschedule from rewriting every open appointment", () => {
    const manage = readFileSync(join(process.cwd(), "src/lib/booking-manage.ts"), "utf8");
    expect(manage).toContain("matchingLegacyConsultAppointmentIds");
    expect(manage).not.toMatch(
      /appointment\.updateMany\(\{\s*where:\s*\{\s*userId: booking\.userId,\s*status: \{ in: \["SCHEDULED", "CONFIRMED"\] \}/
    );
  });

  it("routes DEXA Booking Details reschedule through clinic slots", () => {
    const patch = readFileSync(join(process.cwd(), "src/app/api/admin/bookings/[id]/route.ts"), "utf8");
    const dialog = readFileSync(
      join(process.cwd(), "src/components/admin/RescheduleBookingDialog.tsx"),
      "utf8"
    );
    expect(patch).toContain("confirmDexaBooking");
    expect(patch).toContain("confirmVo2Booking");
    expect(patch).toContain("rescheduleAppointmentBooking");
    expect(dialog).toContain("/api/admin/dexa/availability");
    expect(dialog).toContain("/api/admin/vo2/availability");
    expect(dialog).toContain('bookingKind = "consult"');
  });
});

const {
  findUniqueConsultationBooking,
  consultationUpdate,
  appointmentFindMany,
  appointmentUpdateMany,
  appointmentFindUnique,
  appointmentUpdate,
  intakeUpdateMany,
  intakeFindFirst,
  preTriageUpdateMany,
  changeLogCreate,
  activityLogCreate,
  userCount,
  consultFindMany,
  weightFindFirst,
  transaction,
} = vi.hoisted(() => ({
  findUniqueConsultationBooking: vi.fn(),
  consultationUpdate: vi.fn(),
  appointmentFindMany: vi.fn(),
  appointmentUpdateMany: vi.fn(),
  appointmentFindUnique: vi.fn(),
  appointmentUpdate: vi.fn(),
  intakeUpdateMany: vi.fn(),
  intakeFindFirst: vi.fn(),
  preTriageUpdateMany: vi.fn(),
  changeLogCreate: vi.fn(),
  activityLogCreate: vi.fn(),
  userCount: vi.fn(),
  consultFindMany: vi.fn(),
  weightFindFirst: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    consultationBooking: {
      findUnique: findUniqueConsultationBooking,
      findMany: consultFindMany,
      update: consultationUpdate,
    },
    appointment: {
      findMany: appointmentFindMany,
      findUnique: appointmentFindUnique,
      update: appointmentUpdate,
      updateMany: appointmentUpdateMany,
    },
    user: { count: userCount, findUnique: vi.fn() },
    weightManagementIntake: {
      updateMany: intakeUpdateMany,
      findFirst: intakeFindFirst,
    },
    preTriageTask: { updateMany: preTriageUpdateMany },
    bookingChangeLog: { create: changeLogCreate, findMany: vi.fn().mockResolvedValue([]) },
    activityLog: { create: activityLogCreate },
    internalNote: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn(), update: vi.fn() },
    $transaction: transaction,
  },
}));

vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/google-calendar", () => ({
  buildEventDescription: () => "desc",
  consultationAttendees: () => [],
  createDoctorCalendarEvent: vi.fn().mockResolvedValue({ success: true, eventId: "evt" }),
  updateCalendarEvent: vi.fn().mockResolvedValue({ success: true }),
  deleteCalendarEvent: vi.fn(),
  removeBookingCalendarEvents: vi.fn(),
}));
vi.mock("@/lib/telehealth/meet-service", () => ({
  attachConsultationMeet: vi.fn().mockResolvedValue(undefined),
}));

describe("consult reschedule isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userCount.mockResolvedValue(2);
    consultFindMany.mockResolvedValue([]);
    appointmentFindMany.mockResolvedValue([]);
    appointmentUpdateMany.mockResolvedValue({ count: 1 });
    intakeUpdateMany.mockResolvedValue({ count: 1 });
    preTriageUpdateMany.mockResolvedValue({ count: 0 });
    changeLogCreate.mockResolvedValue({});
    activityLogCreate.mockResolvedValue({});
    consultationUpdate.mockImplementation(async ({ data }) => ({
      id: "consult-1",
      ...data,
    }));
    findUniqueConsultationBooking.mockResolvedValue({
      id: "consult-1",
      userId: "member-1",
      scheduledAt: previousConsultAt,
      status: "BOOKING_CONFIRMED",
      doctorId: "doc-1",
      doctorName: "Dr. Philip Seeley",
      duration: 30,
      intakeId: null,
      appointmentType: "VIDEO_CONSULT",
      calendarEventId: null,
      patientPhone: null,
      selectedPlan: null,
      patientBmi: null,
      riskFlags: null,
      doctorBriefUrl: null,
      paymentIntentId: null,
      user: { id: "member-1", email: null, firstName: "Maria", lastName: "Member", phone: null },
    });
    transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        consultationBooking: { update: consultationUpdate },
        weightManagementIntake: { updateMany: intakeUpdateMany, findFirst: intakeFindFirst },
        appointment: { findMany: appointmentFindMany, updateMany: appointmentUpdateMany },
        preTriageTask: { updateMany: preTriageUpdateMany },
        bookingChangeLog: { create: changeLogCreate },
      })
    );
  });

  it("leaves the member DEXA appointment on its original time", async () => {
    const { rescheduleConsultationBooking } = await import("@/lib/booking-manage");
    appointmentFindMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "consult-copy",
          type: "CONSULTATION",
          title: "Doctor consult",
          notes: null,
          description: null,
          scheduledAt: previousConsultAt,
        },
        {
          id: "dexa-open",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          notes: "[dexa-scan]",
          description: "[dexa-scan]",
          scheduledAt: new Date("2026-12-23T22:00:00.000Z"),
        },
      ]);

    const newAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    newAt.setMinutes(0, 0, 0);

    await rescheduleConsultationBooking(
      "consult-1",
      { userId: "staff-1", role: "CARE_PARTNER" },
      { scheduledAt: newAt.toISOString(), reason: "Member asked", notifyMember: false }
    );

    expect(appointmentUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ["consult-copy"] } },
      data: { scheduledAt: newAt, status: "CONFIRMED" },
    });
    expect(appointmentUpdateMany.mock.calls[0][0].where.id.in).not.toContain("dexa-open");
  });
});
