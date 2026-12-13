import {
  calculateBiologicalAge,
  mapBiomarkerResultsToInput,
  type BiologicalAgeResult,
} from "@/lib/biological-age";

/**
 * One way to work out a member's biological age from their stored results.
 *
 * Overview and the Biological Age page both call this, so they always show
 * the same number. Overview used to read a saved snapshot that only existed
 * once the member had opened the Biological Age page, and that went stale
 * when new results arrived.
 */

const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;

export interface BiologicalAgeResultRow {
  biomarkerId: string;
  value: number;
  testedAt: Date | string;
}

export interface MemberBiologicalAge {
  chronologicalAge: number;
  result: BiologicalAgeResult;
}

/** Whole years since the date of birth, or null when there is no usable date. */
export function chronologicalAgeFrom(
  dateOfBirth: Date | string | null | undefined,
  now: Date = new Date()
): number | null {
  if (!dateOfBirth) return null;
  const born = new Date(dateOfBirth).getTime();
  if (!Number.isFinite(born)) return null;
  const age = Math.floor((now.getTime() - born) / YEAR_MS);
  return Number.isFinite(age) && age >= 0 ? age : null;
}

/**
 * The newest result for each marker, whatever day it was tested. Blood tests
 * are often drawn on different days, so this is not limited to one panel.
 * Rows may arrive in any order; ties keep the order they were given in.
 */
export function latestValuePerBiomarker(
  results: ReadonlyArray<BiologicalAgeResultRow>
): Array<{ biomarkerId: string; value: number }> {
  const newestFirst = results
    .map((row, index) => ({ row, index, at: new Date(row.testedAt).getTime() }))
    .filter((item) => Number.isFinite(item.at) && Number.isFinite(item.row.value))
    .sort((a, b) => b.at - a.at || a.index - b.index);

  const latest = new Map<string, { biomarkerId: string; value: number }>();
  for (const { row } of newestFirst) {
    if (!latest.has(row.biomarkerId)) {
      latest.set(row.biomarkerId, { biomarkerId: row.biomarkerId, value: row.value });
    }
  }
  return Array.from(latest.values());
}

/** Null when there is no date of birth or no results to work from. */
export function computeMemberBiologicalAge(input: {
  dateOfBirth: Date | string | null | undefined;
  gender: string | null | undefined;
  results: ReadonlyArray<BiologicalAgeResultRow>;
  now?: Date;
}): MemberBiologicalAge | null {
  const chronologicalAge = chronologicalAgeFrom(input.dateOfBirth, input.now);
  if (chronologicalAge == null) return null;

  const latest = latestValuePerBiomarker(input.results);
  if (latest.length === 0) return null;

  const result = calculateBiologicalAge({
    chronologicalAge,
    gender: String(input.gender ?? "").toUpperCase() === "FEMALE" ? "female" : "male",
    biomarkers: mapBiomarkerResultsToInput(latest),
  });
  if (!Number.isFinite(result.biologicalAge)) return null;

  return { chronologicalAge, result };
}

/** The two whole numbers the Overview card shows. */
export function biologicalAgeForOverview(
  computed: MemberBiologicalAge | null
): { biologicalAge: number; chronologicalAge: number } | null {
  if (!computed) return null;
  return {
    biologicalAge: Math.round(computed.result.biologicalAge),
    chronologicalAge: computed.chronologicalAge,
  };
}
