/** Staff roles managed under Admin → Staff Management. */

export const STAFF_ROLES = ["ADMIN", "DOCTOR", "CARE_PARTNER", "DEXA_CLINICIAN"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_ROLE_LABEL: Record<StaffRole, string> = {
  ADMIN: "Admin",
  DOCTOR: "Doctor",
  CARE_PARTNER: "Care Partner",
  DEXA_CLINICIAN: "DEXA",
};

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);
}
