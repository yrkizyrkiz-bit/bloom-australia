import prisma from "@/lib/prisma";
import {
  ageFromDateOfBirth,
  deriveBiomarkersForEpisode,
  normalizeDeriveGender,
} from "@/lib/derived-biomarkers";
import { persistDerivedBiomarkersForUser } from "@/lib/persist-derived-biomarkers";
import {
  getLatestPanelCatalogBiomarkerResults,
  type LatestBiomarkerResultRow,
} from "@/lib/biomarkers/latest-results";
import { buildBiomarkerSummary, type BiomarkerSummary } from "./summary";

type PanelValue = { biomarkerId: string; value: number };

/**
 * True when the panel is missing calculated markers the system can derive.
 * Pure, so the common case (nothing missing) costs no database work.
 */
export function panelIsMissingDerivedMarkers(
  panel: readonly PanelValue[],
  member: { gender?: string | null; dateOfBirth?: Date | string | null }
): boolean {
  if (panel.length === 0) return false;
  try {
    const missing = deriveBiomarkersForEpisode(
      panel.map((row) => ({ biomarkerId: row.biomarkerId, value: row.value })),
      {
        gender: normalizeDeriveGender(member.gender),
        ageYears: ageFromDateOfBirth(member.dateOfBirth),
      },
      new Set(panel.map((row) => row.biomarkerId))
    );
    return missing.length > 0;
  } catch (error) {
    console.error("[biomarker-summary] derived-marker check failed:", error);
    return false;
  }
}

/**
 * Persist any calculated markers the panel is missing, so every page reads
 * the same result set. Returns true when new results were written.
 *
 * A failure here must never take the member's results down with it.
 */
export async function ensureDerivedMarkersForPanel(
  userId: string,
  panel: readonly PanelValue[],
  member: { gender?: string | null; dateOfBirth?: Date | string | null }
): Promise<boolean> {
  if (!panelIsMissingDerivedMarkers(panel, member)) return false;
  try {
    const outcome = await persistDerivedBiomarkersForUser(userId);
    return outcome.created > 0;
  } catch (error) {
    console.error("[biomarker-summary] could not persist derived markers:", error);
    return false;
  }
}

export interface LoadedBiomarkerSummary {
  summary: BiomarkerSummary;
  results: LatestBiomarkerResultRow[];
}

/**
 * Server-side source of truth for a member's biomarker numbers.
 * Returns null when the member does not exist.
 */
export async function loadMemberBiomarkerSummary(
  userId: string
): Promise<LoadedBiomarkerSummary | null> {
  const member = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, gender: true, dateOfBirth: true },
  });
  if (!member) return null;

  let results = await getLatestPanelCatalogBiomarkerResults(userId);
  if (await ensureDerivedMarkersForPanel(userId, results, member)) {
    results = await getLatestPanelCatalogBiomarkerResults(userId);
  }

  return {
    summary: buildBiomarkerSummary(results, member.gender),
    results,
  };
}
