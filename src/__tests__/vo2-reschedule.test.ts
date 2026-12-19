import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  findFirstAppointment,
  updateAppointment,
  findUniqueUser,
  updateManyReminder,
  createReminder,
  createNotification,
  resolveVo2Slot,
} = vi.hoisted(() => ({
  findFirstAppointment: vi.fn(),
  updateAppointment: vi.fn(),
  findUniqueUser: vi.fn(),
  updateManyReminder: vi.fn(),
  createReminder: vi.fn(),
  createNotification: vi.fn(),
  resolveVo2Slot: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    appointment: {
      findFirst: findFirstAppointment,
      update: updateAppointment,
      create: vi.fn(),
    },
    user: { findUnique: findUniqueUser },
    reminder: { updateMany: updateManyReminder, create: createReminder },
    notification: { create: createNotification },
  },
}));

vi.mock("@/lib/vo2/availability", () => ({
  resolveVo2Slot,
}));

vi.mock("@/lib/dexa/gym-locations", () => ({
  listGymLocations: async () => [
    { id: "SYD_BONDI_JUNCTION", label: "Syd - Bondi Junction" },
    { id: "SYD_WYNYARD", label: "Syd - Wynyard" },
  ],
  resolveGymLocationId: (value: string | null | undefined) =>
    value === "SYD_WYNYARD" ? "SYD_WYNYARD" : "SYD_BONDI_JUNCTION",
  gymLocationLabel: (id: string) =>
    id === "SYD_WYNYARD" ? "Syd - Wynyard" : "Syd - Bondi Junction",
}));

const openVo2 = {
  id: "vo2-1",
  title: "VO2 Max & Physical Assessment",
  scheduledAt: new Date("2026-12-23T22:00:00.000Z"),
  duration: 90,
  location: "Syd - Bondi Junction",
  status: "SCHEDULED",
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  doctorId: "partner-1",
  carePartnerId: "partner-1",
  userId: "member-1",
};

describe("staff VO2 reschedule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findUniqueUser.mockResolvedValue({ gymLocation: "SYD_BONDI_JUNCTION" });
    findFirstAppointment.mockResolvedValue(openVo2);
    updateManyReminder.mockResolvedValue({ count: 1 });
    createReminder.mockResolvedValue({ id: "rem-1" });
    createNotification.mockResolvedValue({ id: "note-1" });
  });

  it("updates the appointment and reminder for a free clinic slot", async () => {
    const newAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    newAt.setMinutes(0, 0, 0);
    resolveVo2Slot.mockResolvedValue({
      scheduledAt: newAt,
      durationMinutes: 90,
      doctorId: "partner-1",
      doctorIds: ["partner-1"],
    });
    updateAppointment.mockResolvedValue({
      ...openVo2,
      scheduledAt: newAt,
    });

    const { confirmVo2Booking } = await import("@/lib/vo2/fulfilment");
    const booking = await confirmVo2Booking({
      userId: "member-1",
      appointmentId: "vo2-1",
      scheduledAt: newAt.toISOString(),
      location: "Syd - Bondi Junction",
    });

    expect(resolveVo2Slot).toHaveBeenCalledWith(newAt.toISOString(), {
      excludeAppointmentId: "vo2-1",
      location: "SYD_BONDI_JUNCTION",
    });
    expect(updateAppointment).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "vo2-1" },
        data: expect.objectContaining({ scheduledAt: newAt, duration: 90 }),
      })
    );
    expect(updateManyReminder).toHaveBeenCalled();
    expect(createReminder).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "member-1",
          title: "VO2 assessment reminder",
        }),
      })
    );
    expect(booking.scheduledAt).toEqual(newAt);
  });

  it("keeps a coming-up reminder when the new visit is inside two days", async () => {
    const newAt = new Date(Date.now() + 36 * 60 * 60 * 1000);
    newAt.setMinutes(0, 0, 0);
    resolveVo2Slot.mockResolvedValue({
      scheduledAt: newAt,
      durationMinutes: 90,
      doctorId: "partner-1",
      doctorIds: ["partner-1"],
    });
    updateAppointment.mockResolvedValue({
      ...openVo2,
      scheduledAt: newAt,
    });

    const { confirmVo2Booking } = await import("@/lib/vo2/fulfilment");
    await confirmVo2Booking({
      userId: "member-1",
      appointmentId: "vo2-1",
      scheduledAt: newAt.toISOString(),
      location: "Syd - Bondi Junction",
    });

    expect(createReminder).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: "VO2 assessment reminder",
          dueDate: newAt,
        }),
      })
    );
  });

  it("rejects a taken clinic slot", async () => {
    resolveVo2Slot.mockResolvedValue(null);
    const { confirmVo2Booking } = await import("@/lib/vo2/fulfilment");

    await expect(
      confirmVo2Booking({
        userId: "member-1",
        appointmentId: "vo2-1",
        scheduledAt: "2026-12-24T22:00:00.000Z",
        location: "Syd - Bondi Junction",
      })
    ).rejects.toThrow("That time is no longer available. Choose another slot.");

    expect(updateAppointment).not.toHaveBeenCalled();
    expect(createReminder).not.toHaveBeenCalled();
  });
});
