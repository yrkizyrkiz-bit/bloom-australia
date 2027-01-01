"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useLoopLayout } from "@/hooks/useLoopLayout";
import { usePortalContext } from "@/hooks/usePortalContext";
import { hasPortalFeature } from "@/components/portal/ProgramFeatureGate";
import {
  isProgramShellRoute,
  resolveActiveSection,
  resolveBreadcrumb,
  resolveHomeHref,
  resolveMobileNav,
  visibleSecondaryItems,
  visibleSidebarItems,
  type NavAccess,
} from "@/lib/portal/navigation";
import {
  readSidebarCollapsed,
  subscribeSidebarPreference,
  syncSidebarCookie,
  writeSidebarCollapsed,
} from "@/lib/portal/sidebar-preference";

/** Everything the shell needs to know about where the member is and what they can open. */
export function useMemberNav(options: { wearablesEnabled?: boolean } = {}) {
  const wearablesEnabled = options.wearablesEnabled === true;
  const pathname = usePathname() || "";
  const { user, logout } = useAuth();
  const { data: portal, isLoading: portalLoading } = usePortalContext();

  const hasHealthResults = hasPortalFeature(portal, "biomarkerResults");
  const loopLayout = useLoopLayout();
  const access: NavAccess = useMemo(
    () => ({ hasHealthResults, wearablesEnabled, loopLayout }),
    [hasHealthResults, wearablesEnabled, loopLayout]
  );

  return useMemo(() => {
    const programRoute = isProgramShellRoute(pathname);
    return {
      pathname,
      user,
      logout,
      access,
      /** True until we know which destinations this member can open. */
      accessPending: portalLoading && !portal,
      items: visibleSidebarItems(access),
      /** Destinations below the sidebar divider. */
      secondaryItems: visibleSecondaryItems(access),
      mobile: resolveMobileNav(access),
      activeSection: resolveActiveSection(pathname),
      breadcrumb: resolveBreadcrumb(pathname),
      homeHref: resolveHomeHref(access),
      programRoute,
    };
  }, [pathname, user, logout, access, portalLoading, portal]);
}

export type MemberNav = ReturnType<typeof useMemberNav>;

/** The member's wide-or-narrow sidebar choice, remembered on this device. */
export function useSidebarCollapsed(
  memberId: string | null | undefined,
  /** What the server drew, so the first paint and the saved choice agree. */
  initialCollapsed: boolean = false
) {
  const collapsed = useSyncExternalStore(
    subscribeSidebarPreference,
    () => readSidebarCollapsed(memberId),
    () => initialCollapsed
  );
  // Tell the server which layout to draw on the next full page load.
  useEffect(() => {
    if (memberId) syncSidebarCookie(collapsed);
  }, [memberId, collapsed]);
  const setCollapsed = useCallback(
    (next: boolean) => {
      writeSidebarCollapsed(memberId, next);
    },
    [memberId]
  );
  return [collapsed, setCollapsed] as const;
}

export function memberInitials(
  user: { firstName?: string | null; lastName?: string | null } | null | undefined
): string {
  const first = user?.firstName?.trim().charAt(0) ?? "";
  const last = user?.lastName?.trim().charAt(0) ?? "";
  return `${first}${last}`.toUpperCase() || "U";
}
