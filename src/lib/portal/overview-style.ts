/**
 * The member's portal style: Light (cream and sage) or Dark (Virgin charcoal).
 *
 * Kept in the browser, one entry per member, so two people sharing a device
 * each keep their own choice. Storage can be unavailable; every call then
 * falls back to Light. A cookie lets the next portal load start in the same
 * style before the page paints.
 */

export type OverviewStyle = "light" | "dark";

const KEY_PREFIX = "sanative.portal.overview-style";
const CHANGE_EVENT = "sanative:overview-style";
export const PORTAL_STYLE_COOKIE = "sanative_portal_style";
const PORTAL_STYLE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function overviewStyleKey(memberId: string | null | undefined): string {
  const id = typeof memberId === "string" ? memberId.trim() : "";
  return id ? `${KEY_PREFIX}.${id}` : KEY_PREFIX;
}

export function parseOverviewStyle(raw: string | null | undefined): OverviewStyle {
  return raw === "dark" ? "dark" : "light";
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readOverviewStyle(
  memberId: string | null | undefined,
  storage: StorageLike | null = browserStorage()
): OverviewStyle {
  if (!storage) return "light";
  try {
    return parseOverviewStyle(storage.getItem(overviewStyleKey(memberId)));
  } catch {
    return "light";
  }
}

/** Returns false when the choice could not be saved. */
export function writeOverviewStyle(
  memberId: string | null | undefined,
  style: OverviewStyle,
  storage: StorageLike | null = browserStorage()
): boolean {
  let saved = false;
  if (storage) {
    try {
      storage.setItem(overviewStyleKey(memberId), parseOverviewStyle(style));
      saved = true;
    } catch {
      saved = false;
    }
  }
  if (typeof window !== "undefined") {
    applyPortalStyle(parseOverviewStyle(style));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
  return saved;
}

export function applyPortalStyle(style: OverviewStyle): void {
  if (typeof document === "undefined") return;
  if (style === "dark") {
    document.documentElement.dataset.portalStyle = "dark";
  } else {
    delete document.documentElement.dataset.portalStyle;
  }
  try {
    const secure = typeof window !== "undefined" && window.location.protocol === "https:";
    document.cookie = [
      `${PORTAL_STYLE_COOKIE}=${style}`,
      "Path=/dashboard",
      `Max-Age=${PORTAL_STYLE_COOKIE_MAX_AGE}`,
      "SameSite=Lax",
      ...(secure ? ["Secure"] : []),
    ].join("; ");
  } catch {
    // Cookies blocked: the style still applies for this visit.
  }
}

export function clearPortalStyle(): void {
  if (typeof document === "undefined") return;
  delete document.documentElement.dataset.portalStyle;
}

export function subscribeOverviewStyle(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
