"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { withQueryParam } from "@/lib/portal/query-param";

/**
 * Keeps an open drawer in the address bar as `?<param>=<id>`.
 *
 * Opening adds a history entry, so the browser's Back closes the drawer and
 * returns to the list as it was. Closing with the X or Escape steps back over
 * that entry rather than adding another. A link that arrives with the
 * parameter opens the drawer straight away; closing it then tidies the address
 * without leaving the page.
 */
export function useQueryDrawer(param: string) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";
  const openId = searchParams?.get(param) || null;

  // True while the open drawer was opened from this page, so there is a
  // history entry of ours to step back over.
  const openedHere = useRef(false);
  useEffect(() => {
    if (!openId) openedHere.current = false;
  }, [openId]);

  const open = useCallback(
    (id: string) => {
      if (!id || id === openId) return;
      const href = withQueryParam(pathname, search, param, id);
      if (openId) {
        // Moving between items swaps the entry rather than stacking them.
        router.replace(href, { scroll: false });
        return;
      }
      openedHere.current = true;
      router.push(href, { scroll: false });
    },
    [openId, param, pathname, router, search]
  );

  const close = useCallback(() => {
    if (!openId) return;
    if (openedHere.current) {
      openedHere.current = false;
      router.back();
      return;
    }
    router.replace(withQueryParam(pathname, search, param, null), { scroll: false });
  }, [openId, param, pathname, router, search]);

  return { openId, open, close };
}
