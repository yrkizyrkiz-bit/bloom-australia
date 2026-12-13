"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MARKER_PARAM } from "@/lib/portal/navigation";
import { withMarkerParam } from "@/lib/portal/marker-link";

/**
 * Keeps an open biomarker drawer in the address bar as `?marker=<id>`.
 *
 * Opening adds a history entry, so the browser's Back closes the drawer and
 * returns to the list exactly as it was. Closing with the X or Escape steps
 * back over that entry instead of adding another. A link that arrives with
 * `?marker=` opens the drawer straight away; closing it then tidies the
 * address without leaving the page.
 */
export function useMarkerParam() {
  const router = useRouter();
  const pathname = usePathname() || "";
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";
  const markerId = searchParams?.get(MARKER_PARAM) || null;

  // True while the open drawer was opened from this page, so there is a
  // history entry of ours to step back over.
  const openedHere = useRef(false);
  useEffect(() => {
    if (!markerId) openedHere.current = false;
  }, [markerId]);

  const openMarker = useCallback(
    (id: string) => {
      if (!id || id === markerId) return;
      const href = withMarkerParam(pathname, search, id);
      if (markerId) {
        // Moving between markers swaps the entry rather than stacking them.
        router.replace(href, { scroll: false });
        return;
      }
      openedHere.current = true;
      router.push(href, { scroll: false });
    },
    [markerId, pathname, router, search]
  );

  const closeMarker = useCallback(() => {
    if (!markerId) return;
    if (openedHere.current) {
      openedHere.current = false;
      router.back();
      return;
    }
    router.replace(withMarkerParam(pathname, search, null), { scroll: false });
  }, [markerId, pathname, router, search]);

  return { markerId, openMarker, closeMarker };
}
