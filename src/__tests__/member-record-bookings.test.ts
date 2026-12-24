import { describe, expect, it } from "vitest";
import { buildMemberRecordBookings } from "@/lib/admin/member-record-bookings";

const locations = [
  { id: "SYD_BONDI_JUNCTION", label: "Syd - Bondi Junction" },
  { id: "SYD_WYNYARD", label: "Syd - Wynyard" },
];

const staffById = new Map([
  [
    "doctor-1",
    { id: "doctor-1", firstName: "Philip", lastName: "Seeley", role: "DOCTOR" },
  ],
  [
    "dexa-1",
    { id: "dexa-1", firstName: "David", lastName: "Aboud", role: "DEXA_CLINICIAN" },
  ],
  [
    "vo2-1",
    { id: "vo2-1", firstName: "Sandra", lastName: "Lee", role: "CARE_PARTNER" },
  ],
]);

describe("member record bookings", () => {
  it("includes DEXA and VO2 appointments with type and clinic location", () => {
    const bookings = buildMemberRecordBookings({
      consultations: [
        {
          id: "consult-1",
          status: "BOOKING_COMPLETED",
          scheduledAt: new Date("2026-09-07T03:00:00.000Z"),
          doctorName: "Dr. Philip Seeley",
          bookingType: "initial_consultation",
          duration: 60,
          doctorId: "doctor-1",
          appointmentType: "PHONE_CONSULT",
        },
      ],
      appointments: [
        {
          id: "legacy-consult",
          type: "CONSULTATION",
          title: "Weight Management Doctor Review",
          description: null,
          scheduledAt: new Date("2026-09-07T03:00:00.000Z"),
          duration: 30,
          location: null,
          status: "SCHEDULED",
          notes: null,
          doctorId: "doctor-1",
          carePartnerId: null,
        },
        {
          id: "dexa-1",
          type: "GENERAL",
          title: "DEXA Body Composition and Bone Mineral Density",
          description: "DEXA clinician calendar booking.\n[dexa-scan]",
          scheduledAt: new Date("2026-12-23T22:00:00.000Z"),
          duration: 30,
          location: "Syd - Bondi Junction",
          status: "SCHEDULED",
          notes: "[dexa-scan]",
          doctorId: "dexa-1",
          carePartnerId: null,
        },
        {
          id: "vo2-1",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          description: "Care partner calendar booking.\n[vo2-max]",
          scheduledAt: new Date("2026-12-27T23:30:00.000Z"),
          duration: 30,
          location: "Syd - Wynyard",
          status: "SCHEDULED",
          notes: "[vo2-max]",
          doctorId: "vo2-1",
          carePartnerId: "vo2-1",
        },
      ],
      staffById,
      rosterLocationByStaffId: new Map(),
      memberGymLocation: null,
      locations,
    });

    expect(bookings.map((booking) => booking.id)).toEqual(["vo2-1", "dexa-1", "consult-1"]);
    expect(bookings[0]).toMatchObject({
      source: "appointment",
      type: "PHYSICAL_TEST",
      typeLabel: "Physical test - care partner",
      location: "Syd - Wynyard",
      doctorName: "Sandra Lee",
      status: "SCHEDULED",
    });
    expect(bookings[1]).toMatchObject({
      source: "appointment",
      type: "DEXA_SCAN",
      typeLabel: "DEXA scan",
      location: "Syd - Bondi Junction",
      doctorName: "David Aboud",
    });
    expect(bookings[2]).toMatchObject({
      source: "consultation",
      type: "DOCTOR_CONSULT",
      typeLabel: "Doctor Consult",
      location: "Online",
      doctorName: "Dr. Philip Seeley",
    });
  });

  it("keeps a member with only a VO2 appointment visible", () => {
    const bookings = buildMemberRecordBookings({
      consultations: [],
      appointments: [
        {
          id: "vo2-only",
          type: "GENERAL",
          title: "VO2 Max & Physical Assessment",
          description: "Care partner calendar booking.\n[vo2-max]",
          scheduledAt: new Date("2026-12-21T22:00:00.000Z"),
          duration: 30,
          location: "Syd - Bondi Junction",
          status: "CONFIRMED",
          notes: "[vo2-max]",
          doctorId: "vo2-1",
          carePartnerId: "vo2-1",
        },
      ],
      staffById,
      rosterLocationByStaffId: new Map(),
      memberGymLocation: null,
      locations,
    });

    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({
      id: "vo2-only",
      type: "PHYSICAL_TEST",
      location: "Syd - Bondi Junction",
      status: "CONFIRMED",
    });
  });
});
