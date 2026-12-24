/**
 * Coming up keeps a ready VO2 report until the member opens that visit's results.
 * The mark lives in the browser, one entry per member and visit.
 */

const KEY_PREFIX = "sanative.portal.vo2-results-viewed";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function vo2ResultsViewedKey(
  memberId: string | null | undefined,
  appointmentId: string | null | undefined
): string | null {
  const member = typeof memberId === "string" ? memberId.trim() : "";
  const appointment = typeof appointmentId === "string" ? appointmentId.trim() : "";
  if (!member || !appointment) return null;
  return `${KEY_PREFIX}.${member}.${appointment}`;
}

export function readVo2ResultsViewed(
  memberId: string | null | undefined,
  appointmentId: string | null | undefined,
  storage: StorageLike | null = browserStorage()
): boolean {
  const key = vo2ResultsViewedKey(memberId, appointmentId);
  if (!key || !storage) return false;
  try {
    return storage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function markVo2ResultsViewed(
  memberId: string | null | undefined,
  appointmentId: string | null | undefined,
  storage: StorageLike | null = browserStorage()
): boolean {
  const key = vo2ResultsViewedKey(memberId, appointmentId);
  if (!key || !storage) return false;
  try {
    storage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}
