/**
 * The member's choice of a wide sidebar or the narrow icon rail.
 *
 * Kept in the browser, one entry per member, so two people sharing a device
 * each keep their own choice. Storage can be unavailable (private mode,
 * blocked cookies); every call then falls back to the wide sidebar.
 */

const KEY_PREFIX = "sanative.portal.sidebar-collapsed";
const CHANGE_EVENT = "sanative:sidebar-preference";

export function sidebarPreferenceKey(memberId: string | null | undefined): string {
  const id = typeof memberId === "string" ? memberId.trim() : "";
  return id ? `${KEY_PREFIX}.${id}` : KEY_PREFIX;
}

/** Only the exact stored value "1" means collapsed. */
export function parseSidebarCollapsed(raw: string | null | undefined): boolean {
  return raw === "1";
}

export function serialiseSidebarCollapsed(collapsed: boolean): string {
  return collapsed ? "1" : "0";
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readSidebarCollapsed(
  memberId: string | null | undefined,
  storage: StorageLike | null = browserStorage()
): boolean {
  if (!storage) return false;
  try {
    return parseSidebarCollapsed(storage.getItem(sidebarPreferenceKey(memberId)));
  } catch {
    return false;
  }
}

/** Returns false when the choice could not be saved. */
export function writeSidebarCollapsed(
  memberId: string | null | undefined,
  collapsed: boolean,
  storage: StorageLike | null = browserStorage()
): boolean {
  let saved = false;
  if (storage) {
    try {
      storage.setItem(sidebarPreferenceKey(memberId), serialiseSidebarCollapsed(collapsed));
      saved = true;
    } catch {
      saved = false;
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
  return saved;
}

/* ------------------------------------------------------------------ */
/* First paint                                                         */
/* ------------------------------------------------------------------ */

/**
 * The layout last used on this device, kept in a cookie so the server can
 * draw the sidebar at the right width straight away. Without it a member who
 * prefers the narrow rail would see the wide sidebar on every full page load
 * and then watch the page shift.
 *
 * It holds "1" or "0" and nothing about the member. The per-member entry in
 * the browser stays the record of each person's choice; this is only the
 * starting point for the first paint.
 */
export const SIDEBAR_COOKIE = "sanative_sidebar";
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Only the exact value "1" means collapsed, as with the stored choice. */
export function parseSidebarCookie(value: string | null | undefined): boolean {
  return value === "1";
}

export function sidebarCookieString(collapsed: boolean, secure: boolean): string {
  return [
    `${SIDEBAR_COOKIE}=${serialiseSidebarCollapsed(collapsed)}`,
    "Path=/dashboard",
    `Max-Age=${SIDEBAR_COOKIE_MAX_AGE}`,
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/** The cookie's value from a `document.cookie` string, or null when absent. */
export function readSidebarCookie(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SIDEBAR_COOKIE) return rest.join("=");
  }
  return null;
}

/**
 * Keep the cookie in step with the layout on screen. Does nothing when it is
 * already right, and nothing at all where cookies are unavailable.
 */
export function syncSidebarCookie(collapsed: boolean): void {
  if (typeof document === "undefined") return;
  try {
    const current = readSidebarCookie(document.cookie);
    if (current === serialiseSidebarCollapsed(collapsed)) return;
    const secure = typeof window !== "undefined" && window.location.protocol === "https:";
    document.cookie = sidebarCookieString(collapsed, secure);
  } catch {
    // Cookies blocked: the sidebar still works, it just starts wide.
  }
}

/** Calls back when the choice changes in this tab or another one. */
export function subscribeSidebarPreference(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
