/**
 * The switch for the loop layout (Discover, Restore, Optimise, Prevent) on
 * Home, Journey and the member menu.
 *
 *  off      nobody sees it. The default.
 *  preview  only a browser that opted in sees it, by opening any portal page
 *           with ?loop=on. ?loop=off opts out again.
 *  on       every member sees it.
 *
 * Set with NEXT_PUBLIC_PORTAL_LOOP at build time. The preview choice is kept
 * per browser, so staff can check a member account before release.
 */

export const LOOP_RELEASES = ["off", "preview", "on"] as const;
export type LoopRelease = (typeof LOOP_RELEASES)[number];

export function parseLoopRelease(raw: string | null | undefined): LoopRelease {
  const value = (raw ?? "").trim().toLowerCase();
  return value === "on" || value === "preview" ? value : "off";
}

export const LOOP_RELEASE: LoopRelease = parseLoopRelease(process.env.NEXT_PUBLIC_PORTAL_LOOP);

export const LOOP_PREVIEW_PARAM = "loop";
const KEY = "sanative.portal.loop-preview";
const CHANGE_EVENT = "sanative:loop-preview";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** True when this browser opted in to the preview. Storage can be unavailable; then it is false. */
export function readLoopPreview(storage: StorageLike | null = browserStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

/** Returns false when the choice could not be saved. */
export function writeLoopPreview(on: boolean, storage: StorageLike | null = browserStorage()): boolean {
  let saved = false;
  if (storage) {
    try {
      if (on) storage.setItem(KEY, "on");
      else storage.removeItem(KEY);
      saved = true;
    } catch {
      saved = false;
    }
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
  return saved;
}

export function subscribeLoopPreview(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** What the address asks for: true for ?loop=on, false for ?loop=off, null when it says nothing. */
export function loopPreviewFromSearch(search: string | null | undefined): boolean | null {
  const value = new URLSearchParams(search ?? "").get(LOOP_PREVIEW_PARAM)?.trim().toLowerCase();
  if (value === "on") return true;
  if (value === "off") return false;
  return null;
}

export function isLoopLayoutEnabled(release: LoopRelease, previewOptIn: boolean): boolean {
  return release === "on" || (release === "preview" && previewOptIn);
}
