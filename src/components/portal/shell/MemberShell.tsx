"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { warmMemberPortalInShell } from "@/lib/portal/warm-member-portal";
import { MemberHeader } from "./MemberHeader";
import { MemberMoreSheet } from "./MemberMoreSheet";
import { MemberSidebar } from "./MemberSidebar";
import { MemberTabBar } from "./MemberTabBar";
import { useMemberNav, useSidebarCollapsed } from "./useMemberNav";

// The search box carries the biomarker catalogue, so it loads on first use.
const MemberSearch = dynamic(() => import("./MemberSearch").then((mod) => mod.MemberSearch), {
  ssr: false,
});

/**
 * The frame around every member page: sidebar, header and, on phones, the
 * tab bar. It stays mounted while pages change underneath it.
 *
 * Program areas keep their own side menu and lower menu. There the sidebar
 * narrows to the icon rail and the tab bar steps aside.
 */
export function MemberShell({
  children,
  initialSidebarCollapsed = false,
  wearablesEnabled = false,
}: {
  children: React.ReactNode;
  /** The sidebar layout the server drew, read from the device's last choice. */
  initialSidebarCollapsed?: boolean;
  /** Device connections are switched on for this site. */
  wearablesEnabled?: boolean;
}) {
  const nav = useMemberNav({ wearablesEnabled });
  const router = useRouter();
  const [collapsed, setCollapsed] = useSidebarCollapsed(nav.user?.id, initialSidebarCollapsed);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoaded, setSearchLoaded] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    warmMemberPortalInShell(router);
  }, [router]);

  const openSearch = () => {
    setSearchLoaded(true);
    setSearchOpen(true);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      if (event.altKey || event.shiftKey) return;
      event.preventDefault();
      setSearchLoaded(true);
      setSearchOpen((current) => !current);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Moving to another page closes anything the shell had open over it.
  useEffect(() => {
    setMoreOpen(false);
    setSearchOpen(false);
  }, [nav.pathname]);

  const wide = !collapsed && !nav.programRoute;
  // In a program area the More sheet is the only route to the rest of the
  // portal on a phone, so it lists every destination.
  const sheetDestinations = nav.programRoute
    ? [...nav.items, ...nav.secondaryItems]
    : nav.mobile.more;

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#member-content"
        className="sr-only rounded-lg bg-card px-4 py-2 text-sm font-medium text-foreground shadow-md focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>

      <MemberSidebar nav={nav} collapsed={collapsed} onCollapsedChange={setCollapsed} />

      <div
        className={cn(
          "min-w-0 transition-[padding] duration-200 motion-reduce:transition-none md:pl-12",
          wide && "lg:pl-64"
        )}
      >
        <MemberHeader nav={nav} onOpenSearch={openSearch} onOpenMenu={() => setMoreOpen(true)} />
        <main
          id="member-content"
          tabIndex={-1}
          className="mx-auto min-w-0 max-w-7xl overflow-x-hidden px-4 py-6 pb-24 outline-none sm:px-6 md:pb-8 lg:px-8"
        >
          {children}
        </main>
      </div>

      <MemberTabBar nav={nav} moreOpen={moreOpen} onMoreOpenChange={setMoreOpen} />
      <MemberMoreSheet
        nav={nav}
        destinations={sheetDestinations}
        open={moreOpen}
        onOpenChange={setMoreOpen}
      />
      {searchLoaded && (
        <MemberSearch
          open={searchOpen}
          onOpenChange={setSearchOpen}
          access={nav.access}
          gender={nav.user?.gender}
        />
      )}
    </div>
  );
}
