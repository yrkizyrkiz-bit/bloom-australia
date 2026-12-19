/** Roster staff types used by Doctor Roster Management and DEXA booking. */

export const ROSTER_STAFF_TYPES = ["DOCTOR", "DEXA_CLINICIAN", "CARE_PARTNER"] as const;
export type RosterStaffType = (typeof ROSTER_STAFF_TYPES)[number];

export const DEXA_ROSTER_STAFF_TYPE: RosterStaffType = "DEXA_CLINICIAN";
export const DOCTOR_ROSTER_STAFF_TYPE: RosterStaffType = "DOCTOR";
export const CARE_PARTNER_ROSTER_STAFF_TYPE: RosterStaffType = "CARE_PARTNER";

export const ROSTER_STAFF_TYPE_LABEL: Record<RosterStaffType, string> = {
  DOCTOR: "Doctors",
  DEXA_CLINICIAN: "DEXA clinician calendar",
  CARE_PARTNER: "VO2 Max & Physical Assessment",
};

/** DEXA and physical-assessment calendars both sit on clinic / gym locations. */
export function isClinicRosterStaffType(staffType: RosterStaffType): boolean {
  return staffType === DEXA_ROSTER_STAFF_TYPE || staffType === CARE_PARTNER_ROSTER_STAFF_TYPE;
}

export function rosterUserRole(
  staffType: RosterStaffType
): "DOCTOR" | "DEXA_CLINICIAN" | "CARE_PARTNER" {
  if (staffType === DEXA_ROSTER_STAFF_TYPE) return "DEXA_CLINICIAN";
  if (staffType === CARE_PARTNER_ROSTER_STAFF_TYPE) return "CARE_PARTNER";
  return "DOCTOR";
}

export function isRosterStaffType(value: unknown): value is RosterStaffType {
  return typeof value === "string" && (ROSTER_STAFF_TYPES as readonly string[]).includes(value);
}

export const DEXA_CLINIC_LOCATIONS = [
  { id: "SYD_BONDI_JUNCTION", label: "Syd - Bondi Junction" },
  { id: "SYD_WYNYARD", label: "Syd - Wynyard" },
] as const;

export type DexaClinicLocationId = (typeof DEXA_CLINIC_LOCATIONS)[number]["id"];

export const DEXA_DEFAULT_CLINIC_LOCATION: DexaClinicLocationId = "SYD_BONDI_JUNCTION";

export const DEXA_DEFAULT_LOCATION = "Syd - Bondi Junction";

export function isDexaClinicLocationId(value: string | null | undefined): value is DexaClinicLocationId {
  return DEXA_CLINIC_LOCATIONS.some((location) => location.id === value);
}

export function dexaClinicLocationLabel(id: DexaClinicLocationId): string {
  return DEXA_CLINIC_LOCATIONS.find((location) => location.id === id)?.label ?? DEXA_DEFAULT_LOCATION;
}

/** Member gym location, or Bondi Junction when the record is empty. */
export function resolveMemberDexaLocation(gymLocation: string | null | undefined): DexaClinicLocationId {
  return isDexaClinicLocationId(gymLocation) ? gymLocation : DEXA_DEFAULT_CLINIC_LOCATION;
}

/** Match a stored appointment location (id, label, or the old default) to a clinic. */
export function parseDexaClinicLocation(value: string | null | undefined): DexaClinicLocationId | null {
  if (!value?.trim()) return null;
  const raw = value.trim();
  if (isDexaClinicLocationId(raw)) return raw;
  const byLabel = DEXA_CLINIC_LOCATIONS.find(
    (location) => location.label.toLowerCase() === raw.toLowerCase()
  );
  if (byLabel) return byLabel.id;
  if (/bondi/i.test(raw) || /partner dexa/i.test(raw)) return "SYD_BONDI_JUNCTION";
  if (/wynyard/i.test(raw)) return "SYD_WYNYARD";
  return null;
}
