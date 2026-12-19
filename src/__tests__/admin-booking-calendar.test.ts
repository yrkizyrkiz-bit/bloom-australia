import { describe, expect, it } from "vitest";
import {
  ADMIN_BOOKING_TYPE_LABEL,
  classifyAdminBookingKind,
  formatAdminBookingLocation,
  formatAssignedStaffName,
} from "@/lib/admin/booking-calendar";

const locations = [
  { id: "SYD_BONDI_JUNCTION", label: "Syd - Bondi Junction" },
  { id: "SYD_WYNYARD", label: "Syd - Wynyard" },
];

describe("admin booking calendar details", () => {
  it("labels the four appointment types", () => {
    expect(classifyAdminBookingKind({ source: "consultation", type: "initial_consultation" })).toBe(
      "DOCTOR_CONSULT"
    );
    expect(
      classifyAdminBookingKind({
        source: "appointment",
        type: "CONSULTATION",
        title: "Weight Management Doctor Review",
      })
    ).toBe("DOCTOR_CONSULT");
    expect(
      classifyAdminBookingKind({
        source: "appointment",
        type: "GENERAL",
        title: "DEXA Body Composition and Bone Mineral Density",
        notes: "[dexa-scan]",
      })
    ).toBe("DEXA_SCAN");
    expect(
      classifyAdminBookingKind({ source: "appointment", type: "BLOOD_TEST", title: "Pathology" })
    ).toBe("BLOOD_DRAW");
    expect(
      classifyAdminBookingKind({
        source: "appointment",
        type: "GENERAL",
        title: "Physical test - care partner",
      })
    ).toBe("PHYSICAL_TEST");
    expect(ADMIN_BOOKING_TYPE_LABEL.DOCTOR_CONSULT).toBe("Doctor Consult");
    expect(ADMIN_BOOKING_TYPE_LABEL.DEXA_SCAN).toBe("DEXA scan");
    expect(ADMIN_BOOKING_TYPE_LABEL.BLOOD_DRAW).toBe("Blood Draw");
    expect(ADMIN_BOOKING_TYPE_LABEL.PHYSICAL_TEST).toBe("Physical test - care partner");
  });

  it("shows doctor consults as online and DEXA as a clinic location", () => {
    expect(
      formatAdminBookingLocation({
        kind: "DOCTOR_CONSULT",
        location: "Video",
        locations,
      })
    ).toEqual({ location: "Online", online: true });

    expect(
      formatAdminBookingLocation({
        kind: "DEXA_SCAN",
        location: "Sanative partner DEXA clinic",
        locations,
      })
    ).toEqual({ location: "Syd - Bondi Junction", online: false });

    expect(
      formatAdminBookingLocation({
        kind: "DEXA_SCAN",
        location: "SYD_WYNYARD",
        locations,
      })
    ).toEqual({ location: "Syd - Wynyard", online: false });

    expect(
      formatAdminBookingLocation({
        kind: "DEXA_SCAN",
        location: "",
        rosterClinicLocation: "SYD_WYNYARD",
        locations,
      })
    ).toEqual({ location: "Syd - Wynyard", online: false });

    expect(
      formatAdminBookingLocation({
        kind: "DEXA_SCAN",
        location: "Sanative partner DEXA clinic",
        rosterClinicLocation: "SYD_WYNYARD",
        locations,
      })
    ).toEqual({ location: "Syd - Wynyard", online: false });
  });

  it("never returns the old partner DEXA clinic label", () => {
    const formatted = formatAdminBookingLocation({
      kind: "DEXA_SCAN",
      location: "Sanative partner DEXA clinic",
      memberGymLocation: null,
      locations,
    });
    expect(formatted.location).not.toMatch(/partner DEXA/i);
    expect(["Syd - Bondi Junction", "Syd - Wynyard", "Online"]).toContain(formatted.location);
  });

  it("names the assigned doctor, clinician, or care partner", () => {
    expect(formatAssignedStaffName({ firstName: "Philip", lastName: "Seeley", role: "DOCTOR" })).toBe(
      "Dr. Philip Seeley"
    );
    expect(
      formatAssignedStaffName({ firstName: "David ", lastName: "Aboud", role: "DEXA_CLINICIAN" })
    ).toBe("David Aboud");
    expect(
      formatAssignedStaffName({ firstName: "Alex", lastName: "Chen", role: "CARE_PARTNER" })
    ).toBe("Alex Chen");
  });
});
