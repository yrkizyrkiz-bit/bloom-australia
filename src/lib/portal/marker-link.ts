import { MARKER_PARAM } from "./navigation";

/**
 * The current address with the biomarker drawer opened on `markerId`, or
 * closed when it is null. Every other query parameter is kept as it is, so
 * filters and views survive opening and closing a drawer.
 */
export function withMarkerParam(
  pathname: string,
  search: string | null | undefined,
  markerId: string | null
): string {
  const params = new URLSearchParams((search ?? "").replace(/^\?/, ""));
  const id = markerId?.trim();
  if (id) {
    params.set(MARKER_PARAM, id);
  } else {
    params.delete(MARKER_PARAM);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** A marker id safe to look up: catalogue ids are lower-case words joined by underscores. */
export function parseMarkerParam(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const id = raw.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_]{0,63}$/.test(id) ? id : null;
}
