import type { PortalContextPayload } from "@/lib/portal-context";
import { PROGRAM_CARDS } from "@/lib/programs/catalog";
import { isHiddenVitalityProgram } from "@/lib/programs/release-flags";
import { isProgramEntitled } from "@/lib/membership/program-access";
import type { ProgramKey } from "@/lib/membership/keys";
import type { DerivedMembershipEntitlements } from "@/lib/membership/entitlements";
import { isOrganCareEntitled } from "@/lib/membership/organ-care-access";

/**
 * Services page (the program grid), default member home for portal upsells
 * and pre-lab members. The old address, /dashboard/programs, redirects here.
 */
export const MEMBER_PROGRAMS_HOME = "/dashboard/services";

/** Classic biomarker overview, members with approved lab results. */
export const MEMBER_HEALTH_OVERVIEW = "/dashboard";

/** Global Care Team inbox — not inside a program shell. */
export const MEMBER_CARE_TEAM = "/dashboard/care-team";

/** Priority when a member has multiple active programs. */
const PRIMARY_PROGRAM_PRIORITY: ProgramKey[] = [
  "WEIGHT_MANAGEMENT",
  "MENS_HEALTH_SEXUAL",
  "HAIR_LOSS",
  "MENS_HEALTH_VITALITY",
  "WOMENS_HEALTH_SEXUAL",
  "WOMENS_HEALTH_VITALITY",
];

export function getPrimaryEnrolledProgramKey(
  membership: DerivedMembershipEntitlements | undefined
): ProgramKey | null {
  if (!membership) return null;
  for (const key of PRIMARY_PROGRAM_PRIORITY) {
    if (isHiddenVitalityProgram(key)) continue;
    if (isProgramEntitled(membership, key)) return key;
  }
  return null;
}

export function resolveProgramDashboardRoute(programKey: ProgramKey): string {
  return PROGRAM_CARDS.find((card) => card.key === programKey)?.dashboardRoute ?? MEMBER_PROGRAMS_HOME;
}

export function memberHasClassicHealthDashboard(
  portal: PortalContextPayload | null | undefined
): boolean {
  const membership = portal?.membership;
  if (!membership) return false;

  // Biomarkers (or membership) unlock the classic overview; Organ Care is bundled.
  return isOrganCareEntitled(membership);
}

/** Back navigation from program shells, classic overview vs programs hub. */
export function resolveMemberBackPath(
  portal: PortalContextPayload | null | undefined
): string {
  if (memberHasClassicHealthDashboard(portal)) {
    return MEMBER_HEALTH_OVERVIEW;
  }
  return MEMBER_PROGRAMS_HOME;
}

export function resolveMemberHomePath(
  portal: PortalContextPayload | null | undefined
): string {
  if (portal?.features.biomarkerResults) {
    return MEMBER_HEALTH_OVERVIEW;
  }

  return MEMBER_PROGRAMS_HOME;
}

export function memberHasHealthOverview(
  portal: PortalContextPayload | null | undefined
): boolean {
  return Boolean(portal?.features.biomarkerResults);
}
