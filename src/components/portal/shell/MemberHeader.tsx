"use client";

import Link from "next/link";
import { ArrowLeft, ChevronRight, Heart, Menu, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { PushEnable } from "@/components/notifications/PushEnable";
import { RealTimeNotificationBell } from "@/components/dashboard/RealTimeNotificationBell";
import type { MemberNav } from "./useMemberNav";

interface MemberHeaderProps {
  nav: MemberNav;
  onOpenSearch: () => void;
  onOpenMenu: () => void;
}

/**
 * Sticky header. Second-level screens get Back, the parent and the current
 * page; top-level screens leave that space clear because the sidebar already
 * shows where the member is.
 */
export function MemberHeader({ nav, onOpenSearch, onOpenMenu }: MemberHeaderProps) {
  const { breadcrumb, homeHref, programRoute } = nav;
  const parent = breadcrumb ? breadcrumb.trail[breadcrumb.trail.length - 1] : null;

  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur-md sm:gap-3 sm:px-6 lg:px-8">
      {breadcrumb && parent ? (
        <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
          <Link
            href={parent.href}
            aria-label={`Back to ${parent.label}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </Link>
          <ol className="flex min-w-0 items-center gap-1 text-sm sm:gap-1.5">
            {breadcrumb.trail.map((crumb, position) => (
              <li
                key={`${position}-${crumb.href}`}
                className={cn(
                  "shrink-0 items-center gap-1 sm:gap-1.5",
                  // On a phone only the nearest parent fits beside the page name.
                  position === breadcrumb.trail.length - 1 ? "hidden sm:flex" : "hidden md:flex"
                )}
              >
                <Link
                  href={crumb.href}
                  className="rounded text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {crumb.label}
                </Link>
                <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
              </li>
            ))}
            <li aria-current="page" className="min-w-0 truncate font-medium text-foreground">
              {breadcrumb.current}
            </li>
          </ol>
        </nav>
      ) : (
        <div className="flex min-w-0 flex-1 items-center">
          <Link
            href={homeHref}
            aria-label="Sanative home"
            className="flex items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Heart className="h-4 w-4" aria-hidden />
            </span>
            <span className="font-serif text-lg text-foreground">sanative</span>
          </Link>
        </div>
      )}

      <button
        type="button"
        onClick={onOpenSearch}
        aria-label="Search"
        aria-keyshortcuts="Meta+K Control+K"
        className="flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-transparent text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:w-56 md:justify-start md:border-border md:bg-card md:px-3 lg:w-64"
      >
        <Search className="h-4 w-4 shrink-0" aria-hidden />
        <span className="hidden flex-1 text-left text-sm md:inline">Search</span>
        <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted-foreground md:inline">
          ⌘K
        </kbd>
      </button>

      <PushEnable variant="member" showLabel={false} className="hidden sm:inline-flex" />
      <RealTimeNotificationBell />

      {programRoute && (
        // Program areas replace the tab bar with their own menu, so the rest
        // of the portal stays one tap away from here.
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open menu"
          aria-haspopup="dialog"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden />
        </button>
      )}
    </header>
  );
}
