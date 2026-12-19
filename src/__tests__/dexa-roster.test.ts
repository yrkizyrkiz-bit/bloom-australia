import {
  DEXA_CLINIC_LOCATIONS,
  DEXA_DEFAULT_CLINIC_LOCATION,
  DEXA_ROSTER_STAFF_TYPE,
  DOCTOR_ROSTER_STAFF_TYPE,
  isRosterStaffType,
  parseDexaClinicLocation,
  resolveMemberDexaLocation,
  ROSTER_STAFF_TYPE_LABEL,
} from "@/lib/dexa/roster";

describe("dexa roster staff types", () => {
  it("names the DEXA clinician calendar staff type", () => {
    expect(DEXA_ROSTER_STAFF_TYPE).toBe("DEXA_CLINICIAN");
    expect(DOCTOR_ROSTER_STAFF_TYPE).toBe("DOCTOR");
    expect(ROSTER_STAFF_TYPE_LABEL.DEXA_CLINICIAN).toBe("DEXA clinician calendar");
    expect(isRosterStaffType("DEXA_CLINICIAN")).toBe(true);
    expect(isRosterStaffType("CARE_PARTNER")).toBe(true);
    expect(isRosterStaffType("NURSE")).toBe(false);
  });

  it("keeps one seeded gym location list for member and clinic dropdowns", () => {
    expect(DEXA_CLINIC_LOCATIONS.map((location) => location.label)).toEqual([
      "Syd - Bondi Junction",
      "Syd - Wynyard",
    ]);
  });

  it("defaults an empty member gym location to Bondi Junction", () => {
    expect(resolveMemberDexaLocation(null)).toBe(DEXA_DEFAULT_CLINIC_LOCATION);
    expect(resolveMemberDexaLocation("")).toBe("SYD_BONDI_JUNCTION");
    expect(resolveMemberDexaLocation("SYD_WYNYARD")).toBe("SYD_WYNYARD");
    expect(DEXA_CLINIC_LOCATIONS.map((location) => location.label)).toEqual([
      "Syd - Bondi Junction",
      "Syd - Wynyard",
    ]);
  });

  it("reads clinic ids and labels from stored appointment locations", () => {
    expect(parseDexaClinicLocation("Syd - Wynyard")).toBe("SYD_WYNYARD");
    expect(parseDexaClinicLocation("Sanative partner DEXA clinic")).toBe("SYD_BONDI_JUNCTION");
  });
});
