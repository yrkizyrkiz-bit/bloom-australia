import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  findFirstAppointment,
  updateAppointment,
  findUniqueUser,
  updateManyReminder,
  createReminder,
  createNotification,
  resolveDexaSlot,
} = vi.hoisted(() => ({
  findFirstAppointment: vi.fn(),
  updateAppointment: vi.fn(),
  findUniqueUser: vi.fn(),
  updateManyReminder: vi.fn(),
  createReminder: vi.fn(),
  createNotification: vi.fn(),
  resolveDexaSlot: vi.fn(),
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

vi.mock("@/lib/dexa/availability", () => ({
  resolveDexaSlot,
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

const openDexa = {
  id: "dexa-1",
  title: "DEXA Body Composition and Bone Mineral Density",
  scheduledAt: new Date("2026-12-23T22:00:00.000Z"),
  duration: 30,
  location: "Syd - Bondi Junction",
  status: "SCHEDULED",
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  doctorId: "clinician-1",
  userId: "member-1",
};

describe("staff DEXA reschedule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findUniqueUser.mockResolvedValue({ gymLocation: "SYD_BONDI_JUNCTION" });
    findFirstAppointment.mockResolvedValue(openDexa);
    updateManyReminder.mockResolvedValue({ count: 1 });
    createReminder.mockResolvedValue({ id: "rem-1" });
    createNotification.mockResolvedValue({ id: "note-1" });
  });

  it("updates the appointment and reminder for a free clinic slot", async () => {
    const newAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    newAt.setMinutes(0, 0, 0);
    resolveDexaSlot.mockResolvedValue({
      scheduledAt: newAt,
      durationMinutes: 30,
      doctorId: "clinician-1",
      doctorIds: ["clinician-1"],
    });
    updateAppointment.mockResolvedValue({
      ...openDexa,
      scheduledAt: newAt,
    });

    const { confirmDexaBooking } = await import("@/lib/dexa/fulfilment");
    const booking = await confirmDexaBooking({
      userId: "member-1",
      appointmentId: "dexa-1",
      scheduledAt: newAt.toISOString(),
      location: "Syd - Bondi Junction",
    });

    expect(resolveDexaSlot).toHaveBeenCalledWith(newAt.toISOString(), {
      excludeAppointmentId: "dexa-1",
      location: "SYD_BONDI_JUNCTION",
    });
    expect(updateAppointment).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "dexa-1" },
        data: expect.objectContaining({ scheduledAt: newAt }),
      })
    );
    expect(updateManyReminder).toHaveBeenCalled();
    expect(createReminder).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "member-1",
          title: "DEXA scan reminder",
        }),
      })
    );
    expect(booking.scheduledAt).toEqual(newAt);
  });

  it("keeps a coming-up reminder when the new visit is inside two days", async () => {
    const newAt = new Date(Date.now() + 36 * 60 * 60 * 1000);
    newAt.setMinutes(0, 0, 0);
    resolveDexaSlot.mockResolvedValue({
      scheduledAt: newAt,
      durationMinutes: 30,
      doctorId: "clinician-1",
      doctorIds: ["clinician-1"],
    });
    updateAppointment.mockResolvedValue({
      ...openDexa,
      scheduledAt: newAt,
    });

    const { confirmDexaBooking } = await import("@/lib/dexa/fulfilment");
    await confirmDexaBooking({
      userId: "member-1",
      appointmentId: "dexa-1",
      scheduledAt: newAt.toISOString(),
      location: "Syd - Bondi Junction",
    });

    expect(createReminder).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: "DEXA scan reminder",
          dueDate: newAt,
        }),
      })
    );
  });

  it("rejects a taken clinic slot", async () => {
    resolveDexaSlot.mockResolvedValue(null);
    const { confirmDexaBooking } = await import("@/lib/dexa/fulfilment");

    await expect(
      confirmDexaBooking({
        userId: "member-1",
        appointmentId: "dexa-1",
        scheduledAt: "2026-12-24T22:00:00.000Z",
        location: "Syd - Bondi Junction",
      })
    ).rejects.toThrow("That time is no longer available. Choose another slot.");

    expect(updateAppointment).not.toHaveBeenCalled();
    expect(createReminder).not.toHaveBeenCalled();
  });
});
